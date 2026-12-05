"use client";

import { getBrowserSupabase } from "@/lib/supabase/browser";
import { az } from "@/lib/i18n/az";

/**
 * Bolum 6.2 addim 4: kadrlari videodan BRAUZERDE kesirik.
 *
 * Nece serverde yox: video fayli yalniz telefondadir. Gemini-nin Files API-si
 * yuklenmis faylin baytlarini geri vermir, Supabase-in pulsuz 1 GB-i ise bir
 * dersin videosunu bele tutmur (~500 MB). Ona gore sekilleri faylin oldugu
 * yerde — brauzerde — kesirik.
 *
 * Bu, emalin yegane hissesidir ki, sehifenin aciq qalmasini teleb edir.
 * Ona gore transkriptden ONCE ve derhal tehlilden sonra islenir: istifadeci
 * yalniz bir-iki deqiqe gozleyir, qalan is (transkript, suallar) serverde
 * davam edir ve telefon baglana biler.
 *
 * Sehife baglanibsa kadrlar natamam qalir; ders sehifesinde "eyni videonu
 * yeniden secin" duymesi var ve bu funksiya yalniz catismayan kadrlari
 * cixarir — tamamlananlar yeniden yuklenmir.
 */

/** Sekilin en uzun kenari. 1280 px telefon ekrani ucun bol-bol kifayetdir. */
const MAX_EDGE = 1280;
/** WebP keyfiyyeti. 0.75 olculdu: 1280 px kadr ~40-120 KB. */
const QUALITY = 0.75;
/** Bir kadri gozleme hedi: bezi telefonlarda seek ilisib qalir. */
const SEEK_TIMEOUT_MS = 10_000;

export class FrameCaptureError extends Error {}

type PendingFrame = { id: string; timestamp_seconds: number };

/** Videonu hazir vəziyyete getirir (metadata oxunana qeder). */
function loadVideo(file: File): Promise<{ video: HTMLVideoElement; revoke: () => void }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    const revoke = () => {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      video.load();
    };

    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    // Ekranda gorunmesin, amma "display:none" bezi brauzerlerde kadr
    // cizilmesini dayandirir — ona gore ekrandan kenara qoyuruq.
    video.style.position = "fixed";
    video.style.left = "-10000px";
    video.style.width = "1px";
    video.style.height = "1px";
    document.body.appendChild(video);

    const timer = setTimeout(() => {
      revoke();
      video.remove();
      reject(new FrameCaptureError(az.errors.frameCaptureFailed));
    }, SEEK_TIMEOUT_MS * 3);

    video.onloadedmetadata = async () => {
      clearTimeout(timer);

      // iOS Safari-de hec oynamamis videoda `currentTime` tesir
      // etmeye bilir: dekoder hazir olmadigi ucun "seeked" hadisesi hec
      // gelmir. Qisa bir play/pause dekoderi oyadir. Istifadeci onsuz da
      // duymeye basib (yukleme ya da "videonu sec"), yeni jest var.
      // Alinmasa da davam edirik — masaustunde onsuz da lazim deyil.
      try {
        await video.play();
        video.pause();
      } catch {
        // sesssizce kecirik
      }

      resolve({
        video,
        revoke: () => {
          revoke();
          video.remove();
        },
      });
    };
    video.onerror = () => {
      clearTimeout(timer);
      revoke();
      video.remove();
      reject(new FrameCaptureError(az.errors.frameCaptureFailed));
    };

    video.src = url;
  });
}

/** Verilen aniya gedir ve kadr hazir olana qeder gozleyir. */
function seekTo(video: HTMLVideoElement, seconds: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const target = Math.min(Math.max(seconds, 0), Math.max(video.duration - 0.1, 0));

    // Bezi brauzerlerde ARTIQ hemin andayigsa "seeked" gelmir.
    if (Math.abs(video.currentTime - target) < 0.05 && video.readyState >= 2) {
      resolve();
      return;
    }

    const done = () => {
      clearTimeout(timer);
      video.removeEventListener("seeked", done);
      resolve();
    };
    const timer = setTimeout(() => {
      video.removeEventListener("seeked", done);
      reject(new FrameCaptureError(az.errors.frameCaptureFailed));
    }, SEEK_TIMEOUT_MS);

    video.addEventListener("seeked", done, { once: true });
    video.currentTime = target;
  });
}

/** Cari kadri sixilmis sekle cevirir. */
function drawToBlob(video: HTMLVideoElement): Promise<Blob> {
  const w = video.videoWidth;
  const h = video.videoHeight;
  if (!w || !h) throw new FrameCaptureError(az.errors.frameCaptureFailed);

  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);

  const ctx = canvas.getContext("2d");
  if (!ctx) throw new FrameCaptureError(az.errors.frameCaptureFailed);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new FrameCaptureError(az.errors.frameCaptureFailed));
      },
      // WebP destklenmirse brauzer sessizce PNG verir; ona gore asagida
      // blob.type-a baxib uzantini ona gore secirik.
      "image/webp",
      QUALITY,
    );
  });
}

/**
 * Catismayan kadrlari cixarir ve yukleyir.
 * Geriye nece kadrin hazir oldugunu qaytarir.
 */
export async function captureFrames(opts: {
  lessonId: string;
  file: File;
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}): Promise<{ done: number; total: number }> {
  const { lessonId, file, onProgress, signal } = opts;
  const supabase = getBrowserSupabase();

  // Butun kadrlar (hesabat ucun) ve catismayanlar (is ucun).
  const { data: all, error: allError } = await supabase
    .from("frames")
    .select("id, storage_path")
    .eq("lesson_id", lessonId);
  if (allError) throw new FrameCaptureError(allError.message);

  const total = all?.length ?? 0;
  const pending = (all ?? [])
    .filter((f) => !f.storage_path)
    .map((f) => f.id as string);

  if (total === 0 || pending.length === 0) {
    onProgress?.(total, total);
    return { done: total, total };
  }

  const { data: rows, error: rowsError } = await supabase
    .from("frames")
    .select("id, timestamp_seconds")
    .in("id", pending)
    .order("timestamp_seconds", { ascending: true });
  if (rowsError) throw new FrameCaptureError(rowsError.message);

  const queue = (rows ?? []) as PendingFrame[];
  const { video, revoke } = await loadVideo(file);
  let done = total - queue.length;
  onProgress?.(done, total);

  try {
    for (const frame of queue) {
      if (signal?.aborted) throw new FrameCaptureError(az.pipeline.cancelled);

      await seekTo(video, Number(frame.timestamp_seconds));
      const blob = await drawToBlob(video);
      const ext = blob.type === "image/webp" ? "webp" : "jpg";
      const path = `${lessonId}/${frame.id}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("frames")
        .upload(path, blob, { contentType: blob.type, upsert: true });
      if (upErr) throw new FrameCaptureError(upErr.message);

      const { error: dbErr } = await supabase
        .from("frames")
        .update({ storage_path: path })
        .eq("id", frame.id);
      if (dbErr) throw new FrameCaptureError(dbErr.message);

      done++;
      onProgress?.(done, total);

      // Agir isi hisselere boluruq ki, arayuz donmasin (Bolum 6.8).
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    revoke();
  }

  return { done, total };
}
