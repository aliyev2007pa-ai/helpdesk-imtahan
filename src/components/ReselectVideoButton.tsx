"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { captureFrames } from "@/lib/pipeline/capture-frames";
import { az } from "@/lib/i18n/az";

/**
 * Kadrlar yarimciq qalanda: "eyni videonu yeniden secin".
 *
 * Kadrlar yalniz brauzerde kesile biler, cunki video fayli yalniz
 * telefondadir (Gemini yuklenmis faylin baytlarini geri vermir, Supabase-in
 * pulsuz 1 GB-i ise bir dersin videosunu tutmur). Sehife baglanibsa File
 * nesnesi itir — bu duyme onu yeniden alir.
 *
 * Video YENIDEN YUKLENMIR: Gemini-dəki fayl yerindedir, burada yalniz
 * catismayan sekiller kesilib Storage-a gonderilir.
 */
export function ReselectVideoButton({
  lessonId,
  done,
  total,
}: {
  lessonId: string;
  done: number;
  total: number;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  async function onPick(file: File) {
    setRunning(true);
    setNote(null);
    try {
      if (!file.type.startsWith("video/")) {
        throw new Error(az.lessons.notVideo);
      }

      const result = await captureFrames({
        lessonId,
        file,
        onProgress: (d, t) => setProgress(`${d}/${t}`),
      });

      const res = await fetch(`/api/lessons/${lessonId}/frames-done`, { method: "POST" });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error ?? az.common.error);

      if (result.done < result.total) throw new Error(az.errors.frameCaptureFailed);
      router.refresh();
    } catch (err) {
      setNote(err instanceof Error ? err.message : az.common.error);
    } finally {
      setRunning(false);
      setProgress(null);
    }
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-soft">
        {az.lessons.reselectVideo}{" "}
        <span className="whitespace-nowrap text-ink">
          ({done}/{total})
        </span>
      </p>

      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void onPick(file);
        }}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={running}
        className="h-11 w-full rounded-card bg-teal font-medium text-surface disabled:opacity-60"
      >
        {running
          ? `${az.pipeline.capturingFrames}${progress ? ` (${progress})` : ""}`
          : az.lessons.selectVideo}
      </button>

      {note ? (
        <p role="status" className="text-sm text-rust">
          {note}
        </p>
      ) : null}
    </div>
  );
}
