-- Transkript artik tek cagirista degil, video zaman dilimlerine bolunerek
-- cikariliyor. Sebebi olculdu: her seyi tek istekte isteyince model
-- transkripti ozetliyor (44 dakikalik derse 2493 karakter) ve videonun
-- sonunu hic kapsamiyor. Dilim dilim istendiginde ayni ders ~40.000
-- karakterlik gercek konusma metni veriyor.
--
-- Her dilim ayri satir olarak saklanir: bir dilim alinmazsa yalniz o
-- yeniden istenir, butun ders bastan islenmez.

create table if not exists public.transcript_segments (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  idx int not null,
  start_seconds int not null,
  end_seconds int not null,
  text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint transcript_segments_unique unique (lesson_id, idx),
  constraint transcript_segments_range check (end_seconds > start_seconds)
);

create index if not exists transcript_segments_lesson_idx
  on public.transcript_segments (lesson_id, idx);

drop trigger if exists transcript_segments_touch_updated_at on public.transcript_segments;
create trigger transcript_segments_touch_updated_at
  before update on public.transcript_segments
  for each row execute function private.touch_updated_at();

alter table public.transcript_segments enable row level security;

drop policy if exists transcript_segments_select_authenticated on public.transcript_segments;
create policy transcript_segments_select_authenticated on public.transcript_segments
  for select to authenticated using (true);

drop policy if exists transcript_segments_write_admin on public.transcript_segments;
create policy transcript_segments_write_admin on public.transcript_segments
  for all to authenticated
  using (private.is_admin()) with check (private.is_admin());

revoke all on public.transcript_segments from anon;
