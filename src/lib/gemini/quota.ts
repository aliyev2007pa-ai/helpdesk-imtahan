import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Gunluk Gemini cagiri hedi (plan Bolum 6.7).
 *
 * Meqsed pulsuz kotani qorumaqdir: bir dersin tehlili teqriben 1 + 5 = 6
 * cagiri tutur, yeni bu hed gunde ~30 derse yeter. Esas faydasi sehv bir
 * dovrenin gece boyu kotani yandirmasinin qarsisini almaqdir.
 */
export const DAILY_CALL_LIMIT = 200;

/** Bugun nece Gemini cagirisi edilib. */
export async function countToday(supabase: SupabaseClient): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const { count } = await supabase
    .from("gemini_usage")
    .select("id", { count: "exact", head: true })
    .eq("day", today);
  return count ?? 0;
}

/** Hed asilibsa false qaytarir. */
export async function underDailyLimit(supabase: SupabaseClient): Promise<boolean> {
  return (await countToday(supabase)) < DAILY_CALL_LIMIT;
}
