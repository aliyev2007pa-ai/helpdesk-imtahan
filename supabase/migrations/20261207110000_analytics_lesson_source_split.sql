-- Ders basina sual sayisi "dersden / AI" olarak da gelsin.
--
-- Sebeb: plan Bolum 3 hem ders listesinde (sual sayisi + bilik cubugu),
-- hem ders sehifesinde (dersden / AI) bu reqemleri isteyir. Telebe
-- `questions` cedvelini OXUYA BILMIR (orada dogru cavablar var), ona
-- gore sayilar bu RPC-den gelir — yalniz reqem, metn yox.
--
-- Deyisen tek sey: `q` CTE-sine `source` elave olundu ve `by_lesson`
-- iki sayac daha qaytarir (`fromLesson`, `fromAi`). Qalan hersey
-- 20261207100000 ile eynidir.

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
    select
      qq.id, qq.lesson_id, qq.topic_id, qq.concept_id, qq.source,
      l.lesson_number, l.title as lesson_title,
      coalesce(p.box, 0) as box,
      coalesce(array_length(p.recent_results, 1), 0) > 0 as answered,
      case
        when p.question_id is null
          or coalesce(array_length(p.recent_results, 1), 0) = 0
        then null
        else (select avg(v)::numeric from unnest(p.recent_results) as v)
      end as knowledge,
      case
        when coalesce(array_length(p.recent_results, 1), 0) = 0 then null
        else p.recent_results[array_length(p.recent_results, 1)]
      end as last_score
    from public.questions qq
    join public.lessons l on l.id = qq.lesson_id
    left join public.question_progress p
      on p.question_id = qq.id and p.user_id = me
    where qq.is_active and l.status = 'ready'
  ),
  overall as (
    select count(*) as total, count(knowledge) as answered,
           round(avg(knowledge)) as knowledge
    from q
  ),
  by_topic as (
    select t.id, t.name, count(*) as total, count(q.knowledge) as answered,
           round(avg(q.knowledge)) as knowledge
    from q join public.topics t on t.id = q.topic_id
    group by t.id, t.name
  ),
  by_lesson as (
    select q.lesson_id as id, q.lesson_number, q.lesson_title,
           count(*) as total,
           count(*) filter (where q.source = 'lesson') as from_lesson,
           count(*) filter (where q.source = 'ai_extra') as from_ai,
           count(q.knowledge) as answered,
           round(avg(q.knowledge)) as knowledge
    from q
    group by q.lesson_id, q.lesson_number, q.lesson_title
  ),
  by_concept as (
    select c.id, c.name, c.lesson_id,
           (select lesson_number from public.lessons where id = c.lesson_id) as lesson_number,
           count(*) as total, count(q.knowledge) as answered,
           round(avg(q.knowledge)) as knowledge
    from q join public.concepts c on c.id = q.concept_id
    group by c.id, c.name, c.lesson_id
  ),
  history as (
    select e.id, e.mode, e.score_percent, e.finished_at
    from public.exams e
    where e.user_id = me and e.finished_at is not null
      and e.finished_at > now() - interval '30 days'
    order by e.finished_at desc
    limit 50
  )
  select jsonb_build_object(
    'overall', (select jsonb_build_object('knowledge', knowledge, 'total', total, 'answered', answered) from overall),
    'mistakes', (
      select count(*) from q
      where answered and (coalesce(last_score, 0) < 70 or box <= 2)
    ),
    'topics', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'knowledge', knowledge,
        'total', total, 'answered', answered) order by knowledge nulls last, name)
      from by_topic), '[]'::jsonb),
    'lessons', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'lessonNumber', lesson_number, 'title', lesson_title,
        'knowledge', knowledge, 'total', total, 'answered', answered,
        'fromLesson', from_lesson, 'fromAi', from_ai) order by lesson_number)
      from by_lesson), '[]'::jsonb),
    'concepts', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'lessonId', lesson_id,
        'lessonNumber', lesson_number, 'knowledge', knowledge, 'total', total,
        'answered', answered) order by lesson_number, knowledge nulls last, name)
      from by_concept), '[]'::jsonb),
    'weakConcepts', coalesce((
      select jsonb_agg(x) from (
        select jsonb_build_object('id', id, 'name', name, 'lessonId', lesson_id,
          'lessonNumber', lesson_number, 'knowledge', knowledge, 'total', total,
          'answered', answered) as x
        from by_concept where answered > 0
        order by knowledge, answered desc limit 5
      ) s), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'mode', mode,
        'scorePercent', score_percent, 'finishedAt', finished_at) order by finished_at desc)
      from history), '[]'::jsonb)
  ) into result;

  return result;
end $$;

revoke all on function public.get_analytics() from public;
revoke all on function public.get_analytics() from anon;
grant execute on function public.get_analytics() to authenticated;
