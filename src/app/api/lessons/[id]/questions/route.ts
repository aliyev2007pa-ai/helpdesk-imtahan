import { NextResponse, after } from "next/server";
import { matchesInternalKey } from "@/lib/internal-key";
import { z } from "zod";
import { verifyFrames } from "@/lib/pipeline/verify-frames";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { generateJson } from "@/lib/gemini/generate";
import { GeminiError, deleteFile } from "@/lib/gemini/files";
import { env, questionsModel } from "@/lib/env";
import { selfOrigin } from "@/lib/self-origin";
import { recordGeminiUsage, underDailyLimit } from "@/lib/gemini/quota";
import { claimRun, renewRun, releaseRun } from "@/lib/pipeline/chain-lock";
import { az } from "@/lib/i18n/az";
import {
  buildPrompt,
  rawQuestion,
  responseSchema,
  toRow,
  type Row,
} from "@/lib/pipeline/question-rules";

export const maxDuration = 300;

/**
 * Bolum 6.2 addim 5: sual bankasi.
 *
 * Transkript zenciri ile eyni qurulusdadir: cavab derhal qaytarilir, is
 * `after()` icinde gorulur, sonra uc ozunu novbeti qrup ucun cagirir.
 * Beləliklə telefon baglana biler.
 *
 * Anlayislar qruplara bolunur: bir cagirida butun dersi istemek 300
 * saniyeni asir ve model sual sayini azaldir.
 */
/**
 * Bir cagirida nece anlayis.
 *
 * Evvel 6 idi, cunki hemin cagiri VIDEO gonderirdi ve boyuk parca
 * 300 saniyeye sigmirdi. Indi video yoxdur: olculdu (07.12.2026)
 * 6 anlayis + butun metn = 8.0k girdi tokeni, 14.1 saniye, 19 sual.
 * 12 anlayis ~16k tokenle hele de rahat sigir (hed 1M) ve cixti
 * ~11k token olur (hed 32k). Boyuk parca = DAHA AZ CAGIRI ve DAHA
 * QISA ZENCIR, yeni Vercel-in 508 "Loop Detected" cavabi da azalir.
 */
const GROUP_SIZE = 12;
const MAX_ATTEMPTS = 6;
const RETRY_WAIT_MS = 15_000;

/**
 * Bir cagirisda bu qeder vaxt ise serf olunur, sonra zencir BIR halqa
 * uzanir. Bax `transcript/route.ts` — eyni sebeb: ozunu cagiran zencir
 * besinci halqada Vercel-in "Loop Detected" heddine catirdi.
 */
const BUDGET_MS = 170_000;

/**
 * Video QRUPUN ZAMAN ARALIGI ile mehdudlasdirilir.
 *
 * Sebeb olculdu (05.12.2026): `gemini-3.7-flash` 2 deqiqelik videoyu 92
 * saniyede emal edir. Her qrup ucun 44 deqiqelik videonun hamisini
 * gondersek bir cagiri Vercel-in 300 saniyesini asardi ve video 5 defe
 * yeniden emal olunardi. Anlayislar vaxta gore siralandigi ucun bir qrup
 * ardicil bir araliga dusur: yalniz o aralig gonderilir, beləliklə butun
 * ders teqriben bir defe emal olunur.
 */
/** Anlayisdan EVVELE dogru pay: izah bezen bir az evvel baslayir. */
const RANGE_BEFORE = 60;
/** Anlayisdan SONRAYA dogru pay: izah bezen davam edir. */
const RANGE_AFTER = 120;
/**
 * Sual cagirisinin vaxt heddi.
 *
 * 240 saniye idi — video gonderildiyi ucun. Video cixarildi: olculdu
 * 14.1 saniye. 90 saniye genis paydir; bundan uzuna gedirse model
 * ilisib, gozlemekden yaxsisi tez imtina edib yeniden cehd etmekdir.
 */
const CALL_TIMEOUT_MS = 90_000;

