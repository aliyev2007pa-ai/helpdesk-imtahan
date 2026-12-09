import { NextResponse, after } from "next/server";
import { matchesInternalKey } from "@/lib/internal-key";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { generateJson } from "@/lib/gemini/generate";
import { GeminiError } from "@/lib/gemini/files";
import { env, transcriptModel } from "@/lib/env";
import { selfOrigin } from "@/lib/self-origin";
import { recordGeminiUsage, underDailyLimit } from "@/lib/gemini/quota";
import { claimRun, renewRun, releaseRun } from "@/lib/pipeline/chain-lock";
import { startQuestions } from "@/lib/pipeline/start-questions";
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

/**
 * Bir cagirisda bu qeder vaxt ise serf olunur, sonra zencir BIR halqa
 * uzanir. Vercel funksiyasinin heddi 300 saniyedir (`maxDuration`);
 * olculen en uzun tek Gemini cagirisi 84 saniye idi, ona gore
 * 170 + 84 = 254 saniye hedden kenarda qalir.
 */
const BUDGET_MS = 170_000;

const bodySchema = z.object({
  index: z.number().int().min(0).max(199).optional(),
  attempt: z.number().int().min(1).max(MAX_ATTEMPTS).optional(),
  /** Zencirin kimliyi. Yalniz zencirin oz halqalari gonderir. */
  runId: z.string().uuid().optional(),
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
  runId: string,
): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/api/lessons/${lessonId}/transcript`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-key": env.INTERNAL_TASK_KEY,
      },
      body: JSON.stringify({ index, attempt, runId }),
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

/**
 * Dersi "alinmadi" veziyyetine kecirir ki, sehv gorunsun, ve kilidi acir
 * ki, istifadeci derhal yerinden davam etdire bilsin.
 */
async function markFailed(lessonId: string, runId: string): Promise<void> {
  await getAdminSupabase()
    .from("lessons")
    .update({ status: "failed", failed_step: "transcript", error_message: az.common.error })
    .eq("id", lessonId);
  await releaseRun("transcript", lessonId, runId);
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
  const origin = selfOrigin(request);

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
    // Butun dilimler onsuz da var: bitir ve kilidi sertsiz ac.
    await finish(id, total, null, origin);
    return NextResponse.json({ index: total, total, done: true });
  }

  const attempt = parsedBody.data.attempt ?? 1;

  if (!(await underDailyLimit("transcript"))) {
    return NextResponse.json({ error: az.errors.dailyLimit }, { status: 429 });
  }

  // --- Kilid: ayni ders ucun iki zencir islemesin --------------------------
  let runId: string;
  if (parsedBody.data.runId) {
    // Zencirin oz halqasi: kilidi tezeleyir.
    if (!(await renewRun("transcript", id, parsedBody.data.runId))) {
      // Kilid artiq bizim deyil — bu zencir evezlenib (meselen tehlil
      // yeniden baslatilib). Sakitce dayaniriq: dersin veziyyetine
      // toxunmuruq, cunki onu indi baska zencir aparir.
      console.warn("[transcript] zencir evezlenib, dayanir: lesson=%s", id);
      return NextResponse.json({ superseded: true });
    }
    runId = parsedBody.data.runId;
  } else {
    // Yeni zencir: kilid bos ya kohne deyilse basqasi isleyir.
    const claimed = await claimRun("transcript", id);
    if (!claimed) {
      return NextResponse.json({ error: az.errors.alreadyRunning }, { status: 409 });
    }
    runId = claimed;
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
  //
  // DILIMLER BIR CAGIRIS ICINDE, DOVRE ILE islenir — her dilim ucun
  // ozunu yeniden cagirmir.
  //
  // NIYE DEYISDI (istifadeci 09.12.2026: "yeniden analiz dediyimde de
  // kesiliyor"). Evvel her dilim bitende route ozunu `fetch` ile
  // cagirirdi ve cavabi GOZLEYIRDI, yani cagirislar ic-ice yigilirdi:
  //   analyze -> dilim0 -> dilim1 -> dilim2 -> dilim3 -> dilim4
  // Vercel bu zenciri sonsuz dovre sayir ve BESINCI halqada isteyi
  // ret edir. Vercel gunluyunde (12:35:19 ve 12:28:36):
  //   [transcript] novbeti halqa qebul etmedi: HTTP 508
  // 508 = "Loop Detected". Netice: 45 deqiqelik ders (5 dilim) tam
  // olaraq sonuncu halqada — hemise eyni yerde — qirilirdi.
  //
  // Indi butun dilimler eyni cagirisda bir-birinin ardinca islenir.
  // Olculen suretle (dilim basina 12-33 saniye) 45 deqiqelik ders tek
  // cagirisda ~100 saniyede bitir. Vaxt catmasa zencir YALNIZ BIR
  // halqa uzanir, yani derinlik hec vaxt Vercel-in heddine catmir.
  after(async () => {
    const deadline = Date.now() + BUDGET_MS;
    let i = index;
    let att = attempt;

    while (i < total) {
      const startSeconds = i * SEGMENT_SECONDS;
      const endSeconds = Math.min((i + 1) * SEGMENT_SECONDS, duration);

      try {
        const result = await generateJson({
          // Metn AYRI modelde islenir. OLCULDU (07.12.2026 axsam, eyni
          // 2 deqiqelik dilim, ders 29):
          //   gemini-3.5-flash       60-90 sn, cox vaxt 503 "high demand"
          //   gemini-3.5-flash-lite  15.3 sn, 10.9k token, duzgun Azerice
          // Hed model basina istek sayi oldugu ucun bu hem SURET, hem de
          // AYRI PAY qazandirir: ana model tek bir tehlil cagirisinda qalir.
          model: transcriptModel,
          // Metn modeli yuklu olanda ana modele kecilir — metn olmasa
          // ders butovlukde dayanir.
          fallbackModel: env.GEMINI_MODEL,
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
          temperature: att % 2 === 1 ? 0.2 : 0.35,
        });

        const parsed = textSchema.safeParse(result);
        if (!parsed.success) throw new GeminiError("Transkript gozlenilen formatda deyil", 502);

        await supabase.from("transcript_segments").upsert(
          {
            lesson_id: id,
            idx: i,
            start_seconds: startSeconds,
            end_seconds: endSeconds,
            text: parsed.data.text,
          },
          { onConflict: "lesson_id,idx" },
        );
        await recordGeminiUsage("transcript", id, true);

        i++;
        att = 1;

        // Dovre uzun surur: kilid kohnelmesin. Kilid artiq bizim
        // deyilse bu zencir evezlenib — sakitce dayaniriq.
        if (i < total && !(await renewRun("transcript", id, runId))) {
          console.warn("[transcript] zencir evezlenib, dovre dayanir: lesson=%s", id);
          return;
        }
      } catch (err) {
        console.error("[transcript] lesson=%s dilim=%d cehd=%d xeta=%s", id, i, att,
          err instanceof Error ? err.message : err);
        await recordGeminiUsage("transcript", id, false);

        const status = err instanceof GeminiError ? err.status : 500;

        // --- VIDEONUN SONU: bos dilim xeta DEYIL -------------------------
        //
        // Gemini videonun sonundan o yana bir araliq isteyende
        // "Unable to process input: the file or media data is empty,
        // corrupted, or malformed" qaytarir. Bu, videonun xarab olmasi
        // demek deyil — sadece orada video qalmayib.
        //
        // Evveller bu ders dusururdu (istifadeci 09.12.2026: ders iki defe
        // 5/7-de dayandi). Indi uzunluq brauzerde olculur, yani bu hal
        // artiq yasanmamalidir — amma olcu tutmayan bir fayl ucun bu
        // ehtiyat qapi qalir: metn ONSUZ DA TAMDIR, ders ireli gedir.
        const pastEnd =
          err instanceof GeminiError &&
          status === 400 &&
          /empty, corrupted, or malformed|unable to process input/i.test(err.message);

        if (pastEnd && i > 0) {
          const { data: have } = await supabase
            .from("transcript_segments")
            .select("idx, end_seconds")
            .eq("lesson_id", id)
            .order("idx", { ascending: true });
          const rows = have ?? [];
          // Evvelki BUTUN dilimler yerindedirse metn tamdir.
          const complete = rows.length === i && rows.every((r, n) => r.idx === n);

          if (complete) {
            const realEnd = rows[rows.length - 1].end_seconds as number;
            console.warn(
              "[transcript] lesson=%s dilim=%d video bitib — metn tam sayilir, uzunluq %d -> %d",
              id, i, duration, realEnd,
            );
            await supabase
              .from("lessons")
              .update({ duration_seconds: realEnd })
              .eq("id", id);
            await finish(id, i, runId, origin);
            return;
          }
        }

        // Gunluk hed dolubsa yeniden cehd etmek faydasizdir: Google
        // saatlarla gozlemeyi teleb edir. Derhal "alinmadi" deyirik ki,
        // istifadeci sebebi gorsun ve sabah davam etsin.
        const dailyQuota = err instanceof GeminiError && err.dailyQuota;
        const retryable = !dailyQuota && (status === 429 || status >= 500);

        if (retryable && att < MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, RETRY_WAIT_MS));
          att++;
          // Vaxt varsa EYNI cagirisda yeniden cehd edirik.
          if (Date.now() < deadline) continue;
          break;
        }

        await supabase
          .from("lessons")
          .update({
            status: "failed",
            failed_step: "transcript",
            error_message: dailyQuota ? az.errors.dailyLimit : az.common.error,
          })
          .eq("id", id);
        // Kilid acilmalidir, yoxsa istifadeci 8 deqiqe gozlemeli olacaq.
        await releaseRun("transcript", id, runId);
        return;
      }

      // Vaxt doldu: qalani novbeti halqaya veririk.
      if (Date.now() >= deadline) break;
    }

    if (i >= total) {
      await finish(id, total, runId, origin);
      return;
    }

    // Yalniz BURADA ozumuzu cagiririq — dilim basina yox, vaxt bitende.
    console.log("[transcript] lesson=%s vaxt doldu, dilim %d-den davam", id, i);
    if (!(await chainNext(origin, id, i, att, runId))) {
      await markFailed(id, runId);
    }
  });

  return NextResponse.json({ index, total, accepted: true });
}

/**
 * Butun dilimler gelende tam metni yigib dersi ireli aparir ve kilidi acir.
 */
async function finish(
  lessonId: string,
  total: number,
  runId: string | null,
  origin: string,
): Promise<void> {
  const supabase = getAdminSupabase();
  const { data: segments } = await supabase
    .from("transcript_segments")
    .select("idx, text")
    .eq("lesson_id", lessonId)
    .order("idx", { ascending: true });

  if ((segments?.length ?? 0) < total) {
    // Natamam: kilidi aciriq ki, ders yerinden davam etdirile bilsin.
    await releaseRun("transcript", lessonId, runId);
    return;
  }

  const transcript = (segments ?? []).map((s) => s.text as string).join("\n\n");

  // Transkript hazirdir — SUALLAR DERHAL BASLAYIR.
  //
  // Evveller burada kadrlar gozlenilirdi: kadrlar brauzerde cixarilir ve
  // o qol ilisirse ders `capturing_frames` veziyyetinde qalib sual
  // addimina hec vaxt kecmirdi. Olculdu 09.12.2026: dort dersin hec
  // birinde kadr yuklenmemisdi, demeli hec bir ders imtahana hazir
  // olmurdu. Suallar onsuz da videosuz, transkriptden uredilir — ona
  // gore kadrlari gozlemeye ehtiyac yoxdur.
  //
  // Kadr qolu paralel davam edir: sehife aciqdirsa kadrlar yuklenir ve
  // sonraki derslerde sekilli suallara imkan verir.
  await supabase
    .from("lessons")
    .update({
      transcript,
      status: "generating_questions",
      failed_step: null,
      error_message: null,
      // Is bitdi: kilid de ayni yazi ile acilir.
      transcript_run_id: null,
      transcript_lock_at: null,
    })
    .eq("id", lessonId);

  await startQuestions(origin, lessonId);
}
