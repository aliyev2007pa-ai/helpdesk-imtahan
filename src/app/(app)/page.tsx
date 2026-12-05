import Link from "next/link";
import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";
import { QuickExamButtons } from "@/components/QuickExamButtons";
import { requireUser } from "@/lib/auth";
import { getServerSupabase, getAdminSupabase } from "@/lib/supabase/server";
import { countMistakes } from "@/lib/exam/build";

/**
 * Esas sehife.
 *
 * "Umumi bilik" ve "Yoxlanilmis suallar" faizleri Faz 6-da (`get_analytics`)
 * dolacaq; burada hele "—" gorunur. Son imtahan ve sehv sayaci isleyir.
 */
export default async function HomePage() {
  const user = await requireUser();
  const supabase = await getServerSupabase();

  const { data: lastExam } = await supabase
    .from("exams")
    .select("id, score_percent, finished_at")
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Sehv sayaci service role ile hesablanir: `questions` cedvelini telebe
  // oxuya bilmir, amma oz tekrar qutulari onundur.
  const mistakeCount = user.ok ? await countMistakes(getAdminSupabase(), user.userId) : 0;

  return (
    <div className="space-y-3">
      <PageTitle>{az.home.title}</PageTitle>

      <Card>
        <p className="text-sm text-ink-soft">{az.home.overallKnowledge}</p>
        <p className="mt-1 font-serif text-4xl font-semibold text-ink">—</p>
        <p className="mt-1 text-xs text-ink-soft">{az.home.coverage}: —</p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-sm text-ink-soft">{az.home.lastExam}</p>
          <p className="mt-1 font-serif text-2xl text-ink">
            {lastExam && typeof lastExam.score_percent === "number"
              ? `${Math.round(lastExam.score_percent as number)}%`
              : "—"}
          </p>
          {!lastExam ? (
            <p className="mt-1 text-xs text-ink-soft">{az.home.noExamYet}</p>
          ) : null}
        </Card>
        <Card>
          <p className="text-sm text-ink-soft">{az.home.myMistakes}</p>
          <p className="mt-1 font-serif text-2xl text-ink">{mistakeCount}</p>
        </Card>
      </div>

      <div className="grid gap-2">
        <Link
          href="/dersler/yeni"
          prefetch
          className="flex h-12 items-center justify-center rounded-card bg-teal font-semibold text-surface"
        >
          {az.home.quickNewLesson}
        </Link>
        <QuickExamButtons mistakeCount={mistakeCount} />
      </div>
    </div>
  );
}
