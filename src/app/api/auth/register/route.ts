import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSupabase } from "@/lib/supabase/server";
import { adminEmail } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { passwordShapeProblem, isLeakedPassword } from "@/lib/password";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  name: z.string().trim().min(1, az.auth.nameRequired).max(80),
  email: z.string().trim().pipe(z.email(az.auth.emailInvalid).max(200)),
  // Uzunluq ve quruluş asagida ayrica yoxlanilir ki, her problem ucun
  // ayri mesaj verile bilsin.
  password: z.string().min(1, az.auth.passwordTooShort).max(200),
});

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  // 1. Hiz sinirı — IP basina deqiqede 5 cehd (Bolum 6.9).
  const limited = rateLimit(`register:${clientIp(request)}`);
  if (!limited.ok) {
    return NextResponse.json(
      { error: az.auth.tooManyAttempts },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } },
    );
  }

  // 2. Govde yoxlanisi.
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail(az.common.error, 400);
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? az.common.error, 400);
  }

  const name = parsed.data.name;
  const email = parsed.data.email.toLowerCase();
  const password = parsed.data.password;
  const isAdmin = email === adminEmail;

  // 2a. Sifre yoxlamalari.
  //
  // Supabase-in oz "sizmis sifre" qorumasi yalniz Pro planda var, bu
  // proje ise tamamile pulsuzdur — ona gore eyni qoruma `@/lib/password`
  // icinde ozumuz qurulub (HaveIBeenPwned, k-anonymity).
  const shape = passwordShapeProblem(password);
  if (shape === "tooShort") return fail(az.auth.passwordTooShort, 400);
  if (shape === "needsLetterAndDigit") {
    return fail(az.auth.passwordNeedsLetterAndDigit, 400);
  }
  if (await isLeakedPassword(password)) {
    return fail(az.auth.passwordLeaked, 400);
  }

  const supabase = getAdminSupabase();

  // 3. Davet yoxlanisi. ADMIN_EMAIL devet siyahisinda olmasa da kece biler.
  let inviteId: string | null = null;
  if (!isAdmin) {
    const { data: invite, error } = await supabase
      .from("invites")
      .select("id, used_at")
      .eq("email", email)
      .maybeSingle();

    if (error) return fail(az.common.error, 500);
    if (!invite) return fail(az.auth.notInvited, 403);
    if (invite.used_at) return fail(az.auth.alreadyRegistered, 409);
    inviteId = invite.id;
  }

  // 4. Istifadecini yarat. E-poct tesdiqi istenmir (Bolum 6.1).
  const { data: created, error: createError } =
    await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: name },
    });

  if (createError || !created?.user) {
    const already = /already|registered|exists/i.test(createError?.message ?? "");
    return fail(already ? az.auth.alreadyRegistered : az.common.error, already ? 409 : 500);
  }

  const userId = created.user.id;

  // 5. Profil setri.
  const { error: profileError } = await supabase.from("profiles").insert({
    id: userId,
    display_name: name,
    role: isAdmin ? "admin" : "student",
  });

  if (profileError) {
    // Yarimciq qalmis istifadeci qalmasin.
    await supabase.auth.admin.deleteUser(userId);
    return fail(az.common.error, 500);
  }

  // 6. Deveti islenmis kimi isarele. Alinmasa qeydiyyat yene de etibarlidir.
  if (inviteId) {
    await supabase
      .from("invites")
      .update({ used_at: new Date().toISOString() })
      .eq("id", inviteId);
  }

  return NextResponse.json({ ok: true, role: isAdmin ? "admin" : "student" });
}
