import "server-only";
import { env } from "@/lib/env";

const BASE = "https://generativelanguage.googleapis.com";

/**
 * Google-un resumable upload serveri son olmayan her parcanin tam 8 MB-in
 * misli olmasini teleb edir (olculdu: "not a multiple of the 8388608 byte
 * chunk granularity"). Bu reqem deyisdirile bilmez.
 */
export const UPLOAD_CHUNK_SIZE = 8 * 1024 * 1024;

export type GeminiFile = {
  name: string;
  uri: string;
  mimeType: string;
  sizeBytes: string;
  state: "PROCESSING" | "ACTIVE" | "FAILED";
  expirationTime: string;
};

function authHeaders(): HeadersInit {
  return { "x-goog-api-key": env.GEMINI_API_KEY };
}

/** Gemini-de resumable yukleme seansi acir ve yukleme unvanini qaytarir. */
export async function createUploadSession(opts: {
  displayName: string;
  mimeType: string;
  sizeBytes: number;
}): Promise<string> {
  const res = await fetch(`${BASE}/upload/v1beta/files`, {
    method: "POST",
    headers: {
      ...authHeaders(),
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(opts.sizeBytes),
      "X-Goog-Upload-Header-Content-Type": opts.mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: opts.displayName } }),
  });

  if (!res.ok) {
    throw new GeminiError(`Yukleme seansi acila bilmedi (${res.status})`, res.status);
  }

  const uploadUrl = res.headers.get("X-Goog-Upload-URL");
  if (!uploadUrl) {
    throw new GeminiError("Yukleme unvani alinmadi", 502);
  }
  // Bu unvanda API acari yoxdur (yalniz upload_id), ona gore brauzere
  // verilmesi tehlukesizdir — yoxlanilib.
  return uploadUrl;
}

/**
 * Son parcani gonderir ve yuklemeni bitirir.
 * "upload, finalize" emri brauzerden CORS sebebi ile islemir (olculdu),
 * ona gore bu addim her zaman serverde icra olunur.
 */
export async function finalizeUpload(opts: {
  uploadUrl: string;
  offset: number;
  tail: ArrayBuffer;
}): Promise<GeminiFile> {
  const res = await fetch(opts.uploadUrl, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Offset": String(opts.offset),
      "X-Goog-Upload-Command": "upload, finalize",
      "Content-Type": "application/octet-stream",
    },
    body: opts.tail,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new GeminiError(`Yukleme tamamlanmadi (${res.status}): ${text.slice(0, 200)}`, res.status);
  }

  const parsed = JSON.parse(text) as { file?: GeminiFile };
  if (!parsed.file?.name) {
    throw new GeminiError("Yuklenen faylin melumati gelmedi", 502);
  }
  return parsed.file;
}

/** Faylin hazir (ACTIVE) olub-olmadigini soruşur. */
export async function getFile(name: string): Promise<GeminiFile> {
  const res = await fetch(`${BASE}/v1beta/${name}`, { headers: authHeaders() });
  if (!res.ok) {
    throw new GeminiError(`Fayl veziyyeti alinmadi (${res.status})`, res.status);
  }
  return (await res.json()) as GeminiFile;
}

/** Emal bitdikden sonra faylı silir (48 saatde ozu de silinir). */
export async function deleteFile(name: string): Promise<void> {
  await fetch(`${BASE}/v1beta/${name}`, {
    method: "DELETE",
    headers: authHeaders(),
  }).catch(() => {
    // Silinme alinmasa da is dayanmir: fayl onsuz da 48 saatde silinir.
  });
}

export class GeminiError extends Error {
  readonly status: number;
  /**
   * Gunluk pulsuz hed dolub. Bunu ayirmaq vacibdir: deqiqelik
   * boguluşdan ferqli olaraq yeniden cehd etmeyin menasi yoxdur —
   * Google "sabaha qeder gozle" deyir.
   */
  readonly dailyQuota: boolean;
  constructor(message: string, status: number, dailyQuota = false) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
    this.dailyQuota = dailyQuota;
  }
}
