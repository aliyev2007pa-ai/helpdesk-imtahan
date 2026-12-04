"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { usePipeline } from "@/components/pipeline/PipelineProvider";
import { Card } from "@/components/ui";
import { az } from "@/lib/i18n/az";
import { videoMimeType } from "@/lib/upload/video-upload";

export function NewLessonForm() {
  const router = useRouter();
  const { start, busy } = usePipeline();

  const [lessonNumber, setLessonNumber] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ lessonId: string } | null>(null);
  const [starting, setStarting] = useState(false);

  async function begin(lessonId: string, numberValue: number, video: File) {
    setDuplicate(null);
    // Emali baslatiriq ve derhal ders sehifesine kecirik:
    // is menecerde davam edir, ekran donmur.
    void start({ lessonId, lessonNumber: numberValue, file: video });
    router.push(`/dersler/${lessonId}`);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const numberValue = Number(lessonNumber);
    if (!Number.isInteger(numberValue) || numberValue < 1) {
      setError(az.lessons.lessonNumber);
      return;
    }
    if (!file) {
      setError(az.lessons.selectVideo);
      return;
    }

    setStarting(true);
    try {
      const res = await fetch("/api/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonNumber: numberValue }),
      });
      const data = (await res.json().catch(() => null)) as
        | { lessonId?: string; error?: string }
        | null;

      if (res.status === 409 && data?.lessonId) {
        setDuplicate({ lessonId: data.lessonId });
        return;
      }
      if (!res.ok || !data?.lessonId) {
        setError(data?.error ?? az.common.error);
        return;
      }

      await begin(data.lessonId, numberValue, file);
    } catch {
      setError(az.common.error);
    } finally {
      setStarting(false);
    }
  }

  const disabled = busy || starting;

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <Card className="space-y-4">
        <label className="block">
          <span className="mb-1 block text-sm text-ink-soft">{az.lessons.lessonNumber}</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            value={lessonNumber}
            onChange={(e) => setLessonNumber(e.target.value)}
            disabled={disabled}
            className="h-11 w-full rounded-card border border-line bg-cream px-3 text-ink outline-none focus:border-teal disabled:opacity-60"
          />
        </label>

        {/* Brauzerin oz "fayl sec" yazisi telefonun dilinde cixir; arayuz
            tam Azerice qalsin deye asil input gizledilir ve etiket duyme
            kimi gosterilir. */}
        <div>
          <span className="mb-1 block text-sm text-ink-soft">{az.lessons.selectVideo}</span>
          <label
            className={`flex items-center gap-3 ${disabled ? "opacity-60" : "cursor-pointer"}`}
          >
            {/* Qeyd: accept="video/*" Android-de yalniz Qalereyani acir,
                telefona endirilmis fayllar gorunmur. Ona gore suzgec yoxdur;
                faylin video oldugunu ozumuz yoxlayiriq. */}
            <input
              type="file"
              onChange={(e) => {
                const picked = e.target.files?.[0] ?? null;
                if (picked && !videoMimeType(picked)) {
                  setError(az.lessons.notVideo);
                  setFile(null);
                  return;
                }
                setError(null);
                setFile(picked);
              }}
              disabled={disabled}
              className="sr-only"
            />
            <span className="flex h-11 shrink-0 items-center rounded-card bg-teal px-4 text-sm font-medium text-surface">
              {az.lessons.chooseFile}
            </span>
            <span className="min-w-0 flex-1 truncate text-xs text-ink-soft">
              {file
                ? `${file.name} — ${(file.size / (1024 * 1024)).toFixed(0)} MB`
                : az.lessons.noFileChosen}
            </span>
          </label>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-rust">
            {error}
          </p>
        ) : null}

        {busy ? <p className="text-sm text-ink-soft">{az.pipeline.busy}</p> : null}

        <button
          type="submit"
          disabled={disabled}
          className="h-11 w-full rounded-card bg-teal font-medium text-surface disabled:opacity-60"
        >
          {starting ? az.common.loading : az.lessons.startUpload}
        </button>
      </Card>

      {duplicate ? (
        <Card className="space-y-3 border-mustard">
          <p className="text-sm text-ink">{az.lessons.duplicate}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (file) void begin(duplicate.lessonId, Number(lessonNumber), file);
              }}
              className="h-11 flex-1 rounded-card bg-teal font-medium text-surface"
            >
              {az.lessons.reprocess}
            </button>
            <button
              type="button"
              onClick={() => setDuplicate(null)}
              className="h-11 flex-1 rounded-card border border-line font-medium text-ink"
            >
              {az.common.cancel}
            </button>
          </div>
        </Card>
      ) : null}
    </form>
  );
}
