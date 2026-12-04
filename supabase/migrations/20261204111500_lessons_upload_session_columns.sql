-- Yukleme yarida kalirsa ayni oturumdan devam edilebilsin diye
-- oturum adresi ve dosya boyutu sunucuda saklanir. Adres tarayiciya
-- verilir ama tarayicidan geri alinmaz: guvenilir kaynak burasidir.
alter table public.lessons
  add column if not exists gemini_upload_url text,
  add column if not exists upload_size_bytes bigint,
  add column if not exists upload_mime_type text,
  add column if not exists uploaded_bytes bigint not null default 0;
