-- Gutscheincodes (nur Admins verwalten sie; geprüft und gezählt wird in der Edge Function)
create table if not exists public.rauhnacht_codes (
  code text primary key check (code ~ '^[A-Z0-9-]{3,30}$'),
  kind text not null check (kind in ('percent','amount')),
  value int not null check (value > 0),
  max_uses int check (max_uses is null or max_uses > 0),
  uses int not null default 0,
  valid_until date,
  active boolean not null default true,
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);
alter table public.rauhnacht_codes enable row level security;
drop policy if exists rn_codes_admin on public.rauhnacht_codes;
create policy rn_codes_admin on public.rauhnacht_codes for all to authenticated
  using (public.academy_is_admin()) with check (public.academy_is_admin());
grant select, insert, update, delete on public.rauhnacht_codes to authenticated, service_role;
revoke all on public.rauhnacht_codes from anon;

-- Einlösung zählen (nur Server)
create or replace function public.rauhnacht_code_use(c text) returns void
language sql security definer set search_path = public as $$
  update public.rauhnacht_codes set uses = uses + 1 where code = c;
$$;
revoke all on function public.rauhnacht_code_use(text) from public, anon, authenticated;
grant execute on function public.rauhnacht_code_use(text) to service_role;

-- Welcher Code wurde beim Kauf benutzt
alter table public.rauhnacht_access add column if not exists code text;
