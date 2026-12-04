import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  lessonNumber: z.number().int().positive().max(1000),
});

/** Bolum 6.2 addim 1: ders qeydi acilir, status = uploading. */
export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json(
      { error: az.errors.notAllowed },
      { status: admin.status },
    );
  }

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  const supabase = await getServerSupabase();
  const { lessonNumber } = parsed.data;

  // Eyni nomreli ders varsa yenisini yaratmiriq — istifadeciden sorusuruq.
  const { data: existing } = await supabase
    .from("lessons")
    .select("id, status")
    .eq("lesson_number", lessonNumber)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: az.lessons.duplicate, lessonId: existing.id, status: existing.status },
      { status: 409 },
    );
  }

  const { data: lesson, error } = await supabase
    .from("lessons")
    .insert({
      lesson_number: lessonNumber,
      status: "uploading",
      created_by: admin.userId,
    })
    .select("id")
    .single();

  if (error || !lesson) {
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  return NextResponse.json({ lessonId: lesson.id }, { status: 201 });
}
