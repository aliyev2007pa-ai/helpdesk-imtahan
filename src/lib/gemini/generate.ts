import "server-only";
import { env } from "@/lib/env";
import { GeminiError } from "@/lib/gemini/files";

const BASE = "https://generativelanguage.googleapis.com";

export type GeminiPart =
  | { text: string }
  | { fileData: { mimeType: string; fileUri: string } };

/**
 * Bolum 6.7: 429-da ustel gozleme ile en cox 3 cehd.
 * Cavab her zaman JSON kimi istenir (structured output).
 */
export async function generateJson(opts: {
  parts: GeminiPart[];
  responseSchema: unknown;
  maxOutputTokens?: number;
}): Promise<unknown> {
  const body = {
    contents: [{ role: "user", parts: opts.parts }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: opts.responseSchema,
      maxOutputTokens: opts.maxOutputTokens ?? 32768,
      temperature: 0.2,
    },
  };

  let lastError: GeminiError | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(2000 * 2 ** (attempt - 1));

    const res = await fetch(
      `${BASE}/v1beta/models/${env.GEMINI_MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "x-goog-api-key": env.GEMINI_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );

    if (res.status === 429 || res.status >= 500) {
      lastError = new GeminiError(`Gemini ${res.status}`, res.status);
      continue;
    }

    if (!res.ok) {
      const detail = await res.text();
      throw new GeminiError(`Gemini ${res.status}: ${detail.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
    };

    const candidate = data.candidates?.[0];
    const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

    if (!text.trim()) {
      lastError = new GeminiError(
        `Gemini bos cavab verdi (finishReason: ${candidate?.finishReason ?? "bilinmir"})`,
        502,
      );
      continue;
    }

    try {
      return JSON.parse(text);
    } catch {
      // Bozuk JSON: bir defe de olsa yeniden isteyirik (Bolum 6.7).
      lastError = new GeminiError("Gemini duzgun JSON qaytarmadi", 502);
      continue;
    }
  }

  throw lastError ?? new GeminiError("Gemini cavab vermedi", 502);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
