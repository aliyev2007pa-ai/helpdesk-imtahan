import Link from "next/link";
import { notFound } from "next/navigation";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { Card, PageTitle } from "@/components/ui";
import { PASS_SCORE } from "@/lib/exam/grade";
import { GradeOpenTrigger } from "@/components/GradeOpenTrigger";
import { az } from "@/lib/i18n/az";

/** Bolum 6.5 reng olcusu. Reng tek basina mena dasimir: faiz hemise yazilir. */
function toneFor(percent: number): string {
  if (percent < 50) return "bg-rust";
  if (percent < 70) return "bg-orange";
  if (percent < 85) return "bg-mustard";
  return "bg-olive";
}

function mmss(total: number): string {
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default async function ResultPage(props: PageProps<"/imtahan/[id]/netice">) {
  const { id } = await props.params;
  const supabase = await getServerSupabase();

  // Oz imtahani olmalidir: RLS basqasinin neticesini gostermir.
  const { data: exam } = await supabase
    .from("exams")
    .select("id, mode, score_percent, started_at, finished_at, lesson_ids")
    .eq("id", id)
    .maybeSingle();

  if (!exam) notFound();

  const { data: answers } = await supabase
    .from("exam_answers")
    .select("question_id, user_answer, is_correct, score, grading_status, ai_feedback")
    .eq("exam_id", id);

  const rows = answers ?? [];
  const questionIds = rows.map((a) => a.question_id as string);

  // Sual metni service role ile oxunur; netice sehifesinde dogru cavabi
  // gostermek artiq tehlukesizdir — istifadeci onu imtahanda gormusdur.
  const admin = getAdminSupabase();
  const { data: questions } = questionIds.length
    ? await admin
        .from("questions")
        .select("id, prompt, options, correct_answer, key_points, explanation, evidence_seconds, type, topics(name)")
        .in("id", questionIds)
    : { data: [] };

  const byId = new Map((questions ?? []).map((q) => [q.id as string, q]));

  const graded = rows.filter(
    (a) => a.grading_status === "graded" && typeof a.score === "number",
  );
  const pending = rows.filter((a) => a.grading_status === "pending").length;
  const flagged = rows.filter((a) => a.grading_status === "skipped_flagged").length;

  const percent =
    typeof exam.score_percent === "number"
      ? Math.round(exam.score_percent as number)
      : graded.length > 0
        ? Math.round(graded.reduce((s, a) => s + (a.score as number), 0) / graded.length)
        : 0;

  // --- Movzulara gore ---------------------------------------------------
  const byTopic = new Map<string, { total: number; correct: number }>();
  for (const a of graded) {
    const q = byId.get(a.question_id as string);
    const topic = Array.isArray(q?.topics) ? q?.topics[0] : q?.topics;
    const name = (topic?.name as string | undefined) ?? "—";
    const cell = byTopic.get(name) ?? { total: 0, correct: 0 };
    cell.total++;
    if ((a.score as number) >= PASS_SCORE) cell.correct++;
    byTopic.set(name, cell);
  }

  const topics = [...byTopic.entries()]
    .map(([name, cell]) => ({
      name,
      percent: Math.round((cell.correct / cell.total) * 100),
      total: cell.total,
    }))
    .sort((a, b) => a.percent - b.percent);

  const wrong = graded.filter((a) => (a.score as number) < PASS_SCORE);

  // Acig uclu cavablar ayri kartda gosterilir: puan + AI geri bildirimi
  // + ana noqteler. Hele qiymetlendirilmeyenler de buradadir.
  const openRows = rows.filter((a) => byId.get(a.question_id as string)?.type === "open");
  // Acig uclu suallar yuxaridaki kartda gosterildiyi ucun burada tekrarlanmir.
  const closedWrong = wrong.filter(
    (a) => byId.get(a.question_id as string)?.type !== "open",
  );

  return (
    <div className="space-y-3">
      <PageTitle>{az.result.title}</PageTitle>

      <Card className="space-y-1">
        <p className="text-sm text-ink-soft">{az.result.overall}</p>
        <p className="font-serif text-4xl text-ink">{percent}%</p>
        <p className="text-sm text-ink-soft">
          {graded.length} {az.exam.progress} {graded.length - wrong.length}{" "}
          {az.result.strong}
          {flagged > 0 ? ` · ${flagged} ${az.exam.flagged.toLowerCase()}` : ""}
        </p>
        {pending > 0 ? (
          <div className="space-y-1 pt-1">
            <p className="text-sm text-orange">
              {az.result.gradingPending} ({pending})
            </p>
            <GradeOpenTrigger examId={id} />
          </div>
        ) : null}
      </Card>

      {topics.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">{az.result.byTopic}</h2>
          <ul className="space-y-2">
            {topics.map((t) => (
              <li key={t.name} className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="text-ink">{t.name}</span>
                  <span className="text-ink-soft">
                    {t.percent}% {az.result.strong}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-cream">
                  <div
                    className={`h-full ${toneFor(t.percent)}`}
                    style={{ width: `${t.percent}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {openRows.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">
            {az.result.openAnswers}
          </h2>
          <ul className="space-y-4">
            {openRows.map((a) => {
              const q = byId.get(a.question_id as string);
              if (!q) return null;
              const score = typeof a.score === "number" ? (a.score as number) : null;
              const keyPoints = (q.key_points as string[] | null) ?? [];

              return (
                <li
                  key={a.question_id as string}
                  className="border-b border-line pb-4 last:border-0 last:pb-0"
                >
                  <p className="text-sm font-medium text-ink">{q.prompt as string}</p>

                  <p className="mt-2 text-xs text-ink-soft">{az.result.yourAnswer}</p>
                  <p className="whitespace-pre-wrap text-sm text-ink">
                    {String(a.user_answer ?? "")}
                  </p>

                  {score === null ? (
                    <p className="mt-2 text-sm text-orange">{az.result.gradingPending}</p>
                  ) : (
                    <p
                      className={`mt-2 text-sm font-semibold ${
                        score >= PASS_SCORE ? "text-olive" : "text-rust"
                      }`}
                    >
                      {score} / 100
                    </p>
                  )}

                  {a.ai_feedback ? (
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                      {a.ai_feedback as string}
                    </p>
                  ) : null}

                  {keyPoints.length > 0 ? (
                    <ul className="mt-2 list-disc space-y-0.5 pl-5">
                      {keyPoints.map((k) => (
                        <li key={k} className="text-xs text-ink-soft">
                          {k}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card className="space-y-3">
        <h2 className="font-serif text-lg font-semibold text-ink">{az.result.mistakes}</h2>
        {closedWrong.length === 0 ? (
          <p className="text-sm text-ink-soft">{az.exam.allCorrect}</p>
        ) : (
          <ul className="space-y-4">
            {closedWrong.map((a) => {
              const q = byId.get(a.question_id as string);
              if (!q) return null;
              const options = (q.options as string[] | null) ?? null;
              const correct = q.correct_answer;
              const correctText =
                options && typeof correct === "number"
                  ? `${String.fromCharCode(65 + correct)}) ${options[correct]}`
                  : typeof correct === "boolean"
                    ? correct
                      ? az.exam.trueLabel
                      : az.exam.falseLabel
                    : String(correct ?? "");

              return (
                <li
                  key={a.question_id as string}
                  className="border-b border-line pb-4 last:border-0 last:pb-0"
                >
                  <p className="text-sm font-medium text-ink">{q.prompt as string}</p>
                  <p className="mt-1 text-sm text-olive">
                    {az.exam.correctAnswer}: {correctText}
                  </p>
                  {q.explanation ? (
                    <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                      {q.explanation as string}
                    </p>
                  ) : null}
                  {typeof q.evidence_seconds === "number" ? (
                    <p className="mt-1 text-xs text-ink-soft">
                      {az.exam.source} {mmss(q.evidence_seconds as number)}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Link
        href="/imtahan"
        prefetch
        className="flex h-11 items-center justify-center rounded-card bg-teal font-medium text-surface"
      >
        {az.exam.title}
      </Link>
    </div>
  );
}