const bodySchema = z.object({
  group: z.number().int().min(0).max(99).optional(),
  attempt: z.number().int().min(1).max(MAX_ATTEMPTS).optional(),
  runId: z.string().uuid().optional(),
});

// ------------------------------------------------------------------ komekci
async function chainNext(
  origin: string,
  lessonId: string,
  group: number,
  attempt: number,
  runId: string,
): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/api/lessons/${lessonId}/questions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-key": env.INTERNAL_TASK_KEY,
      },
      body: JSON.stringify({ group, attempt, runId }),
    });
    if (!res.ok) {
      console.error("[questions] novbeti halqa qebul etmedi: HTTP %d", res.status);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[questions] zencir qirildi: %s", err);
    return false;
  }
}

async function markFailed(lessonId: string, runId: string, message: string): Promise<void> {
  await getAdminSupabase()
    .from("lessons")
    .update({ status: "failed", failed_step: "questions", error_message: message })
    .eq("id", lessonId);
  await releaseRun("questions", lessonId, runId);
}

// --------------------------------------------------------------------- POST
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const isInternal = matchesInternalKey(request.headers.get("x-internal-key"));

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

  const supabase = getAdminSupabase();

  const { data: lesson } = await supabase
    .from("lessons")
    .select(
      "id, gemini_file_uri, gemini_file_name, upload_mime_type, gemini_file_expires_at, transcript, frames_captured_at, duration_seconds",
    )
    .eq("id", id)
    .maybeSingle();

  if (!lesson) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  // Suallar artiq VIDEOSUZ uredilir (07.12.2026 deyisikligi): yalniz
  // transkript ve anlayislar lazimdir. Ona gore burada ne video faylini,
  // ne de onun bitme tarixini yoxlamiriq — Gemini-deki fayl kohnelse de
  // suallar yazila biler.
  if (!lesson.transcript) {
    return NextResponse.json({ waiting: true, needsTranscript: true });
  }

  // KADRLAR ARTIQ MECBURI DEYIL.
  //
  // Evveller bu addim kadrlari da gozleyirdi. Kadrlar brauzerde cixarilir
  // (video yalniz telefondadir) ve o qol ilisirse sual addimi EBEDI
  // gozleyirdi. Olculdu 09.12.2026: dort dersin HEC BIRINDE kadr
  // yuklenmemisdi (0/20, 0/6, 0/10), ona gore hec bir ders imtahana hazir
  // olmurdu — istifadeci izlediyi dersden imtahan vere bilmirdi.
  //
  // Artiq kadr varsa sekilli sual da yazilir, yoxsa yalniz metn suallari.
  // Imtahan vermek qabiliyyeti kadrlardan asili deyil.

  const { data: concepts } = await supabase
    .from("concepts")
    .select("id, name, description, timestamp_seconds, topic_id")
    .eq("lesson_id", id)
    .order("timestamp_seconds", { ascending: true });

  const all = concepts ?? [];
  if (all.length === 0) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  const groups: (typeof all)[] = [];
  for (let i = 0; i < all.length; i += GROUP_SIZE) groups.push(all.slice(i, i + GROUP_SIZE));

  // Hansi anlayislarin suali artiq var — zencir yarida qalsa oradan davam edir.
  const { data: existing } = await supabase
    .from("questions")
    .select("concept_id")
    .eq("lesson_id", id);
  const covered = new Set((existing ?? []).map((q) => q.concept_id as string));

  const groupDone = (g: number) => groups[g].every((c) => covered.has(c.id as string));

  let group = parsedBody.data.group ?? 0;
  while (group < groups.length && groupDone(group)) group++;

  if (group >= groups.length) {
    await finish(id, lesson.gemini_file_name as string | null, parsedBody.data.runId ?? null);
    return NextResponse.json({ group: groups.length, total: groups.length, done: true });
  }

  const attempt = parsedBody.data.attempt ?? 1;
  const origin = selfOrigin(request);

  if (!(await underDailyLimit("questions"))) {
    return NextResponse.json({ error: az.errors.dailyLimit }, { status: 429 });
  }

  // --- Kilid: ayni ders ucun iki sual zenciri islemesin -------------------
  let runId: string;
  if (parsedBody.data.runId) {
    if (!(await renewRun("questions", id, parsedBody.data.runId))) {
      console.warn("[questions] zencir evezlenib, dayanir: lesson=%s", id);
      return NextResponse.json({ superseded: true });
    }
    runId = parsedBody.data.runId;
  } else {
    const claimed = await claimRun("questions", id);
    if (!claimed) {
      return NextResponse.json({ error: az.errors.alreadyRunning }, { status: 409 });
    }
    runId = claimed;
  }

  await supabase
    .from("lessons")
    .update({ status: "generating_questions", failed_step: null, error_message: null })
    .eq("id", id);

  // Kadrlar sekilli sual ucun isledilmezden EVVEL yoxlanilir: analizde
  // yazilan basliq TEXMINDIR, hemin saniyedeki kadrda bambasqa sey ola
  // biler (18.12.2026 — etrafli izah `verify-frames.ts` icindedir).
  // Yoxlama bir defelikdir: ikinci cagirisda `usable` artiq doludur.
  try {
    const v = await verifyFrames(id);
    if (v.yoxlanildi > 0) {
      console.log(
        "[kadr-yoxlama] %d kadr: %d yararli, %d atildi",
        v.yoxlanildi,
        v.yararli,
        v.atilan,
      );
    }
  } catch (err) {
    // Yoxlama alinmasa sual uretimi DAYANMIR — sadece yoxlanilmamis
    // kadrlar asagidaki suzgecden kecmir, yeni sekilli sual yazilmir.
    console.warn("[kadr-yoxlama] kecildi: %s", String(err));
  }

  const { data: frameRows } = await supabase
    .from("frames")
    .select("id, timestamp_seconds, caption, storage_path")
    .eq("lesson_id", id)
    .not("storage_path", "is", null)
    // YALNIZ yoxlanilib yararli sayilanlar. Yoxlanilmamis (null) kadr da
    // kenarda qalir: sekli GORMEDEN sekilli sual yazmaq mehz bizi bu
    // sehve salmisdi.
    .eq("usable", true)
    .order("timestamp_seconds", { ascending: true });

  const frames = (frameRows ?? []).map((f) => ({
    id: f.id as string,
    timestamp_seconds: Number(f.timestamp_seconds),
    caption: (f.caption as string | null) ?? null,
  }));
  const frameIds = new Set(frames.map((f) => f.id));

  const duration = Number(lesson.duration_seconds ?? 0);

  // Cavabi derhal veririk; is arxada davam edir.
  //
  // QRUPLAR BIR CAGIRIS ICINDE, DOVRE ILE islenir. Evvel her qrup
  // bitende route ozunu cagirirdi; transkript zenciri ile birlikde
  // bu, Vercel-in "Loop Detected" (HTTP 508) heddine catirdi.
  // Etrafli izah `transcript/route.ts` icindedir.
  after(async () => {
    const deadline = Date.now() + BUDGET_MS;
    let g = group;
    let att = attempt;

    while (g < groups.length) {
      const currentGroup = groups[g];

      // Qrupun zaman araligi. Son qrup videonun sonuna qeder gedir ki,
      // axirda hec ne kenarda qalmasin.
      //
      // DAMGALAR VIDEONUN SONUNA SIXILIR.
      //
      // Niye: anlayis damgalari videodan uzun ola biler — evvel surət
      // modelden sorulurdu ve sehv gelirdi (09.12.2026 duzelisi, bax
      // `analyze` marsrutu). Ele damga ile aralig videonun BITDIYI
      // yerden sonra baslayir, yani istemde modelden MUMKUN OLMAYAN
      // bir vaxt araligi isteyirik. Olculdu (ders 2, qrup 3): aralig
      // 2694-3854s, video ise 2635s — model bes anlayis ucun CEMI BIR
      // sual verdi. Sixdiqdan sonra aralig hemise videonun icindedir.
      const cap = duration > 0 ? duration : Number.MAX_SAFE_INTEGER;
      const stamps = currentGroup.map((c) =>
        Math.min(Number(c.timestamp_seconds), cap),
      );
      const rangeStart = Math.max(0, Math.min(...stamps) - RANGE_BEFORE);
      const rangeEnd =
        g === groups.length - 1
          ? cap
          : Math.min(cap, Math.max(...stamps) + RANGE_AFTER);

      // Metnin yalniz bu araliga dusen hissesi. Butun 40.000 herfi her
      // cagirida gondermek modeli arali kenar melumata sovq edir.
      const { data: slices } = await supabase
        .from("transcript_segments")
        .select("text, start_seconds, end_seconds")
        .eq("lesson_id", id)
        .lt("start_seconds", rangeEnd)
        .gt("end_seconds", rangeStart)
        .order("start_seconds", { ascending: true });

      const transcript =
        (slices ?? []).length > 0
          ? (slices ?? []).map((s) => s.text as string).join("\n\n")
          : (lesson.transcript as string);


      try {
        const result = await generateJson({
          model: questionsModel,
          // Sual modeli yuklu olanda esas modele kecilir.
          fallbackModel: env.GEMINI_MODEL,
          timeoutMs: CALL_TIMEOUT_MS,
          // VIDEO GONDERILMIR — yalniz metn, anlayislar ve sekil yazilari.
          //
          // OLCULDU (07.12.2026 axsam, ders 29, EYNI veri):
          //   video ile, ana model:  iki defe 240 sn vaxt heddi, sonra
          //                          1 sual geldi, o da yararsiz idi -> 0 sual
          //   videosuz, flash-lite:  14.1 sn, 8.0k girdi tokeni, 19 sual,
          //                          19-u da YARARLI, heç biri atilmadi
          //
          // Niye video lazim deyil: bu addima gelende dersin soze-soz
          // metni, anlayislari (vaxt damgasi ile) ve kadr yazilari onsuz
          // da hazirdir — ucu de videodan cixarilmisdi. Videonu UCUNCU
          // defe gondermek eyni melumati tekrar alirdi, hem de pulsuz
          // katmanin en bahali hissesi ile.
          parts: [
            {
              text: buildPrompt({
                concepts: currentGroup.map((c) => ({
                  name: c.name as string,
                  description: c.description as string,
                  timestamp_seconds: Number(c.timestamp_seconds),
                })),
                // Video yoxdur, ona gore aralig mehdudiyyeti de yoxdur:
                // butun kadr yazilari verilir, model hansini isletmeyi
                // ozu secir.
                frames,
                transcript,
                rangeStart,
                rangeEnd,
              }),
            },
          ],
          responseSchema,
          // Suallarda bir az cesid lazimdir, amma uydurma yox.
          temperature: 0.4,
        });

        const parsed = z.object({ questions: z.array(z.unknown()) }).safeParse(result);
        if (!parsed.success) throw new GeminiError("Suallar gozlenilen formatda deyil", 502);

        const conceptByName = new Map(
          currentGroup.map((c) => [
            (c.name as string).trim().toLowerCase(),
            {
              id: c.id as string,
              topic_id: (c.topic_id as string | null) ?? null,
              timestamp_seconds: Number(c.timestamp_seconds),
            },
          ]),
        );

        const rows: Row[] = [];
        let dropped = 0;
        // Niye atildi — toplu sayilir. Olculdu (07.12.2026): ders 29-da
        // "yazilir=0 atilir=1" gorundu, amma sebeb bilinmirdi ve
        // taparkən log yox idi. Sebebler SAY olaraq yazilir, sualin
        // metni yazilmir: loglar Vercel-de qalir.
        const reasons: Record<string, number> = {};
        const drop = (why: string) => {
          dropped++;
          reasons[why] = (reasons[why] ?? 0) + 1;
        };

        // `c1` -> 0, `c2` -> 1 ... Etiket esas yoldur, ad ehtiyatdir.
        const byRef = (ref: string | undefined) => {
          if (!ref) return undefined;
          const m = /^\s*\[?\s*c\s*(\d{1,2})\s*\]?\s*$/i.exec(ref);
          if (!m) return undefined;
          const c = currentGroup[Number(m[1]) - 1];
          if (!c) return undefined;
          return {
              id: c.id as string,
              topic_id: (c.topic_id as string | null) ?? null,
              timestamp_seconds: Number(c.timestamp_seconds),
            };
        };

        /**
         * Adi muqayiseye hazirlayir: kicik herf, diakritikler ASCII-ye,
         * herf-reqemden basqa her sey atilir.
         *
         * NIYE lazimdir: model adi oz sozleri ile yazir. "Sirnaqli
         * (Inkjet) printerler" yerine "Sirnaqli printerler" yaza biler —
         * berabərlik tutmur, amma icindelik tutur.
         */
        const words = (v: string) =>
          v
            .toLowerCase()
            .replace(/ə/g, "e").replace(/ı/g, "i").replace(/ş/g, "s")
            .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ü/g, "u")
            .replace(/ö/g, "o").replace(/İ/g, "i")
            .split(/[^a-z0-9]+/)
            .filter((w) => w.length > 1);

        const wordList = currentGroup.map((c) => ({
          set: new Set(words(c.name as string)),
          value: {
              id: c.id as string,
              topic_id: (c.topic_id as string | null) ?? null,
              timestamp_seconds: Number(c.timestamp_seconds),
            },
        }));

        /**
         * Son sans: SOZLERE gore uygunlasdirma.
         *
         * Model adi qisaldib yaza biler: "Sirnaqli (Inkjet) printerler"
         * yerine "Sirnaqli printerler". Herfi-herfine muqayise bunu
         * tutmur, sozler isə tutur: modelin sozleri anlayisin sozlerinin
         * icinde (ve ya tersine) tam yerlesirse uygundur.
         */
        const byFuzzy = (name: string) => {
          const mine = new Set(words(name));
          if (mine.size === 0) return undefined;
          const fits = (a: Set<string>, b: Set<string>) =>
            [...a].every((w) => b.has(w));
          const hits = wordList.filter((n) => fits(mine, n.set) || fits(n.set, mine));
          // Yalniz BIR anlayisa uyursa qebul edilir. "printerler" kimi
          // umumi bir ad bir nece anlayisa uyur — onda atmaq duzgundur,
          // cunki sualı sehv anlayisa baglamaq analizi korlayar.
          return hits.length === 1 ? hits[0].value : undefined;
        };

        const unmatched: string[] = [];
        for (const item of parsed.data.questions) {
          const ok = rawQuestion.safeParse(item);
          if (!ok.success) {
            drop("sema-uygun-deyil");
            continue;
          }
          // Uc pille: etiket -> tam ad -> yaxinlasdirilmis ad.
          const concept =
            byRef(ok.data.concept_ref) ??
            conceptByName.get(ok.data.concept_name.trim().toLowerCase()) ??
            byFuzzy(ok.data.concept_name);
          if (!concept) {
            // Ne etiket, ne ad tutdu. Deyeri jurnala yaziriq — yoxsa
            // sebebi tapmaq mumkun olmur (07.12.2026-da tam bu oldu).
            if (unmatched.length < 3) {
              unmatched.push(`ref=${ok.data.concept_ref ?? "-"} ad=${ok.data.concept_name}`);
            }
            drop("anlayis-uygun-deyil");
            continue;
          }
          const row = toRow(ok.data, id, concept, frameIds, duration);
          if (!row) {
            drop(`yararsiz-${ok.data.type}`);
            continue;
          }
          rows.push(row);
        }

        if (unmatched.length > 0) {
          console.warn("[questions] uygun gelmeyen anlayislar: %s", unmatched.join(" | "));
        }

        // Nov payi da yazilir: "en azi uc open", "en coxu besde bir
        // true_false" qaydalarinin tutub-tutmadigini ancaq bu gorsedir.
        const byType: Record<string, number> = {};
        for (const r of rows) byType[r.type] = (byType[r.type] ?? 0) + 1;

        console.info(
          "[questions] lesson=%s qrup=%d/%d geldi=%d yazilir=%d atilir=%d nov=%s%s",
          id,
          g + 1,
          groups.length,
          parsed.data.questions.length,
          rows.length,
          dropped,
          JSON.stringify(byType),
          dropped > 0 ? " sebeb=" + JSON.stringify(reasons) : "",
        );

        if (rows.length > 0) {
          const { error } = await supabase.from("questions").insert(rows);
          if (error) throw new GeminiError(`Suallar yazila bilmedi: ${error.message}`, 500);
        }

        await recordGeminiUsage("questions", id, true);

        g++;
        att = 1;

        // Dovre uzun surur: kilid kohnelmesin.
        if (g < groups.length && !(await renewRun("questions", id, runId))) {
          console.warn("[questions] zencir evezlenib, dovre dayanir: lesson=%s", id);
          return;
        }
      } catch (err) {
        console.error(
          "[questions] lesson=%s qrup=%d cehd=%d xeta=%s",
          id, g, att, err instanceof Error ? err.message : err,
        );
        await recordGeminiUsage("questions", id, false);

        const status = err instanceof GeminiError ? err.status : 500;
        const dailyQuota = err instanceof GeminiError && err.dailyQuota;
        const retryable = !dailyQuota && (status === 429 || status >= 500);

        if (retryable && att < MAX_ATTEMPTS) {
          await new Promise((r) => setTimeout(r, RETRY_WAIT_MS));
          att++;
          // Vaxt varsa EYNI cagirisda yeniden cehd edirik.
          if (Date.now() < deadline) continue;
          break;
        }

        await markFailed(id, runId, dailyQuota ? az.errors.dailyLimit : az.common.error);
        return;
      }

      if (Date.now() >= deadline) break;
    }

    if (g >= groups.length) {
      await finish(id, lesson.gemini_file_name as string | null, runId);
      return;
    }

    // Yalniz BURADA ozumuzu cagiririq — qrup basina yox, vaxt bitende.
    console.log("[questions] lesson=%s vaxt doldu, qrup %d-den davam", id, g);
    if (!(await chainNext(origin, id, g, att, runId))) {
      await markFailed(id, runId, az.common.error);
    }
  });

  return NextResponse.json({ group, total: groups.length, accepted: true });
}

