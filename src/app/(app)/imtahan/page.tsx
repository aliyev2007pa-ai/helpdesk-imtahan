import Link from "next/link";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { Card, PageTitle } from "@/components/ui";
import { StartExamForm } from "@/components/StartExamForm";
import { countMistakes } from "@/lib/exam/build";
import { requireUser } from "@/lib/auth";
import { az } from "@/lib/i18n/az";

/** Imtahan basligi: uc rejim de buradan baslayir (Bolum 6.4). */
export default async function ExamStartPage() {
  const supabase = await getServerSupabase();
  const user = await requireUser();

  // Yalniz hazir dersler imtahana girir (Bolum 6.4): istifadeci
  // yuklemediyi dersden sual gormemelidir.
  const [{ data: lessons }, { data: unfinished }] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, lesson_number, title")
      .eq("status", "ready")
      .order("lesson_number", { ascending: true }),
    // Yarimciq imtahan varsa onu davam etdirmeyi teklif edirik: sual
    // siyahisi sabitlendiyi ucun eyni imtahan eyni sira ile davam edir.
    supabase
      .from("exams")
      .select("id, started_at, question_ids")
      .is("finished_at", null)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const ready = (lessons ?? []).map((l) => ({
    id: l.id as string,
    lessonNumber: l.lesson_number as number,
    title: (l.title as string | null) ?? null,
  }));

  // Sehv sayaci service role ile hesablanir: `questions` cedvelini
  // telebe oxuya bilmir, amma oz tekrar qutulari onundur.
  const mistakeCount = user.ok ? await countMistakes(getAdminSupabase(), user.userId) : 0;

  const hasLessons = ready.length > 0;

  return (
    <div className="space-y-3">
      <PageTitle>{az.exam.title}</PageTitle>

      {unfinished ? (
        <Card className="space-y-2">
          <p className="text-sm text-ink-soft">
            {az.exam.resume} ({(unfinished.question_ids as string[]).length}{" "}
            {az.lessons.questionCount})
          </p>
          <Link
            href={`/imtahan/${unfinished.id}`}
            prefetch
            className="flex h-11 items-center justify-center rounded-card bg-teal font-medium text-surface"
          >
            {az.exam.continueExam}
          </Link>
        </Card>
      ) : null}

      <Card className="space-y-3">
        <h2 className="font-serif text-lg font-semibold text-ink">{az.exam.modeLesson}</h2>
        {hasLessons ? (
          <StartExamForm mode="lesson" lessons={ready} />
        ) : (
          <p className="text-sm text-ink-soft">{az.exam.noReadyLesson}</p>
        )}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-serif text-lg font-semibold text-ink">{az.exam.modeMixed}</h2>
        {hasLessons ? (
          <StartExamForm mode="mixed" lessons={ready} />
        ) : (
          <p className="text-sm text-ink-soft">{az.exam.noReadyLesson}</p>
        )}
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg font-semibold text-ink">
            {az.exam.modeMistakes}
          </h2>
          <span className="rounded-full bg-cream px-2 py-0.5 text-sm text-ink-soft">
            {mistakeCount}
          </span>
        </div>
        {mistakeCount > 0 ? (
          <StartExamForm mode="mistakes" lessons={ready} mistakeCount={mistakeCount} />
        ) : (
          <p className="text-sm text-ink-soft">{az.exam.noMistakes}</p>
        )}
      </Card>
    </div>
  );
}
