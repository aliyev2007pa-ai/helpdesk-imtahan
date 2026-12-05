-- Transkript addimi elave olundu, amma kind suzgeci onu qebul etmirdi:
-- insert sessizce dusurdu, yeni istifadeni saymirdiq.
alter table public.gemini_usage drop constraint if exists gemini_usage_kind_check;
alter table public.gemini_usage add constraint gemini_usage_kind_check
  check (kind in ('analyze','transcript','questions','grade'));
