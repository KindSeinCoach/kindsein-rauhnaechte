-- Überschrift (Kopfbereich) jeder Nacht anpassbar: Datum, Titel, Untertitel, Text.
-- Leere Felder = Standardtext der App.
alter table public.rauhnacht_pages
  add column if not exists hero jsonb not null default '{}'::jsonb
  check (jsonb_typeof(hero) = 'object');
