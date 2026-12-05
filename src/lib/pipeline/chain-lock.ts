import "server-only";
import { randomUUID } from "node:crypto";
import { getAdminSupabase } from "@/lib/supabase/server";

/**
 * Ayni ders ucun yalniz BIR zencir islesin (transkript ve suallar).
 *
 * Problem olculdu (05.12.2026): analyze zenciri baslatandan sonra ikinci
 * bir baslatma (admin duymesi ya da kecmis bir halqa) eyni dilimleri
 * yeniden Gemini-den isteyirdi. Pulsuz katmanda hed GUNDE 20 istekdir,
 * yeni ikileme gunun yarisini yandirir. Vercel-in "508 Loop Detected"
 * cavablari da bu vaxt goruldu.
 *
 * Isleme qaydasi:
 *   claim  — yeni zencir. Kilid bos ya kohnedirse tutulur, yoxsa null.
 *   renew  — zencirin oz halqasi. run_id uyusmursa false: bu zencir
 *            evezlenib ve sakitce dayanmalidir.
 *   release — is bitdi ya dayandi, kilid acilir.
 */

/**
 * Kilid bu muddetden sonra kohne sayilir.
 *
 * Bir halqanin en uzun omru maxDuration = 300 saniyedir (uzerine kecici
 * xetada 15 saniye gozleme). 8 deqiqe ona gore secilib: funksiya cokse,
 * Vercel onu dondursa ya da proses sessizce olse bele kilid ozu acilir
 * ve ders elle yerinden davam etdirile biler. Sehifedeki "dayanib"
 * olcusu de eyni 8 deqiqedir — duyme gorunende kilid de aciq olur.
 */
export const LOCK_STALE_MS = 8 * 60_000;

/**
 * Hansi addimin kilidi. Sutun adlari bundan duzelir:
 * `<kind>_run_id` ve `<kind>_lock_at`.
 */
export type ChainKind = "transcript" | "questions";

const cols = (kind: ChainKind) => ({
  run: `${kind}_run_id`,
  at: `${kind}_lock_at`,
});

/**
 * Yeni zencir ucun kilidi tutmaga cehd edir.
 * Tutulsa run_id, tutulmasa null qaytarir.
 *
 * Tek `update ... where` ifadesi atomikdir: iki istek ayni anda gelse,
 * ikincisi birincinin yazdigi teze `transcript_lock_at`-i gorur ve
 * sertden kecmir. Yeni iki zencir birden basla bilmez.
 */
export async function claimRun(
  kind: ChainKind,
  lessonId: string,
): Promise<string | null> {
  const c = cols(kind);
  const runId = randomUUID();
  const now = new Date();
  const staleBefore = new Date(now.getTime() - LOCK_STALE_MS).toISOString();

  const { data, error } = await getAdminSupabase()
    .from("lessons")
    .update({ [c.run]: runId, [c.at]: now.toISOString() })
    .eq("id", lessonId)
    .or(`${c.at}.is.null,${c.at}.lt.${staleBefore}`)
    .select("id");

  if (error) {
    console.error("[chain-lock] kilid tutula bilmedi: %s", error.message);
    return null;
  }
  return (data?.length ?? 0) > 0 ? runId : null;
}

/**
 * Zencirin novbeti halqasi kilidi tezeleyir.
 * false qaytarirsa kilid artiq bu zencire aid deyil — halqa dayanmalidir.
 */
export async function renewRun(
  kind: ChainKind,
  lessonId: string,
  runId: string,
): Promise<boolean> {
  const c = cols(kind);
  const { data, error } = await getAdminSupabase()
    .from("lessons")
    .update({ [c.at]: new Date().toISOString() })
    .eq("id", lessonId)
    .eq(c.run, runId)
    .select("id");

  if (error) {
    console.error("[chain-lock] kilid tezelenmedi: %s", error.message);
    return false;
  }
  return (data?.length ?? 0) > 0;
}

/**
 * Kilidi acir.
 *
 * `runId` verilse yalniz o zencirin kilidi acilir: evezlenmis kohne bir
 * halqa yeni zencirin kilidini acmasin. null verilse sertsiz acilir
 * (meselen ders tamam bitende).
 */
export async function releaseRun(
  kind: ChainKind,
  lessonId: string,
  runId: string | null = null,
): Promise<void> {
  const c = cols(kind);
  let q = getAdminSupabase()
    .from("lessons")
    .update({ [c.run]: null, [c.at]: null })
    .eq("id", lessonId);

  if (runId) q = q.eq(c.run, runId);

  const { error } = await q;
  if (error) console.error("[chain-lock] kilid acilmadi: %s", error.message);
}
