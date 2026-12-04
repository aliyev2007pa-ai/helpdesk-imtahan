-- Guvenlik: fonksiyonun search_path'i sabitlenmezse, cagiran rolun
-- search_path'i ile baska bir semadaki ayni adli nesne calistirilabilir.
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
