-- Faz 3: kadr sekilleri ucun storage kovasi, sual bankasi cedveli ve
-- kadr/sual addimlarinin veziyyet sutunlari.

-- ------------------------------------------------------------ frames kovasi
-- Gizli kova: sekiller yalniz imzalanmis unvanla gosterilir.
-- Olcu hedi 2 MB — en uzun kenar 1280 px WebP tipik olaraq 40-120 KB olur,
-- 2 MB cox genis paydir ve sehven boyuk fayl yuklenmesini dayandirir.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('frames', 'frames', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/webp', 'image/jpeg'];

-- Yazma yalniz admin: kadrlari dersi yukleyen cixarir.
drop policy if exists frames_admin_insert on storage.objects;
create policy frames_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'frames' and private.is_admin());

drop policy if exists frames_admin_update on storage.objects;
create policy frames_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'frames' and private.is_admin())
  with check (bucket_id = 'frames' and private.is_admin());

drop policy if exists frames_admin_delete on storage.objects;
create policy frames_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'frames' and private.is_admin());

-- Oxuma: giris etmis her kes. Imtahanda sekli gormek lazimdir.
-- anon-a aciq DEYIL.
drop policy if exists frames_read_authenticated on storage.objects;
create policy frames_read_authenticated on storage.objects
  for select to authenticated
  using (bucket_id = 'frames');

-- --------------------------------------------------------- sual bankasi
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  concept_id uuid references public.concepts(id) on delete set null,
  topic_id uuid references public.topics(id) on delete set null,
  type text not null check (type in ('mcq', 'image_mcq', 'true_false', 'open')),
  source text not null check (source in ('lesson', 'ai_extra')),
  difficulty smallint not null check (difficulty between 1 and 3),
  prompt text not null,
  options jsonb,
  correct_answer jsonb not null,
  key_points jsonb,
  explanation text not null,
  evidence_seconds int,
  frame_id uuid references public.frames(id) on delete set null,
  is_active boolean not null default true,
  flagged_by uuid references public.profiles(id) on delete set null,
  flagged_at timestamptz,
  created_at timestamptz not null default now(),

  -- Bolum 6.3: ders sualinin videoda yeri gosterilmelidir.
  constraint questions_lesson_needs_evidence
    check (source <> 'lesson' or evidence_seconds is not null),
  -- image_mcq mutleq bir kadra baglanir.
  constraint questions_image_needs_frame
    check (type <> 'image_mcq' or frame_id is not null),
  -- Siqli suallarda sik siyahisi olmalidir, true_false-da olmamalidir.
  constraint questions_options_shape
    check (
      (type in ('mcq', 'image_mcq') and options is not null)
      or (type in ('true_false', 'open') and options is null)
    ),
  -- open sualda axtarilacaq ana noqteler olmalidir.
  constraint questions_open_needs_key_points
    check (type <> 'open' or key_points is not null)
);

create index if not exists questions_lesson_id_idx on public.questions (lesson_id);
create index if not exists questions_topic_id_idx on public.questions (topic_id);
create index if not exists questions_concept_id_idx on public.questions (concept_id);
-- Imtahan yalniz aktiv suallardan qurulur.
create index if not exists questions_active_idx
  on public.questions (lesson_id) where is_active;

alter table public.questions enable row level security;

-- Oxumaq YALNIZ admine aciqdir.
--
-- Sebeb: bu cedvelde correct_answer, key_points ve explanation var.
-- Telebe oz seansi ile cedveli birbasa oxuya bilse butun dogru cavablari
-- cekerdi (plan Faz 4 tehlukesizlik yoxlamasi bunu qadagan edir).
-- Imtahan ekrani suallari serverden alir ve server dogru cavabi silib
-- gonderir.
--
-- Bolum 6.6: suali "sehvdir" deye isaretlemek SUALI HAMI UCUN kapatmir —
-- o, admin isidir. Ona gore telebe ucun update de yoxdur.
drop policy if exists questions_select_authenticated on public.questions;
create policy questions_select_admin on public.questions
  for select to authenticated using (private.is_admin());

drop policy if exists questions_write_admin on public.questions;
create policy questions_write_admin on public.questions
  for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

revoke all on public.questions from anon;

-- ----------------------------------------------- hattin veziyyet sutunlari
-- Kadrlar brauzerde cixarilir (video faylı yalniz orada var), suallar ise
-- serverde. Iki qol paralel gedir: transkript serverde, kadrlar brauzerde.
-- Sual addimi IKISI de bitende baslayir — hansi sonra bitirse o baslatir.
alter table public.lessons
  add column if not exists frames_captured_at timestamptz,
  add column if not exists questions_run_id uuid,
  add column if not exists questions_lock_at timestamptz;

comment on column public.lessons.frames_captured_at is
  'Kadrlar brauzerde cixarilib yuklenib. null = hele yox.';
comment on column public.lessons.questions_run_id is
  'Isleyen sual zencirinin kimliyi. Transkript kilidi ile eyni qayda.';
