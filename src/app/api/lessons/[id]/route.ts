import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { deleteFile } from "@/lib/gemini/files";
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

/**
 * Dersi TAMAMILE silir — "hec vaxt elave olunmamis kimi".
 *
 * Yalniz ADMIN.
 *
 * Istifadeci (09.12.2026) istedi: izlediyi dersi yeniden yukleyib
 * sinamaq ucun evvelkini izsiz silmek lazimdir. Silinenden sonra EYNI
 * ders nomresi ile yeniden yukleme edile biler.
 *
 * Nelerin silindiyi:
 *  - `concepts`, `frames`, `transcript_segments`, `questions` — bazada
 *    CASCADE ile ozu gedir; `questions` ardindan `exam_answers` ve
 *    `question_progress` de gedir (yoxlanildi 09.12.2026).
 *  - Kadr SEKILLERI — `frames` kovasindaki `<dersId>/...` fayllari.
 *    Bunlar CASCADE-e dusmur, elle silinir.
 *  - Gemini-deki video fayli — Google-da 48 saat qalir, biz onu daha
 *    tez buraxiriq.
 *  - YALNIZ bu dersden olan imtahanlar. Qarisiq imtahanlar qalir:
 *    imtahan sehifesi tapilmayan suali sessizce atlayir, ona gore
 *    basqa derslerin neticesi itmir.
 *
 * `gemini_usage` setirleri QALIR (lesson_id null olur): gunluk kota
 * hesabi dersden asili olmamalidir.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const { id } = await params;
  const supabase = getAdminSupabase();

  const { data: lesson } = await supabase
    .from("lessons")
    .select("id, lesson_number, gemini_file_name")
    .eq("id", id)
    .maybeSingle();

  if (!lesson) {
    return NextResponse.json({ error: az.errors.notFound }, { status: 404 });
  }

  // 1) Kadr sekilleri. Kova altqovluqlari ile islediyi ucun once
  //    siyahi alinir. Xeta olsa dersi silmeye davam edirik: qalan
  //    sekiller zararsizdir, ders setri getmese istifadeci yeniden
  //    yukleye bilmez.
  const { data: files } = await supabase.storage.from("frames").list(id, {
    limit: 1000,
  });
  const paths = (files ?? []).map((f) => `${id}/${f.name}`);
  if (paths.length > 0) {
    const { error } = await supabase.storage.from("frames").remove(paths);
    if (error) console.warn("[lessons] sekiller silinmedi: %s", error.message);
  }

  // 2) Gemini-deki video. Muddeti bitmis fayl ucun xeta gelir — normaldir.
  if (lesson.gemini_file_name) {
    try {
      await deleteFile(lesson.gemini_file_name as string);
    } catch {
      // Fayl onsuz da yoxdur ya da muddeti bitib.
    }
  }

  // 3) Yalniz bu dersden olan imtahanlar (`lesson_ids` massivi tamamile
  //    bu dersden ibaretdir).
  const { error: examError } = await supabase
    .from("exams")
    .delete()
    .containedBy("lesson_ids", [id]);
  if (examError) {
    console.warn("[lessons] imtahanlar silinmedi: %s", examError.message);
  }

  // 4) Dersin ozu — qalan her sey CASCADE ile gedir.
  const { error } = await supabase.from("lessons").delete().eq("id", id);
  if (error) {
    console.error("[lessons] silinmedi: %s", error.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  // 5) Dersi qalmamis imtahanlar. `lesson_ids` massiv oldugu ucun FK
  //    qoymaq mumkun deyil, yani 4-cu addim onlari silmir. Qarisiq
  //    imtahanda bu ders tek qalan ders olsa, imtahan bos qalardi.
  const { error: pruneError } = await supabase.rpc("prune_orphan_exams");
  if (pruneError) {
    console.warn("[lessons] sahibsiz imtahanlar silinmedi: %s", pruneError.message);
  }

  console.info(
    "[lessons] ders %s silindi (%d sekil)",
    lesson.lesson_number,
    paths.length,
  );
  return NextResponse.json({ deleted: true, lessonNumber: lesson.lesson_number });
}
