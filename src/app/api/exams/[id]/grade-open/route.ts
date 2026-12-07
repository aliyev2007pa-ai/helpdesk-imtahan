import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { updateProgress, PASS_SCORE } from "@/lib/exam/grade";
import {
  gradeOpenAnswers,
  GRADE_BATCH,
  type OpenAnswerToGrade,
} from "@/lib/gemini/grade-open";
import { recordGeminiUsage, underDailyLimit } from "@/lib/gemini/quota";
import { GeminiError } from "@/lib/gemini/files";
import { az } from "@/lib/i18n/az";

/**
 * Qiymetlendirme yavas ola biler: olculdu (05.12.2026), tek cavab ucun
 * 95 saniye. Vercel-in en boyuk heddi 300 saniyedir.
 */
export const maxDuration = 300;

/**
 * Acig uclu cavablari TOPLU qiymetlendirir (Bolum 6.4).
 *
 * Netice sehifesi acilanda cagirilir. Gemini o an mesguldur ve ya gunluk
 * hed dolubsa, cavablar `pending` qalir ve sehife "Qiymetlendirme
 * gozleyir" deyir — imtahanin qalan neticesi gozletmir, istifadeci
 * sonra duymeye basib yeniden cehd ede biler.
 *
 * Puan YALNIZ burada, serverde yazilir. Brauzer puan gondere bilmir.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireSession();
  if (!user.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: user.status });
  }

  const { id } = await params;

  // Imtahan istifadecinin OZ clienti ile oxunur: RLS basqasinin
  // imtahanini qiymetlendirmeyi kesir.
  const supabase = await getServerSupabase();
  const { data: exam } = await supabase
    .from("exams")
    .select("id, question_ids")
    .eq("id", id)
    .maybeSingle();

  if (!exam) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  const { data: waiting } = await supabase
    .from("exam_answers")
    .select("question_id, user_answer")
    .eq("exam_id", id)
    .eq("grading_status", "pending");

  const rows = waiting ?? [];
  if (rows.length === 0) {
    return NextResponse.json({ graded: 0, pending: 0, done: true });
  }

  // Sual metni, numunevi cavab ve ana noqteler service role ile oxunur:
  // telebe `questions` cedvelini oxuya bilmir.
  const admin = getAdminSupabase();
  const { data: questions } = await admin
    .from("questions")
    .select("id, prompt, correct_answer, key_points")
    .in(
      "id",
      rows.map((r) => r.question_id as string),
    );

  const byId = new Map((questions ?? []).map((q) => [q.id as string, q]));

  const items: OpenAnswerToGrade[] = [];
  for (const r of rows) {
    const q = byId.get(r.question_id as string);
    if (!q) continue;
    const answer = r.user_answer;
    items.push({
      questionId: r.question_id as string,
      prompt: q.prompt as string,
      modelAnswer: String(q.correct_answer ?? ""),
      keyPoints: ((q.key_points as string[] | null) ?? []).map(String),
      userAnswer: typeof answer === "string" ? answer : String(answer ?? ""),
    });
  }

  if (items.length === 0) {
    return NextResponse.json({ graded: 0, pending: rows.length });
  }

  let graded = 0;
  let limited = false;

  for (let i = 0; i < items.length; i += GRADE_BATCH) {
    const batch = items.slice(i, i + GRADE_BATCH);

    // Hed her parcadan EVVEL yoxlanilir: bir imtahan butun gunun
    // payini yeyib qalan isi dayandirmasin.
    if (!(await underDailyLimit("grade"))) {
      limited = true;
      break;
    }

    let result;
    try {
      result = await gradeOpenAnswers(batch);
      await recordGeminiUsage("grade", null, true);
    } catch (err) {
      await recordGeminiUsage("grade", null, false);
      const daily = err instanceof GeminiError && err.dailyQuota;
      console.warn(
        "[grade-open] qiymetlendirme alinmadi (daily=%s): %s",
        daily,
        err instanceof Error ? err.message : err,
      );
      limited = true;
      break;
    }

    for (const g of result) {
      const { error } = await admin
        .from("exam_answers")
        .update({
          score: g.score,
          is_correct: g.score >= PASS_SCORE,
          grading_status: "graded",
          ai_feedback: g.feedback,
        })
        .eq("exam_id", id)
        .eq("question_id", g.questionId);

      if (error) {
        console.error("[grade-open] yazila bilmedi: %s", error.message);
        continue;
      }

      await updateProgress(admin, {
        userId: user.userId,
        questionId: g.questionId,
        score: g.score,
      });
      graded++;
    }
  }

  // Faizi yeniden hesablayiriq: acig cavablar artiq puan alib.
  if (graded > 0) {
    const { data: all } = await supabase
      .from("exam_answers")
      .select("score, grading_status")
      .eq("exam_id", id);

    const scored = (all ?? []).filter(
      (a) => a.grading_status === "graded" && typeof a.score === "number",
    );
    if (scored.length > 0) {
      const percent = Math.round(
        scored.reduce((sum, a) => sum + (a.score as number), 0) / scored.length,
      );
      await admin.from("exams").update({ score_percent: percent }).eq("id", id);
    }
  }

  return NextResponse.json({
    graded,
    pending: items.length - graded,
    limited,
  });
}
