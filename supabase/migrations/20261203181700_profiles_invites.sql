-- Faz 1: profiles + invites (Bolum 5), hamisinda RLS acik.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  role text not null default 'student' check (role in ('admin', 'student')),
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and position('@' in email) > 1),
  invited_by uuid references public.profiles (id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.invites  enable row level security;

-- Admin yoxlamasi. SECURITY DEFINER: profiles uzerindeki RLS-i yan kecir,
-- beleliklə siyasetler ozlerini cagirib dovre yaratmir.
create or replace function public.is_admin()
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

revoke execute on function public.is_admin() from public, anon;
grant   execute on function public.is_admin() to authenticated;

-- profiles: her kes ancaq oz setrini gorur; admin hamisini gorur.
-- Yazma emeliyyatlari yalniz serverde (service role) aparilir.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or public.is_admin());

-- invites: yalniz admin oxuyur ve yazir.
-- Qeydiyyat yoxlanisi serverde service role ile aparilir (Bolum 6.1).
drop policy if exists "invites_admin_all" on public.invites;
create policy "invites_admin_all"
  on public.invites for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- anon rolunun bu cedvellerde hec bir isi yoxdur.
revoke all on public.profiles from anon;
revoke all on public.invites  from anon;

create index if not exists invites_used_at_idx on public.invites (used_at);
