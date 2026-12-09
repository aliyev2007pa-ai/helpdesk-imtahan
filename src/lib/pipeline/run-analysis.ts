import { az } from "@/lib/i18n/az";
import { captureFrames } from "@/lib/pipeline/capture-frames";
import { readVideoDuration } from "@/lib/pipeline/video-duration";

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
  /**
   * Kadrlari kesmek ucun lazimdir: video fayli yalniz brauzerdedir.
   * "Tehlili yeniden baslat" yolunda fayl yoxdur — o zaman kadr addimi
   * atlanir, ders `capturing_frames`-de qalir ve ders sehifesinde
   * "eyni videonu yeniden secin" duymesi gorunur.
   */
  file?: File;
  onNote: (note: string) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const releaseWakeLock = await keepScreenAwake();

  try {
    await runSteps(opts);
  } finally {
    releaseWakeLock();
  }
}

async function runSteps(opts: {
  lessonId: string;
  file?: File;
  onNote: (note: string) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { lessonId, file, onNote, signal } = opts;

  onNote(az.pipeline.analyzing);

  // Videonun GERCEK uzunlugu burada olculur ve servere gonderilir.
  // Gemini onu texmin edirdi ve yanilirdi — transkript yanlis sayda
  // dilime bolunub hemise 5/7-de dusurdu (bax `video-duration.ts`).
  // Olculmese (`null`) server kohne yola, yeni modelin reqemine qayidir.
  const durationSeconds = file ? await readVideoDuration(file) : null;

  await callWithRetry({
    url: `/api/lessons/${lessonId}/analyze`,
    body: durationSeconds ? { durationSeconds } : undefined,
    note: az.pipeline.analyzing,
    onNote,
    signal,
  });

  // Transkript bu andan SERVERDE yurudulur (zencir ozunu cagirir) ve
  // brauzeri gozletmir. Ona gore burada derhal kadrlara kecirik: iki qol
  // paralel isleyir.
  //
  // Kadrlar emalin YEGANE hissesidir ki, sehifenin aciq qalmasini teleb
  // edir — video fayli yalniz burada var. Ona gore en qisa yolla, tehlil
  // bitene kimi gozlemeden islenir.
  if (!file) {
    // Fayl yoxdur: kadrlar kesile bilmez. Transkript serverde davam edir.
    onNote(az.pipeline.transcribing);
    return;
  }

  onNote(az.pipeline.capturingFrames);

  let done = 0;
  let total = 0;
  let failures: string[] = [];
  try {
    const result = await captureFrames({
      lessonId,
      file,
      signal,
      onProgress: (d, t) =>
        onNote(t > 0 ? `${az.pipeline.capturingFrames} (${d}/${t})` : az.pipeline.capturingFrames),
    });
    done = result.done;
    total = result.total;
    failures = result.failures;
  } catch (err) {
    // Butovlukde dusme (video acilmadi, baza cavab vermedi). Legv
    // olunubsa bu xeta deyil, istifadecinin qerari — oldugu kimi qalir.
    if (signal?.aborted) throw err;
    failures = [err instanceof Error ? err.message : String(err)];
  }

  // Kadrlar hazirdir: server xeber alir ve transkript de bitibse sual
  // zencirini baslatir. Catismayan kadr varsa ucu "pending" qaytarir ve
  // ders sehifesinde "eyni videonu yeniden secin" duymesi gorunur.
  // SEBEB SERVERE GONDERILIR. Evveller kadr xetasi yalniz brauzerde
  // qalirdi ve hec bir yerde yazilmirdi — ona gore dort dersde kadrin
  // niye yuklenmediyini sonradan tapmaq mumkun olmadi. Artiq Vercel
  // gunluyunde gorunur.
  await fetch(`/api/lessons/${lessonId}/frames-done`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ done, total, failures }),
    signal,
  }).catch(() => {});

  // YARIMCIQ KADR DERSI DUSURMUR.
  //
  // Suallar transkriptden yazilir, kadrlar yalniz sekilli suallar ucun
  // lazimdir. Evveller burada xeta atilirdi ve 20 kadrdan 19-u hazir
  // olsa bele butun ders "dusdu" gorunurdu. Artiq ders davam edir;
  // catismayan kadr varsa ders sehifesinde "eyni videonu yeniden secin"
  // duymesi ile tamamlanir.
  if (done < total) {
    onNote(`${az.pipeline.framesPartial} (${done}/${total})`);
  }

  // Qalan is serverde: transkript ve suallar. Telefon baglana biler.
  onNote(az.pipeline.transcribing);
}
