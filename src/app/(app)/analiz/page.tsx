import { getServerSupabase } from "@/lib/supabase/server";
import { Card, EmptyState, PageTitle } from "@/components/ui";
import { StartLessonExamButton } from "@/components/StartLessonExamButton";
import { toneFor } from "@/lib/score";
import { az } from "@/lib/i18n/az";

/**
 * Analiz sehifesi (Bolum 6.5).
 *
 * BUTUN melumat TEK cagirida gelir: `get_analytics()` RPC. Sehife
 * ardicil istek etmir — telefonda bir anda dolmalidir.
 *
 * Funksiya parametrsizdir ve daxilde `auth.uid()` isledir, ona gore
 * basqasinin melumatini istemek mumkun deyil (migrasiya 20261205220000).
 */

type Cell = {
  id: string;
  knowledge: number | null;
  total: number;
  answered: number;
};

type TopicCell = Cell & { name: string };
type LessonCell = Cell & { lessonNumber: number; title: string | null };
type ConceptCell = Cell & { name: string; lessonId: string; lessonNumber: number };
type HistoryRow = {
  id: string;
  mode: "lesson" | "mixed" | "mistakes";
  scorePercent: number | null;
  finishedAt: string;
};

type Analytics = {
  overall: { knowledge: number | null; total: number; answered: number };
  topics: TopicCell[];
  lessons: LessonCell[];
  concepts: ConceptCell[];
  weakConcepts: ConceptCell[];
  history: HistoryRow[];
};

/** "85% bilir · sualların 60%-i yoxlanılıb" (Bolum 6.5). */
function coverageText(cell: { total: number; answered: number }): string {
  const pct = cell.total > 0 ? Math.round((cell.answered / cell.total) * 100) : 0;
  return `${az.analytics.coveragePrefix} ${pct}%${az.analytics.coverageSuffix}`;
}

