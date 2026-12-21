-- Rauhnacht-App: Texte der Verkaufsseite, von Admins in der App bearbeitbar, für alle lesbar.
create table if not exists public.rauhnacht_settings (
  id int primary key default 1 check (id = 1),
  sales jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.rauhnacht_settings enable row level security;
drop policy if exists rn_settings_read on public.rauhnacht_settings;
create policy rn_settings_read on public.rauhnacht_settings for select to anon, authenticated using (true);
drop policy if exists rn_settings_admin_ins on public.rauhnacht_settings;
create policy rn_settings_admin_ins on public.rauhnacht_settings for insert to authenticated with check (public.academy_is_admin());
drop policy if exists rn_settings_admin_upd on public.rauhnacht_settings;
create policy rn_settings_admin_upd on public.rauhnacht_settings for update to authenticated using (public.academy_is_admin()) with check (public.academy_is_admin());
grant select on public.rauhnacht_settings to anon, authenticated;
grant insert, update on public.rauhnacht_settings to authenticated;
grant select, insert, update, delete on public.rauhnacht_settings to service_role;
