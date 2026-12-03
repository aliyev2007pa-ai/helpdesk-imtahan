import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";

export default function NewLessonPage() {
  return (
    <div className="space-y-3">
      <PageTitle>{az.lessons.uploadTitle}</PageTitle>
      <Card className="text-sm text-ink-soft">{az.common.empty}</Card>
    </div>
  );
}
