import { NextResponse, after } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase, getServerSupabase } from "@/lib/supabase/server";
import { generateJson } from "@/lib/gemini/generate";
import { GeminiError } from "@/lib/gemini/files";
import { recordGeminiUsage, underDailyLimit } from "@/lib/gemini/quota";
import { env, questionsModel } from "@/lib/env";
import { selfOrigin } from "@/lib/self-origin";
import { az } from "@/lib/i18n/az";

export const maxDuration = 300;

const bodySchema = z.object({
  /** Brauzerde `<video>` elementinden olculmus uzunluq (saniye). */
  durationSeconds: z.number().int().positive().max(60 * 60 * 6).optional(),
});

const analysisSchema = z.object({
  title: z.string().min(1).max(200),
  summary: z.string().min(1).max(4000),
  duration_seconds: z.number().int().positive().max(60 * 60 * 6),
  concepts: z
    .array(
      z.object({
        name: z.string().min(1).max(120),
        topic: z.string().min(1).max(80),
        description: z.string().min(1).max(1000),
        timestamp_seconds: z.number().int().min(0),
      }),
    )
    .min(1)
    .max(60),
  frames: z
    .array(
      z.object({
        timestamp_seconds: z.number().int().min(0),
        caption: z.string().min(1).max(300),
        concept_name: z.string().max(120),
      }),
    )
    .max(60),
});

const responseSchema = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    summary: { type: "STRING" },
    duration_seconds: { type: "INTEGER" },
    concepts: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          name: { type: "STRING" },
          topic: { type: "STRING" },
          description: { type: "STRING" },
          timestamp_seconds: { type: "INTEGER" },
        },
        required: ["name", "topic", "description", "timestamp_seconds"],
      },
    },
    frames: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          timestamp_seconds: { type: "INTEGER" },
          caption: { type: "STRING" },
          concept_name: { type: "STRING" },
        },
        required: ["timestamp_seconds", "caption", "concept_name"],
      },
    },
  },
  required: ["title", "summary", "duration_seconds", "concepts", "frames"],
};

