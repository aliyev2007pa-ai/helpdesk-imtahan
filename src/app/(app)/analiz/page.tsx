import { az } from "@/lib/i18n/az";
import { EmptyState, PageTitle } from "@/components/ui";

export default function AnalyticsPage() {
  return (
    <div className="space-y-3">
      <PageTitle>{az.analytics.title}</PageTitle>
      <EmptyState text={az.analytics.empty} />
    </div>
  );
}
