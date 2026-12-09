import { NextResponse, after } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { selfOrigin } from "@/lib/self-origin";
import { startQuestions } from "@/lib/pipeline/start-questions";
import { az } from "@/lib/i18n/az";

/**
 * Brauzer kadrlari kesib yukleyende bura xeber verir.
 *
 * Burada yalniz "kadrlar hazirdir" qeyd olunur ve sual zenciri baslatilir.
 * Kadrlarin ozu brauzerden birbasa Storage-a yuklenir (Bolum 6.2 addim 4);
 * RLS yazmaya yalniz admini buraxir.
 *
 * Catismayan kadr varsa "hazirdir" qeyd olunmur — yalan veziyyet sual
 * addimini vaxtindan evvel baslatardi.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const { id } = await params;
  const supabase = getAdminSupabase();

  // Brauzer kadr kese bilmeyibse sebebi burada yazilir.
  //
  // Niye: kadr kesme brauzerde olur ve xetasi orada qalirdi — hec bir
  // yerde iz buraxmirdi. Ona gore dort dersde kadrlarin niye
  // yuklenmediyi sonradan tapila bilmedi ve tahmin etmek lazim geldi.
  // Artiq Vercel gunluyunde gorunur (model adlari ve bu kimi melumat
  // sirr deyil; acarlar hec vaxt yazilmir).
  const report = (await request.json().catch(() => null)) as
    | { done?: number; total?: number; failures?: unknown }
    | null;
  if (report && Array.isArray(report.failures) && report.failures.length > 0) {
    const why = report.failures.filter((f) => typeof f === "string").slice(0, 5);
    console.error(
      "[kadr] ders %s: %s/%s hazir, sebebler: %s",
      id,
      report.done ?? "?",
      report.total ?? "?",
      why.join(" | "),
    );
  }

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, transcript, frames_captured_at")
    .eq("id", id)
    .maybeSingle();

  if (!lesson) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  const { count: pending } = await supabase
    .from("frames")
    .select("id", { count: "exact", head: true })
    .eq("lesson_id", id)
    .is("storage_path", null);

  if (pending && pending > 0) {
    return NextResponse.json({ pending });
  }

  if (!lesson.frames_captured_at) {
    await supabase
      .from("lessons")
      .update({ frames_captured_at: new Date().toISOString() })
      .eq("id", id);
  }

  // Transkript hele hazir deyilse sual addimini onun sonu baslatacaq.
  if (!lesson.transcript) {
    return NextResponse.json({ framesDone: true, waitingTranscript: true });
  }

  const origin = selfOrigin(request);
  after(async () => {
    await startQuestions(origin, id);
  });

  return NextResponse.json({ framesDone: true, questionsStarted: true });
}
