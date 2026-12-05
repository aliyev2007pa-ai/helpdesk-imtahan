import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { generateJson } from "@/lib/gemini/generate";
import { GeminiError } from "@/lib/gemini/files";
import { underDailyLimit } from "@/lib/gemini/quota";
import { az } from "@/lib/i18n/az";

export const maxDuration = 300;

/**
 * Transkript video zaman dilimlerine bolunerek cixarilir.
 * Olculdu (04.12.2026): her sey tek istekde istendikde model transkripti
 * ozetleyir (44 deqiqelik derse 2493 herf) ve videonun sonunu buraxir.
 * 10 deqiqelik dilimlerle istendikde eyni ders ~40.000 herflik gercek
 * danisiq metni verir, vaxt damgalari da duzgun olur.
 */
export const SEGMENT_SECONDS = 600;

const bodySchema = z.object({ index: z.number().int().min(0).max(199) });

const responseSchema = {
  type: "OBJECT",
  properties: { text: { type: "STRING" } },
  required: ["text"],
};

const textSchema = z.object({ text: z.string().min(1) });

function buildPrompt(startSeconds: number, endSeconds: number): string {
  const mmss = (t: number) =>
    `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const { id } = await params;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }
  const parsedBody = bodySchema.safeParse(raw);
  if (!parsedBody.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  const supabase = await getServerSupabase();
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
  const index = parsedBody.data.index;
  if (index >= total) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  // Plan Bolum 6.7: gunluk cagiri hedi — sehv bir dovre kotani yandirmasin.
  if (!(await underDailyLimit(supabase))) {
    return NextResponse.json({ error: az.errors.dailyLimit }, { status: 429 });
  }

  const startSeconds = index * SEGMENT_SECONDS;
  const endSeconds = Math.min((index + 1) * SEGMENT_SECONDS, duration);

  try {
    const result = await generateJson({
      parts: [
        {
          fileData: {
            mimeType: lesson.upload_mime_type ?? "video/mp4",
            fileUri: lesson.gemini_file_uri,
          },
          videoMetadata: {
            startOffset: `${startSeconds}s`,
            endOffset: `${endSeconds}s`,
          },
        },
        { text: buildPrompt(startSeconds, endSeconds) },
      ],
      responseSchema,
    });

    const parsed = textSchema.safeParse(result);
    if (!parsed.success) {
      throw new GeminiError("Transkript gozlenilen formatda deyil", 502);
    }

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
    await supabase.from("gemini_usage").insert({ kind: "transcript", lesson_id: id, ok: true });
  } catch (err) {
    console.error("[transcript] lesson=%s dilim=%d xeta=%s", id, index,
      err instanceof Error ? err.message : err);

    const status = err instanceof GeminiError ? err.status : 500;
    const retryable = status === 429 || status >= 500;

    await supabase.from("gemini_usage").insert({ kind: "transcript", lesson_id: id, ok: false });

    if (retryable) {
      return NextResponse.json({ error: az.errors.geminiBusy, retryable: true }, { status: 503 });
    }

    await supabase
      .from("lessons")
      .update({ status: "failed", failed_step: "transcript", error_message: az.common.error })
      .eq("id", id);
    return NextResponse.json({ error: az.common.error }, { status: 502 });
  }

  // Butun dilimler geldimi? Geldise tam metni yigib dersi ireli aparariq.
  const { data: segments } = await supabase
    .from("transcript_segments")
    .select("idx, text")
    .eq("lesson_id", id)
    .order("idx", { ascending: true });

  const done = (segments?.length ?? 0) >= total;

  if (done) {
    const transcript = (segments ?? []).map((s) => s.text as string).join("\n\n");
    await supabase
      .from("lessons")
      .update({ transcript, status: "capturing_frames", failed_step: null, error_message: null })
      .eq("id", id);
  }

  return NextResponse.json({ index, total, done });
}
