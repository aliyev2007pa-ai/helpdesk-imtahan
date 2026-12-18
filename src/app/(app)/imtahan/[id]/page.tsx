import { notFound, redirect } from "next/navigation";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { ExamRunner, type RunnerQuestion } from "@/components/ExamRunner";
import { PageTitle } from "@/components/ui";
import { az } from "@/lib/i18n/az";

/**
 * Imtahan ekrani (Bolum 6.4 / 6.8).
 *
 * Butun suallar ve imzalanmis sekil unvanlari TEK istekde gelir ki, suallar
 * arasinda sebeke gozlemesi olmasin.
 *
 * TEHLUKESIZLIK: cavablandirilmamis sualin dogru cavabi, izahi ve videodaki
 * ani brauzere GONDERILMIR. Onlar yalniz cavab verildikden sonra
 * `/api/exams/[id]/answer` cavabinda gelir. Cavablandirilmis suallarda ise
 * onsuz da istifadeciye gosterilmisdir, ona gore burada ola biler
 * (yarida cixib qayidanda eyni netice gorunmelidir).
 */
export default async function ExamPage(props: PageProps<"/imtahan/[id]">) {
  const { id } = await props.params;
  const supabase = await getServerSupabase();

  // Imtahan istifadecinin OZ clienti ile oxunur: RLS basqasinin
  // imtahanini gostermir.
  const { data: exam } = await supabase
    .from("exams")
    .select("id, question_ids, finished_at")
    .eq("id", id)
    .maybeSingle();

  if (!exam) notFound();
  if (exam.finished_at) redirect(`/imtahan/${id}/netice`);

  const questionIds = (exam.question_ids as string[]) ?? [];

  // `questions` cedvelini telebe oxuya bilmir (orada dogru cavablar var),
  // ona gore service role ile oxuyur ve asagida temizleyirik.
  const admin = getAdminSupabase();

  const [{ data: rows }, { data: answers }] = await Promise.all([
    admin
      .from("questions")
      .select(
        "id, type, source, difficulty, prompt, options, correct_answer, explanation, evidence_seconds, frame_id, topics(name)",
      )
      .in("id", questionIds),
    supabase
      .from("exam_answers")
      .select("question_id, user_answer, is_correct, score, grading_status")
      .eq("exam_id", id),
  ]);

  const answerByQuestion = new Map(
    (answers ?? []).map((a) => [a.question_id as string, a]),
  );

  // Sekiller: yalniz bu imtahanda islenen kadrlar ucun imzali unvan.
  const frameIds = [
    ...new Set((rows ?? []).map((r) => r.frame_id as string | null).filter(Boolean)),
  ] as string[];

  const urlByFrame = new Map<string, string>();
  if (frameIds.length > 0) {
    const { data: frames } = await admin
      .from("frames")
      .select("id, storage_path")
      .in("id", frameIds)
      .not("storage_path", "is", null);

    const paths = (frames ?? []).map((f) => f.storage_path as string);
    if (paths.length > 0) {
      // 2 saat IDI ve AZ IDI. Imtahan yarimciq saxlanib sonra davam
      // etdirile biler (`resume`) — hemin halda sehife yeniden
      // qurulur, lakin ACIQ QALMIS sehifede unvanlar olurdu ve
      // sekiller sessizce gelmirdi (18.12.2026). 24 saat verilir:
      // bu kadrler dersin ekran goruntuleridir, qapali vedredir,
      // unvani yalniz imtahanin sahibi alir.
      const { data: signed } = await admin.storage
        .from("frames")
        .createSignedUrls(paths, 24 * 60 * 60);
      const byPath = new Map((signed ?? []).map((u) => [u.path ?? "", u.signedUrl as string]));
      for (const f of frames ?? []) {
        const url = byPath.get(f.storage_path as string);
        if (url) urlByFrame.set(f.id as string, url);
      }
    }
  }

  const byId = new Map((rows ?? []).map((r) => [r.id as string, r]));

  // Sira `question_ids`-deki siradir: imtahan basinda sabitlenib.
  const questions: RunnerQuestion[] = questionIds
    .map((qid) => byId.get(qid))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => {
      const topic = Array.isArray(r.topics) ? r.topics[0] : r.topics;
      const given = answerByQuestion.get(r.id as string);
      const frameId = r.frame_id as string | null;

      return {
        id: r.id as string,
        type: r.type as RunnerQuestion["type"],
        source: r.source as RunnerQuestion["source"],
        difficulty: r.difficulty as 1 | 2 | 3,
        prompt: r.prompt as string,
        options: (r.options as string[] | null) ?? null,
        imageUrl: frameId ? (urlByFrame.get(frameId) ?? null) : null,
        topicName: (topic?.name as string | undefined) ?? null,
        // Cavablandirilmayan sualda bu sahe YOXDUR — dogru cavab
        // brauzere dusmur.
        answered: given
          ? {
              status: given.grading_status as string,
              isCorrect: (given.is_correct as boolean | null) ?? null,
              score: (given.score as number | null) ?? null,
              userAnswer: given.user_answer,
              correctAnswer: r.correct_answer,
              explanation: r.explanation as string,
              evidenceSeconds: (r.evidence_seconds as number | null) ?? null,
            }
          : null,
      };
    });

  if (questions.length === 0) notFound();

  return (
    <div className="space-y-3">
      <PageTitle>{az.exam.title}</PageTitle>
      <ExamRunner examId={id} questions={questions} />
    </div>
  );
}
