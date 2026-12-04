-- Faz 2: ders, konu, kavram, kare ve Gemini kullanim tablolari.
-- Plan Bolum 5 (veri modeli) ve Bolum 6.2 (video isleme hatti).

-- ---------------------------------------------------------------- lessons
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  lesson_number int not null unique,
  title text,
  duration_seconds int,
  status text not null default 'uploading'
    check (status in ('uploading','analyzing','capturing_frames','generating_questions','ready','failed')),
  failed_step text,
  error_message text,
  gemini_file_name text,
  gemini_file_uri text,
  gemini_file_expires_at timestamptz,
  summary text,
  transcript text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lessons_lesson_number_positive check (lesson_number > 0)
);

create index if not exists lessons_status_idx on public.lessons (status);
create index if not exists lessons_lesson_number_idx on public.lessons (lesson_number);

-- updated_at her degisiklikte kendiliginden yenilensin
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists lessons_touch_updated_at on public.lessons;
create trigger lessons_touch_updated_at
  before update on public.lessons
  for each row execute function private.touch_updated_at();

-- ----------------------------------------------------------------- topics
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- --------------------------------------------------------------- concepts
create table if not exists public.concepts (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  topic_id uuid references public.topics(id) on delete set null,
  name text not null,
  description text,
  timestamp_seconds int,
  created_at timestamptz not null default now()
);

create index if not exists concepts_lesson_id_idx on public.concepts (lesson_id);
create index if not exists concepts_topic_id_idx on public.concepts (topic_id);

-- ----------------------------------------------------------------- frames
create table if not exists public.frames (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  concept_id uuid references public.concepts(id) on delete set null,
  timestamp_seconds numeric not null,
  caption text,
  storage_path text,
  created_at timestamptz not null default now()
);

create index if not exists frames_lesson_id_idx on public.frames (lesson_id);
create index if not exists frames_concept_id_idx on public.frames (concept_id);
-- Kareleri yuklenmemis dersleri hizli bulmak icin
create index if not exists frames_pending_idx on public.frames (lesson_id) where storage_path is null;

-- ----------------------------------------------------------- gemini_usage
create table if not exists public.gemini_usage (
  id uuid primary key default gen_random_uuid(),
  day date not null default current_date,
  kind text not null check (kind in ('analyze','questions','grade')),
  lesson_id uuid references public.lessons(id) on delete set null,
  ok boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists gemini_usage_day_idx on public.gemini_usage (day);

-- -------------------------------------------------------------------- RLS
alter table public.lessons      enable row level security;
alter table public.topics       enable row level security;
alter table public.concepts     enable row level security;
alter table public.frames       enable row level security;
alter table public.gemini_usage enable row level security;

-- Giris yapmis herkes okur; sadece admin yazar.
do $$
declare t text;
begin
  foreach t in array array['lessons','topics','concepts','frames'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select_authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (true)',
      t || '_select_authenticated', t);

    execute format('drop policy if exists %I on public.%I', t || '_write_admin', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (private.is_admin()) with check (private.is_admin())',
      t || '_write_admin', t);
  end loop;
end;
$$;

-- gemini_usage: sadece admin okur. Yazma yalniz service role ile sunucuda.
drop policy if exists gemini_usage_select_admin on public.gemini_usage;
create policy gemini_usage_select_admin on public.gemini_usage
  for select to authenticated using (private.is_admin());

-- Giris yapmamis ziyaretciye hicbir sey acik degil.
revoke all on public.lessons      from anon;
revoke all on public.topics       from anon;
revoke all on public.concepts     from anon;
revoke all on public.frames       from anon;
revoke all on public.gemini_usage from anon;

-- --------------------------------------------- baslangic konulari (Azerice)
insert into public.topics (name) values
  ('Kabellər'), ('Portlar'), ('Konnektorlar'),
  ('Şəbəkə'), ('Avadanlıq'), ('Əməliyyat sistemi')
on conflict (name) do nothing;
