import { redirect } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase/server";
import { NewLessonForm } from "@/components/NewLessonForm";
import { PageTitle } from "@/components/ui";
import { az } from "@/lib/i18n/az";

export default async function NewLessonPage() {
  // Ders yuklemek yalniz admin isidir.
  const supabase = await getServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/giris");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") redirect("/dersler");

  return (
    <div className="space-y-3">
      <PageTitle>{az.lessons.uploadTitle}</PageTitle>
      <NewLessonForm />
    </div>
  );
}