/** Faiz cubugu. Reqem hemise cubugun yaninda yazilir. */
function Bar({ percent }: { percent: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-cream">
      <div className={`h-full ${toneFor(percent)}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

function modeName(mode: HistoryRow["mode"]): string {
  if (mode === "mixed") return az.exam.modeMixed;
  if (mode === "mistakes") return az.exam.modeMistakes;
  return az.exam.modeLesson;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/**
 * Son 30 gunun trend xetti (Bolum 6.5, addim 5).
 * Kicik bir SVG: kitabxana yoxdur, telefonda hec ne gozletmir.
 */
function TrendLine({ rows }: { rows: HistoryRow[] }) {
  const points = rows
    .filter((r) => typeof r.scorePercent === "number")
    .slice()
    .reverse();

  if (points.length < 2) return null;

  const W = 300;
  const H = 70;
  const step = W / (points.length - 1);
  const path = points
    .map((r, i) => {
      const x = i * step;
      const y = H - ((r.scorePercent as number) / 100) * H;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-20 w-full"
      role="img"
      aria-label={az.analytics.trend}
    >
      {/* 70 xetti: "kecdi" heddi (Bolum 6.4) */}
      <line
        x1="0"
        x2={W}
        y1={H - 0.7 * H}
        y2={H - 0.7 * H}
        className="stroke-line"
        strokeDasharray="4 4"
        strokeWidth="1"
      />
      <path d={path} fill="none" className="stroke-teal" strokeWidth="2" />
      {points.map((r, i) => (
        <circle
          key={r.id}
          cx={i * step}
          cy={H - ((r.scorePercent as number) / 100) * H}
          r="2.5"
          className="fill-teal"
        />
      ))}
    </svg>
  );
}

export default async function AnalyticsPage() {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("get_analytics");

  if (error) {
    console.error("[analiz] get_analytics: %s", error.message);
  }

  const a = (data as Analytics | null) ?? null;

  if (!a || a.overall.total === 0) {
    return (
      <div className="space-y-3">
        <PageTitle>{az.analytics.title}</PageTitle>
        <EmptyState text={az.analytics.empty} />
      </div>
    );
  }

  const overallKnowledge = a.overall.knowledge ?? 0;
  const conceptsByLesson = new Map<string, ConceptCell[]>();
  for (const c of a.concepts) {
    const list = conceptsByLesson.get(c.lessonId) ?? [];
    list.push(c);
    conceptsByLesson.set(c.lessonId, list);
  }

  return (
    <div className="space-y-3">
      <PageTitle>{az.analytics.title}</PageTitle>

      {/* 1. Umumi */}
      <Card className="space-y-2">
        <p className="text-sm text-ink-soft">{az.analytics.overall}</p>
        <p className="font-serif text-4xl font-semibold text-ink">
          {a.overall.answered > 0 ? `${overallKnowledge}%` : "—"}
        </p>
        {a.overall.answered > 0 ? <Bar percent={overallKnowledge} /> : null}
        <p className="text-xs text-ink-soft">
          {coverageText(a.overall)} ({a.overall.answered}/{a.overall.total}{" "}
          {az.analytics.questionsWord})
        </p>
      </Card>

      {/* 2. Movzular */}
      {a.topics.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">
            {az.analytics.topics}
          </h2>
          <ul className="space-y-2">
            {a.topics.map((t) => (
              <li key={t.id} className="space-y-1">
                <div className="flex justify-between gap-2 text-sm">
                  <span className="text-ink">{t.name}</span>
                  <span className="shrink-0 text-ink-soft">
                    {t.answered > 0
                      ? `${t.knowledge ?? 0}% ${az.analytics.knows}`
                      : az.analytics.notChecked}
                  </span>
                </div>
                <Bar percent={t.answered > 0 ? (t.knowledge ?? 0) : 0} />
                <p className="text-xs text-ink-soft">{coverageText(t)}</p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* 3. Dersler — toxunanda zeif kavramlar acilir */}
      <Card className="space-y-3">
        <h2 className="font-serif text-lg font-semibold text-ink">
          {az.analytics.lessonsSection}
        </h2>
        <ul className="space-y-2">
          {a.lessons.map((l) => {
            const concepts = (conceptsByLesson.get(l.id) ?? []).filter(
              (c) => c.answered > 0,
            );
            return (
              <li key={l.id}>
                <details className="group">
                  <summary className="cursor-pointer list-none space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="text-ink">
                        {l.lessonNumber}. {l.title ?? ""}
                      </span>
                      <span className="shrink-0 text-ink-soft">
                        {l.answered > 0
                          ? `${l.knowledge ?? 0}% ${az.analytics.knows}`
                          : az.analytics.notChecked}
                      </span>
                    </div>
                    <Bar percent={l.answered > 0 ? (l.knowledge ?? 0) : 0} />
                    <p className="text-xs text-ink-soft">{coverageText(l)}</p>
                  </summary>

                  <div className="mt-2 space-y-2 border-l-2 border-line pl-3">
                    {concepts.length === 0 ? (
                      <p className="text-xs text-ink-soft">{az.analytics.notChecked}</p>
                    ) : (
                      <ul className="space-y-1">
                        {concepts.map((c) => (
                          <li
                            key={c.id}
                            className="flex justify-between gap-2 text-xs text-ink-soft"
                          >
                            <span>{c.name}</span>
                            <span className="shrink-0">{c.knowledge ?? 0}%</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <StartLessonExamButton
                      lessonId={l.id}
                      label={az.analytics.examOfLesson}
                    />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </Card>

      {/* 4. En zeif 5 kavram */}
      {a.weakConcepts.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">
            {az.analytics.weakest}
          </h2>
          <ul className="space-y-3">
            {a.weakConcepts.map((c) => (
              <li key={c.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-ink">{c.name}</span>
                  <StartLessonExamButton lessonId={c.lessonId} />
                </div>
                <div className="flex justify-between gap-2 text-xs text-ink-soft">
                  <span>
                    {c.lessonNumber}. {az.lessons.title.toLowerCase()}
                  </span>
                  <span>
                    {c.knowledge ?? 0}% {az.analytics.knows}
                  </span>
                </div>
                <Bar percent={c.knowledge ?? 0} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* 5. Imtahan tarixcesi + trend */}
      <Card className="space-y-3">
        <h2 className="font-serif text-lg font-semibold text-ink">
          {az.analytics.history}
        </h2>
        {a.history.length === 0 ? (
          <p className="text-sm text-ink-soft">{az.home.noExamYet}</p>
        ) : (
          <>
            <div>
              <p className="mb-1 text-xs text-ink-soft">{az.analytics.trend}</p>
              <TrendLine rows={a.history} />
            </div>
            <ul className="space-y-1">
              {a.history.map((h) => (
                <li key={h.id} className="flex justify-between gap-2 text-sm">
                  <span className="text-ink-soft">{shortDate(h.finishedAt)}</span>
                  <span className="flex-1 text-ink">{modeName(h.mode)}</span>
                  <span className="shrink-0 font-medium text-ink">
                    {typeof h.scorePercent === "number"
                      ? `${Math.round(h.scorePercent)}%`
                      : "—"}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
