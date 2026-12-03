import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";

export default async function ResultPage(
  props: PageProps<"/imtahan/[id]/netice">,
) {
  const { id } = await props.params;
  return (
    <div className="space-y-3">
      <PageTitle>{az.result.title}</PageTitle>
      <Card className="text-sm text-ink-soft">
        {az.result.overall}: — <span className="sr-only">{id}</span>
      </Card>
    </div>
  );
}
