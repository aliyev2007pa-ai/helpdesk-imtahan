"use client";

import Link from "next/link";
import { usePipeline } from "./PipelineProvider";
import { az } from "@/lib/i18n/az";

/**
 * Ekranin her yerinde gorunen kicik gosterici (Bolum 6.2).
 * Mobil alt menyunun ustunde durur ki, duymelerin ustunu ortmesin.
 */
export function PipelineIndicator() {
  const { job, dismiss, cancel } = usePipeline();
  if (!job) return null;

  const label =
    job.phase === "uploading"
      ? az.pipeline.uploading
      : job.phase === "finalizing"
        ? az.pipeline.finalizing
        : job.phase === "processing"
          ? az.pipeline.processing
          : job.phase === "analyzing"
            ? az.pipeline.analyzing
            : job.phase === "done"
              ? az.pipeline.done
              : az.pipeline.error;

  const running = job.phase !== "done" && job.phase !== "error";
  const showBar = job.phase === "uploading";

  return (
    <div
      className="fixed inset-x-0 bottom-16 md:bottom-4 z-40 px-4 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div className="mx-auto max-w-[720px] card p-3 shadow-lg pointer-events-auto">
        <div className="flex items-center gap-3">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              job.phase === "error"
                ? "bg-rust"
                : job.phase === "done"
                  ? "bg-olive"
                  : "bg-teal animate-pulse"
            }`}
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">
              {az.pipeline.lesson} {job.lessonNumber} — {label}
              {showBar ? ` ${job.percent}%` : ""}
            </p>
            {job.phase === "error" && job.message ? (
              <p className="truncate text-xs text-rust">{job.message}</p>
            ) : running ? (
              <p className="truncate text-xs text-ink-soft">{az.pipeline.keepOpen}</p>
            ) : null}
          </div>

          {job.phase === "done" ? (
            <Link
              href={`/dersler/${job.lessonId}`}
              prefetch
              className="shrink-0 text-sm font-medium text-teal underline underline-offset-2"
            >
              {az.pipeline.openLesson}
            </Link>
          ) : null}

          <button
            type="button"
            onClick={running ? cancel : dismiss}
            className="shrink-0 rounded px-2 py-1 text-sm text-ink-soft hover:text-ink"
          >
            {running ? az.pipeline.cancel : az.common.close}
          </button>
        </div>

        {showBar ? (
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-teal transition-[width] duration-300"
              style={{ width: `${job.percent}%` }}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
