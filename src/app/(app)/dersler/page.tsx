import Link from "next/link";
import { getServerSupabase } from "@/lib/supabase/server";
import { Card, EmptyState, PageTitle } from "@/components/ui";
import { az } from "@/lib/i18n/az";

type LessonRow = {
  id: string;
  lesson_number: number;
  title: string | null;
  status: keyof typeof az.lessons.status;
};

export default async function LessonsPage() {
  const supabase = await getServerSupabase();

  const [{ data: lessons }, { data: user }] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, lesson_number, title, status")
      .order("lesson_number", { ascending: true }),
    supabase.auth.getUser(),
  ]);

  let isAdmin = false;
  if (user?.user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.user.id)
      .maybeSingle();
    isAdmin = profile?.role === "admin";
  }

  const rows = (lessons ?? []) as LessonRow[];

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

      {rows.length === 0 ? (
        <EmptyState
          text={isAdmin ? az.lessons.emptyAdmin : az.lessons.emptyStudent}
        />
      ) : (
        <ul className="space-y-2">
          {rows.map((lesson) => (
            <li key={lesson.id}>
              <Link href={`/dersler/${lesson.id}`} prefetch className="block">
                <Card className="flex items-center gap-3 transition-colors hover:border-teal">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cream font-serif text-sm font-semibold text-ink">
                    {lesson.lesson_number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink">
                      {lesson.title ?? `${az.pipeline.lesson} ${lesson.lesson_number}`}
                    </span>
                    <span className="block text-xs text-ink-soft">
                      {az.lessons.status[lesson.status] ?? lesson.status}
                    </span>
                  </span>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
