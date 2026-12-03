import { az } from "@/lib/i18n/az";
import { EmptyState, PageTitle } from "@/components/ui";
import Link from "next/link";

export default function LessonsPage() {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <PageTitle>{az.nav.lessons}</PageTitle>
        <Link
          href="/dersler/yeni"
          className="h-11 px-4 flex items-center rounded-card bg-teal text-surface text-sm font-semibold"
        >
          {az.lessons.newLesson}
        </Link>
      </div>
      <EmptyState text={az.lessons.empty} />
    </div>
  );
}
