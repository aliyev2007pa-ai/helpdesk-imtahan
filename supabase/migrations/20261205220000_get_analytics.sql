-- Analiz hesablari TEK cagirida (Bolum 6.5).
--
-- PLANDAN SAPMA (qesden, tehlukesizlik): plan `get_analytics(user_id)`
-- deyirdi. Parametr qebul etsek, giris etmis her kes basqasinin
-- user_id-sini verib onun butun ireliyisini gore bilerdi. Funksiya
-- PARAMETRSIZDIR ve daxilde `auth.uid()` isledir — baska birinin
-- melumatini istemek mumkun deyil.
--
-- `security definer`: `question_progress` ve `questions` cedvellerini
-- oxumaq lazimdir, amma telebenin `questions`-e oxuma icazesi yoxdur
-- (orada dogru cavablar var). Funksiya yalniz SAYILAR qaytarir — sual
-- metni, dogru cavab ve izah buradan HEC VAXT cixmir.
--
-- Hesablar (Bolum 6.5):
--   sual bilik puani = `recent_results` ortalamasi
--   ders/movzu bilik faizi = SORULMUS aktiv suallarin bilik ortalamasi
--   kapsam faizi = aktiv suallarin necesi en az bir defe cavablanib

create or replace function public.get_analytics()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null then
    raise exception 'giris lazimdir';
  end if;

  with q as (
    -- Imtahana gire bilen butun suallar: hazir ders + aktiv sual.
    select
      qq.id,
      qq.lesson_id,
      qq.topic_id,
      qq.concept_id,
      l.lesson_number,
      l.title as lesson_title,
      -- Bilik puani: son cavablarin ortalamasi. Hec sorulmamisda NULL.
      case
        when p.question_id is null
          or coalesce(array_length(p.recent_results, 1), 0) = 0
        then null
        else (
          select avg(v)::numeric
          from unnest(p.recent_results) as v
        )
      end as knowledge
    from public.questions qq
    join public.lessons l on l.id = qq.lesson_id
    left join public.question_progress p
      on p.question_id = qq.id and p.user_id = me
    where qq.is_active and l.status = 'ready'
  ),
  overall as (
    select
      count(*) as total,
      count(knowledge) as answered,
      round(avg(knowledge)) as knowledge
    from q
  ),
  by_topic as (
    select
      t.id, t.name,
      count(*) as total,
      count(q.knowledge) as answered,
      round(avg(q.knowledge)) as knowledge
    from q
    join public.topics t on t.id = q.topic_id
    group by t.id, t.name
  ),
  by_lesson as (
    select
      q.lesson_id as id,
      q.lesson_number,
      q.lesson_title,
      count(*) as total,
      count(q.knowledge) as answered,
      round(avg(q.knowledge)) as knowledge
    from q
    group by q.lesson_id, q.lesson_number, q.lesson_title
  ),
  by_concept as (
    select
      c.id, c.name,
      c.lesson_id,
      (select lesson_number from public.lessons where id = c.lesson_id) as lesson_number,
      count(*) as total,
      count(q.knowledge) as answered,
      round(avg(q.knowledge)) as knowledge
    from q
    join public.concepts c on c.id = q.concept_id
    group by c.id, c.name, c.lesson_id
  ),
  history as (
    select e.id, e.mode, e.score_percent, e.finished_at
    from public.exams e
    where e.user_id = me
      and e.finished_at is not null
      and e.finished_at > now() - interval '30 days'
    order by e.finished_at desc
    limit 50
  )
  select jsonb_build_object(
    'overall', (
      select jsonb_build_object(
        'knowledge', knowledge, 'total', total, 'answered', answered
      ) from overall
    ),
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name,
        'knowledge', knowledge, 'total', total, 'answered', answered
      ) order by knowledge nulls last, name)
      from by_topic
    ), '[]'::jsonb),
    'lessons', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'lessonNumber', lesson_number, 'title', lesson_title,
        'knowledge', knowledge, 'total', total, 'answered', answered
      ) order by lesson_number)
      from by_lesson
    ), '[]'::jsonb),
    -- Butun kavramlar: ders setrine toxunanda o dersin zeif kavramlari
    -- acilir (Bolum 6.5, addim 3). Ayrica cagiri etmirik.
    'concepts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name,
        'lessonId', lesson_id, 'lessonNumber', lesson_number,
        'knowledge', knowledge, 'total', total, 'answered', answered
      ) order by lesson_number, knowledge nulls last, name)
      from by_concept
    ), '[]'::jsonb),
    -- En zeif 5 kavram: yalniz SORULMUS olanlar siralanir, yoxsa hec
    -- toxunulmamis kavramlar "en zeif" kimi gorunerdi.
    'weakConcepts', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object(
          'id', id, 'name', name,
          'lessonId', lesson_id, 'lessonNumber', lesson_number,
          'knowledge', knowledge, 'total', total, 'answered', answered
        ) as x
        from by_concept
        where answered > 0
        order by knowledge, answered desc
        limit 5
      ) s
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'mode', mode,
        'scorePercent', score_percent, 'finishedAt', finished_at
      ) order by finished_at desc)
      from history
    ), '[]'::jsonb)
  ) into result;

  return result;
end $$;

-- anon cagira bilmemelidir.
revoke all on function public.get_analytics() from public;
revoke all on function public.get_analytics() from anon;
grant execute on function public.get_analytics() to authenticated;

comment on function public.get_analytics() is
  'Bolum 6.5 analiz hesablari. Parametr YOXDUR: hemise auth.uid() ucun '
  'hesablayir, ona gore basqasinin melumatini istemek mumkun deyil. '
  'Yalniz sayilar qaytarir — sual metni ve dogru cavab buradan cixmir.';
