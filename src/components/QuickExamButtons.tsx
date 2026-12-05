"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

/**
 * Esas sehifedeki suretli duymeler (plan Faz 5 addim 5).
 *
 * Duymeye basanda imtahan BIR cagiri ile qurulur ve derhal acilir —
 * istifadeci rejim secmek ucun ara sehifeden kecmir.
 */
export function QuickExamButtons({ mistakeCount }: { mistakeCount: number }) {
  const router = useRouter();
  const [pending, setPending] = useState<"mixed" | "mistakes" | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function start(mode: "mixed" | "mistakes") {
    setPending(mode);
    setNote(null);
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, includeAiExtra: true }),
      });
      const data = (await res.json().catch(() => null)) as
        | { examId?: string; error?: string }
        | null;
      if (!res.ok || !data?.examId) throw new Error(data?.error ?? az.common.error);
      router.push(`/imtahan/${data.examId}`);
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
      setPending(null);
    }
  }

  return (
    <div className="grid gap-2">
      <button
        type="button"
        onClick={() => void start("mixed")}
        disabled={pending !== null}
        className="flex h-12 items-center justify-center rounded-card border border-line bg-surface font-semibold text-ink disabled:opacity-60"
      >
        {pending === "mixed" ? az.common.loading : az.home.quickMixedExam}
      </button>

      <button
        type="button"
        onClick={() => void start("mistakes")}
        disabled={pending !== null || mistakeCount === 0}
        className="flex h-12 items-center justify-center rounded-card border border-line bg-surface font-semibold text-ink disabled:opacity-60"
      >
        {pending === "mistakes"
          ? az.common.loading
          : `${az.home.quickMistakes} (${mistakeCount})`}
      </button>

      {note ? (
        <p role="status" className="text-sm text-rust">
          {note}
        </p>
      ) : null}
    </div>
  );
}
