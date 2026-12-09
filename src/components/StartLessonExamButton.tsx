"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { az } from "@/lib/i18n/az";

/**
 * Imtahan kisayolu duymesi (Bolum 6.5, addim 4).
 *
 * Iki yerde islenir:
 *  - `mode="lesson"` + `lessonId`: "Bu dersden imtahan". Zeif kavramin
 *    yaninda ve ders sehifesinde gorunur. Kavram uzre ayri imtahan rejimi
 *    yoxdur (plan Bolum 6.4-de uc rejim var), ona gore o kavramin
 *    DERSINDEN imtahan acilir — kavramin suallari onsuz da o dersin
 *    icindedir.
 *  - `mode="mistakes"`: "Sehvleri tekrarla". Netice sehifesinin sonunda.
 */
export function StartLessonExamButton({
  lessonId,
  label,
  mode = "lesson",
  big = false,
}: {
  lessonId?: string;
  label?: string;
  mode?: "lesson" | "mistakes";
  big?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setNote(null);
    try {
      const res = await fetch("/api/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "mistakes"
            ? { mode: "mistakes" }
            : { mode: "lesson", lessonId, includeAiExtra: true },
        ),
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
    <>
      <button
        type="button"
        onClick={() => void start()}
        disabled={pending}
        className={
          big
            ? // Dolu reng: cerciveli variant krem fonda passiv bir kart kimi
              // gorunurdu, istifadeci onu duyme saymirdi (09.12.2026).
              "flex h-12 w-full items-center justify-center rounded-card bg-teal font-semibold text-surface disabled:opacity-60"
            : "shrink-0 rounded-full border border-line px-3 py-1 text-xs font-medium text-teal disabled:opacity-60"
        }
      >
        {pending ? az.common.loading : (label ?? az.analytics.examShortcut)}
      </button>
      {note ? (
        <p role="status" className="text-xs text-rust">
          {note}
        </p>
      ) : null}
    </>
  );
}
