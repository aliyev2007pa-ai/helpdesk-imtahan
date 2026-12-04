import { NextResponse } from "next/server";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { az } from "@/lib/i18n/az";

const bodySchema = z.object({
  // Telefon klaviaturasi coxu zaman sona bosluq elave edir — kirpmasaq
  // e-poct yararsiz sayilir ve istifadeci sebebini bilmir.
  email: z.string().trim().pipe(z.email(az.auth.emailInvalid).max(200)),
  password: z.string().min(1).max(200),
});

export async function POST(request: Request) {
  const limited = rateLimit(`login:${clientIp(request)}`);
  if (!limited.ok) {
    return NextResponse.json(
      { error: az.auth.tooManyAttempts },
      { status: 429, headers: { "Retry-After": String(limited.retryAfterSeconds) } },
    );
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: az.common.error }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    // Yazilisin ozu sehvdirse bunu demek hesab axtarisina yol vermir.
    const emailBroken = parsed.error.issues.some((i) => i.path[0] === "email");
    return NextResponse.json(
      { error: emailBroken ? az.auth.emailInvalid : az.auth.wrongCredentials },
      { status: 400 },
    );
  }

  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email.toLowerCase(),
    password: parsed.data.password,
  });

  // Hansinin sehv oldugunu demirik — hesab axtarisinin qarsisini alir.
  if (error) {
    return NextResponse.json({ error: az.auth.wrongCredentials }, { status: 401 });
  }

  return NextResponse.json({ ok: true });
}
