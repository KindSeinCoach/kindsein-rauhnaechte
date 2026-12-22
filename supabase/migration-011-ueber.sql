-- Seite 13 = „Über die Rauhnächte“ (Kachel vor der Einstimmung)
alter table public.rauhnacht_pages drop constraint if exists rauhnacht_pages_night_check;
alter table public.rauhnacht_pages add constraint rauhnacht_pages_night_check check (night between 0 and 13);
