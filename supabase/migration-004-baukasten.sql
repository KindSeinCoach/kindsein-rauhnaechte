-- Rauhnacht-App: Baukasten. Pro Nacht eine Entwurfs- und eine Online-Version aus Bausteinen.
create table if not exists public.rauhnacht_pages (
  night smallint not null check (night between 0 and 12),
  state text not null check (state in ('draft','live')),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (night, state)
);
alter table public.rauhnacht_pages enable row level security;
drop policy if exists rn_pages_read on public.rauhnacht_pages;
create policy rn_pages_read on public.rauhnacht_pages for select to authenticated
  using ((state = 'live' and public.rauhnacht_has_access()) or public.academy_is_admin());
drop policy if exists rn_pages_admin on public.rauhnacht_pages;
create policy rn_pages_admin on public.rauhnacht_pages for all to authenticated
  using (public.academy_is_admin()) with check (public.academy_is_admin());
grant select, insert, update, delete on public.rauhnacht_pages to authenticated;
grant select, insert, update, delete on public.rauhnacht_pages to service_role;
revoke all on public.rauhnacht_pages from anon;
