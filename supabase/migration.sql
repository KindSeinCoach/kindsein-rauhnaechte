-- Rauhnacht-App: eigene Tabellen, teilt sich nur Login (auth) und Admin-Rolle mit der Akademie.

create table if not exists public.rauhnacht_items (
  id uuid primary key default gen_random_uuid(),
  night smallint not null check (night between 0 and 12),
  kind text not null check (kind in ('pdf','video','audio','link')),
  title text not null check (length(title) between 1 and 200),
  path text,             -- Datei im Bucket "rauhnaechte"
  url text check (url is null or url ~ '^https://'),  -- Video-Link (YouTube, Vimeo)
  mime text,
  size bigint,
  position int not null default 0,
  created_at timestamptz not null default now(),
  check ((path is not null) <> (url is not null))
);

create table if not exists public.rauhnacht_access (
  email text primary key check (email = lower(email)),
  stripe_session_id text unique,
  amount_cents int,
  livemode boolean,
  early_start boolean,
  granted_by text not null default 'stripe',
  created_at timestamptz not null default now()
);

create table if not exists public.rauhnacht_push (
  endpoint text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null,
  morning boolean not null default true,
  evening boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.rauhnacht_done (
  user_id uuid not null references auth.users(id) on delete cascade,
  night smallint not null check (night between 0 and 12),
  done_at timestamptz not null default now(),
  primary key (user_id, night)
);

create table if not exists public.rauhnacht_push_log (
  day date not null,
  slot text not null check (slot in ('morning','evening')),
  sent int not null default 0,
  failed int not null default 0,
  created_at timestamptz not null default now(),
  primary key (day, slot)
);

create table if not exists private.rauhnacht_vapid (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_key text not null
);

-- Wer darf rein? Bezahlt (E-Mail aus dem bestätigten Login) oder Akademie-Admin.
create or replace function public.rauhnacht_has_access()
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(
    exists (select 1 from public.rauhnacht_access a where a.email = lower(auth.jwt()->>'email'))
    or public.academy_is_admin(), false);
$$;
revoke all on function public.rauhnacht_has_access() from public, anon;
grant execute on function public.rauhnacht_has_access() to authenticated;

alter table public.rauhnacht_items enable row level security;
alter table public.rauhnacht_access enable row level security;
alter table public.rauhnacht_push enable row level security;
alter table public.rauhnacht_done enable row level security;
alter table public.rauhnacht_push_log enable row level security;

drop policy if exists rn_items_read on public.rauhnacht_items;
create policy rn_items_read on public.rauhnacht_items for select to authenticated using (public.rauhnacht_has_access());
drop policy if exists rn_items_admin on public.rauhnacht_items;
create policy rn_items_admin on public.rauhnacht_items for all to authenticated using (public.academy_is_admin()) with check (public.academy_is_admin());

drop policy if exists rn_access_read on public.rauhnacht_access;
create policy rn_access_read on public.rauhnacht_access for select to authenticated
  using (email = lower(auth.jwt()->>'email') or public.academy_is_admin());

drop policy if exists rn_push_own on public.rauhnacht_push;
create policy rn_push_own on public.rauhnacht_push for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.rauhnacht_has_access());

drop policy if exists rn_done_own on public.rauhnacht_done;
create policy rn_done_own on public.rauhnacht_done for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.rauhnacht_has_access());

drop policy if exists rn_log_admin on public.rauhnacht_push_log;
create policy rn_log_admin on public.rauhnacht_push_log for select to authenticated using (public.academy_is_admin());

grant select, insert, update, delete on public.rauhnacht_items, public.rauhnacht_push, public.rauhnacht_done to authenticated;
grant select on public.rauhnacht_access, public.rauhnacht_push_log to authenticated;
revoke all on public.rauhnacht_items, public.rauhnacht_access, public.rauhnacht_push, public.rauhnacht_done, public.rauhnacht_push_log from anon;

-- Speicher für PDFs, Videos, Audios (privat, 50 MB je Datei)
insert into storage.buckets (id, name, public, file_size_limit)
values ('rauhnaechte', 'rauhnaechte', false, 52428800)
on conflict (id) do nothing;

drop policy if exists rn_files_read on storage.objects;
create policy rn_files_read on storage.objects for select to authenticated
  using (bucket_id = 'rauhnaechte' and public.rauhnacht_has_access());
drop policy if exists rn_files_insert on storage.objects;
create policy rn_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'rauhnaechte' and public.academy_is_admin());
drop policy if exists rn_files_delete on storage.objects;
create policy rn_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'rauhnaechte' and public.academy_is_admin());

-- Nur für die Server-Funktion (Service-Rolle): Push-Schlüssel und Empfänger
create or replace function public.rauhnacht_vapid_get()
returns table(public_key text, private_key text) language sql security definer set search_path to '' as $$
  select public_key, private_key from private.rauhnacht_vapid where id = 1;
$$;
create or replace function public.rauhnacht_vapid_set(pub text, priv text)
returns void language sql security definer set search_path to '' as $$
  insert into private.rauhnacht_vapid (id, public_key, private_key) values (1, pub, priv) on conflict (id) do nothing;
$$;
create or replace function public.rauhnacht_push_targets(slot text)
returns table(endpoint text, subscription jsonb) language sql security definer set search_path to '' as $$
  select p.endpoint, p.subscription
  from public.rauhnacht_push p
  join auth.users u on u.id = p.user_id
  where (case when slot = 'evening' then p.evening else p.morning end)
    and (exists (select 1 from public.rauhnacht_access a where a.email = lower(u.email))
         or exists (select 1 from private.admin_users x where x.user_id = p.user_id));
$$;
revoke all on function public.rauhnacht_vapid_get(), public.rauhnacht_vapid_set(text, text), public.rauhnacht_push_targets(text) from public, anon, authenticated;
grant execute on function public.rauhnacht_vapid_get(), public.rauhnacht_vapid_set(text, text), public.rauhnacht_push_targets(text) to service_role;

-- Server-Funktion (Service-Rolle) braucht Zugriff auf die eigenen Tabellen
grant select, insert, update, delete on public.rauhnacht_items, public.rauhnacht_access, public.rauhnacht_push, public.rauhnacht_done, public.rauhnacht_push_log to service_role;
