import Link from "next/link";
import { getServerSupabase } from "@/lib/supabase/server";
import { Card, PageTitle } from "@/components/ui";
import { StartExamForm } from "@/components/StartExamForm";
import { az } from "@/lib/i18n/az";

/** Imtahan basligi: Faz 4-de yalniz "Tek ders" isleyir (plan Faz 4 addim 2). */
export default async function ExamStartPage() {
  const supabase = await getServerSupabase();

  // Yalniz hazir dersler imtahana girir (Bolum 6.4): istifadeci
  // yuklemediyi dersden sual gormemelidir.
  const { data: lessons } = await supabase
    .from("lessons")
    .select("id, lesson_number, title")
    .eq("status", "ready")
    .order("lesson_number", { ascending: true });

  // Yarimciq imtahan varsa onu davam etdirmeyi teklif edirik: sual
  // siyahisi sabitlendiyi ucun eyni imtahan eyni sira ile davam edir.
  const { data: unfinished } = await supabase
    .from("exams")
    .select("id, started_at, question_ids")
    .is("finished_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const ready = (lessons ?? []).map((l) => ({
    id: l.id as string,
    lessonNumber: l.lesson_number as number,
    title: (l.title as string | null) ?? null,
  }));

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
        {ready.length === 0 ? (
          <p className="text-sm text-ink-soft">{az.exam.noReadyLesson}</p>
        ) : (
          <StartExamForm lessons={ready} />
        )}
      </Card>

      {/* Bu iki rejim Faz 5-de acilir. */}
      {[az.exam.modeMixed, az.exam.modeMistakes].map((mode) => (
        <Card key={mode} className="flex items-center justify-between opacity-60">
          <span className="font-semibold text-ink">{mode}</span>
          <span className="text-sm text-ink-soft">{az.exam.modeNotReady}</span>
        </Card>
      ))}
    </div>
  );
}
