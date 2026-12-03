import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";

export default async function ExamPage(props: PageProps<"/imtahan/[id]">) {
  const { id } = await props.params;
  return (
    <div className="space-y-3">
      <PageTitle>{az.exam.title}</PageTitle>
      <Card className="text-sm text-ink-soft">
        {az.common.empty} <span className="sr-only">{id}</span>
      </Card>
    </div>
  );
}
