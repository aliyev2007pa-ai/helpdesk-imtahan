-- EMALI AVTOMATIK DAVAM ETDIREN ZAMANLAYICI.
--
-- Niye: emal addimlari bir-birini oz-ozune cagirir ve Vercel bu zenciri
-- bir yerden sonra kesir (HTTP 508). Gemini 503/429 verende ise ders
-- `failed` qalirdi. Her iki halda istifadeci elle "yeniden basla" basmali
-- idi — ders 29 tam bu sebebden iki gun gozledi (olculdu 07-09.12.2026).
--
-- Artiq BAZA her deqiqe sayta bir siqnal gonderir. Telefonun aciq
-- olmasina ehtiyac yoxdur. Hansi dersin davam etdirilecegine sayt
-- qerar verir (`/api/tick`).
--
-- Pulsuz: pg_cron ve pg_net Supabase-in pulsuz paketinde var.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Funksiya `private` sxemasinda dayanir: PostgREST yalniz `public`-i
-- kenara acir, demeli bu funksiya internetden cagirila bilmez.
--
-- DIQQET: burada sxema seviyesinde `revoke` ETMEK OLMAZ. Ilk yazilista
-- elə edildi ve 20261203183500-de `authenticated`-e verilmis USAGE
-- icazesi silindi; netice olarak `private.is_admin()` cagirila bilmedi
-- ve ona baglı 16 qayda (lessons, questions, profiles, frames kovasi...)
-- isden dusdu. Funksiya seviyesindeki `revoke` (asagida) kifayetdir.
create schema if not exists private;

-- Acar ve unvan KODDA DEYIL, Supabase Vault-dadir. Bu fayl yalniz
-- onlarin ADINI bilir — burada hec bir sirr yoxdur (plan Bolum 6.9).
--
-- Sirrler bir defelik qoyulur ve bu fayla yazilmir:
--   select vault.create_secret('<unvan>', 'site_url', 'pipeline_tick ucun');
--   select vault.create_secret('<acar>',  'internal_task_key', 'pipeline_tick ucun');
-- `internal_task_key` Vercel-deki `INTERNAL_TASK_KEY` ile EYNI olmalidir.
create or replace function private.pipeline_tick()
returns void
language plpgsql
security definer
set search_path = private, extensions, vault, pg_temp
as $$
declare
  site text;
  key text;
begin
  select decrypted_secret into site
    from vault.decrypted_secrets where name = 'site_url';
  select decrypted_secret into key
    from vault.decrypted_secrets where name = 'internal_task_key';

  -- Sirr qoyulmayibsa sessizce dayaniriq: zamanlayici xeta yigmasin.
  if site is null or key is null then
    return;
  end if;

  perform net.http_post(
    url := site || '/api/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-internal-key', key
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000
  );
end;
$$;

revoke all on function private.pipeline_tick() from public, anon, authenticated;

comment on function private.pipeline_tick() is
  'Her deqiqe /api/tick-i cagirir: yarimciq qalmis dersi davam etdirir.';

-- Her deqiqe. Emal addimlari dakikalarla olculur, ve isleyen ders ucun
-- bu cagirisin xerci yoxdur (addimin kilidine dusur).
select cron.schedule('pipeline-tick', '* * * * *', 'select private.pipeline_tick()');
