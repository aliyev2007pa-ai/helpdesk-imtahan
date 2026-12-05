import { NextResponse, after } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { generateJson } from "@/lib/gemini/generate";
import { GeminiError } from "@/lib/gemini/files";
import { env } from "@/lib/env";
import { selfOrigin } from "@/lib/self-origin";
import { recordGeminiUsage, underDailyLimit } from "@/lib/gemini/quota";
import { az } from "@/lib/i18n/az";

export const maxDuration = 300;

/**
 * Transkript video zaman dilimlerine bolunerek cixarilir.
 * Olculdu (04.12.2026): her sey tek istekde istendikde model transkripti
 * ozetleyir (44 deqiqelik derse 2493 herf) ve videonun sonunu buraxir.
 * 10 deqiqelik dilimlerle istendikde ayni ders ~40.000 herflik gercek
 * danisiq metni verir.
 *
 * Zencir SERVERDE yurudulur: bu uc cavabi derhal qaytarir, isi `after`
 * icinde gorur, sonra ozunu novbeti dilim ucun cagirir. Sebeb: telefonda
 * brauzer arxa plana dusende dondurulur ve brauzerde yurudulen dovre
 * dayanirdi. Indi istifadeci telefonu bagliya biler.
 */
const SEGMENT_SECONDS = 600;

/** Bir dilim ucun en cox nece defe cehd edilsin (Gemini 503 verende). */
const MAX_ATTEMPTS = 12;
/** Kecici xetadan sonra novbeti cehde qeder gozleme. */
const RETRY_WAIT_MS = 15_000;

const bodySchema = z.object({
  index: z.number().int().min(0).max(199).optional(),
  attempt: z.number().int().min(1).max(MAX_ATTEMPTS).optional(),
});

const responseSchema = {
  type: "OBJECT",
  properties: { text: { type: "STRING" } },
  required: ["text"],
};

const textSchema = z.object({ text: z.string().min(1) });

const mmss = (t: number) =>
  `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;

function buildPrompt(startSeconds: number, endSeconds: number): string {
  return [
    "Sen Azerbaycan dilinde helpdesk kursunun bir dersini dinleyirsen.",
    `Videonun ${mmss(startSeconds)} - ${mmss(endSeconds)} araligi verilib.`,
    "",
    "Bu araligda danisilanlarin TAM metnini yaz.",
    "QAYDA: Hec ne buraxma, xulase etme, oz sozlerinle yazma.",
    "Danisan ne deyirse onu yaz. Cavab Azerbaycan dilinde olmalidir.",
    "Her 30 saniyede bir [mm:ss] vaxt damgasi qoy.",
    "Vaxt damgalari videonun en evvelinden sayilsin, bu parcanin evvelinden yox.",
  ].join("\n");
}

/**
 * Gizli acari sabit zamanda muqayise edir.
 *
 * `===` ilk ferqli herfde dayanir; nezeri olaraq cavab muddetinden
 * acar herf-herf tapila biler. Sebeke gurultusu bunu praktikada cetin
 * edir, amma dogru muqayise onsuz da ucuzdur.
 */
function matchesInternalKey(given: string | null): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(env.INTERNAL_TASK_KEY);
  // Uzunluqlar ferqlidirse timingSafeEqual atir; evvelce yoxlayiriq.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Zencirin novbeti halqasini isledir.
 *
 * Cavabi MUTLEQ gozleyirik. Evvel `void fetch` idi: `after()` geri qayidan
 * kimi Vercel funksiyani dondururdu ve istek hec vaxt yola dusmurdu — zencir
 * ilk halqada olurdu. Qarsi terefdeki route isi oz `after()` icinde gorur ve
 * dərhal cavab verir, ona gore bu gozleme teqriben 1 saniyedir, zencir
 * ic-ice girmir.
 *
 * Teslim ola bilmese false qaytarir ki, cagiran dersi "alinmadi" isaretlesin
 * ve istifadeci sonsuz gozlemede qalmasin.
 */
async function chainNext(
  origin: string,
  lessonId: string,
  index: number,
  attempt: number,
): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/api/lessons/${lessonId}/transcript`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-key": env.INTERNAL_TASK_KEY,
      },
      body: JSON.stringify({ index, attempt }),
    });
    if (!res.ok) {
      console.error("[transcript] novbeti halqa qebul etmedi: HTTP %d", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[transcript] zencir qirildi: %s", err);
    return false;
  }
}

