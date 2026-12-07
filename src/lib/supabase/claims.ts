import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Istifadecinin kim oldugunu AG CAGIRISI ETMEDEN tapir.
 *
 * Niye: evveller her sehife acilisinda ve her API cagirisinda
 * `auth.getUser()` isledilirdi. O funksiya tokeni Supabase serverinde
 * yoxlayir, yani hər defe Frankfurt-a bir gedis-gelis (~200 ms) demekdir.
 * Istifadeci (07.12.2026) "sayfalar arasi gecislerde donmalar var" dedi —
 * bu gedis-gelis o donmalarin yarisidir.
 *
 * Bu layihenin Supabase projesi ES256 (asimmetrik) acarlardan istifade
 * edir, demeli tokenin imzasini ICTIMAI acarla burada, oz icinde yoxlamaq
 * olar. Imza ve bitme vaxti yoxlanilir, yani token saxtalasdirila bilmez.
 * Ictimai acarlar prosesin yaddasinda saxlanilir; ilk cagirisdan sonra
 * sifir sorgu.
 *
 * Tek fergi: istifadeci BASQA cihazda cixis edibse, tokenin omru bitene
 * qeder (1 saat) burada hele de keceri sayilir. Bu cihazda "Cixis"
 * duymesi cookie-ni silir, ona gore praktikada fərq yoxdur.
 */

/** Ictimai acarlar bu qeder saxlanilir; sonra yeniden yuklenir. */
const JWKS_TTL_MS = 10 * 60 * 1000;

let cache: { keys: unknown[]; at: number } | null = null;

async function signingKeys(supabaseUrl: string): Promise<unknown[]> {
  const now = Date.now();
  if (cache && cache.at + JWKS_TTL_MS > now) return cache.keys;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/.well-known/jwks.json`, {
      // Acarlar nadir deyisir; Next-in oz kesi de kome edir.
      next: { revalidate: 600 },
    } as RequestInit);
    if (!res.ok) return [];
    const body = (await res.json()) as { keys?: unknown[] };
    const keys = Array.isArray(body.keys) ? body.keys : [];
    if (keys.length > 0) cache = { keys, at: now };
    return keys;
  } catch {
    // Acarlar gelmese asagidaki ehtiyat yol (getUser) islenecek.
    return [];
  }
}

export async function verifiedUserId(
  supabase: SupabaseClient,
  supabaseUrl: string,
): Promise<string | null> {
  // Bu cagiris cookie-leri oxuyur; token kohnelmisse ozu yeniler.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) return null;

  const keys = await signingKeys(supabaseUrl);
  if (keys.length > 0) {
    const { data } = await supabase.auth.getClaims(token, {
      keys: keys as never,
    });
    const sub = data?.claims?.sub;
    if (typeof sub === "string" && sub.length > 0) return sub;
  }

  // Yerli yoxlama tutmadi (acar deyisib ya token qariblar):
  // serverden sorusuruq. Bu hal nadir haldir.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}
