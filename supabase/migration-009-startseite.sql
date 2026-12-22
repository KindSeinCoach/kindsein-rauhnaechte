-- Texte der Startseite (Begrüßung und Einleitung), von Admins in der App änderbar
alter table public.rauhnacht_settings add column if not exists home jsonb not null default '{}'::jsonb
  check (jsonb_typeof(home) = 'object');
