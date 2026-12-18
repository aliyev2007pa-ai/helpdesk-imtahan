import "server-only";
import { env } from "@/lib/env";
import { GeminiError } from "@/lib/gemini/files";

const BASE = "https://generativelanguage.googleapis.com";

/**
 * Bir cagirisa verilen vaxt. Vercel-in 300 saniyelik heddinden xeyli
 * asagidir: Gemini mesgul olanda cavabi dakikalarla gozletmeyin menasi
 * yoxdur, daha yaxsisi tez imtina edib sonra yeniden cehd etmekdir.
 */
const CALL_TIMEOUT_MS = 110_000;

export type GeminiPart =
  | { text: string }
  | {
      fileData: { mimeType: string; fileUri: string };
      /** Videonun yalniz bir hissesini istemek ucun, meselen "600s". */
      videoMetadata?: { startOffset: string; endOffset: string };
    }
  /**
   * Sekil BIRBASA sorgunun icinde (base64). Kadrlar kicikdir (~50 KB),
   * ona gore Files API-ye yuklemeye deymez.
   * `verify-frames.ts` bunu isledir: modelin kadri HEQIQETEN gormesi
   * ucun yeganə yol budur.
   */
  | { inlineData: { mimeType: string; data: string } };

/**
 * Olculdu (04.12.2026): eyni video ucun eyni istek bezen 44 saniyede
 * cavab verir, bezen 503 "high demand" qaytarir — istekle deyil, pulsuz
 * katmanin yuku ile baglidir. Ona gore burada dovre yoxdur: bir cehd
 * edilir, yeniden cehdi brauzer idare edir (orada Vercel vaxt heddi yoxdur).
 */
export async function generateJson(opts: {
  parts: GeminiPart[];
  responseSchema: unknown;
  maxOutputTokens?: number;
  /**
   * Olculdu (05.12.2026): RECITATION filtri TESADUFIDIR — eyni dilim
   * ucun 0.2 kecdi, 0.35 kecdi, 0.5 dusdu; eyni dilim eyni ayarla evvel
   * iki defe dusub sonra kecmisdi. Yeni temperaturu qaldirmaq derman
   * deyil, derman yeniden cehddir. Transkriptde temperatur asagi
   * saxlanilir: yuksek temperatur modeli metn uydurmaga sovq edir.
   */
  temperature?: number;
  /**
   * Hansi model. Verilmezse esas model.
   * Sual uretimi ayri modele verilir, cunki gunluk hed model basinadir.
   */
  model?: string;
  /**
   * Esas model cavab vermezse hansi modele kecilsin.
   *
   * OLCULDU (07.12.2026, 22:10 Baki): `gemini-3.7-flash` kicik bir
   * istek ucun de UC cehdin UCUNDE de 503 "high demand" qaytardi
   * (1.4 sn, 0.6 sn, 1.4 sn — yani hed deyil, tutum). Eyni anda
   * `gemini-3.5-flash` iki cehdde 200 qaytardi. Tek modele baglanmaq
   * demeli ki, o model yuklu olanda sual uretimi ve acig uclu
   * qiymetlendirme TAMAMILE isləmir. Ona gore ehtiyat model.
   *
   * Qeyd: ehtiyat modele kecilende gunluk pay O modelden xerclenir,
   * amma sayac yene ilk isin adina yazilir (`gemini_usage.kind`).
   * Sayac bir qeder yanilir; alternativ isin hec islemmemesidir.
   */
  fallbackModel?: string;
  /**
   * Bu cagirisa verilen vaxt. Verilmezse 110 saniye.
   * Sual addiminda daha boyuk deyer lazimdir: olculdu (05.12.2026),
   * `gemini-3.7-flash` 2 deqiqelik video ucun 92 saniye cekir.
   */
  timeoutMs?: number;
}): Promise<unknown> {
  const models = [opts.model ?? env.GEMINI_MODEL];
  if (opts.fallbackModel && opts.fallbackModel !== models[0]) {
    models.push(opts.fallbackModel);
  }

  let lastError: unknown;
  for (const model of models) {
    const startedAt = Date.now();
    try {
      const out = await callOnce(model, opts);
      // HANSI model, NECE vaxtda. Model adi sir deyil, ona gore
      // jurnala yazilir: ehtiyat modele kecilibmi ve ayarlarin
      // isləyib-islemediyi yalniz bununla yoxlanila bilir.
      console.info(
        "[gemini] model=%s %d ms%s",
        model,
        Date.now() - startedAt,
        model === models[0] ? "" : " (ehtiyat model)",
      );
      return out;
    } catch (err) {
      console.warn("[gemini] model=%s dusdu, %d ms", model, Date.now() - startedAt);
      lastError = err;
      // Siradaki modele kecirik. Burada DOVRE yoxdur: her modele bir
      // cehd. Yeniden cehdi (dayanmadan) brauzer idare edir.
    }
  }
  throw lastError;
}

async function callOnce(
  model: string,
  opts: {
    parts: GeminiPart[];
    responseSchema: unknown;
    maxOutputTokens?: number;
    temperature?: number;
    timeoutMs?: number;
  },
): Promise<unknown> {
  const body = {
    contents: [{ role: "user", parts: opts.parts }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: opts.responseSchema,
      maxOutputTokens: opts.maxOutputTokens ?? 32768,
      temperature: opts.temperature ?? 0.2,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? CALL_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(`${BASE}/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: {
        "x-goog-api-key": env.GEMINI_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    // Vaxt bitdi ve ya sebeke xetasi — ikisi de yeniden cehde deyer.
    const aborted = err instanceof Error && err.name === "AbortError";
    throw new GeminiError(aborted ? "Gemini vaxtinda cavab vermedi" : "Gemini-ye catmaq olmadi", 503);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    // Olculdu (05.12.2026): pulsuz katmanda bu modelin heddi GUNDE 20
    // istekdir. O hed dolanda Google "Please retry in 20h..." deyir —
    // yeniden cehd etmek faydasizdir, ona gore ayrica isaretlenir.
    const daily =
      res.status === 429 &&
      /per day|PerDay|RESOURCE_EXHAUSTED/i.test(detail) &&
      /day/i.test(detail);
    throw new GeminiError(
      `Gemini ${res.status}: ${detail.slice(0, 200)}`,
      res.status,
      daily,
    );
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  };

  const candidate = data.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

  if (!text.trim()) {
    const reason = candidate?.finishReason ?? "bilinmir";
    throw new GeminiError(`Gemini bos cavab verdi (finishReason: ${reason})`, 503);
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiError("Gemini duzgun JSON qaytarmadi", 503);
  }
}
