import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Imtahan ucun sual siyahisini qurur (Bolum 6.4).
 *
 * Siyahi imtahanin BASINDA sabitlenir ve `exams.question_ids`-e yazilir:
 * yarida cixib qayidanda eyni imtahan eyni sira ile davam edir.
 *
 * Faz 4-de yalniz "tek ders" rejimi var; "qarisiq" ve "sehvlerim" Faz 5-de
 * elave olunacaq, ona gore secim mentiqi bu modulda tek yerde saxlanilir.
 */

/** Bir imtahanda en cox sual (Bolum 6.4: tek ders ucun 50). */
export const MAX_LESSON_QUESTIONS = 50;

/**
 * Eyni movzudan art-arda 3-den cox sual gelmesin (Bolum 6.4).
 * Siyahi qarisdirildiqdan sonra bu qayda ile duzeldilir.
 */
const MAX_SAME_TOPIC_RUN = 3;

type Pick = { id: string; topicId: string | null };

/** Fisher-Yates. Kriptoqrafik ehtiyac yoxdur, sira sadece qarisiq olmalidir. */
function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Art-arda eyni movzudan cox sual qalmasin.
 * Hedi asan suali, movzusu ferqli olan ilk sonraki sualla yerini deyisir.
 * Deyismek mumkun deyilse (hamisi eyni movzudandir) oldugu kimi qalir.
 */
function breakTopicRuns(items: Pick[]): Pick[] {
  const out = [...items];
  for (let i = MAX_SAME_TOPIC_RUN; i < out.length; i++) {
    const window = out.slice(i - MAX_SAME_TOPIC_RUN, i + 1);
    const topic = window[0].topicId;
    const allSame = topic !== null && window.every((q) => q.topicId === topic);
    if (!allSame) continue;

    const swapAt = out.findIndex((q, k) => k > i && q.topicId !== topic);
    if (swapAt === -1) break;
    [out[i], out[swapAt]] = [out[swapAt], out[i]];
  }
  return out;
}

/**
 * "Tek ders" imtahani: o dersin butun aktiv suallari, novler qarisiq sira ile.
 *
 * Yalniz `status='ready'` dersler imtahana girir (Bolum 6.4): istifadeci
 * yuklemediyi — yeni izlemediyi — dersden sual gormemelidir.
 *
 * `open` novu Faz 4-de kenarda qalir: acig cavab ekrani ve toplu
 * qiymetlendirme Faz 5-de gelir.
 */
export async function buildLessonExam(
  supabase: SupabaseClient,
  opts: { lessonId: string; includeAiExtra: boolean },
): Promise<{ questionIds: string[]; error?: "notReady" | "noQuestions" }> {
  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, status")
    .eq("id", opts.lessonId)
    .maybeSingle();

  if (!lesson || lesson.status !== "ready") {
    return { questionIds: [], error: "notReady" };
  }

  let query = supabase
    .from("questions")
    .select("id, topic_id")
    .eq("lesson_id", opts.lessonId)
    .eq("is_active", true)
    .neq("type", "open");

  if (!opts.includeAiExtra) query = query.eq("source", "lesson");

  const { data: rows } = await query;
  if (!rows || rows.length === 0) return { questionIds: [], error: "noQuestions" };

  const picks: Pick[] = rows.map((r) => ({
    id: r.id as string,
    topicId: (r.topic_id as string | null) ?? null,
  }));

  const ordered = breakTopicRuns(shuffle(picks)).slice(0, MAX_LESSON_QUESTIONS);
  return { questionIds: ordered.map((p) => p.id) };
}
