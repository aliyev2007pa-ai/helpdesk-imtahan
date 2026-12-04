-- Gemini'nin resumable upload protokolu son parcayi "finalize" komutu ile
-- ister, o komut ise tarayiciya CORS ile kapalidir (olculdu). Bu yuzden son
-- 8 MB'tan kucuk parca once buraya yuklenir, sunucu onu okuyup Gemini'ye
-- gonderir ve hemen siler. Vercel'in 4.5 MB govde siniri boylece asilmaz.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads', 'uploads', false, 8388608, array['application/octet-stream'])
on conflict (id) do update
  set public = false,
      file_size_limit = 8388608,
      allowed_mime_types = array['application/octet-stream'];

-- Yalniz admin kendi gecici parcasini yazabilir/okuyabilir/silebilir.
drop policy if exists uploads_admin_insert on storage.objects;
create policy uploads_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'uploads' and private.is_admin());

drop policy if exists uploads_admin_select on storage.objects;
create policy uploads_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'uploads' and private.is_admin());

drop policy if exists uploads_admin_delete on storage.objects;
create policy uploads_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'uploads' and private.is_admin());
