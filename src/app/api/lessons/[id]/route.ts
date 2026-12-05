import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  title: z.string().trim().min(1).max(200),
});

/**
 * Ders basligini deyismek (plan Faz 7 addim 4).
 *
 * Yalniz ADMIN. Gemini bezen basligi yarimciq ve ya sehv cixarir;
 * elle duzeltmek ucun. Yalniz BASLIQ deyisir — ders nomresi, status,
 * metn ve suallar toxunulmur.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  const { data, error } = await getAdminSupabase()
    .from("lessons")
    .update({ title: parsed.data.title })
    .eq("id", id)
    .select("id, title")
    .maybeSingle();

  if (error) {
    console.error("[lessons] basliq deyisdirile bilmedi: %s", error.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  return NextResponse.json({ title: data.title });
}
