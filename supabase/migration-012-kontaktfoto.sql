-- Kontaktfoto (kontakt/…) darf öffentlich signiert werden, damit es auf der Verkaufsseite erscheint
drop policy if exists rn_files_contact_public on storage.objects;
create policy rn_files_contact_public on storage.objects for select to anon, authenticated
  using (bucket_id = 'rauhnaechte' and (storage.foldername(name))[1] = 'kontakt');
