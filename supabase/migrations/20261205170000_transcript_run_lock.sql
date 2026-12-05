-- Ayni ders ucun IKI transkript zencirinin birden islemesinin onu kesilir.
--
-- Nece bas verirdi: analyze zenciri baslatir, istifadeci (ya da yeniden
-- cehd) ikinci bir zencir baslatir. Her ikisi ayni dilimleri Gemini-den
-- isteyir. Olculdu (05.12.2026): pulsuz katmanda hed GUNDE 20 istekdir,
-- yeni iki qat is gunun yarisini yandirir. Vercel-in verdiyi
-- "508 Loop Detected" cavablari da bu ikileme vaxti goruldu.
--
-- Hell: hər zencirin bir run_id-si var.
--   * Yeni zencir kilidi yalniz bos ya kohnedirse tutur.
--   * Zencirin oz halqalari run_id ile kilidi tezeleyir.
--   * run_id uyusmursa halqa sakitce dayanir — demeli bu zencir
--     evezlenib (meselen admin tehlili yeniden baslatmisdir).
--
-- Kilid 8 dəqiqə sonra kohne sayilir: bir halqanin en uzun omru
-- maxDuration = 300 saniyedir, yeni funksiya cokse bele kilid ozu acilir
-- ve ders hemise yerinden davam etdirile biler.
alter table public.lessons
  add column if not exists transcript_run_id uuid,
  add column if not exists transcript_lock_at timestamptz;

comment on column public.lessons.transcript_run_id is
  'Isleyen transkript zencirinin kimliyi. null = zencir yoxdur.';
comment on column public.lessons.transcript_lock_at is
  'Zencirin son halqasinin basladigi an. 8 deqiqeden kohnedirse kilid aciq sayilir.';
