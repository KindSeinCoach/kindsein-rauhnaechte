-- Persönliches Journal je Nacht: jede Person sieht und bearbeitet nur ihre eigenen Einträge.
create table if not exists public.rauhnacht_journal (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  night smallint not null check (night between 0 and 12),
  text text not null default '' check (char_length(text) <= 20000),
  updated_at timestamptz not null default now(),
  primary key (user_id, night)
);
alter table public.rauhnacht_journal enable row level security;
drop policy if exists rn_journal_own on public.rauhnacht_journal;
create policy rn_journal_own on public.rauhnacht_journal for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.rauhnacht_has_access());
grant select, insert, update, delete on public.rauhnacht_journal to authenticated, service_role;
revoke all on public.rauhnacht_journal from anon;
