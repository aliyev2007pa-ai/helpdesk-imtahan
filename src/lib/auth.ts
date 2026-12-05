import "server-only";
import { getServerSupabase } from "@/lib/supabase/server";

export type AdminCheck =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 403 };

/**
 * Admin olmayan hec kim ders yukleye ve emal baslada bilmir.
 * Rol her defe bazadan oxunur — client-den gelen hec bir iddiaya guvenilmir.
 */
export async function requireAdmin(): Promise<AdminCheck> {
  const supabase = await getServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401 };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") return { ok: false, status: 403 };
  return { ok: true, userId: user.id };
}

export type UserCheck =
  | { ok: true; userId: string; isAdmin: boolean }
  | { ok: false; status: 401 };

/**
 * Giris etmis her kes: imtahan ucuari ucun kifayetdir.
 * Rol da qaytarilir, cunki "bu sual sehvdir" admin basanda suali hami
 * ucun kapatir (Bolum 6.6).
 */
export async function requireUser(): Promise<UserCheck> {
  const supabase = await getServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401 };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  return { ok: true, userId: user.id, isAdmin: profile?.role === "admin" };
}
