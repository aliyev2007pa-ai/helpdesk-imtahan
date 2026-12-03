-- is_admin() public semada olanda PostgREST onu /rest/v1/rpc/is_admin kimi
-- acirdi (Security Advisor xeberdarligi). API-ye acilmayan private semaya
-- kocuruldu.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

revoke execute on function private.is_admin() from public, anon;
grant   execute on function private.is_admin() to authenticated;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or private.is_admin());

drop policy if exists "invites_admin_all" on public.invites;
create policy "invites_admin_all"
  on public.invites for all
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop function if exists public.is_admin();