const mmss = (t: number) =>
  `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;

/**
 * `knownDuration` brauzerde `<video>` elementinden OLCULMUS uzunluqdur.
 * Verilibse modele "video bu qeder davam edir" deyilir: yoxsa kadr ve
 * anlayis vaxt damgalarini videonun sonundan O YANA qoyurdu.
 */
function buildPrompt(existingTopics: string[], knownDuration: number | null): string {
  return [
    "Sen Azerbaycan dilinde helpdesk (texniki destek) kursunun bir dersini izleyirsen.",
    "Butun cavabin AZERBAYCAN dilinde olmalidir.",
    "",
    "QAYDA: Yalniz bu videoda hekiketen gosterilen ve danisilan seyleri yaz.",
    "Videoda olmayan hec bir melumat elave etme. Emin olmadigin seyi yazma.",
    ...(knownDuration
      ? [
          "",
          `VIDEONUN UZUNLUGU DEQIQ BILINIR: ${knownDuration} saniye (${mmss(knownDuration)}).`,
          "Butun timestamp_seconds qiymetleri 0 ile bu reqem arasinda olmalidir.",
        ]
      : []),
    "",
    "Asagidakilari hazirla:",
    "1. title — dersin qisa basligi.",
    "2. summary — dersin 3-6 cumlelik xulasesi.",
    ...(knownDuration
      ? [`3. duration_seconds — ${knownDuration} yaz (yuxarida verilen deqiq reqem).`]
      : [
          "3. duration_seconds — videonun tam uzunlugu saniye ile.",
          "   Bu reqem vacibdir: transkript ona gore hisselere bolunur.",
        ]),
    "4. concepts — bu dersde oyrenilen ayri-ayri seyler (meselen 'USB 3.0 portu').",
    "   Her biri ucun: name, topic, description, timestamp_seconds (ilk izah olundugu an).",
    `   topic ucun evvelce bu siyahidan uygun olani sec: ${existingTopics.join(", ")}.`,
    "   Uygun yoxdursa yeni, qisa bir movzu adi yaz.",
    "5. frames — videoda gosterilen her vacib gorunt ucun bir yazi:",
    "   kabeller, portlar, konnektorlar, reng kodlari, model/versiya etiketleri, ekran goruntuleri.",
    "   Her biri ucun: timestamp_seconds (gorunt en aydin gorunduyu an),",
    "   caption (sekilde ne gorunur), concept_name (hansi anlayisa aiddir).",
    "   Dersin yuklulugune gore 10-40 arasi olsun.",
  ].join("\n");
}

/** Bolum 6.2 addim 3: Gemini cagirisi #1 — tehlil. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const { id } = await params;
  const supabase = await getServerSupabase();

  // Brauzerde olculmus gercek uzunluq. Govdesiz istek de keceri olmalidir:
  // "Tehlili yeniden baslat" yolunda fayl yoxdur, yani olcu de yoxdur.
  const body = bodySchema.safeParse(await request.json().catch(() => ({})));
  const measuredDuration = body.success ? (body.data.durationSeconds ?? null) : null;

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, gemini_file_uri, upload_mime_type, gemini_file_expires_at")
    .eq("id", id)
    .maybeSingle();

  if (!lesson?.gemini_file_uri) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  if (lesson.gemini_file_expires_at && new Date(lesson.gemini_file_expires_at) < new Date()) {
    return NextResponse.json({ error: az.errors.videoExpired }, { status: 410 });
  }

  // Plan Bolum 6.7: gunluk cagiri hedi — sehv bir dovre kotani yandirmasin.
  if (!(await underDailyLimit("analyze"))) {
    return NextResponse.json({ error: az.errors.dailyLimit }, { status: 429 });
  }

  await supabase.from("lessons").update({ status: "analyzing" }).eq("id", id);

  const { data: topicRows } = await supabase.from("topics").select("name");
  const existingTopics = (topicRows ?? []).map((t) => t.name as string);

  let analysis: z.infer<typeof analysisSchema>;
  try {
    const raw = await generateJson({
      parts: [
        {
          fileData: {
            mimeType: lesson.upload_mime_type ?? "video/mp4",
            fileUri: lesson.gemini_file_uri,
          },
        },
        { text: buildPrompt(existingTopics, measuredDuration) },
      ],
      responseSchema,
      // Esas model yuklu olanda (olculdu 07.12.2026, 22:26-22:30 Baki:
      // ust-uste ALTI 503) butun ders birinci addimda dusurdu. Tehlil
      // dersde TEK cagiridir, ona gore ehtiyat modelin gunluk payindan
      // bir pay yemesi dayanib qalmaqdan yaxsidir. Metn addimina
      // ehtiyat QOYULMUR: o 3-5 cagiridir ve sual payini yeyerdi.
      fallbackModel: questionsModel,
    });

    const parsed = analysisSchema.safeParse(raw);
    if (!parsed.success) {
      throw new GeminiError("Tehlil neticesi gozlenilen formatda deyil", 502);
    }
    analysis = parsed.data;
  } catch (err) {
    // Texniki sebebi mutleq jurnala yaziriq: onsuz nasazligi tapmaq mumkun deyil.
    console.error("[analyze] lesson=%s xeta=%s", id, err instanceof Error ? err.message : err);

    const status = err instanceof GeminiError ? err.status : 500;
    const unreadable =
      err instanceof GeminiError &&
      status === 400 &&
      /unable to process input|corrupt|malformed/i.test(err.message);

    // 429 ve 5xx kecicidir: pulsuz katman mesgul olanda eyni istek bir
    // azdan ise dusur. Belede dersi "alinmadi" etmirik — brauzer yeniden
    // cehd edecek, video Google-da 48 saat qalir.
    const retryable = !unreadable && (status === 429 || status >= 500);

    await recordGeminiUsage("analyze", id, false);

    if (retryable) {
      return NextResponse.json(
        { error: az.errors.geminiBusy, retryable: true },
        { status: 503 },
      );
    }

    const message = unreadable ? az.errors.videoUnreadable : az.common.error;
    await supabase
      .from("lessons")
      .update({ status: "failed", failed_step: "analyze", error_message: message })
      .eq("id", id);

    return NextResponse.json({ error: message }, { status: unreadable ? 422 : 502 });
  }

  // --- Uzunluq: OLCU modelin texmininden ustundur -------------------------
  //
  // Gemini-nin verdiyi reqem yoxlanilmir, sadece inanilirdi. 43:55-lik
  // ders ucun iki ayri cehdde 72:33 ve 62:00 dedi; her ikisinde
  // transkript videonun sonundan o yana dilim isteyib dusdu. Olcu varsa
  // modelin reqemi atilir.
  const duration = measuredDuration ?? analysis.duration_seconds;
  if (measuredDuration && measuredDuration !== analysis.duration_seconds) {
    console.warn(
      "[analyze] lesson=%s uzunluq: olculen=%ds, modelin texmini=%ds — olculen goturuldu",
      id,
      measuredDuration,
      analysis.duration_seconds,
    );
  }

  /** Vaxt damgasi videodan kenara cixmasin. */
  const clamp = (t: number) => Math.max(0, Math.min(t, Math.max(duration - 1, 0)));

  // --- Movzular: var olani tap, olmayani elave et -------------------------
  const wantedTopics = [...new Set(analysis.concepts.map((c) => c.topic.trim()))];
  await supabase
    .from("topics")
    .upsert(wantedTopics.map((name) => ({ name })), { onConflict: "name", ignoreDuplicates: true });

  const { data: allTopics } = await supabase.from("topics").select("id, name");
  const topicIdByName = new Map((allTopics ?? []).map((t) => [t.name as string, t.id as string]));

  // --- Anlayislar ---------------------------------------------------------
  // Yeniden tehlilde kohne transkript dilimleri qalmamalidir: videonun
  // uzunlugu deyisse, yarimciq dilimler "hamisi geldi" kimi gorunerdi.
  await supabase.from("transcript_segments").delete().eq("lesson_id", id);

  await supabase.from("concepts").delete().eq("lesson_id", id);

  const { data: insertedConcepts } = await supabase
    .from("concepts")
    .insert(
      analysis.concepts.map((c) => ({
        lesson_id: id,
        topic_id: topicIdByName.get(c.topic.trim()) ?? null,
        name: c.name,
        description: c.description,
        timestamp_seconds: clamp(c.timestamp_seconds),
      })),
    )
    .select("id, name");

  const conceptIdByName = new Map(
    (insertedConcepts ?? []).map((c) => [c.name as string, c.id as string]),
  );

  // --- Kareler (sekil yolu Faz 3-de dolacaq) ------------------------------
  await supabase.from("frames").delete().eq("lesson_id", id);

  if (analysis.frames.length > 0) {
    await supabase.from("frames").insert(
      analysis.frames.map((f) => ({
        lesson_id: id,
        concept_id: conceptIdByName.get(f.concept_name) ?? null,
        timestamp_seconds: clamp(f.timestamp_seconds),
        caption: f.caption,
      })),
    );
  }

  await supabase
    .from("lessons")
    .update({
      title: analysis.title,
      summary: analysis.summary,
      transcript: null,
      duration_seconds: duration,
      // Hele "capturing_frames" deyil: transkript dilimleri bundan sonra
      // cixarilir, dersi onlar bitende ireli aparir.
      status: "analyzing",
      failed_step: null,
      error_message: null,
      // Kohne transkript kilidini aciriq. Iki isi birden gorur:
      // teze zencir kilidi tuta bilir, ve hele isleyen kohne bir halqa
      // varsa onun run_id-si uyusmayacaq ve o ozu dayanacaq.
      transcript_run_id: null,
      transcript_lock_at: null,
    })
    .eq("id", id);

  await recordGeminiUsage("analyze", id, true);

  // Transkript zenciri serverde baslayir: brauzerin acig qalmasina
  // ehtiyac yoxdur, telefon baglansa da is davam edir.
  const origin = selfOrigin(request);
  // Cavabi gozlemek SERTDIR: gozlemesek `after()` biten kimi Vercel
  // funksiyani dondurur ve istek hec vaxt yola dusmur. Transkript route-u
  // isi oz `after()` icinde gorur ve derhal cavab verir, ona gore bu
  // gozleme teqriben 1 saniyedir.
  after(async () => {
    try {
      const res = await fetch(`${origin}/api/lessons/${id}/transcript`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-internal-key": env.INTERNAL_TASK_KEY,
        },
        body: JSON.stringify({ index: 0, attempt: 1 }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      console.error("[analyze] transkript baslamadi: %s", err);
      // Cavab gonderilenden sonra istifadeci seansi etibarli deyil:
      // service role client isledirik.
      await getAdminSupabase()
        .from("lessons")
        .update({ status: "failed", failed_step: "transcript", error_message: az.common.error })
        .eq("id", id);
    }
  });

  return NextResponse.json({
    conceptCount: analysis.concepts.length,
    frameCount: analysis.frames.length,
  });
}
