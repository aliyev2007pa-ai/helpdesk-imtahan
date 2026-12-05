import { az } from "@/lib/i18n/az";

/** Gemini mesgul olanda nece defe yeniden cehd edilsin ve ara ne qeder. */
export const ATTEMPTS = 10;
export const WAIT_MS = 30_000;

export class AnalysisError extends Error {}

/** Legv edile bilen gozleme. */
function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AnalysisError(az.pipeline.cancelled));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new AnalysisError(az.pipeline.cancelled));
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Bir ucu kecici xeta verende gozleyib yeniden cagirir.
 * Olculdu: Gemini pulsuz katmanda eyni istek ucun bezen 503 "high demand"
 * qaytarir, bir azdan eyni istek ise dusur.
 */
async function callWithRetry(opts: {
  url: string;
  body?: unknown;
  note: string;
  onNote: (note: string) => void;
  signal?: AbortSignal;
}): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(opts.url, {
      method: "POST",
      headers: opts.body ? { "Content-Type": "application/json" } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
    });

    const data = (await res.json().catch(() => null)) as
      | { error?: string; retryable?: boolean; [k: string]: unknown }
      | null;

    if (res.ok) return data;

    if (!data?.retryable || attempt >= ATTEMPTS) {
      throw new AnalysisError(data?.error ?? az.common.error);
    }

    opts.onNote(`${az.pipeline.retrying} (${attempt}/${ATTEMPTS})`);
    await wait(WAIT_MS, opts.signal);
    opts.onNote(opts.note);
  }
}


/**
 * Telefonda ekran sonende brauzer sekmesini dondurur ve emal dayanir.
 * Wake Lock emal boyu ekrani oyaq saxlayir; destklenmirse sade sekilde
 * yoxa cixir (is yene isleyir, sadece ekran sonerse dayanar).
 */
async function keepScreenAwake(): Promise<() => void> {
  type Sentinel = { release: () => Promise<void> };
  const api = (navigator as unknown as {
    wakeLock?: { request: (type: "screen") => Promise<Sentinel> };
  }).wakeLock;
  if (!api) return () => {};

  let sentinel: Sentinel | null = null;
  const acquire = async () => {
    try {
      sentinel = await api.request("screen");
    } catch {
      sentinel = null;
    }
  };
  // Istifadeci bashqa tetbiqe kecib qayidanda kilid itir, geri alirig.
  const onVisible = () => {
    if (document.visibilityState === "visible") void acquire();
  };

  await acquire();
  document.addEventListener("visibilitychange", onVisible);

  return () => {
    document.removeEventListener("visibilitychange", onVisible);
    void sentinel?.release().catch(() => {});
  };
}

/**
 * Dersin tehlili: evvel xulase/anlayislar/kadrlar, sonra transkript
 * dilimleri. Brauzerde isleyir — Vercel-in 300 saniyelik heddi burada
 * yoxdur, ona gore uzun gozlemeleri bura alirig.
 */
export async function runAnalysis(opts: {
  lessonId: string;
  onNote: (note: string) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { lessonId, onNote, signal } = opts;
  const releaseWakeLock = await keepScreenAwake();

  try {
    await runSteps(lessonId, onNote, signal);
  } finally {
    releaseWakeLock();
  }
}

async function runSteps(
  lessonId: string,
  onNote: (note: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  onNote(az.pipeline.analyzing);
  await callWithRetry({
    url: `/api/lessons/${lessonId}/analyze`,
    note: az.pipeline.analyzing,
    onNote,
    signal,
  });

  // Transkript dilim-dilim. Nece dilim oldugunu birinci cavab deyir.
  for (let index = 0; ; index++) {
    const note = `${az.pipeline.transcribing} (${index + 1}…)`;
    onNote(note);

    const data = (await callWithRetry({
      url: `/api/lessons/${lessonId}/transcript`,
      body: { index },
      note,
      onNote,
      signal,
    })) as { index: number; total: number; done: boolean } | null;

    if (!data) throw new AnalysisError(az.common.error);
    onNote(`${az.pipeline.transcribing} (${index + 1}/${data.total})`);
    if (data.done || index + 1 >= data.total) return;
  }
}