/**
 * Butun qruplar bitdi: ders hazirdir. Gemini-deki video artiq lazim deyil,
 * silinir (onsuz da 48 saatde ozu silinirdi).
 */
async function finish(
  lessonId: string,
  geminiFileName: string | null,
  runId: string | null,
): Promise<void> {
  const supabase = getAdminSupabase();

  const { count } = await supabase
    .from("questions")
    .select("id", { count: "exact", head: true })
    .eq("lesson_id", lessonId);

  // Hec sual alinmayibsa "hazir" demek yalan olardi.
  if (!count) {
    await supabase
      .from("lessons")
      .update({
        status: "failed",
        failed_step: "questions",
        error_message: az.common.error,
      })
      .eq("id", lessonId);
    await releaseRun("questions", lessonId, runId);
    return;
  }

  await supabase
    .from("lessons")
    .update({
      status: "ready",
      failed_step: null,
      error_message: null,
      questions_run_id: null,
      questions_lock_at: null,
    })
    .eq("id", lessonId);

  if (geminiFileName) {
    try {
      await deleteFile(geminiFileName);
    } catch (err) {
      // Silinmese de ders hazirdir; fayl 48 saatde ozu gedir.
      console.warn("[questions] Gemini fayli silinmedi: %s", err);
    }
  }
}
