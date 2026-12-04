import { getBrowserSupabase } from "@/lib/supabase/browser";

const EXTENSION_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  mov: "video/quicktime",
  avi: "video/avi",
  mkv: "video/x-matroska",
  webm: "video/webm",
  mpeg: "video/mpeg",
  mpg: "video/mpeg",
  wmv: "video/wmv",
  "3gp": "video/3gpp",
};

/**
 * Faylin video mime tipini qaytarir, tapa bilmese null.
 * Bezi Android fayl seciciler type sahesini bos ve ya
 * "application/octet-stream" kimi verir — onda uzantiya baxiriq.
 */
export function videoMimeType(file: File): string | null {
  if (/^video\//i.test(file.type)) return file.type.toLowerCase();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_MIME[ext] ?? null;
}

export type UploadPhase = "session" | "uploading" | "finalizing" | "processing";

export type UploadProgress = {
  phase: UploadPhase;
  /** 0-100, hekiki gonderilmis bayt sayina gore. */
  percent: number;
};

type SessionResponse = {
  uploadUrl: string;
  chunkSize: number;
  uploadedBytes: number;
};

/**
 * Videonu Gemini-ye yukleyir (Bolum 6.2 addim 2).
 *
 * Olculmus iki mehdudiyyet bu axini teyin edir:
 *  1. Son olmayan her parca tam 8 MB-in misli olmalidir.
 *  2. "finalize" emrine Google CORS basligi qaytarmir, yeni brauzer
 *     yuklemeni ozu bitire bilmir.
 * Ona gore: tam parcalar birbasa Google-a, son kicik parca ise
 * Supabase Storage uzerinden serverimize gedir, finalize-i server edir.
 */
export async function uploadVideo(opts: {
  lessonId: string;
  file: File;
  onProgress: (p: UploadProgress) => void;
  signal?: AbortSignal;
}): Promise<void> {
  const { lessonId, file, onProgress, signal } = opts;

  onProgress({ phase: "session", percent: 0 });

  const sessionRes = await fetch(`/api/lessons/${lessonId}/upload-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sizeBytes: file.size,
      mimeType: videoMimeType(file) ?? "video/mp4",
    }),
    signal,
  });
  if (!sessionRes.ok) throw new UploadError(await readError(sessionRes));

  const session = (await sessionRes.json()) as SessionResponse;
  const chunkSize = session.chunkSize;
  const fullChunkBytes = Math.floor(file.size / chunkSize) * chunkSize;

  // Yarimciq qalmis yukleme varsa oradan davam edirik.
  let offset = Math.min(session.uploadedBytes ?? 0, fullChunkBytes);
  offset = Math.floor(offset / chunkSize) * chunkSize;

  while (offset < fullChunkBytes) {
    if (signal?.aborted) throw new UploadError("ləğv edildi");

    const end = offset + chunkSize;
    const sent = await putChunk({
      url: session.uploadUrl,
      offset,
      blob: file.slice(offset, end),
      onBytes: (bytes) =>
        onProgress({
          phase: "uploading",
          percent: Math.min(99, ((offset + bytes) / file.size) * 100),
        }),
      signal,
    });
    if (!sent) throw new UploadError("parça göndərilmədi");
    offset = end;
  }

  // Son parca (8 MB-dan kicik) Storage uzerinden servere.
  const tailSize = file.size - fullChunkBytes;
  if (tailSize > 0) {
    onProgress({ phase: "uploading", percent: Math.min(99, (fullChunkBytes / file.size) * 100) });

    const supabase = getBrowserSupabase();
    const { error } = await supabase.storage
      .from("uploads")
      .upload(`${lessonId}/tail.bin`, file.slice(fullChunkBytes), {
        contentType: "application/octet-stream",
        upsert: true,
      });
    if (error) throw new UploadError(error.message);
  }

  onProgress({ phase: "finalizing", percent: 100 });

  const finalizeRes = await fetch(`/api/lessons/${lessonId}/upload-finalize`, {
    method: "POST",
    signal,
  });
  if (!finalizeRes.ok) throw new UploadError(await readError(finalizeRes));

  // Fayl ACTIVE olana qeder gozleyirik.
  onProgress({ phase: "processing", percent: 100 });
  await waitUntilActive(lessonId, signal);
}

/** Bir parcani birbasa Google-a gonderir; XHR gercek yuzde verir. */
function putChunk(opts: {
  url: string;
  offset: number;
  blob: Blob;
  onBytes: (bytes: number) => void;
  signal?: AbortSignal;
}): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", opts.url, true);
    xhr.setRequestHeader("X-Goog-Upload-Offset", String(opts.offset));
    xhr.setRequestHeader("X-Goog-Upload-Command", "upload");

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) opts.onBytes(e.loaded);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => reject(new UploadError("şəbəkə xətası"));
    xhr.onabort = () => reject(new UploadError("ləğv edildi"));

    opts.signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(opts.blob);
  });
}

async function waitUntilActive(lessonId: string, signal?: AbortSignal): Promise<void> {
  // Ortalama 15-30 deqiqelik video ucun bir nece deqiqe kifayet edir.
  const deadline = Date.now() + 10 * 60 * 1000;

  while (Date.now() < deadline) {
    if (signal?.aborted) throw new UploadError("ləğv edildi");

    const res = await fetch(`/api/lessons/${lessonId}/file-state`, { signal });
    if (res.ok) {
      const { state } = (await res.json()) as { state: string };
      if (state === "ACTIVE") return;
      if (state === "FAILED") throw new UploadError("video oxuna bilmədi");
    }
    await sleep(5000, signal);
  }
  throw new UploadError("video hazırlanmadı");
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new UploadError("ləğv edildi"));
      },
      { once: true },
    );
  });
}

async function readError(res: Response): Promise<string> {
  const data = (await res.json().catch(() => null)) as { error?: string } | null;
  return data?.error ?? `HTTP ${res.status}`;
}

export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}