/** Dersi "alinmadi" veziyyetine kecirir ki, sehv gorunsun. */
async function markFailed(lessonId: string): Promise<void> {
  await getAdminSupabase()
    .from("lessons")
    .update({ status: "failed", failed_step: "transcript", error_message: az.common.error })
    .eq("id", lessonId);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const internalKey = request.headers.get("x-internal-key");
  const isInternal = matchesInternalKey(internalKey);

  if (!isInternal) {
    const admin = await requireAdmin();
    if (!admin.ok) {
      return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
    }
  }

  const { id } = await params;

  const raw = await request.json().catch(() => ({}));
  const parsedBody = bodySchema.safeParse(raw);
  if (!parsedBody.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  // Service role: zencirin halqalarinda istifadecinin seansi yoxdur.
  const supabase = getAdminSupabase();

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, gemini_file_uri, upload_mime_type, gemini_file_expires_at, duration_seconds")
    .eq("id", id)
    .maybeSingle();

  if (!lesson?.gemini_file_uri || !lesson.duration_seconds) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  if (lesson.gemini_file_expires_at && new Date(lesson.gemini_file_expires_at) < new Date()) {
    return NextResponse.json({ error: az.errors.videoExpired }, { status: 410 });
  }

  const duration = lesson.duration_seconds as number;
  const total = Math.max(1, Math.ceil(duration / SEGMENT_SECONDS));

  // Index verilmeyibse ilk catismayan dilimden davam edirik.
  let index = parsedBody.data.index;
  if (index === undefined) {
    const { data: have } = await supabase
      .from("transcript_segments")
      .select("idx")
      .eq("lesson_id", id);
    const done = new Set((have ?? []).map((r) => r.idx as number));
    index = 0;
    while (index < total && done.has(index)) index++;
  }

  if (index >= total) {
    await finish(id, total);
    return NextResponse.json({ index: total, total, done: true });
  }

  const attempt = parsedBody.data.attempt ?? 1;
  const origin = selfOrigin(request);

  if (!(await underDailyLimit())) {
    return NextResponse.json({ error: az.errors.dailyLimit }, { status: 429 });
  }

  // Admin duymeye basib elle davam etdirirse, ders yeniden "isleyir"
  // gorunmelidir — yoxsa sehifede hele de "Alınmadı" yazir.
  if (!isInternal) {
    await supabase
      .from("lessons")
      .update({ status: "analyzing", failed_step: null, error_message: null })
      .eq("id", id);
  }

  // Cavabi derhal veririk; is arxada davam edir.
  after(async () => {
    const startSeconds = index * SEGMENT_SECONDS;
    const endSeconds = Math.min((index + 1) * SEGMENT_SECONDS, duration);

    try {
      const result = await generateJson({
        parts: [
          {
            fileData: {
              mimeType: lesson.upload_mime_type ?? "video/mp4",
              fileUri: lesson.gemini_file_uri as string,
            },
            videoMetadata: {
              startOffset: `${startSeconds}s`,
              endOffset: `${endSeconds}s`,
            },
          },
          { text: buildPrompt(startSeconds, endSeconds) },
        ],
        responseSchema,
        // RECITATION filtri TESADUFIDIR — olculdu (05.12.2026): eyni
        // dilim ucun 0.2 kecdi, 0.35 kecdi, 0.5 RECITATION verdi; eyni
        // dilim eyni ayarla evvel iki defe dusub sonra kecmisdi.
        // Yeni temperaturu qaldirmaq dermani deyil, derman sadece
        // yeniden cehddir. Ona gore burada yalniz kicik bir novbelesme
        // var (ikisi de olculdu, ikisi de kecir) ve temperatur asagi
        // saxlanilir: transkriptde sedaqet vacibdir, yuksek temperatur
        // modeli metn uydurmaga sovq edir.
        temperature: attempt % 2 === 1 ? 0.2 : 0.35,
      });

      const parsed = textSchema.safeParse(result);
      if (!parsed.success) throw new GeminiError("Transkript gozlenilen formatda deyil", 502);

      await supabase.from("transcript_segments").upsert(
        {
          lesson_id: id,
          idx: index,
          start_seconds: startSeconds,
          end_seconds: endSeconds,
          text: parsed.data.text,
        },
        { onConflict: "lesson_id,idx" },
      );
      await recordGeminiUsage("transcript", id, true);

      if (index + 1 < total) {
        if (!(await chainNext(origin, id, index + 1, 1))) await markFailed(id);
      } else {
        await finish(id, total);
      }
    } catch (err) {
      console.error("[transcript] lesson=%s dilim=%d cehd=%d xeta=%s", id, index, attempt,
        err instanceof Error ? err.message : err);
      await recordGeminiUsage("transcript", id, false);

      const status = err instanceof GeminiError ? err.status : 500;
      // Gunluk hed dolubsa yeniden cehd etmek faydasizdir: Google
      // saatlarla gozlemeyi teleb edir. Derhal "alinmadi" deyirik ki,
      // istifadeci sebebi gorsun ve sabah davam etsin.
      const dailyQuota = err instanceof GeminiError && err.dailyQuota;
      const retryable = !dailyQuota && (status === 429 || status >= 500);

      if (retryable && attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, RETRY_WAIT_MS));
        if (await chainNext(origin, id, index, attempt + 1)) return;
      }

      await supabase
        .from("lessons")
        .update({
          status: "failed",
          failed_step: "transcript",
          error_message: dailyQuota ? az.errors.dailyLimit : az.common.error,
        })
        .eq("id", id);
    }
  });

  return NextResponse.json({ index, total, accepted: true });
}

/** Butun dilimler gelende tam metni yigib dersi ireli aparir. */
async function finish(lessonId: string, total: number): Promise<void> {
  const supabase = getAdminSupabase();
  const { data: segments } = await supabase
    .from("transcript_segments")
    .select("idx, text")
    .eq("lesson_id", lessonId)
    .order("idx", { ascending: true });

  if ((segments?.length ?? 0) < total) return;

  const transcript = (segments ?? []).map((s) => s.text as string).join("\n\n");
  await supabase
    .from("lessons")
    .update({
      transcript,
      status: "capturing_frames",
      failed_step: null,
      error_message: null,
    })
    .eq("id", lessonId);
}
