import Link from "next/link";
import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";
import { QuickExamButtons } from "@/components/QuickExamButtons";
import { getServerSupabase } from "@/lib/supabase/server";
import { toneFor } from "@/lib/score";

/**
 * Esas sehife.
 *
 * Butun reqemler `get_analytics()` RPC-sinden gelir: umumi bilik faizi,
 * kapsam ve sehv sayaci. Hec bir hesab Node terefinde aparilmir.
 */
export default async function HomePage() {
  const supabase = await getServerSupabase();

  // Butun reqemler TEK RPC-den gelir (Bolum 6.5): umumi bilik, kapsam ve
  // sehv sayaci. Son imtahan ayri, amma PARALEL sorgulanir — ardicil
  // gozleme olmasin.
  const [{ data: analytics }, { data: lastExam }, { data: processing }] =
    await Promise.all([
      supabase.rpc("get_analytics"),
      supabase
        .from("exams")
        .select("id, score_percent, finished_at")
        .not("finished_at", "is", null)
        .order("finished_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      // Emal olunan ders varsa esas sehifede gorunsun (plan Bolum 3):
      // istifadeci video yukleyib cixirsa, hansi merhededir deye ders
      // sehifesini axtarmasin.
      supabase
        .from("lessons")
        .select("id, lesson_number, title, status")
        .not("status", "in", "(ready,failed)")
        .order("lesson_number", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ]);

  const stats = analytics as {
    overall?: { knowledge: number | null; total: number; answered: number };
    mistakes?: number;
  } | null;
  const overall = stats?.overall;
  const mistakeCount = stats?.mistakes ?? 0;

  return (
    <div className="space-y-3">
      <PageTitle>{az.home.title}</PageTitle>

      <Card>
        <p className="text-sm text-ink-soft">{az.home.overallKnowledge}</p>
        <p className="mt-1 font-serif text-4xl font-semibold text-ink">
          {overall && overall.answered > 0 ? `${overall.knowledge ?? 0}%` : "—"}
        </p>
        {overall && overall.answered > 0 ? (
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-cream">
            <div
              className={`h-full ${toneFor(overall.knowledge ?? 0)}`}
              style={{ width: `${overall.knowledge ?? 0}%` }}
            />
          </div>
        ) : null}
        <p className="mt-1 text-xs text-ink-soft">
          {az.home.coverage}:{" "}
          {overall && overall.total > 0
            ? `${Math.round((overall.answered / overall.total) * 100)}% (${overall.answered}/${overall.total})`
            : "—"}
        </p>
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

      {processing ? (
        <Link href={`/dersler/${processing.id}`} prefetch className="block">
          <Card className="flex items-center gap-3 transition-colors hover:border-teal">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-mustard"
            />
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-ink-soft">{az.home.processing}</span>
              <span className="block truncate text-ink">
                {(processing.title as string | null) ??
                  `${az.pipeline.lesson} ${processing.lesson_number}`}
              </span>
              <span className="block text-xs text-teal">
                {az.lessons.status[processing.status as keyof typeof az.lessons.status] ??
                  (processing.status as string)}
              </span>
            </span>
          </Card>
        </Link>
      ) : null}

      {overall && overall.total === 0 ? (
        <Card>
          <p className="text-sm text-ink-soft">{az.home.noLessonYet}</p>
        </Card>
      ) : null}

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
