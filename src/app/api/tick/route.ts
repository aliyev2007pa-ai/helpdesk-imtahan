import { NextResponse } from "next/server";
import { matchesInternalKey } from "@/lib/internal-key";
import { getAdminSupabase } from "@/lib/supabase/server";
import { startQuestions } from "@/lib/pipeline/start-questions";
import { selfOrigin } from "@/lib/self-origin";
import { env } from "@/lib/env";

/**
 * YARIMCIQ QALMIS DERSI DAVAM ETDIRIR.
 *
 * Bunu Supabase-in oz zamanlayicisi (pg_cron) her deqiqe cagirir, ona
 * gore istifadecinin telefonunun aciq olmasina ehtiyac yoxdur.
 *
 * Niye lazim oldu (olculdu 07-09.12.2026):
 *  1. Emal addimlari bir-birini OZ-OZUNE cagirir (tehlil -> metn -> suallar).
 *     Vercel bu zenciri bir yerden sonra kesir: `HTTP 508 Loop Detected`.
 *     Zencir sessizce dayanir, ders ilisib qalir.
 *  2. Gemini bezen "mesgulem" (503) ve ya "gunluk hed doldu" (429) deyir.
 *     Onda ders `failed` olur ve istifadeci elle "yeniden basla" basmali
 *     idi. Ders 29 tam bu sebebden iki gun gozledi.
 *
 * Brauzerden gelen istek sifirdan yeni zencirdir, ona gore sehife aciq
 * olanda `LessonStatusRefresher` eyni isi gorur. Bu uc hemin isi telefon
 * BAGLI olanda da gorur.
 *
 * Xerc: isleyen bir ders ucun cagiris addimin KILIDINE dusur ve Gemini-ye
 * hec ne getmir — yani pulsuz. Yalniz hequiqeten dusmus ders ucun yeni
 * cagiris olur, o da `auto_resume_count` ile 5 defe ile mehdudlasir.
 */

/** Isleyen ders bu muddet hereketsiz qalsa zencir qirilmis sayilir. */
const STALL_MINUTES = 4;
/** Dusmus dersi bu muddetden tez tekrarlamiriq. */
const FAILED_RETRY_MINUTES = 10;
/** Bir ders ucun en cox bu qeder avtomatik cehd. */
const MAX_AUTO_RESUME = 5;

/** Emal davam edirken ola bilen veziyyetler. */
const WORKING = ["analyzing", "capturing_frames", "generating_questions"];

type Lesson = {
  id: string;
  lesson_number: number;
  status: string;
  failed_step: string | null;
  transcript: string | null;
  auto_resume_count: number;
  gemini_file_expires_at: string | null;
};

async function handle(request: Request) {
  if (!matchesInternalKey(request.headers.get("x-internal-key"))) {
    // Daxili uc: kenardan kim oldugunu bildirmirik.
    return NextResponse.json({ error: "no" }, { status: 404 });
  }

  const supabase = getAdminSupabase();
  const now = new Date();
  const stalledBefore = new Date(
    now.getTime() - STALL_MINUTES * 60_000,
  ).toISOString();
  const failedBefore = new Date(
    now.getTime() - FAILED_RETRY_MINUTES * 60_000,
  ).toISOString();

  // Iki hal axtaririq, ikisi de "hereketsiz qalmis" olmalidir.
  const [working, failed] = await Promise.all([
    supabase
      .from("lessons")
      .select(
        "id, lesson_number, status, failed_step, transcript, auto_resume_count, gemini_file_expires_at",
      )
      .in("status", WORKING)
      .lt("updated_at", stalledBefore)
      .order("updated_at", { ascending: true })
      .limit(1),
    supabase
      .from("lessons")
      .select(
        "id, lesson_number, status, failed_step, transcript, auto_resume_count, gemini_file_expires_at",
      )
      .eq("status", "failed")
      .in("failed_step", ["transcript", "questions"])
      .lt("auto_resume_count", MAX_AUTO_RESUME)
      .lt("updated_at", failedBefore)
      .order("updated_at", { ascending: true })
      .limit(1),
  ]);

  // Isleyen ders ONCE: onu davam etdirmek daha ucuzdur (kilid tutursa
  // Gemini-ye hec ne getmir).
  const lesson = ((working.data?.[0] ?? failed.data?.[0]) ?? null) as Lesson | null;

  if (!lesson) {
    return NextResponse.json({ done: true, resumed: null });
  }

  const origin = selfOrigin(request);

  // Metn hazir deyilse ONCE o. Metn videodan cixarilir, ona gore
  // Gemini-deki fayl hele durmalidir.
  if (!lesson.transcript) {
    const fileAlive =
      !!lesson.gemini_file_expires_at &&
      new Date(lesson.gemini_file_expires_at) > now;

    if (!fileAlive) {
      // Video Google-da 48 saat qalir, muddet bitib. Serverde edile
      // bilecek bir sey yoxdur: istifadeci videonu yeniden yuklemelidir.
      // Sayaci sonuna qaldiririq ki, hər deqiqe yeniden yoxlanmasin.
      await supabase
        .from("lessons")
        .update({ auto_resume_count: MAX_AUTO_RESUME })
        .eq("id", lesson.id);
      console.info(
        "[tick] ders %d: video muddeti bitib, davam etdirile bilmir",
        lesson.lesson_number,
      );
      return NextResponse.json({ resumed: null, reason: "videoExpired" });
    }

    await bump(supabase, lesson);
    const ok = await post(origin, `/api/lessons/${lesson.id}/transcript`);
    console.info(
      "[tick] ders %d: metn davam etdirildi (%s)",
      lesson.lesson_number,
      ok ? "qebul" : "almadi",
    );
    return NextResponse.json({ resumed: "transcript", lessonId: lesson.id, ok });
  }

  // Metn var — suallar. Bu addim artiq videoya ve kadrlara baglı deyil.
  await bump(supabase, lesson);
  const ok = await startQuestions(origin, lesson.id);
  console.info(
    "[tick] ders %d: suallar davam etdirildi (%s)",
    lesson.lesson_number,
    ok ? "qebul" : "almadi",
  );
  return NextResponse.json({ resumed: "questions", lessonId: lesson.id, ok });
}

/** Sayaci yalniz DUSMUS ders ucun artiririq (bax basliqdaki izah). */
async function bump(
  supabase: ReturnType<typeof getAdminSupabase>,
  lesson: Lesson,
): Promise<void> {
  if (lesson.status !== "failed") return;
  await supabase
    .from("lessons")
    .update({ auto_resume_count: lesson.auto_resume_count + 1 })
    .eq("id", lesson.id);
}

async function post(origin: string, path: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-key": env.INTERNAL_TASK_KEY,
      },
      body: JSON.stringify({}),
    });
    return res.ok;
  } catch (err) {
    console.error("[tick] catmaq olmadi %s: %s", path, err);
    return false;
  }
}

// pg_net hem GET, hem POST gondere biler — ikisini de qebul edirik.
export const GET = handle;
export const POST = handle;
