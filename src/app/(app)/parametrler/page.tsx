import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";

export default function SettingsPage() {
  return (
    <div className="space-y-3">
      <PageTitle>{az.settings.title}</PageTitle>
      <Card className="text-sm text-ink-soft">{az.settings.profile}: —</Card>
    </div>
  );
}
