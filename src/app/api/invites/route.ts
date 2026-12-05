import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { getAdminSupabase } from "@/lib/supabase/server";
import { az } from "@/lib/i18n/az";

/**
 * Devet idareetmesi (plan Faz 7 addim 1).
 *
 * Yalniz ADMIN. Rol her defe bazadan oxunur (`requireAdmin`), client-den
 * gelen hec bir iddiaya guvenilmir.
 *
 * Yazilar service role ile edilir: `invites` cedveli qesden yalniz
 * server terefinden doldurulur (Bolum 6.1).
 */

const bodySchema = z.object({
  // Baza `email = lower(email)` sertini yoxlayir, ona gore burada da
  // kicildirik — istifadeci boyuk herfle yazsa diqqetsiz xeta olmasin.
  email: z.string().trim().toLowerCase().email().max(200),
});

export async function POST(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const raw = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: az.settings.inviteBadEmail }, { status: 400 });
  }

  const { data, error } = await getAdminSupabase()
    .from("invites")
    .insert({ email: parsed.data.email, invited_by: admin.userId })
    .select("id, email, used_at, created_at")
    .single();

  if (error) {
    // 23505 = unique violation: bu e-poct onsuz da devet olunub.
    if (error.code === "23505") {
      return NextResponse.json({ error: az.settings.inviteExists }, { status: 409 });
    }
    console.error("[invites] yazila bilmedi: %s", error.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  return NextResponse.json({ invite: data });
}

export async function DELETE(request: Request) {
  const admin = await requireAdmin();
  if (!admin.ok) {
    return NextResponse.json({ error: az.errors.notAllowed }, { status: admin.status });
  }

  const raw = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: az.settings.inviteBadEmail }, { status: 400 });
  }

  // Istifade olunmus devet SILINMIR: o setir artiq qeydiyyatdan kecmis
  // birinin tarixcesidir, silmek hec kimin girisini bagladmir, amma
  // "kim kimi devet etdi" izini pozur.
  const { data, error } = await getAdminSupabase()
    .from("invites")
    .delete()
    .eq("email", parsed.data.email)
    .is("used_at", null)
    .select("id");

  if (error) {
    console.error("[invites] silinmedi: %s", error.message);
    return NextResponse.json({ error: az.common.error }, { status: 500 });
  }

  if ((data?.length ?? 0) === 0) {
    return NextResponse.json({ error: az.settings.inviteUsedCannotDelete }, { status: 409 });
  }

  return NextResponse.json({ removed: true });
}
