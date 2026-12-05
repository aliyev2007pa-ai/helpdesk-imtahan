import { notFound } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase/server";
import { Card, PageTitle } from "@/components/ui";
import { LessonStatusRefresher } from "@/components/LessonStatusRefresher";
import { RetryAnalyzeButton } from "@/components/RetryAnalyzeButton";
import { az } from "@/lib/i18n/az";

type Status = keyof typeof az.lessons.status;

function mmss(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default async function LessonPage({ params }: PageProps<"/dersler/[id]">) {
  const { id } = await params;
  const supabase = await getServerSupabase();

  const { data: lesson } = await supabase
    .from("lessons")
    .select(
      "id, lesson_number, title, summary, transcript, duration_seconds, status, error_message, failed_step, gemini_file_expires_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (!lesson) notFound();

  const status = lesson.status as Status;
  const working = status !== "ready" && status !== "failed";

  // Video Google-da 48 saat qalir: muddet bitmeyibse tehlili yeniden
  // islede bilerik, butun faylı yeniden yuklemeden.
  const fileAlive =
    !!lesson.gemini_file_expires_at &&
    new Date(lesson.gemini_file_expires_at as string) > new Date();
  // Video Google-da durdugu muddetce tehlili yeniden islede bilerik.
  // Ders bitmeyibse duyme gorunur: "capturing_frames"de ilisib qalmis
  // ders de bura girir — evvelki kodla tehlil yarimciq bitmis ola biler.
  const canRetryAnalyze = fileAlive && status !== "ready" && status !== "uploading";

  const [{ data: concepts }, { count: frameCount }] = await Promise.all([
    supabase
      .from("concepts")
      .select("id, name, description, timestamp_seconds, topics(name)")
      .eq("lesson_id", id)
      .order("timestamp_seconds", { ascending: true }),
    supabase.from("frames").select("id", { count: "exact", head: true }).eq("lesson_id", id),
  ]);

  return (
    <div className="space-y-3">
      <LessonStatusRefresher active={working} />

      <PageTitle>
        {lesson.title ?? `${az.pipeline.lesson} ${lesson.lesson_number}`}
      </PageTitle>

      <Card className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="text-ink-soft">
          {az.pipeline.lesson} {lesson.lesson_number}
        </span>
        <span className={status === "failed" ? "text-rust" : "text-teal"}>
          {az.lessons.status[status] ?? status}
        </span>
        {lesson.duration_seconds ? (
          <span className="text-ink-soft">{mmss(lesson.duration_seconds)}</span>
        ) : null}
        {frameCount ? (
          <span className="text-ink-soft">
            {frameCount} {az.lessons.frames.toLowerCase()}
          </span>
        ) : null}
      </Card>

      {status === "failed" && lesson.error_message ? (
        <Card className="border-rust text-sm text-rust">{lesson.error_message}</Card>
      ) : null}

      {canRetryAnalyze ? (
        <Card className="space-y-2">
          <p className="text-sm text-ink-soft">{az.lessons.retryAnalyzeHint}</p>
          <RetryAnalyzeButton lessonId={lesson.id} />
        </Card>
      ) : null}

      {lesson.summary ? (
        <Card className="space-y-2">
          <h2 className="font-serif text-lg font-semibold text-ink">{az.lessons.summary}</h2>
          <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{lesson.summary}</p>
        </Card>
      ) : null}

      {concepts && concepts.length > 0 ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">{az.lessons.concepts}</h2>
          <ul className="space-y-3">
            {concepts.map((c) => {
              const topic = Array.isArray(c.topics) ? c.topics[0] : c.topics;
              return (
                <li key={c.id} className="border-b border-line pb-3 last:border-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-ink">{c.name}</span>
                    {typeof c.timestamp_seconds === "number" ? (
                      <span className="shrink-0 text-xs text-ink-soft">
                        {mmss(c.timestamp_seconds)}
                      </span>
                    ) : null}
                  </div>
                  {topic?.name ? (
                    <span className="mt-1 inline-block rounded-full bg-cream px-2 py-0.5 text-xs text-ink-soft">
                      {topic.name}
                    </span>
                  ) : null}
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{c.description}</p>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {lesson.transcript ? (
        <Card>
          <details>
            <summary className="cursor-pointer font-serif text-lg font-semibold text-ink">
              {az.lessons.transcript}
            </summary>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink-soft">
              {lesson.transcript}
            </p>
          </details>
        </Card>
      ) : null}
    </div>
  );
}
