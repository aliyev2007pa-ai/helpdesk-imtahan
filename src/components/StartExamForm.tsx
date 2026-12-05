"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MIXED_COUNTS, DEFAULT_MIXED_COUNT } from "@/lib/exam/options";
import { az } from "@/lib/i18n/az";

export type ReadyLesson = { id: string; lessonNumber: number; title: string | null };
export type ExamMode = "lesson" | "mixed" | "mistakes";

/**
 * Uc imtahan rejimini baslatan form (Bolum 6.4).
 *
 * Hec bir qayda burada deyil: brauzer yalniz "hansi rejim, hansi aralig,
 * nece sual" deyir. Sual secimi ve butun hedler serverdedir.
 */
export function StartExamForm({
  mode,
  lessons,
  mistakeCount,
}: {
  mode: ExamMode;
  lessons: ReadyLesson[];
  mistakeCount?: number;
}) {
  const router = useRouter();
  const numbers = lessons.map((l) => l.lessonNumber);

  const [lessonId, setLessonId] = useState(lessons[0]?.id ?? "");
  const [from, setFrom] = useState(numbers[0] ?? 1);
  const [to, setTo] = useState(numbers[numbers.length - 1] ?? 1);
  const [count, setCount] = useState<number>(DEFAULT_MIXED_COUNT);
  const [includeAi, setIncludeAi] = useState(true);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setNote(null);
    try {
      const body: Record<string, unknown> = { mode, includeAiExtra: includeAi };
      if (mode === "lesson") body.lessonId = lessonId;
      if (mode === "mixed") {
        body.count = count;
        body.lessonFrom = from;
        body.lessonTo = to;
      }

      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => null)) as
        | { examId?: string; error?: string }
        | null;
      if (!res.ok || !data?.examId) throw new Error(data?.error ?? az.common.error);
      router.push(`/imtahan/${data.examId}`);
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
      setPending(false);
    }
  }

  const selectClass =
    "h-11 w-full rounded-card border border-line bg-surface px-3 text-ink";

  return (
    <div className="space-y-3">
      {mode === "lesson" ? (
        <label className="block">
          <span className="mb-1 block text-sm text-ink-soft">{az.exam.modeLesson}</span>
          <select
            value={lessonId}
            onChange={(e) => setLessonId(e.target.value)}
            disabled={pending}
            className={selectClass}
          >
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.lessonNumber}. {l.title ?? ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {mode === "mixed" ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-sm text-ink-soft">{az.exam.mixedFrom}</span>
              <select
                value={from}
                onChange={(e) => setFrom(Number(e.target.value))}
                disabled={pending}
                className={selectClass}
              >
                {numbers.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-ink-soft">{az.exam.mixedTo}</span>
              <select
                value={to}
                onChange={(e) => setTo(Number(e.target.value))}
                disabled={pending}
                className={selectClass}
              >
                {numbers.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <span className="mb-1 block text-sm text-ink-soft">{az.exam.questionCount}</span>
            <div className="grid grid-cols-4 gap-2">
              {MIXED_COUNTS.map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setCount(n)}
                  disabled={pending}
                  className={`h-11 rounded-card border text-sm font-medium ${
                    count === n ? "border-teal bg-cream text-ink" : "border-line text-ink-soft"
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </>
      ) : null}

      {mode === "mistakes" ? (
        <p className="text-sm text-ink-soft">
          {az.exam.mistakesHint}
          {typeof mistakeCount === "number" ? ` (${mistakeCount})` : ""}
        </p>
      ) : null}

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={includeAi}
          onChange={(e) => setIncludeAi(e.target.checked)}
          disabled={pending}
          className="size-5 rounded border-line"
        />
        <span className="text-sm text-ink">{az.exam.includeAi}</span>
      </label>

      <button
        type="button"
        onClick={start}
        disabled={pending || (mode === "lesson" && !lessonId)}
        className="h-11 w-full rounded-card bg-teal font-medium text-surface disabled:opacity-60"
      >
        {pending ? az.common.loading : az.exam.start}
      </button>

      {note ? (
        <p role="status" className="text-sm text-rust">
          {note}
        </p>
      ) : null}
    </div>
  );
}
