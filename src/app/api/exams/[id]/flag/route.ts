import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  questionId: z.string().uuid(),
  /** 5 saniyelik "Geri al" bildirimi ucun (Bolum 6.6). */
  undo: z.boolean().optional(),
});

/**
 * "Bu sual sehvdir" (Bolum 6.6).
 *
 * Telebe basanda: yalniz OZ imtahanindan dusur (`skipped_flagged`), puana
 * girmir, tekrar qutusu yenilenmir. Sual basqalari ucun aciq qalir.
 *
 * Admin basanda: elave olarak sual HAMI ucun kapanir (`is_active = false`).
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await requireUser();
  if (!user.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: user.status });
  }

  const { id } = await params;
  const raw = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  const supabase = await getServerSupabase();
  const { data: exam } = await supabase
    .from("exams")
    .select("id, question_ids")
    .eq("id", id)
    .maybeSingle();

  if (!exam) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  const ids = (exam.question_ids as string[]) ?? [];
  if (!ids.includes(parsed.data.questionId)) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  const admin = getAdminSupabase();

  if (parsed.data.undo) {
    // Cavab setrini siliriq: sual yeniden cavablandirila biler.
    await admin
      .from("exam_answers")
      .delete()
      .eq("exam_id", id)
      .eq("question_id", parsed.data.questionId);

    if (user.isAdmin) {
      await admin
        .from("questions")
        .update({ is_active: true, flagged_by: null, flagged_at: null })
        .eq("id", parsed.data.questionId);
    }
    return NextResponse.json({ undone: true });
  }

  // Service role ile yazilir: `authenticated` rolunun icazesi yoxdur
  // (migrasiya 20261205210000). Sahiblik yuxarida yoxlanildi.
  const { error } = await admin.from("exam_answers").upsert(
    {
      exam_id: id,
      question_id: parsed.data.questionId,
      user_answer: null,
      is_correct: null,
      score: null,
      grading_status: "skipped_flagged",
    },
    { onConflict: "exam_id,question_id" },
  );

  if (error) {
    console.error("[flag] yazila bilmedi: %s", error.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  // Isaretleme hemise qeyd olunur ki, admin ders sehifesinde gorsun.
  // `is_active` yalniz admin basanda deyisir.
  await admin
    .from("questions")
    .update({
      flagged_by: user.userId,
      flagged_at: new Date().toISOString(),
      ...(user.isAdmin ? { is_active: false } : {}),
    })
    .eq("id", parsed.data.questionId);

  return NextResponse.json({ flagged: true, closedForEveryone: user.isAdmin });
}
