import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";
import { LogoutButton } from "@/components/LogoutButton";
import { InviteManager, type InviteRow } from "@/components/InviteManager";
import { getServerSupabase } from "@/lib/supabase/server";
import { getQuotaSummary } from "@/lib/gemini/quota";
import { QuotaCard } from "@/components/QuotaCard";

export default async function SettingsPage() {
  const supabase = await getServerSupabase();

  // Devet siyahisi RLS ile qorunur: admin olmayana bos gelir. Ona gore
  // onu SERTSIZ, istifadeci melumati ile PARALEL sorgulayiriq — evvel
  // ardicil gedirdi.
  const [{ data: auth }, { data: invites }] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("invites")
      .select("id, email, used_at")
      .order("created_at", { ascending: false }),
  ]);

  const user = auth?.user ?? null;
  const { data: profile } = user
    ? await supabase
        .from("profiles")
        .select("display_name, role")
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };

  const isAdmin = profile?.role === "admin";

  // Plan Bolum 6.7: ayarlar sehifesi bugunku Gemini cagiri sayini gosterir.
  // Hesablama `getQuotaSummary`-dedir — eyni kart yukleme ekraninda da
  // isledilir, yeni iki yerde iki ayri heqiqet olmur.
  const kvota = isAdmin ? await getQuotaSummary() : null;

  const inviteRows: InviteRow[] = (invites ?? []).map((i) => ({
    id: i.id as string,
    email: i.email as string,
    usedAt: (i.used_at as string | null) ?? null,
  }));

  return (
    <div className="space-y-3">
      <PageTitle>{az.settings.title}</PageTitle>

      <Card>
        <p className="text-sm text-ink-soft">{az.settings.profile}</p>
        <p className="font-serif text-xl text-ink mt-1">
          {profile?.display_name ?? "—"}
        </p>
        <p className="text-sm text-ink-soft mt-1">{user?.email}</p>
        <p className="mt-2 inline-block rounded-card bg-mustard px-2 py-1 text-xs font-semibold text-ink">
          {isAdmin ? az.common.admin : az.common.student}
        </p>
      </Card>

      {/* Kohne sayac yalniz "2 / 18" yazirdi — ne qalani, ne de nece ders
          cixdigini gosterirdi. Eyni kart artiq yukleme ekraninda da var. */}
      {isAdmin && kvota ? <QuotaCard xulase={kvota} /> : null}

      {isAdmin ? (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold text-ink">
            {az.settings.invites}
          </h2>
          <InviteManager initial={inviteRows} />
        </Card>
      ) : null}

      <LogoutButton />
    </div>
  );
}
