import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { finalizeUpload, UPLOAD_CHUNK_SIZE } from "@/lib/gemini/files";
import { az } from "@/lib/i18n/az";

export const maxDuration = 300;

/**
 * Bolum 6.2 addim 2-nin sonu. Brauzer tam 8 MB-liq parcalari birbasa
 * Google-a gonderir; qalan son parca (8 MB-dan kicik) Supabase Storage-a
 * qoyulur ve burada oxunub "upload, finalize" emri ile gonderilir.
 * Sebeb: "finalize" emrine Google CORS basligi qaytarmir (olculdu).
 */
export async function POST(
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
    .select("id, gemini_upload_url, upload_size_bytes")
    .eq("id", id)
    .maybeSingle();

  if (!lesson?.gemini_upload_url || !lesson.upload_size_bytes) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  // Offset-i brauzer demir, ozumuz hesablayiriq: saxta deyer gonderile bilmez.
  const sizeBytes = Number(lesson.upload_size_bytes);
  const offset = Math.floor(sizeBytes / UPLOAD_CHUNK_SIZE) * UPLOAD_CHUNK_SIZE;
  const expectedTail = sizeBytes - offset;

  let tail: ArrayBuffer;
  const tailPath = `${id}/tail.bin`;

  if (expectedTail === 0) {
    // Fayl tam 8 MB-in misli idi: butun baytlar artiq gonderilib.
    tail = new ArrayBuffer(0);
  } else {
    const { data: blob, error } = await supabase.storage.from("uploads").download(tailPath);
    if (error || !blob) {
      return NextResponse.json({ error: az.errors.uploadFailed }, { status: 409 });
    }
    tail = await blob.arrayBuffer();
    if (tail.byteLength !== expectedTail) {
      return NextResponse.json({ error: az.errors.uploadFailed }, { status: 409 });
    }
  }

  try {
    const file = await finalizeUpload({
      uploadUrl: lesson.gemini_upload_url,
      offset,
      tail,
    });

    await supabase
      .from("lessons")
      .update({
        gemini_file_name: file.name,
        gemini_file_uri: file.uri,
        gemini_file_expires_at: file.expirationTime,
        uploaded_bytes: sizeBytes,
        status: "analyzing",
        failed_step: null,
        error_message: null,
      })
      .eq("id", id);

    // Gecici parca artiq lazim deyil.
    await supabase.storage.from("uploads").remove([tailPath]);

    return NextResponse.json({ fileName: file.name, state: file.state });
  } catch {
    await supabase
      .from("lessons")
      .update({ status: "failed", failed_step: "upload", error_message: az.errors.uploadFailed })
      .eq("id", id);

    return NextResponse.json({ error: az.errors.uploadFailed }, { status: 502 });
  }
}
