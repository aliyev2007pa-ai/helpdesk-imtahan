"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

/**
 * Mətn (transkript) yarimciq qalanda butun dersi bastan islemeye ehtiyac
 * yoxdur. Bu duyme transkript ucunu index vermeden cagirir: server ilk
 * catismayan dilimi ozu tapir ve zenciri oradan davam etdirir.
 *
 * "Təhlili yenidən başlat" duymesinden ferqi: o, analyze-i yeniden isledir
 * ve hazir dilimleri silir. Bu ise yalniz catismayanlari cixarir.
 */
export function ResumeTranscriptButton({
  lessonId,
  done,
  total,
}: {
  lessonId: string;
  done: number;
  total: number;
}) {
  const router = useRouter();
  const [note, setNote] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    setNote(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/transcript`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!res.ok) throw new Error(data?.error ?? az.common.error);
      // Zencir serverde davam edir; sehife veziyyeti ozu yenileyir.
      router.refresh();
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-soft">
        {az.lessons.resumeTranscriptHint}{" "}
        <span className="whitespace-nowrap text-ink">
          ({done}/{total} {az.lessons.resumeProgress})
        </span>
      </p>
      <button
        type="button"
        onClick={run}
        disabled={running}
        className="h-11 w-full rounded-card bg-teal font-medium text-surface disabled:opacity-60"
      >
        {running ? az.common.loading : az.lessons.resumeTranscript}
      </button>
      {note ? (
        <p role="status" className="text-sm text-rust">
          {note}
        </p>
      ) : null}
    </div>
  );
}
