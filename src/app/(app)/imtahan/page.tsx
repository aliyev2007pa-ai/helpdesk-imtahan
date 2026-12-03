import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";

const modes = [az.exam.modeLesson, az.exam.modeMixed, az.exam.modeMistakes];

export default function ExamStartPage() {
  return (
    <div className="space-y-3">
      <PageTitle>{az.exam.title}</PageTitle>
      <div className="grid gap-2">
        {modes.map((mode) => (
          <Card key={mode} className="flex items-center justify-between">
            <span className="font-semibold text-ink">{mode}</span>
            <span className="text-ink-soft text-sm">—</span>
          </Card>
        ))}
      </div>
    </div>
  );
}
