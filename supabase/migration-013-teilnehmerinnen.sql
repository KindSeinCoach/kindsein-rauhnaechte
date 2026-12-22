-- Übersicht der Teilnehmerinnen für Admins (ohne Journal-Inhalte)
create or replace function public.rauhnacht_participants()
returns table(email text, first_name text, salutation text, created_at timestamptz, amount_cents int,
  code text, granted_by text, livemode boolean, last_seen timestamptz, nights_done int, journal_entries int,
  push boolean, hd text)
language sql stable security definer set search_path = public, auth as $$
  select a.email,
    u.raw_user_meta_data->>'first_name', u.raw_user_meta_data->>'salutation',
    a.created_at, a.amount_cents::int, a.code, a.granted_by, a.livemode,
    u.last_sign_in_at,
    (select count(*)::int from rauhnacht_done d where d.user_id = u.id and d.night between 1 and 12),
    (select count(*)::int from rauhnacht_journal j where j.user_id = u.id and length(trim(j.text)) > 0),
    exists(select 1 from rauhnacht_push p where p.user_id = u.id),
    case when jsonb_typeof(u.raw_user_meta_data->'hd') = 'object' then u.raw_user_meta_data->'hd'->>'type'
         when u.raw_user_meta_data->>'hd' = 'no' then 'no' end
  from rauhnacht_access a
  left join auth.users u on lower(u.email) = a.email
  where academy_is_admin()
  order by a.created_at desc
$$;
revoke all on function public.rauhnacht_participants() from public, anon;
grant execute on function public.rauhnacht_participants() to authenticated;
