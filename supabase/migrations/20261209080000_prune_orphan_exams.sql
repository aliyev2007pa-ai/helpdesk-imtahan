-- Sahibsiz imtahanlari temizleyen funksiya.
--
-- Problem: `exams.lesson_ids` massivdir, massive FK qoymaq mumkun deyil.
-- Ona gore ders silinende ona baglı imtahan oz-ozune getmir.
--
-- Ders silme ucu tek derslik imtahanlari (`lesson_ids` tamamile o
-- dersden ibaret olanlari) ozu silir. Amma QARISIQ imtahanda bu ders
-- sadece biri ola biler: onda massivde olmayan bir ID qalir. Butun
-- dersleri silinmis qarisiq imtahan acilsa bos gorunerdi.
--
-- Olculdu 09.12.2026: sinaq dersleri silinende belə 5 imtahan qalmisdi.
create or replace function public.prune_orphan_exams()
returns integer
language sql
security definer
set search_path = public, pg_temp
as $$
  with bos as (
    delete from public.exams e
    where not exists (
      select 1
      from unnest(e.lesson_ids) lid
      join public.lessons l on l.id = lid
    )
    returning 1
  )
  select count(*)::int from bos;
$$;

-- Yalniz serverin oz acari cagira biler: istifadeci bu funksiyaya
-- catmamalidir (plan Bolum 6.9 — imtahan yazilari server-only).
revoke all on function public.prune_orphan_exams() from public, anon, authenticated;
grant execute on function public.prune_orphan_exams() to service_role;

comment on function public.prune_orphan_exams() is
  'Dersi qalmamis imtahanlari silir. Ders silindikden sonra cagirilir.';
