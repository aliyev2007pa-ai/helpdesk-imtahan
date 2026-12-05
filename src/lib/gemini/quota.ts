import "server-only";
import { getAdminSupabase } from "@/lib/supabase/server";

/**
 * Gunluk Gemini cagiri hedi (plan Bolum 6.7).
 *
 * Bir dersin tehlili teqriben 1 + 5 = 6 cagiri tutur, yeni bu hed gunde
 * ~30 derse yeter. Esas faydasi sehv bir dovrenin gece boyu pulsuz kotani
 * yandirmasinin qarsisini almaqdir.
 */
export const DAILY_CALL_LIMIT = 200;

/**
 * `gemini_usage` RLS ile qorunur ve yazma siyaseti yoxdur — cedvel
 * qesden yalniz server terefinden doldurulur. Ona gore burada service
 * role client isledilir. Evvel istifadecinin oz clienti isledilirdi,
 * insert sessizce dusurdu ve sayac hemise sifir qalirdi.
 */
export type UsageKind = "analyze" | "transcript" | "questions" | "grade";

export async function recordGeminiUsage(
  kind: UsageKind,
  lessonId: string,
  ok: boolean,
): Promise<void> {
  const { error } = await getAdminSupabase()
    .from("gemini_usage")
    .insert({ kind, lesson_id: lessonId, ok });

  // Sayacin yazilmamasi isi dayandirmir, amma sessiz de qalmamalidir.
  if (error) console.error("[gemini_usage] yazila bilmedi: %s", error.message);
}

/** Bugun nece Gemini cagirisi edilib. */
export async function countToday(): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const { count, error } = await getAdminSupabase()
    .from("gemini_usage")
    .select("id", { count: "exact", head: true })
    .eq("day", today);

  if (error) {
    console.error("[gemini_usage] sayila bilmedi: %s", error.message);
    return 0;
  }
  return count ?? 0;
}

/** Hed asilibsa false qaytarir. */
export async function underDailyLimit(): Promise<boolean> {
  return (await countToday()) < DAILY_CALL_LIMIT;
}
