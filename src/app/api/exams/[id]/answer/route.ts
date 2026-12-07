import { NextResponse, after } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { checkClosedAnswer, updateProgress, PASS_SCORE } from "@/lib/exam/grade";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  questionId: z.string().uuid(),
  // mcq/image_mcq -> sik indeksi, true_false -> boolean, open -> metn (Faz 5).
  answer: z.union([z.number().int().min(0).max(3), z.boolean(), z.string().max(4000)]),
});

/**
 * Cavabi SERVERDE yoxlayir (Bolum 6.4).
 *
 * Dogru cavab sual ekranina hec vaxt gonderilmir; brauzer yalniz secimi
 * gonderir, dogru cavab ve izah bu cavabla birlikde geri gelir. Cagiri
 * qesden kicik saxlanilir ki, suallar arasinda gozleme olmasin.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  // Govde ve kimlik yoxlamasi eyni vaxtda: kimlik yoxlamasi artiq
  // yerli oldugu ucun ag cagirisi etmir.
  const [user, raw, { id }] = await Promise.all([
    requireSession(),
    request.json().catch(() => ({})),
    params,
  ]);
  if (!user.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: user.status });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  // Imtahan istifadecinin oz clienti ile oxunur: RLS basqasinin
  // imtahanina cavab gondermeyi onsuz da kesir. Sual metni ise service
  // role ile oxunur (telebe `questions` cedvelini oxuya bilmir).
  //
  // Iki sorgu PARALEL gedir: evveller bir-birini gozleyirdi ve her cavab
  // vermek bir sorgu qeder artiq cekirdi. Suala sahiblik yoxlamasi
  // asagida, melumat ISLENMEDEN once edilir — demeli paralel oxumaq
  // hec ne acmir.
  const supabase = await getServerSupabase();
  const admin = getAdminSupabase();
  const [{ data: exam }, { data: question }] = await Promise.all([
    supabase
      .from("exams")
      .select("id, question_ids, finished_at")
      .eq("id", id)
      .maybeSingle(),
    admin
      .from("questions")
      .select("id, type, correct_answer, explanation, evidence_seconds, source")
      .eq("id", parsed.data.questionId)
      .maybeSingle(),
  ]);

  if (!exam) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  // Sual bu imtahana aid olmalidir: siyahida olmayan suala cavab
  // gondererek tekrar qutusunu "doldurmaq" mumkun olmamalidir.
  const ids = (exam.question_ids as string[]) ?? [];
  if (!ids.includes(parsed.data.questionId)) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  if (!question) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  const verdict = checkClosedAnswer(
    {
      id: question.id as string,
      type: question.type as "mcq" | "image_mcq" | "true_false" | "open",
      correct_answer: question.correct_answer,
    },
    parsed.data.answer,
  );

  // Acig uclu cavab derhal puan almir: imtahan sonunda TOPLU
  // qiymetlendirilir (`/api/exams/[id]/grade-open`).
  if (verdict === null) {
    const { error } = await admin.from("exam_answers").upsert(
      {
        exam_id: id,
        question_id: parsed.data.questionId,
        user_answer: parsed.data.answer,
        grading_status: "pending",
      },
      { onConflict: "exam_id,question_id" },
    );
    if (error) {
      console.error("[answer] yazila bilmedi: %s", error.message);
      return NextResponse.json({ error: az.common.error }, { status: 500 });
    }
    return NextResponse.json({ pending: true });
  }

  const score = verdict ? 100 : 0;

  // Butun yazilar service role ile: `authenticated` rolunun bu
  // cedvellere yazma icazesi yoxdur (migrasiya 20261205210000).
  // Sahiblik yuxarida istifadecinin oz clienti ile yoxlanildi.
  const { error: writeError } = await admin.from("exam_answers").upsert(
    {
      exam_id: id,
      question_id: parsed.data.questionId,
      user_answer: parsed.data.answer,
      is_correct: verdict,
      score,
      grading_status: "graded",
    },
    { onConflict: "exam_id,question_id" },
  );

  if (writeError) {
    console.error("[answer] yazila bilmedi: %s", writeError.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  // Leitner qutusu (tekrar cedveli) CAVAB GONDERILDIKDEN SONRA yenilenir.
  // Ekranda gorunen hec ne ondan asili deyil, ona gore istifadeci onu
  // gozlemir. `after` Next-e deyir ki, bu isi cavabdan sonra bitir.
  after(async () => {
    await updateProgress(admin, {
      userId: user.userId,
      questionId: parsed.data.questionId,
      score,
    });
  });

  return NextResponse.json({
    isCorrect: verdict,
    score,
    passScore: PASS_SCORE,
    correctAnswer: question.correct_answer,
    explanation: question.explanation,
    evidenceSeconds: question.evidence_seconds,
    source: question.source,
  });
}
