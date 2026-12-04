import { az } from "@/lib/i18n/az";
import { Card, PageTitle } from "@/components/ui";
import { LogoutButton } from "@/components/LogoutButton";
import { getServerSupabase } from "@/lib/supabase/server";

export default async function SettingsPage() {
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = user
    ? await supabase
        .from("profiles")
        .select("display_name, role")
        .eq("id", user.id)
        .maybeSingle()
    : { data: null };

  const isAdmin = profile?.role === "admin";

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

      <LogoutButton />
    </div>
  );
}
