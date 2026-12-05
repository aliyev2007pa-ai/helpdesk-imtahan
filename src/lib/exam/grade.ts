import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Cavab yoxlanisi ve tekrar qutusu (Bolum 6.4).
 *
 * BUTUN qerar serverde verilir: dogru cavab sual ekranina hec vaxt
 * gonderilmir, brauzer yalniz istifadecinin secimini gonderir.
 */

/** Bu puandan yuxari "dogru" sayilir. */
export const PASS_SCORE = 70;
/** Leitner qutusunun en yuksek deyeri. */
const MAX_BOX = 5;
/** `recent_results`-de saxlanilan son cavab sayi. */
const RECENT_KEEP = 3;

export type ClosedQuestion = {
  id: string;
  type: "mcq" | "image_mcq" | "true_false" | "open";
  correct_answer: unknown;
};

/**
 * Qapali uclu sualin cavabini yoxlayir.
 * Nov uygun deyilse (acig uclu) `null` qaytarir — onu Faz 5 qiymetlendirir.
 */
export function checkClosedAnswer(
  question: ClosedQuestion,
  userAnswer: unknown,
): boolean | null {
  if (question.type === "mcq" || question.type === "image_mcq") {
    // Secim indeksi: 0-3.
    if (typeof userAnswer !== "number") return false;
    return userAnswer === question.correct_answer;
  }
  if (question.type === "true_false") {
    if (typeof userAnswer !== "boolean") return false;
    return userAnswer === question.correct_answer;
  }
  return null;
}

/**
 * Tekrar qutusunu yenileyir: dogru (>=70) qutunu bir yuxari qaldirir,
 * sehv onu 1-e qaytarir. `recent_results` son 3 puani saxlayir.
 *
 * Isaretlenmis ("bu sual sehvdir") cavablar bura HEC gelmir — onlar
 * ne puana, ne tekrar qutusuna tesir etmir (Bolum 6.6).
 */
export async function updateProgress(
  supabase: SupabaseClient,
  opts: { userId: string; questionId: string; score: number },
): Promise<void> {
  const { userId, questionId, score } = opts;
  const correct = score >= PASS_SCORE;
  const now = new Date().toISOString();

  const { data: current } = await supabase
    .from("question_progress")
    .select("box, attempts, correct_count, recent_results")
    .eq("user_id", userId)
    .eq("question_id", questionId)
    .maybeSingle();

  const box = current
    ? correct
      ? Math.min((current.box as number) + 1, MAX_BOX)
      : 1
    : correct
      ? 2
      : 1;

  const recent = [...((current?.recent_results as number[] | null) ?? []), score].slice(
    -RECENT_KEEP,
  );

  const { error } = await supabase.from("question_progress").upsert(
    {
      user_id: userId,
      question_id: questionId,
      box,
      attempts: ((current?.attempts as number | null) ?? 0) + 1,
      correct_count: ((current?.correct_count as number | null) ?? 0) + (correct ? 1 : 0),
      recent_results: recent,
      last_answered_at: now,
      // Sehv cavabda tarixi yeniləyirik; dogru cavabda kohne tarix qalir.
      ...(correct ? {} : { last_wrong_at: now }),
    },
    { onConflict: "user_id,question_id" },
  );

  if (error) console.error("[progress] yazila bilmedi: %s", error.message);
}
