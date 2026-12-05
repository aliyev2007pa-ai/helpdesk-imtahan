"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

/**
 * Acig uclu cavablarin toplu qiymetlendirilmesini baslatan kicik komponent
 * (Bolum 6.4).
 *
 * Nece isleyir: netice sehifesi acilanda BIR DEFE serverdeki
 * `/api/exams/[id]/grade-open` ucuna muraciet edir. Cagiri brauzerden
 * gelir ki, Vercel-in funksiya vaxt heddine ilismesin — sehife acig
 * qaldigi muddetce gozleyir.
 *
 * Gemini mesguldur ve ya gunluk hed dolubsa, cavablar `pending` qalir
 * ve istifadeci duymeye basib sonra yeniden cehd edir. Imtahanin qalan
 * neticesi bu gozlemeye gore gecikmir — o, yuxarida onsuz da gorunur.
 */
export function GradeOpenTrigger({ examId }: { examId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"working" | "waiting">("working");
  const started = useRef(false);

  async function run() {
    try {
      const res = await fetch(`/api/exams/${examId}/grade-open`, { method: "POST" });
      const data = (await res.json().catch(() => null)) as
        | { graded?: number; pending?: number; limited?: boolean }
        | null;

      if (res.ok && (data?.graded ?? 0) > 0) {
        router.refresh();
        return;
      }
      setStatus("waiting");
    } catch {
      setStatus("waiting");
    }
  }

  useEffect(() => {
    // Sehife yeniden render olanda ikinci defe cagirmasin: her cagiri
    // gunluk Gemini payindan yeyir.
    if (started.current) return;
    started.current = true;
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (status === "working") {
    return <p className="text-sm text-orange">{az.result.gradingNow}</p>;
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-soft">{az.result.gradingLimited}</p>
      <button
        type="button"
        onClick={() => {
          setStatus("working");
          void run();
        }}
        className="h-11 w-full rounded-card border border-line font-medium text-ink"
      >
        {az.result.gradingRetry}
      </button>
    </div>
  );
}
