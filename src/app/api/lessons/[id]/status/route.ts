import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { az } from "@/lib/i18n/az";

/**
 * Dersin emal veziyyetini QISA cavabla verir.
 *
 * Niye var: evveller ders sehifesi emal davam edirken 5 saniyede bir
 * `router.refresh()` cagirirdi. O cagiris butun sehifeni serverde
 * yeniden qurur — 8 sorgu — ve brauzerde butun agaci yeniden cizir.
 * Telefonda bu her 5 saniyede bir gorunen takilma demek idi
 * (istifadecinin 07.12.2026 sikayeti).
 *
 * Artiq brauzer bu unvani sorusur, cavabi kohnesi ile muqayise edir ve
 * sehifeni YALNIZ bir sey deyisende yeniden qurur. Emal 10-15 deqiqe
 * cekirse, bu 150-200 yeniden cizim yerine 4-5 demekdir.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const [user, { id }] = await Promise.all([requireSession(), params]);
  if (!user.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: user.status });
  }

  const supabase = await getServerSupabase();

  // Sehifede gorunen her sey bu uc deyerden asilidir: dersin veziyyeti,
  // nece kadr yuklenib ve nece sual hazirdir.
  const [{ data: lesson }, frames, questions] = await Promise.all([
    supabase
      .from("lessons")
      .select("status, failed_step, frames_captured_at")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("frames")
      .select("id", { count: "exact", head: true })
      .eq("lesson_id", id)
      .not("storage_path", "is", null),
    supabase
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("lesson_id", id)
      .eq("is_active", true),
  ]);

  if (!lesson) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  // Tek setir: brauzer bunu kohnesi ile muqayise edir.
  const signature = [
    lesson.status,
    lesson.failed_step ?? "",
    lesson.frames_captured_at ? "k" : "-",
    frames.count ?? 0,
    questions.count ?? 0,
  ].join("|");

  return NextResponse.json({
    signature,
    status: lesson.status,
    done: lesson.status === "ready" || lesson.status === "failed",
  });
}
