import { NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import {
  buildLessonExam,
  buildMixedExam,
  buildMistakesExam,
  type BuildResult,
} from "@/lib/exam/build";
import { DEFAULT_MIXED_COUNT, MIXED_COUNTS } from "@/lib/exam/options";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  mode: z.enum(["lesson", "mixed", "mistakes"]),
  lessonId: z.string().uuid().optional(),
  includeAiExtra: z.boolean().optional(),
  /** Qarisiq rejim: ders nomresi araligi (bos ise butun hazir dersler). */
  lessonFrom: z.number().int().min(1).max(9999).optional(),
  lessonTo: z.number().int().min(1).max(9999).optional(),
  count: z.number().int().optional(),
});

/** Yeni imtahan yaradir ve sual siyahisini sabitleyir (Bolum 6.4). */
export async function POST(request: Request) {
  const user = await requireSession();
  if (!user.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: user.status });
  }

  const raw = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  const { mode, lessonId, lessonFrom, lessonTo } = parsed.data;
  const includeAiExtra = parsed.data.includeAiExtra ?? true;

  if (mode === "lesson" && !lessonId) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }
  if (lessonFrom && lessonTo && lessonFrom > lessonTo) {
    return NextResponse.json({ error: az.exam.badRange }, { status: 400 });
  }

  // Sual sayi yalniz icazeli deyerlerden ola biler: brauzerden gelen
  // "1000 sual" istegi ile baza doldurulmasin.
  const count = (MIXED_COUNTS as readonly number[]).includes(parsed.data.count ?? -1)
    ? (parsed.data.count as number)
    : DEFAULT_MIXED_COUNT;

  // Sual secimi service role ile edilir: `questions` cedvelini telebe
  // oxuya bilmir (orada dogru cavablar var), amma imtahan qurmaq ucun
  // siyahi lazimdir. Secimden yalniz ID-ler cixir.
  const admin = getAdminSupabase();

  let built: BuildResult;
  if (mode === "lesson") {
    built = await buildLessonExam(admin, {
      lessonId: lessonId as string,
      includeAiExtra,
    });
  } else if (mode === "mixed") {
    built = await buildMixedExam(admin, {
      userId: user.userId,
      includeAiExtra,
      count,
      lessonFrom,
      lessonTo,
    });
  } else {
    built = await buildMistakesExam(admin, {
      userId: user.userId,
      includeAiExtra,
    });
  }

  if (built.error === "notReady") {
    return NextResponse.json(
      { error: mode === "lesson" ? az.exam.lessonNotReady : az.exam.noReadyLesson },
      { status: 409 },
    );
  }
  if (built.error === "noQuestions" || built.questionIds.length === 0) {
    return NextResponse.json(
      { error: mode === "mistakes" ? az.exam.noMistakes : az.exam.noQuestions },
      { status: 409 },
    );
  }

  // Imtahan setri SERVICE ROLE ile yazilir. `user_id` serverde
  // `requireSession()`-den gelir — brauzerden gelen hec bir iddiadan deyil.
  //
  // Niye istifadecinin oz clienti deyil: `authenticated` rolunun imtahan
  // cedvellerine yazma icazesi tamamile geri alinib (migrasiya
  // 20261205210000). Yoxsa telebe duz PostgREST-e muraciet edib oz
  // puanini 100 yaza bilirdi — olculdu ve duzeldildi.
  const { data: exam, error } = await admin
    .from("exams")
    .insert({
      user_id: user.userId,
      mode,
      lesson_ids: built.lessonIds,
      include_ai_extra: includeAiExtra,
      question_ids: built.questionIds,
    })
    .select("id")
    .single();

  if (error || !exam) {
    console.error("[exams] yaradila bilmedi: %s", error?.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  return NextResponse.json({ examId: exam.id, questionCount: built.questionIds.length });
}
