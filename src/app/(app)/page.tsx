import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";
import Link from "next/link";

export default function HomePage() {
  return (
    <div className="space-y-3">
      <PageTitle>{az.home.title}</PageTitle>

      <Card>
        <p className="text-sm text-ink-soft">{az.home.overallKnowledge}</p>
        <p className="font-serif text-4xl font-semibold text-ink mt-1">—</p>
        <p className="text-xs text-ink-soft mt-1">{az.home.coverage}: —</p>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card>
          <p className="text-sm text-ink-soft">{az.home.lastExam}</p>
          <p className="font-serif text-2xl text-ink mt-1">—</p>
        </Card>
        <Card>
          <p className="text-sm text-ink-soft">{az.home.myMistakes}</p>
          <p className="font-serif text-2xl text-ink mt-1">—</p>
        </Card>
      </div>

      <div className="grid gap-2">
        <Link
          href="/dersler/yeni"
          className="h-12 flex items-center justify-center rounded-card bg-teal text-surface font-semibold"
        >
          {az.home.quickNewLesson}
        </Link>
        <Link
          href="/imtahan"
          className="h-12 flex items-center justify-center rounded-card border border-line bg-surface text-ink font-semibold"
        >
          {az.home.quickMixedExam}
        </Link>
        <Link
          href="/imtahan"
          className="h-12 flex items-center justify-center rounded-card border border-line bg-surface text-ink font-semibold"
        >
          {az.home.quickMistakes}
        </Link>
      </div>
    </div>
  );
}
