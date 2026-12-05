"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

export type ReadyLesson = { id: string; lessonNumber: number; title: string | null };

/** "Tek ders" imtahanini baslatan kicik form. */
export function StartExamForm({ lessons }: { lessons: ReadyLesson[] }) {
  const router = useRouter();
  const [lessonId, setLessonId] = useState(lessons[0]?.id ?? "");
  const [includeAi, setIncludeAi] = useState(true);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setNote(null);
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "lesson", lessonId, includeAiExtra: includeAi }),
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

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="mb-1 block text-sm text-ink-soft">{az.exam.lessonRange}</span>
        <select
          value={lessonId}
          onChange={(e) => setLessonId(e.target.value)}
          disabled={pending}
          className="h-11 w-full rounded-card border border-line bg-surface px-3 text-ink"
        >
          {lessons.map((l) => (
            <option key={l.id} value={l.id}>
              {l.lessonNumber}. {l.title ?? ""}
            </option>
          ))}
        </select>
      </label>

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
        disabled={pending || !lessonId}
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
