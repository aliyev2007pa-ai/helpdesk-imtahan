import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { buildLessonExam } from "@/lib/exam/build";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  mode: z.enum(["lesson", "mixed", "mistakes"]),
  lessonId: z.string().uuid().optional(),
  includeAiExtra: z.boolean().optional(),
});

/** Yeni imtahan yaradir ve sual siyahisini sabitleyir (Bolum 6.4). */
export async function POST(request: Request) {
  const user = await requireUser();
  if (!user.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: user.status });
  }

  const raw = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  // Faz 4-de yalniz "tek ders" var.
  if (parsed.data.mode !== "lesson" || !parsed.data.lessonId) {
    return NextResponse.json({ error: az.exam.modeNotReady }, { status: 400 });
  }

  const includeAiExtra = parsed.data.includeAiExtra ?? true;

  // Sual secimi service role ile edilir: `questions` cedvelini telebe
  // oxuya bilmir (orada dogru cavablar var), amma imtahan qurmaq ucun
  // siyahi lazimdir. Secimden yalniz ID-ler cixir.
  const admin = getAdminSupabase();
  const built = await buildLessonExam(admin, {
    lessonId: parsed.data.lessonId,
    includeAiExtra,
  });

  if (built.error === "notReady") {
    return NextResponse.json({ error: az.exam.lessonNotReady }, { status: 409 });
  }
  if (built.error === "noQuestions" || built.questionIds.length === 0) {
    return NextResponse.json({ error: az.exam.noQuestions }, { status: 409 });
  }

  // Imtahan setri istifadecinin OZ clienti ile yazilir: RLS `user_id =
  // auth.uid()` sertini yoxlayir, yeni basqasinin adina imtahan acmaq
  // mumkun deyil.
  const supabase = await getServerSupabase();
  const { data: exam, error } = await supabase
    .from("exams")
    .insert({
      user_id: user.userId,
      mode: "lesson",
      lesson_ids: [parsed.data.lessonId],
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
