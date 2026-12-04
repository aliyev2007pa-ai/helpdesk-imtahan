import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { createUploadSession, UPLOAD_CHUNK_SIZE } from "@/lib/gemini/files";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  sizeBytes: z.number().int().positive().max(2 * 1024 * 1024 * 1024),
  mimeType: z.string().regex(/^video\/[a-z0-9.+-]+$/i),
});

/**
 * Bolum 6.2 addim 2: Gemini-de resumable seans acilir.
 * API acari serverde qalir; brauzere yalniz upload_id olan unvan verilir.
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
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  const supabase = await getServerSupabase();
  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, lesson_number, gemini_upload_url, upload_size_bytes, uploaded_bytes")
    .eq("id", id)
    .maybeSingle();

  if (!lesson) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  // Ayni olcu ucun seans artiq varsa onu davam etdiririk (idempotent).
  if (lesson.gemini_upload_url && lesson.upload_size_bytes === parsed.data.sizeBytes) {
    return NextResponse.json({
      uploadUrl: lesson.gemini_upload_url,
      chunkSize: UPLOAD_CHUNK_SIZE,
      uploadedBytes: lesson.uploaded_bytes ?? 0,
    });
  }

  let uploadUrl: string;
  try {
    uploadUrl = await createUploadSession({
      displayName: `ders-${lesson.lesson_number}`,
      mimeType: parsed.data.mimeType,
      sizeBytes: parsed.data.sizeBytes,
    });
  } catch {
    return NextResponse.json({ error: az.errors.uploadFailed }, { status: 502 });
  }

  await supabase
    .from("lessons")
    .update({
      gemini_upload_url: uploadUrl,
      upload_size_bytes: parsed.data.sizeBytes,
      upload_mime_type: parsed.data.mimeType,
      uploaded_bytes: 0,
      status: "uploading",
      failed_step: null,
      error_message: null,
    })
    .eq("id", id);

  return NextResponse.json({ uploadUrl, chunkSize: UPLOAD_CHUNK_SIZE, uploadedBytes: 0 });
}
