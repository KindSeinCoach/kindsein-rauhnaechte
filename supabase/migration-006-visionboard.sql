-- Persönliches Vision Board: jede Person sieht und bearbeitet nur ihr eigenes Board.
create table if not exists public.rauhnacht_vision (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  updated_at timestamptz not null default now()
);
alter table public.rauhnacht_vision enable row level security;
drop policy if exists rn_vision_own on public.rauhnacht_vision;
create policy rn_vision_own on public.rauhnacht_vision for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.rauhnacht_has_access());
grant select, insert, update, delete on public.rauhnacht_vision to authenticated, service_role;
revoke all on public.rauhnacht_vision from anon;

-- Eigene Bilder: privater Speicher, je Person ein Ordner (Name = Nutzer-ID), 10 MB je Bild
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rauhnacht-vision', 'rauhnacht-vision', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif'])
on conflict (id) do nothing;

drop policy if exists rn_vision_read on storage.objects;
create policy rn_vision_read on storage.objects for select to authenticated
  using (bucket_id = 'rauhnacht-vision' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists rn_vision_insert on storage.objects;
create policy rn_vision_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'rauhnacht-vision' and (storage.foldername(name))[1] = auth.uid()::text
              and public.rauhnacht_has_access());
drop policy if exists rn_vision_delete on storage.objects;
create policy rn_vision_delete on storage.objects for delete to authenticated
  using (bucket_id = 'rauhnacht-vision' and (storage.foldername(name))[1] = auth.uid()::text);
