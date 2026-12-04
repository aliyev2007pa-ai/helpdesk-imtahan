"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

const ATTEMPTS = 10;
const WAIT_MS = 30_000;

/**
 * Video Google-da 48 saat qalir. Gemini mesgul oldugu ucun tehlil
 * alinmayanda butun videonu yeniden yuklemeye ehtiyac yoxdur —
 * bu duyme eyni fayl uzerinde tehlili yeniden isledir.
 */
export function RetryAnalyzeButton({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    setNote(az.lessons.status.analyzing);

    for (let attempt = 1; ; attempt++) {
      const res = await fetch(`/api/lessons/${lessonId}/analyze`, { method: "POST" });

      if (res.ok) {
        setNote(null);
        setRunning(false);
        router.refresh();
        return;
      }

      const data = (await res.json().catch(() => null)) as
        | { error?: string; retryable?: boolean }
        | null;

      if (!data?.retryable || attempt >= ATTEMPTS) {
        setNote(data?.error ?? az.common.error);
        setRunning(false);
        router.refresh();
        return;
      }

      setNote(`${az.pipeline.retrying} (${attempt}/${ATTEMPTS})`);
      await new Promise((r) => setTimeout(r, WAIT_MS));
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
      {note ? <p className="text-sm text-ink-soft">{note}</p> : null}
    </div>
  );
}
