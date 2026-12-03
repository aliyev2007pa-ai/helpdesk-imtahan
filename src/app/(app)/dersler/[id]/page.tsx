import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";

export default async function LessonPage(props: PageProps<"/dersler/[id]">) {
  const { id } = await props.params;
  return (
    <div className="space-y-3">
      <PageTitle>{az.nav.lessons}</PageTitle>
      <Card className="text-sm text-ink-soft">
        {az.lessons.summary}: — <span className="sr-only">{id}</span>
      </Card>
    </div>
  );
}
