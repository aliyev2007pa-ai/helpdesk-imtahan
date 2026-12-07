"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

/**
 * Sual bankasini QALDIGI YERDEN qurur (Bolum 6.2, addim 5).
 *
 * Niye lazimdir (07.12.2026, istifadeci telefonda tapdi): ders 29-da
 * metn (17 min herf), 7 anlayis ve 10 sekil hazir idi, amma sual
 * addimi Gemini 503-u ucbatindan dusmusdu. O anda yeganə duyme
 * "Tehlili yeniden baslat" idi — o ise BUTUN tehlili (metn dahil)
 * yeniden edir, pulsuz paydan bos yere xerclenir. Sual ucu onsuz da
 * hansi anlayislarin suali var deye baxib qaldigi yerden davam edir,
 * ona gore ona ayri duyme lazim idi.
 *
 * Qaydalar serverdedir: bu duyme yalniz "basla" deyir.
 */
export function ResumeQuestionsButton({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setNote(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/questions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => null)) as
        | { waiting?: boolean; done?: boolean; error?: string }
        | null;

      // 409: zencir onsuz da isleyir — bu xeta deyil, yaxsi xeberdir.
      if (res.status === 409) {
        setNote(az.lessons.questionsRunning);
        router.refresh();
        return;
      }
      if (!res.ok) throw new Error(data?.error ?? az.common.error);
      if (data?.waiting) throw new Error(az.common.error);

      setNote(az.lessons.questionsRunning);
      router.refresh();
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void start()}
        disabled={pending}
        className="flex h-11 w-full items-center justify-center rounded-card bg-teal font-medium text-surface disabled:opacity-60"
      >
        {pending ? az.common.loading : az.lessons.buildQuestions}
      </button>
      {note ? (
        <p role="status" className="text-sm text-ink-soft">
          {note}
        </p>
      ) : null}
    </>
  );
}
