-- Faz 4: imtahan, cavablar ve tekrar qutusu.

-- ------------------------------------------------------------------- exams
create table if not exists public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('lesson', 'mixed', 'mistakes')),
  lesson_ids uuid[] not null default '{}',
  include_ai_extra boolean not null default true,
  -- Sual siyahisi imtahanin BASINDA sabitlenir: yarida cixib qayidanda
  -- eyni imtahan eyni siра ile davam edir (Bolum 6.4).
  question_ids uuid[] not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score_percent numeric,
  -- coalesce SERTDIR: bos dizide array_length(x, 1) NULL qaytarir,
  -- NULL > 0 ise NULL olur ve CHECK NULL-u KECIRIR. Olculdu:
  -- coalesce olmadan bos sual siyahisi bazaya dusurdu.
  constraint exams_has_questions
    check (coalesce(array_length(question_ids, 1), 0) > 0)
);

create index if not exists exams_user_started_idx
  on public.exams (user_id, started_at desc);

-- ------------------------------------------------------------ exam_answers
create table if not exists public.exam_answers (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  user_answer jsonb,
  is_correct boolean,
  score smallint check (score between 0 and 100),
  grading_status text not null default 'graded'
    check (grading_status in ('graded', 'pending', 'skipped_flagged')),
  ai_feedback text,
  answered_at timestamptz not null default now(),
  constraint exam_answers_unique unique (exam_id, question_id)
);

create index if not exists exam_answers_exam_idx on public.exam_answers (exam_id);

-- -------------------------------------------------------- question_progress
-- Leitner qutusu: dogru (>=70) cavab qutunu bir yuxari qaldirir, sehv
-- cavab 1-e qaytarir. Qarisiq imtahanda secim bu qutuya gore cekilir.
create table if not exists public.question_progress (
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  box smallint not null default 1 check (box between 1 and 5),
  attempts int not null default 0,
  correct_count int not null default 0,
  -- Son 3 cavabin puani (0-100). Bilik faizi bunun ortalamasidir.
  recent_results smallint[] not null default '{}',
  last_answered_at timestamptz,
  last_wrong_at timestamptz,
  primary key (user_id, question_id)
);

create index if not exists question_progress_box_idx
  on public.question_progress (user_id, box);
create index if not exists question_progress_wrong_idx
  on public.question_progress (user_id, last_wrong_at desc nulls last);

-- -------------------------------------------------------------------- RLS
-- Her kes YALNIZ oz setirlerini gorur ve yazir.
alter table public.exams             enable row level security;
alter table public.exam_answers      enable row level security;
alter table public.question_progress enable row level security;

drop policy if exists exams_own on public.exams;
create policy exams_own on public.exams
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Cavab setri oz imtahanina aid olmalidir.
drop policy if exists exam_answers_own on public.exam_answers;
create policy exam_answers_own on public.exam_answers
  for all to authenticated
  using (
    exists (
      select 1 from public.exams e
      where e.id = exam_answers.exam_id and e.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.exams e
      where e.id = exam_answers.exam_id and e.user_id = auth.uid()
    )
  );

drop policy if exists question_progress_own on public.question_progress;
create policy question_progress_own on public.question_progress
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.exams             from anon;
revoke all on public.exam_answers      from anon;
revoke all on public.question_progress from anon;
