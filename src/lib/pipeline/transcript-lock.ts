import "server-only";
import { randomUUID } from "node:crypto";
import { getAdminSupabase } from "@/lib/supabase/server";

/**
 * Ayni ders ucun yalniz BIR transkript zenciri islesin.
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
 * Yeni zencir ucun kilidi tutmaga cehd edir.
 * Tutulsa run_id, tutulmasa null qaytarir.
 *
 * Tek `update ... where` ifadesi atomikdir: iki istek ayni anda gelse,
 * ikincisi birincinin yazdigi teze `transcript_lock_at`-i gorur ve
 * sertden kecmir. Yeni iki zencir birden basla bilmez.
 */
export async function claimTranscriptRun(lessonId: string): Promise<string | null> {
  const runId = randomUUID();
  const now = new Date();
  const staleBefore = new Date(now.getTime() - LOCK_STALE_MS).toISOString();

  const { data, error } = await getAdminSupabase()
    .from("lessons")
    .update({ transcript_run_id: runId, transcript_lock_at: now.toISOString() })
    .eq("id", lessonId)
    .or(`transcript_lock_at.is.null,transcript_lock_at.lt.${staleBefore}`)
    .select("id");

  if (error) {
    console.error("[transcript-lock] kilid tutula bilmedi: %s", error.message);
    return null;
  }
  return (data?.length ?? 0) > 0 ? runId : null;
}

/**
 * Zencirin novbeti halqasi kilidi tezeleyir.
 * false qaytarirsa kilid artiq bu zencire aid deyil — halqa dayanmalidir.
 */
export async function renewTranscriptRun(
  lessonId: string,
  runId: string,
): Promise<boolean> {
  const { data, error } = await getAdminSupabase()
    .from("lessons")
    .update({ transcript_lock_at: new Date().toISOString() })
    .eq("id", lessonId)
    .eq("transcript_run_id", runId)
    .select("id");

  if (error) {
    console.error("[transcript-lock] kilid tezelenmedi: %s", error.message);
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
export async function releaseTranscriptRun(
  lessonId: string,
  runId: string | null = null,
): Promise<void> {
  let q = getAdminSupabase()
    .from("lessons")
    .update({ transcript_run_id: null, transcript_lock_at: null })
    .eq("id", lessonId);

  if (runId) q = q.eq("transcript_run_id", runId);

  const { error } = await q;
  if (error) console.error("[transcript-lock] kilid acilmadi: %s", error.message);
}
