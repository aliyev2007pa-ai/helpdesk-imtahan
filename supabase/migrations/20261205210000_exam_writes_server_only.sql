-- Imtahan cedvellerine YAZMAQ yalniz serverin isidir.
--
-- OLCULDU (05.12.2026): RLS siyasetleri "oz setrin" deyirdi, amma
-- `authenticated` rolunun INSERT/UPDATE/DELETE icazesi da var idi. Yeni
-- giris etmis bir telebe anon acari ve oz JWT-si ile duz PostgREST-e
-- muraciet edib
--
--   exam_answers.score     -> 100
--   exams.score_percent    -> 100
--   question_progress.box  -> 5
--
-- yaza bilirdi. Test bunu tesdiqledi: uc yazidan ucu de kecdi.
--
-- Plan (Bolum 6.4) deyir ki "butun qaydalar serverde uygulanir, puan
-- yalniz serverde yazilir". RLS bunu TEK BASINA tutmur, cunki RLS
-- sutun seviyyesinde deyil — setir ozunundursa butun sutunlari yaza
-- bilirsen. Ona gore yazma icazesini tamamile geri aliriq.
--
-- Oxumaq oldugu kimi qalir: siyasetler yine yalniz oz setirlerini
-- gosterir. Butun yazilar service role ile edilir (API ucunda sahiblik
-- evvelce istifadecinin oz clienti ile yoxlanilir).

revoke insert, update, delete on public.exams             from authenticated;
revoke insert, update, delete on public.exam_answers      from authenticated;
revoke insert, update, delete on public.question_progress from authenticated;

-- anon onsuz da hec bir icazeye malik deyil, tekrar yaziriq ki aciq olsun.
revoke all on public.exams             from anon;
revoke all on public.exam_answers      from anon;
revoke all on public.question_progress from anon;

comment on column public.exam_answers.score is
  'Puan. YALNIZ server (service role) yazir — telebenin yazma icazesi yoxdur.';
comment on column public.question_progress.box is
  'Leitner qutusu. YALNIZ server yazir.';
