import "server-only";
import { getServerSupabase } from "@/lib/supabase/server";
import { verifiedUserId } from "@/lib/supabase/claims";
import { env } from "@/lib/env";

export type SessionCheck = { ok: true; userId: string } | { ok: false; status: 401 };

/**
 * Yalniz "bu kimdir" sualina cavab verir — rol oxumamir.
 *
 * Imtahan cagirilari (cavab gondermek, bitirmek) ucun bu kifayetdir ve
 * HEC BIR ag cagirisi etmir: token yerli dogrulanir. Evveller hemin
 * cagirilar iki gedis-gelis edirdi (token + rol), yani cavab vermek
 * ~400 ms gozleyirdi.
 */
export async function requireSession(): Promise<SessionCheck> {
  const supabase = await getServerSupabase();
  const userId = await verifiedUserId(supabase, env.NEXT_PUBLIC_SUPABASE_URL);
  return userId ? { ok: true, userId } : { ok: false, status: 401 };
}

export type AdminCheck =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 403 };

/**
 * Admin olmayan hec kim ders yukleye ve emal baslada bilmir.
 * Rol her defe bazadan oxunur — client-den gelen hec bir iddiaya guvenilmir.
 */
export async function requireAdmin(): Promise<AdminCheck> {
  const supabase = await getServerSupabase();

  const userId = await verifiedUserId(supabase, env.NEXT_PUBLIC_SUPABASE_URL);
  if (!userId) return { ok: false, status: 401 };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.role !== "admin") return { ok: false, status: 403 };
  return { ok: true, userId };
}

export type UserCheck =
  | { ok: true; userId: string; isAdmin: boolean }
  | { ok: false; status: 401 };

/**
 * Giris etmis her kes, rolu ile birlikde. Rol lazim olmayanda
 * `requireSession()` isledilir — o bir sorgu az edir.
 */
export async function requireUser(): Promise<UserCheck> {
  const supabase = await getServerSupabase();

  const userId = await verifiedUserId(supabase, env.NEXT_PUBLIC_SUPABASE_URL);
  if (!userId) return { ok: false, status: 401 };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", userId)
    .maybeSingle();

  return { ok: true, userId, isAdmin: profile?.role === "admin" };
}
