import { notFound } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase/server";
import { verifiedUserId } from "@/lib/supabase/claims";
import { env } from "@/lib/env";
import { Card, PageTitle } from "@/components/ui";
import { LessonStatusRefresher } from "@/components/LessonStatusRefresher";
import { RetryAnalyzeButton } from "@/components/RetryAnalyzeButton";
import { ResumeTranscriptButton } from "@/components/ResumeTranscriptButton";
import { ResumeQuestionsButton } from "@/components/ResumeQuestionsButton";
import { ReselectVideoButton } from "@/components/ReselectVideoButton";
import { EditLessonTitle } from "@/components/EditLessonTitle";
import { FrameGallery, type GalleryFrame } from "@/components/FrameGallery";
import { QuestionList, type AdminQuestion } from "@/components/QuestionList";
import { StartLessonExamButton } from "@/components/StartLessonExamButton";
import { az } from "@/lib/i18n/az";

type Status = keyof typeof az.lessons.status;

function mmss(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default async function LessonPage({ params }: PageProps<"/dersler/[id]">) {
  const { id } = await params;
  const supabase = await getServerSupabase();

  // ROL: `rpc("is_admin")` ISLEMIRDI — hemin funksiya `private` semada,
  // PostgREST ise yalniz `public`-i acir (bax `dersler/page.tsx`).
  // Rol artiq `profiles`-den oxunur. `verifiedUserId` ag cagirisi etmir.
  const userId = await verifiedUserId(supabase, env.NEXT_PUBLIC_SUPABASE_URL);

  // BUTUN mustaqil sorgular bir dalgada gedir (olculdu 07.12.2026):
  // evvel ders -> 5-lik dalga -> getUser -> profiles -> imzali unvanlar
  // -> suallar seklinde ALTI ardicil gedis-gelis var idi. Indi iki
  // dalga: burada 7 paralel sorgu, asagida 2.
  const [
    { data: lesson },
    { data: concepts },
    { count: frameCount },
    { count: segmentCount },
    { data: lastSegment },
    { data: frameRows },
    { data: profile },
    { data: analytics },
  ] = await Promise.all([
    supabase
      .from("lessons")
      .select(
        "id, lesson_number, title, summary, transcript, duration_seconds, status, error_message, failed_step, gemini_file_expires_at, frames_captured_at",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("concepts")
      .select("id, name, description, timestamp_seconds, topics(name)")
      .eq("lesson_id", id)
      .order("timestamp_seconds", { ascending: true }),
    supabase.from("frames").select("id", { count: "exact", head: true }).eq("lesson_id", id),
    supabase
      .from("transcript_segments")
      .select("id", { count: "exact", head: true })
      .eq("lesson_id", id),
    supabase
      .from("transcript_segments")
      .select("created_at")
      .eq("lesson_id", id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("frames")
      .select("id, caption, timestamp_seconds, storage_path")
      .eq("lesson_id", id)
      .order("timestamp_seconds", { ascending: true }),
    userId
      ? supabase.from("profiles").select("role").eq("id", userId).maybeSingle()
      : Promise.resolve({ data: null }),
    // Sual sayi (dersden / AI). Telebe `questions` cedvelini oxuya
    // bilmir — orada dogru cavablar var — ona gore sayi RPC-den gelir.
    supabase.rpc("get_analytics"),
  ]);

  if (!lesson) notFound();

  // Suallar siyahisinda dogru cavablar var: yalniz admine gosterilir.
  const isAdmin = (profile as { role?: string } | null)?.role === "admin";

  // Sual sayi: plan Bolum 3 bunu HER kesin gormesini isteyir (telebe de).
  // `get_analytics()` yalniz `status = 'ready'` derslerin suallarini sayir.
  const lessonStat = (
    (analytics as {
      lessons?: { id: string; total: number; fromLesson: number; fromAi: number }[];
    } | null)?.lessons ?? []
  ).find((l) => l.id === lesson.id);

  const status = lesson.status as Status;
  const working = status !== "ready" && status !== "failed";

  // Video Google-da 48 saat qalir: muddet bitmeyibse tehlili yeniden
  // islede bilerik, butun faylı yeniden yuklemeden.
  const fileAlive =
    !!lesson.gemini_file_expires_at &&
    new Date(lesson.gemini_file_expires_at as string) > new Date();
  // Video Google-da durdugu muddetce tehlili yeniden islede bilerik.
  // Ders bitmeyibse duyme gorunur: "capturing_frames"de ilisib qalmis
  // ders de bura girir — evvelki kodla tehlil yarimciq bitmis ola biler.
  const canRetryAnalyze = fileAlive && status !== "ready" && status !== "uploading";

  // Sual addimi tek basina yeniden islede bilerik: metn, anlayislar ve
  // kadrlar hazirdirsa butun tehlili tekrarlamagin menasi yoxdur.
  // Olculdu (07.12.2026): ders 29-da tam bu hal yarandi — Gemini sual
  // modeli 503 verdi, ders `failed` qaldi ve yeganə duyme butun
  // tehlili yeniden edirdi.
  //
  // 09.12.2026: `frames_captured_at` serti goturuldu. Suallar artiq
  // kadrlari gozlemir (bax sual ucu), ona gore kadri olmayan ders de
  // buradan davam etdirile biler. Hemcinin `fileAlive` serti goturuldu:
  // suallar videosuz uredilir, Gemini-deki faylin muddeti bitse de
  // transkript ve anlayislar bazadadir.
  const questionsStepStuck =
    isAdmin && status !== "ready" && !!lesson.transcript && (concepts?.length ?? 0) > 0;


  // --- Sekiller -----------------------------------------------------------
  // Kova gizlidir: unvanlar imzalanir. Bir saat kifayetdir, sehife onsuz da
  // her istekde yeniden qurulur.
  const withPath = (frameRows ?? []).filter((f) => f.storage_path);

  // IKINCI (ve sonuncu) dalga: imzali unvanlar ve suallar birlikde.
  // Ikisi bir-birinden asili deyil, ardicil gozlemeye ehtiyac yoxdur.
  const [{ data: signed }, { data: questionRows }] = await Promise.all([
    withPath.length > 0
      ? supabase.storage.from("frames").createSignedUrls(
          withPath.map((f) => f.storage_path as string),
          60 * 60,
        )
      : Promise.resolve({ data: null }),
    isAdmin
      ? supabase
          .from("questions")
          .select(
            "id, type, source, difficulty, prompt, options, correct_answer, explanation, evidence_seconds, is_active, topics(name)",
          )
          .eq("lesson_id", id)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: null }),
  ]);

  const urlByPath = new Map(
    (signed ?? []).map((u) => [u.path ?? "", u.signedUrl as string]),
  );
  const gallery: GalleryFrame[] = withPath
    .map((f) => ({
      id: f.id as string,
      url: urlByPath.get(f.storage_path as string) ?? "",
      caption: (f.caption as string | null) ?? null,
      timestampSeconds: Number(f.timestamp_seconds),
    }))
    .filter((f) => f.url);

  const framesTotal = frameRows?.length ?? 0;
  const framesDone = withPath.length;
  // Kadrlar yalniz brauzerde kesile biler; sehife baglanibsa yarimciq qalir.
  const canReselectVideo = framesTotal > 0 && framesDone < framesTotal;

  // --- Suallar (yalniz admin gorur: burada dogru cavablar da var) ---------
  const questions: AdminQuestion[] = (questionRows ?? []).map((q) => {
    const topic = Array.isArray(q.topics) ? q.topics[0] : q.topics;
    return {
      id: q.id as string,
      type: q.type as AdminQuestion["type"],
      source: q.source as AdminQuestion["source"],
      difficulty: q.difficulty as AdminQuestion["difficulty"],
      prompt: q.prompt as string,
      options: (q.options as string[] | null) ?? null,
      correctAnswer: q.correct_answer,
      explanation: q.explanation as string,
      evidenceSeconds: (q.evidence_seconds as number | null) ?? null,
      isActive: q.is_active as boolean,
      topicName: (topic?.name as string | undefined) ?? null,
    };
  });

  // Mətn dilimlere bolunur (10 deqiqelik). Bir hissesi hazirdirsa, hamisini
  // yeniden etmek lazim deyil — qaldigi yerden davam etmek olar.
  const SEGMENT_SECONDS = 600;
  const segmentTotal = lesson.duration_seconds
    ? Math.max(1, Math.ceil((lesson.duration_seconds as number) / SEGMENT_SECONDS))
    : 0;
  const segmentsDone = segmentCount ?? 0;
  const transcriptPartial =
    fileAlive && !lesson.transcript && segmentsDone > 0 && segmentsDone < segmentTotal;

  // Zencir saglam islediyi muddetce duymeni gostermirik — yoxsa istifadeci
  // basar ve ikinci zencir baslar. Normalda her ~60-90 saniyede bir dilim
  // gelir; 503 firtinasinda bu ara uzanir, ona gore hed genis tutuldu.
  // "failed" halinda ise derhal gosterilir.
  const STALL_MS = 8 * 60_000;
  const lastSegmentAt = lastSegment?.created_at
    ? new Date(lastSegment.created_at as string).getTime()
    : 0;
  // `new Date()` isledilir, `Date.now()` yox: sehife onsuz da her istekde
  // yeniden qurulur (bax `connection()`), amma lint qaydasi `Date.now`-u
  // tutur. Yuxarida `fileAlive` de eyni sekilde yazilib.
  const stalled =
    status === "failed" || new Date().getTime() - lastSegmentAt > STALL_MS;
  const canResumeTranscript = transcriptPartial && stalled;

  return (
    <div className="space-y-3">
      <LessonStatusRefresher
        active={working}
        lessonId={lesson.id}
        // Sual zenciri Vercel-in 508-i ucbatindan ilisirse brauzer onu
        // diriltsin. Yalniz admin: sual ucu admin isteyir.
        nudgeQuestionsFor={
          isAdmin && status === "generating_questions" ? lesson.id : undefined
        }
      />

      <PageTitle>
        {lesson.title ?? `${az.pipeline.lesson} ${lesson.lesson_number}`}
      </PageTitle>

      {/* "BU DERSDEN IMTAHAN" — sehifenin EN BASINDA.
          Istifadeci (07.12 ve 09.12.2026) iki defe "izlediyim dersden
          imtahan vere bilmirem, duyme yoxdur" dedi. Iki sebeb vardi:
          (1) duyme asagida, hulase ve anlayislardan sonra idi — telefonda
          gorunmek ucun cox asagi sursurmek lazim gelirdi;
          (2) gorunme serti `get_analytics()` RPC-sinden gelen sual sayina
          baglanmisdi — o cagiri bir sebebden dusse duyme sessizce yox
          olurdu.
          Artiq sert `status = 'ready'`-dir: bu deyer `lessons` cedvelinde
          durur, her kes oxuya bilir ve emal hatti dersi yalniz suallar
          yazildiqdan SONRA "ready" edir. Sual tapilmasa `/api/exams`
          onsuz da xeta qaytarir ve duyme onu ekranda yazir. */}
      {status === "ready" ? (
        <StartLessonExamButton
          lessonId={lesson.id}
          label={az.lessons.examFromLesson}
          big
        />
      ) : null}

      {/* Gemini basligi bezen yarimciq cixarir — admin duzelde biler. */}
      {isAdmin ? (
        <EditLessonTitle lessonId={lesson.id} current={lesson.title as string | null} />
      ) : null}

      <Card className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="text-ink-soft">
          {az.pipeline.lesson} {lesson.lesson_number}
        </span>
        <span className={status === "failed" ? "text-rust" : "text-teal"}>
          {az.lessons.status[status] ?? status}
        </span>
        {lesson.duration_seconds ? (
          <span className="text-ink-soft">{mmss(lesson.duration_seconds)}</span>
        ) : null}
        {frameCount ? (
          <span className="text-ink-soft">
            {frameCount} {az.lessons.frames.toLowerCase()}
          </span>
        ) : null}
        {lessonStat && lessonStat.total > 0 ? (
          <span className="text-ink-soft">
            {lessonStat.total} {az.lessons.questionCount}
            {lessonStat.fromAi > 0
              ? ` (${lessonStat.fromLesson} ${az.lessons.fromLesson} · ${lessonStat.fromAi} ${az.lessons.fromAi})`
              : ""}
          </span>
        ) : null}
      </Card>

      {/* Duyme yuxaridadir. Burada yalniz SEBEB yazilir: ders hazir
          deyilse ekran susmasin, istifadeci duymeni axtarmasin. */}
      {status !== "ready" && !working ? (
        <Card className="text-sm text-ink-soft">{az.lessons.noQuestionsYet}</Card>
      ) : null}

      {status === "failed" && lesson.error_message ? (
        <Card className="border-rust text-sm text-rust">{lesson.error_message}</Card>
      ) : null}

      {canResumeTranscript ? (
        <Card className="space-y-2">
          <ResumeTranscriptButton
            lessonId={lesson.id}
            done={segmentsDone}
            total={segmentTotal}
          />
        </Card>
      ) : null}

      {canReselectVideo ? (
        <Card className="space-y-2">
          <ReselectVideoButton
            lessonId={lesson.id}
            done={framesDone}
            total={framesTotal}
          />
        </Card>
      ) : null}

      {questionsStepStuck ? (
        <Card className="space-y-2">
          <p className="text-sm text-ink-soft">{az.lessons.buildQuestionsHint}</p>
          <ResumeQuestionsButton lessonId={lesson.id} />
        </Card>
      ) : null}

      {canRetryAnalyze ? (
        <Card className="space-y-2">
          <p className="text-sm text-ink-soft">{az.lessons.retryAnalyzeHint}</p>
          <RetryAnalyzeButton lessonId={lesson.id} />
        </Card>
      ) : null}

      {lesson.summary ? (
        <Card className="space-y-2">
          <h2 className="font-serif text-lg font-semibold text-ink">{az.lessons.summary}</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{lesson.summary}</p>
        </Card>
      ) : null}

      {concepts && concepts.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">{az.lessons.concepts}</h2>
          <ul className="space-y-3">
            {concepts.map((c) => {
              const topic = Array.isArray(c.topics) ? c.topics[0] : c.topics;
              return (
                <li key={c.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-ink">{c.name}</span>
                    {typeof c.timestamp_seconds === "number" ? (
                      <span className="shrink-0 text-xs text-ink-soft">
                        {mmss(c.timestamp_seconds)}
                      </span>
                    ) : null}
                  </div>
                  {topic?.name ? (
                    <span className="mt-1 inline-block rounded-full bg-cream px-2 py-0.5 text-xs text-ink-soft">
                      {topic.name}
                    </span>
                  ) : null}
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{c.description}</p>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {gallery.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">{az.lessons.frames}</h2>
          <FrameGallery frames={gallery} />
        </Card>
      ) : null}

      {isAdmin && questions.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">
            {questions.length} {az.lessons.questionCount}
          </h2>
          <QuestionList questions={questions} />
        </Card>
      ) : null}

      {lesson.transcript ? (
        <Card>
          <details>
            <summary className="cursor-pointer font-serif text-lg font-semibold text-ink">
              {az.lessons.transcript}
            </summary>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
              {lesson.transcript}
            </p>
          </details>
        </Card>
      ) : null}
    </div>
  );
}
