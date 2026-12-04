"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { uploadVideo, UploadError } from "@/lib/upload/video-upload";
import { az } from "@/lib/i18n/az";

export type JobPhase =
  | "uploading"
  | "finalizing"
  | "processing"
  | "analyzing"
  | "done"
  | "error";

export type Job = {
  lessonId: string;
  lessonNumber: number;
  phase: JobPhase;
  percent: number;
  message?: string;
};

type PipelineValue = {
  job: Job | null;
  busy: boolean;
  start: (input: { lessonId: string; lessonNumber: number; file: File }) => Promise<void>;
  cancel: () => void;
  dismiss: () => void;
};

const PipelineContext = createContext<PipelineValue | null>(null);

/**
 * Bolum 6.2: emal addimlarini brauzerde bu menecer yuruder. Kok layout-da
 * durdugu ucun istifadeci bashqa sehifeye kecende is dayanmir.
 */
export function PipelineProvider({ children }: { children: ReactNode }) {
  const [job, setJob] = useState<Job | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback(
    async (input: { lessonId: string; lessonNumber: number; file: File }) => {
      const controller = new AbortController();
      abortRef.current = controller;

      const base = { lessonId: input.lessonId, lessonNumber: input.lessonNumber };
      setJob({ ...base, phase: "uploading", percent: 0 });

      try {
        await uploadVideo({
          lessonId: input.lessonId,
          file: input.file,
          signal: controller.signal,
          onProgress: (p) =>
            setJob({
              ...base,
              phase:
                p.phase === "session" || p.phase === "uploading"
                  ? "uploading"
                  : p.phase === "finalizing"
                    ? "finalizing"
                    : "processing",
              percent: Math.round(p.percent),
            }),
        });

        setJob({ ...base, phase: "analyzing", percent: 100 });

        const res = await fetch(`/api/lessons/${input.lessonId}/analyze`, {
          method: "POST",
          signal: controller.signal,
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new UploadError(data?.error ?? az.common.error);
        }

        setJob({ ...base, phase: "done", percent: 100 });
      } catch (err) {
        setJob({
          ...base,
          phase: "error",
          percent: 0,
          message: err instanceof Error ? err.message : az.common.error,
        });
      } finally {
        abortRef.current = null;
      }
    },
    [],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setJob(null);
  }, []);

  const dismiss = useCallback(() => setJob(null), []);

  const value = useMemo<PipelineValue>(
    () => ({
      job,
      busy: job !== null && job.phase !== "done" && job.phase !== "error",
      start,
      cancel,
      dismiss,
    }),
    [job, start, cancel, dismiss],
  );

  return <PipelineContext.Provider value={value}>{children}</PipelineContext.Provider>;
}

export function usePipeline(): PipelineValue {
  const ctx = useContext(PipelineContext);
  if (!ctx) throw new Error("usePipeline PipelineProvider icinde cagirilmalidir");
  return ctx;
}
