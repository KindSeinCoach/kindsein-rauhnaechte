-- Erinnerungen zu individuellen Uhrzeiten (je Gerät) und bearbeitbarer Kontaktbereich
alter table public.rauhnacht_push
  add column if not exists morning_time time not null default '08:00',
  add column if not exists evening_time time not null default '20:00',
  add column if not exists last_morning date,
  add column if not exists last_evening date;
alter table public.rauhnacht_push drop constraint if exists rn_push_times;
alter table public.rauhnacht_push add constraint rn_push_times
  check (morning_time between '05:00' and '12:00' and evening_time between '16:00' and '23:45');

-- Fällige Erinnerungen abholen und sofort als gesendet markieren (kein Doppelversand).
-- Gesendet wird, wenn die gewählte Zeit erreicht ist und höchstens 50 Minuten zurückliegt.
create or replace function public.rauhnacht_push_claim(slot text, today date, now_t time)
returns table(endpoint text, subscription jsonb) language plpgsql security definer set search_path to '' as $$
begin
  if slot = 'evening' then
    return query
    update public.rauhnacht_push p set last_evening = today
    where p.evening and p.evening_time <= now_t and p.evening_time > now_t - interval '50 minutes'
      and p.last_evening is distinct from today
      and exists (select 1 from auth.users u where u.id = p.user_id and (
            exists (select 1 from public.rauhnacht_access a where a.email = lower(u.email))
            or exists (select 1 from private.admin_users x where x.user_id = p.user_id)))
    returning p.endpoint, p.subscription;
  else
    return query
    update public.rauhnacht_push p set last_morning = today
    where p.morning and p.morning_time <= now_t and p.morning_time > now_t - interval '50 minutes'
      and p.last_morning is distinct from today
      and exists (select 1 from auth.users u where u.id = p.user_id and (
            exists (select 1 from public.rauhnacht_access a where a.email = lower(u.email))
            or exists (select 1 from private.admin_users x where x.user_id = p.user_id)))
    returning p.endpoint, p.subscription;
  end if;
end $$;
revoke all on function public.rauhnacht_push_claim(text, date, time) from public, anon, authenticated;
grant execute on function public.rauhnacht_push_claim(text, date, time) to service_role;

-- Kontaktbereich (Foto, Überschrift, Text, E-Mail) – von Admins in der App änderbar
alter table public.rauhnacht_settings add column if not exists contact jsonb not null default '{}'::jsonb
  check (jsonb_typeof(contact) = 'object');

-- Zeitplan: statt fest 8 und 20 Uhr jetzt alle 15 Minuten im Dezember und Januar prüfen
select cron.unschedule(jobname) from cron.job where jobname in ('rauhnacht-push-morgens','rauhnacht-push-abends','rauhnacht-push');
select cron.schedule('rauhnacht-push', '*/15 * * 12,1 *', $job$
select net.http_post(
  url := 'https://sjixyecpzgnitjpdqwip.supabase.co/functions/v1/rauhnacht',
  headers := jsonb_build_object('content-type','application/json','apikey','sb_publishable_r9Qube4W0aP6kqOr4HOOLQ_011zn4T2','x-rn-secret',(select decrypted_secret from vault.decrypted_secrets where name='rauhnacht_cron_secret')),
  body := '{"action":"cron"}'::jsonb,
  timeout_milliseconds := 30000)
$job$);
