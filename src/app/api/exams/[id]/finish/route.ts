import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { az } from "@/lib/i18n/az";

/**
 * Imtahani bitirir ve faizi yazir (Bolum 6.4).
 *
 * Faiz = puanlarin ortalamasi. Isaretlenmis ("bu sual sehvdir") cavablar
 * ve hele qiymetlendirilmemis acig uclu cavablar ortalamaya girmir.
 *
 * Idempotentdir: iki defe cagirilsa ikinci defe eyni neticeni qaytarir.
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
  const supabase = await getServerSupabase();

  const { data: exam } = await supabase
    .from("exams")
    .select("id, question_ids, finished_at, score_percent")
    .eq("id", id)
    .maybeSingle();

  if (!exam) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  const { data: answers } = await supabase
    .from("exam_answers")
    .select("score, grading_status")
    .eq("exam_id", id);

  const scored = (answers ?? []).filter(
    (a) => a.grading_status === "graded" && typeof a.score === "number",
  );
  const pending = (answers ?? []).filter((a) => a.grading_status === "pending").length;

  const percent =
    scored.length > 0
      ? Math.round(
          scored.reduce((sum, a) => sum + (a.score as number), 0) / scored.length,
        )
      : 0;

  // Faiz service role ile yazilir: telebe oz faizini ozu yaza
  // bilmemelidir (migrasiya 20261205210000).
  const { error } = await getAdminSupabase()
    .from("exams")
    .update({
      finished_at: exam.finished_at ?? new Date().toISOString(),
      score_percent: percent,
    })
    .eq("id", id);

  if (error) {
    console.error("[finish] yazila bilmedi: %s", error.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  return NextResponse.json({ scorePercent: percent, pending });
}
