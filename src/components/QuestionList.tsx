import { az } from "@/lib/i18n/az";

export type AdminQuestion = {
  id: string;
  type: keyof typeof az.lessons.questionTypes;
  source: "lesson" | "ai_extra";
  difficulty: 1 | 2 | 3;
  prompt: string;
  options: string[] | null;
  correctAnswer: unknown;
  explanation: string;
  evidenceSeconds: number | null;
  isActive: boolean;
  topicName: string | null;
};

function mmss(total: number): string {
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function Badge({ children, tone }: { children: React.ReactNode; tone: "cream" | "mustard" | "rust" }) {
  const cls =
    tone === "mustard"
      ? "bg-mustard text-ink"
      : tone === "rust"
        ? "bg-rust text-surface"
        : "bg-cream text-ink-soft";
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${cls}`}>{children}</span>
  );
}

/**
 * Admin ucun sual siyahisi: nov, menbe rozeti, cetinlik, aktiv/passiv.
 * Dogru cavab da gorunur — bu siyahi YALNIZ adminə gosterilir, imtahan
 * ekraninda dogru cavab sebekeye hec vaxt dusmur (Faz 4, Bolum 6.6).
 */
export function QuestionList({ questions }: { questions: AdminQuestion[] }) {
  if (questions.length === 0) {
    return <p className="text-sm text-ink-soft">{az.lessons.noQuestions}</p>;
  }

  return (
    <ul className="space-y-4">
      {questions.map((q) => {
        const correctIndex = typeof q.correctAnswer === "number" ? q.correctAnswer : null;
        return (
          <li key={q.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="cream">{az.lessons.questionTypes[q.type]}</Badge>
              {q.source === "ai_extra" ? <Badge tone="mustard">{az.lessons.fromAi}</Badge> : null}
              <Badge tone="cream">{az.lessons.difficulty[q.difficulty]}</Badge>
              {q.topicName ? <Badge tone="cream">{q.topicName}</Badge> : null}
              {q.evidenceSeconds !== null ? (
                <Badge tone="cream">{mmss(q.evidenceSeconds)}</Badge>
              ) : null}
              {!q.isActive ? <Badge tone="rust">{az.lessons.inactive}</Badge> : null}
            </div>

            <p className="mt-2 text-sm font-medium text-ink">{q.prompt}</p>

            {q.options ? (
              <ol className="mt-1 space-y-0.5 text-sm">
                {q.options.map((o, i) => (
                  <li
                    key={i}
                    className={i === correctIndex ? "font-medium text-teal" : "text-ink-soft"}
                  >
                    {String.fromCharCode(65 + i)}) {o}
                  </li>
                ))}
              </ol>
            ) : null}

            {q.type === "true_false" ? (
              <p className="mt-1 text-sm font-medium text-teal">
                {q.correctAnswer === true
                  ? az.lessons.questionTypes.true_false.split(" / ")[0]
                  : az.lessons.questionTypes.true_false.split(" / ")[1]}
              </p>
            ) : null}

            {q.type === "open" && typeof q.correctAnswer === "string" ? (
              <p className="mt-1 text-sm text-teal">{q.correctAnswer}</p>
            ) : null}

            <p className="mt-1 text-xs leading-relaxed text-ink-soft">{q.explanation}</p>
          </li>
        );
      })}
    </ul>
  );
}
