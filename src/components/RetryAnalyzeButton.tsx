"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { runAnalysis } from "@/lib/pipeline/run-analysis";
import { az } from "@/lib/i18n/az";

/**
 * Video Google-da 48 saat qalir. Tehlil yarimciq qalanda butun videonu
 * yeniden yuklemeye ehtiyac yoxdur — bu duyme eyni fayl uzerinde
 * tehlili ve transkripti yeniden isledir.
 */
export function RetryAnalyzeButton({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    try {
      await runAnalysis({ lessonId, onNote: setNote });
      setNote(null);
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={run}
        disabled={running}
        className="h-11 w-full rounded-card bg-teal font-medium text-surface disabled:opacity-60"
      >
        {running ? az.common.loading : az.lessons.retryAnalyze}
      </button>
      {note ? (
        <p role="status" className="text-sm text-ink-soft">
          {note}
        </p>
      ) : null}
    </div>
  );
}
