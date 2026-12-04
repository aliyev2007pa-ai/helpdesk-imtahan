import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { getFile } from "@/lib/gemini/files";
import { az } from "@/lib/i18n/az";

/**
 * Bolum 6.2 addim 2: yukleme bitdikden sonra fayl ACTIVE olana qeder
 * emal olunur. Brauzer bu unvani 5 saniyede bir sorusur.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const { id } = await params;
  const supabase = await getServerSupabase();

  const { data: lesson } = await supabase
    .from("lessons")
    .select("gemini_file_name")
    .eq("id", id)
    .maybeSingle();

  if (!lesson?.gemini_file_name) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  try {
    const file = await getFile(lesson.gemini_file_name);
    return NextResponse.json({ state: file.state });
  } catch {
    return NextResponse.json({ error: az.common.error }, { status: 502 });
  }
}
