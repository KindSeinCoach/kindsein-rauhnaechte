-- Rauhnacht-App: Preis in der App einstellbar (in Cent, 1 € bis 999 €)
alter table public.rauhnacht_settings add column if not exists price_cents int not null default 1900
  check (price_cents between 100 and 99900);
insert into public.rauhnacht_settings (id) values (1) on conflict (id) do nothing;
