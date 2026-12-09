import Link from "next/link";
import { getServerSupabase } from "@/lib/supabase/server";
import { EmptyState, PageTitle } from "@/components/ui";
import { az } from "@/lib/i18n/az";
import { toneFor } from "@/lib/score";
import { StartLessonExamButton } from "@/components/StartLessonExamButton";
import { DeletableLessonRow } from "@/components/DeletableLessonRow";

type LessonRow = {
  id: string;
  lesson_number: number;
  title: string | null;
  status: keyof typeof az.lessons.status;
};

type LessonStat = {
  id: string;
  total: number;
  answered: number;
  knowledge: number | null;
};

export default async function LessonsPage() {
  const supabase = await getServerSupabase();

  // Uc sorgu da PARALEL. Rol ucun `is_admin()` RPC-si isledilir:
  // evvel `getUser()` + `profiles` sorgusu ARDICIL gedirdi, yeni iki
  // gedis-gelis. RPC tek gedis-gelisdir ve JWT-deki `auth.uid()`-i
  // isledir.
  //
  // Sual sayi ve bilik faizi `get_analytics()`-den gelir (plan Bolum 3:
  // "numara, basliq, durum rozeti, sual sayi, bilik yuzdesi cubugu").
  // Telebe `questions` cedvelini OXUYA BILMIR — orada dogru cavablar var —
  // ona gore sayilar RPC-den gelir.
  const [{ data: lessons }, { data: adminFlag }, { data: analytics }] =
    await Promise.all([
      supabase
        .from("lessons")
        .select("id, lesson_number, title, status")
        .order("lesson_number", { ascending: true }),
      supabase.rpc("is_admin"),
      supabase.rpc("get_analytics"),
    ]);

  const isAdmin = adminFlag === true;
  const rows = (lessons ?? []) as LessonRow[];

  const statRows = ((analytics as { lessons?: LessonStat[] } | null)?.lessons ??
    []) as LessonStat[];
  const stats = new Map(statRows.map((s) => [s.id, s]));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <PageTitle>{az.lessons.title}</PageTitle>
        {isAdmin ? (
          <Link
            href="/dersler/yeni"
            prefetch
            className="mb-4 rounded-card bg-teal px-3 py-2 text-sm font-medium text-surface"
          >
            {az.lessons.newLesson}
          </Link>
        ) : null}
      </div>

      {/* Bas-sax gizli hereketdir: yazilmasa tapilmaz. */}
      {isAdmin && rows.length > 0 ? (
        <p className="text-xs text-ink-soft">{az.lessons.deleteHint}</p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          text={isAdmin ? az.lessons.emptyAdmin : az.lessons.emptyStudent}
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((lesson) => {
            const stat = stats.get(lesson.id);
            const knowledge =
              stat && stat.answered > 0 ? (stat.knowledge ?? 0) : null;
            return (
              <li key={lesson.id}>
                {/* Derse kecid ve imtahan duymesi AYRI-AYRI toxunulur:
                    evveller butun kart bir kecid idi, ona gore icine
                    duyme qoymaq olmurdu. Istifadeci (09.12.2026) iki
                    defe "dersden imtahan vere bilmirem" dedi — artiq
                    duyme siyahida da var, derse girmeye ehtiyac yoxdur.
                    Karti `DeletableLessonRow` cizir: basib saxlayanda
                    cop qutusu cixir (yalniz admin). */}
                <DeletableLessonRow
                  lessonId={lesson.id}
                  lessonLabel={`${az.pipeline.lesson} ${lesson.lesson_number}`}
                  canDelete={isAdmin}
                >
                  <Link
                    href={`/dersler/${lesson.id}`}
                    prefetch
                    className="flex min-w-0 flex-1 items-center gap-3"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cream font-serif text-sm font-semibold text-ink">
                      {lesson.lesson_number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ink">
                        {lesson.title ??
                          `${az.pipeline.lesson} ${lesson.lesson_number}`}
                      </span>
                      <span className="mt-0.5 flex items-center gap-2 text-xs text-ink-soft">
                        <span>{az.lessons.status[lesson.status] ?? lesson.status}</span>
                        {stat && stat.total > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {stat.total} {az.lessons.questionCount}
                            </span>
                          </>
                        ) : null}
                      </span>
                      {/* Bilik yuzdesi cubugu — yalniz bu dersden sual
                          cavablandirilibsa. Cavablanmayan ders ucun bos
                          cubuq gostermek yanlis siqnal verir. */}
                      {knowledge !== null ? (
                        <span className="mt-1.5 flex items-center gap-2">
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-cream">
                            <span
                              className={`block h-full ${toneFor(knowledge)}`}
                              style={{ width: `${knowledge}%` }}
                            />
                          </span>
                          <span className="w-8 shrink-0 text-right text-xs text-ink-soft">
                            {knowledge}%
                          </span>
                        </span>
                      ) : null}
                    </span>
                  </Link>

                  {lesson.status === "ready" ? (
                    <StartLessonExamButton
                      lessonId={lesson.id}
                      label={az.nav.exam}
                    />
                  ) : null}
                </DeletableLessonRow>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
