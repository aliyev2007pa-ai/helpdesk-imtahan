-- Avtomatik davam etdirme sayaci.
--
-- Niye: emal yarida dayananda (Google bir an "mesgulem" deyende ya da
-- Vercel oz-ozune cagirilan zenciri kesende — HTTP 508) ders `failed`
-- qalirdi ve istifadeci elle "yeniden basla" basmali idi. Artiq baza
-- ozu her deqiqe sayti yoxlayir ve yarimciq dersi davam etdirir.
--
-- Bu sayac hedsiz tekrari dayandirir: dusmus bir ders en cox 5 defe
-- avtomatik tekrarlanir, sonra istifadecinin qerarini gozleyir. Yoxsa
-- duzelmeyen bir ders her deqiqe Gemini kotasini yeyerdi.
--
-- Isleyen (dusmemis) ders ucun sayac ARTIRILMIR: oradaki cagiris
-- addimin kilidine dusur ve Gemini-ye hec ne getmir, yani xerci yoxdur.
alter table public.lessons
  add column if not exists auto_resume_count smallint not null default 0;

comment on column public.lessons.auto_resume_count is
  'Avtomatik davam etdirme cehdlerinin sayi (en cox 5). Elle yeniden emal sifirlayir.';
