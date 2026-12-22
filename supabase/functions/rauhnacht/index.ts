// Rauhnacht-App: Bezahlung (Stripe Checkout), Login-Link und Push-Erinnerungen.
// Eine Funktion, mehrere Aktionen: { action: 'checkout' | 'code' | 'redeem' | 'login' | 'vapid' | 'test-push' | 'cron' }.
import webpush from 'npm:web-push@3.6.7';

const env = Deno.env.toObject();
const SB = env.SUPABASE_URL;
const SERVICE = env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = env.SUPABASE_ANON_KEY;
const APP = (env.RN_APP_URL ?? '').replace(/\/$/, '');
const LIVE = env.RN_STRIPE_MODE === 'live';
const STRIPE_KEY = LIVE ? env.STRIPE_LIVE_SECRET_KEY : env.STRIPE_SECRET_KEY;
const DEFAULT_PRICE_CENTS = 1900;
const PRODUCT = 'Die 12 Rauhnächte – KindSein';

const json = (body: unknown, status = 200, origin = '') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors(origin) } });

// Erlaubte Adressen der App (alte Netlify-Adresse bleibt beim Domain-Wechsel gültig)
const ORIGINS = new Set([APP, 'https://rauhnaechte.kindsein.online', 'https://kindsein-rauhnaechte.netlify.app']);

function cors(origin: string) {
  const ok = origin && (ORIGINS.has(origin) || origin.startsWith('http://localhost'));
  return {
    'Access-Control-Allow-Origin': ok ? origin : APP,
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

// ---------- Supabase-Helfer (Service-Rolle, nur hier im Server) ----------
async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${SB}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`rest_${r.status}_${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}
// Aktueller Preis aus den Einstellungen der App (von Admins in der App änderbar)
async function priceCents() {
  const rows = await rest('rauhnacht_settings?id=eq.1&select=price_cents');
  const v = Number(rows?.[0]?.price_cents);
  return Number.isInteger(v) && v >= 100 && v <= 99900 ? v : DEFAULT_PRICE_CENTS;
}

async function hasAccess(email: string) {
  const rows = await rest(`rauhnacht_access?email=eq.${encodeURIComponent(email)}&select=email`);
  return Array.isArray(rows) && rows.length > 0;
}

// Zugang eintragen; ein benutzter Gutschein wird nur beim ersten Eintrag gezählt.
async function addAccess(row: Record<string, unknown>, firstName = '') {
  const out = await rest('rauhnacht_access?on_conflict=email', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify(row),
  });
  const isNew = Array.isArray(out) && out.length > 0;
  if (isNew && row.code) {
    await rest('rpc/rauhnacht_code_use', { method: 'POST', body: JSON.stringify({ c: row.code }) }).catch(() => {});
  }
  if (isNew) await notifyAdmin(row, firstName).catch((e) => console.error('notify', e));
}

// Info-Mail an die Admin-Adresse bei jedem neuen Zugang (Brevo)
const escHtml = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
async function notifyAdmin(row: Record<string, unknown>, firstName: string) {
  if (!env.BREVO_API_KEY || !env.ADMIN_EMAIL || !env.MAIL_FROM) return;
  const rows = await rest('rauhnacht_access?select=email');
  const total = Array.isArray(rows) ? rows.length : '?';
  const cents = Number(row.amount_cents) || 0;
  const amount = (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  const how = cents === 0 ? `Gutschein ${row.code ?? ''} (kostenlos)` : `${amount}${row.code ? ` mit Gutschein ${row.code}` : ''}`;
  const line = (k: string, v: unknown) => `<tr><td style="padding:4px 14px 4px 0;color:#7a6567">${k}</td><td style="padding:4px 0;color:#3b2a2c;font-weight:600">${escHtml(v)}</td></tr>`;
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;background:#F5E9E7;padding:24px"><div style="max-width:480px;margin:auto;background:#fff;border-radius:20px;padding:26px 28px">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#C49B98">Rauhnächte</p>
<h1 style="margin:0 0 16px;font-size:22px;font-weight:500;color:#3b2a2c">Neue Teilnehmerin 🎉</h1>
<table style="font-size:15px;border-collapse:collapse">${line('Vorname', firstName || '–')}${line('E-Mail', row.email)}${line('Betrag', how)}${line('Zahlung', row.livemode ? 'echt' : 'Testmodus')}${line('Teilnehmerinnen insgesamt', total)}</table>
<p style="margin:18px 0 0;font-size:13px;color:#7a6567">Die Begrüßungs-Mail mit Anmelde-Link ist automatisch an die Teilnehmerin gegangen.</p></div></div>`;
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: env.MAIL_FROM, name: 'KindSein Rauhnächte' },
      to: [{ email: env.ADMIN_EMAIL }],
      subject: `Neue Teilnehmerin: ${firstName || String(row.email)} · ${cents === 0 ? 'Gutschein' : amount}`,
      htmlContent: html,
    }),
  });
  if (!r.ok) throw new Error(`brevo_${r.status}_${(await r.text()).slice(0, 200)}`);
}
async function grant(email: string, s: Record<string, any>) {
  await addAccess({
    email, stripe_session_id: s.id, amount_cents: s.amount_total, livemode: !!s.livemode,
    early_start: s.metadata?.early_start === 'yes', code: s.metadata?.code || null,
  }, cleanName(s.metadata?.first_name));
}

// ---------- Gutscheine ----------
const normCode = (c: unknown) => typeof c === 'string' ? c.toUpperCase().replace(/\s+/g, '') : '';
const cleanName = (n: unknown) => typeof n === 'string' ? n.replace(/[<>"\u0000-\u001f]/g, '').trim().slice(0, 60) : '';
class Nope extends Error {}
async function quote(raw: unknown, price: number) {
  const code = normCode(raw);
  if (!/^[A-Z0-9-]{3,30}$/.test(code)) throw new Nope('Diesen Gutscheincode gibt es nicht.');
  const rows = await rest(`rauhnacht_codes?code=eq.${encodeURIComponent(code)}&select=*`);
  const c = rows?.[0];
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  if (!c || !c.active) throw new Nope('Diesen Gutscheincode gibt es nicht.');
  if (c.valid_until && c.valid_until < today) throw new Nope('Dieser Gutscheincode ist abgelaufen.');
  if (c.max_uses && c.uses >= c.max_uses) throw new Nope('Dieser Gutscheincode wurde schon zu oft eingelöst.');
  const final = c.kind === 'percent' ? Math.round(price * (100 - c.value) / 100) : Math.max(0, price - c.value);
  if (final > 0 && final < 50) throw new Nope('Mit diesem Gutschein wäre der Betrag zu klein für eine Zahlung. Bitte melde Dich bei mir.');
  return { code, final, label: c.kind === 'percent' ? `${c.value} % Rabatt` : `${(c.value / 100).toFixed(2).replace('.', ',').replace(',00', '')} € Rabatt` };
}
async function checkCode(body: any, origin: string) {
  const price = await priceCents();
  const q = await quote(body.code, price);
  return json({ ok: true, code: q.code, final_cents: q.final, price_cents: price, label: q.label }, 200, origin);
}
// Gutschein über 100 %: ohne Zahlung freischalten
async function redeem(body: any, origin: string) {
  if (body.consent !== true) return json({ error: 'Bitte bestätige den sofortigen Beginn.' }, 400, origin);
  if (!emailOk(body.email)) return json({ error: 'Bitte gib eine gültige E-Mail-Adresse ein.' }, 400, origin);
  const email = body.email.trim().toLowerCase();
  const q = await quote(body.code, await priceCents());
  if (q.final !== 0) return json({ error: 'Mit diesem Gutschein ist noch ein Betrag zu zahlen.' }, 400, origin);
  if (!(await hasAccess(email))) {
    await addAccess({ email, amount_cents: 0, livemode: LIVE, early_start: true, granted_by: 'gutschein', code: q.code }, cleanName(body.first_name));
  }
  await ensureUser(email, cleanName(body.first_name));
  await sendLink(email);
  const [n, d] = email.split('@');
  return json({ ok: true, sent: true, to: `${n.slice(0, 2)}…@${d}` }, 200, origin);
}

async function ensureUser(email: string, firstName = '') {
  // Konto anlegen, falls es noch keins gibt (bestehende Akademie-Konten bleiben unverändert).
  const r = await fetch(`${SB}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email, email_confirm: true, ...(firstName ? { user_metadata: { first_name: firstName } } : {}) }),
  });
  if (r.ok || r.status === 422) return; // 422 = existiert bereits
  const t = await r.text();
  if (/already|exists|registered/i.test(t)) return;
  throw new Error(`user_${r.status}`);
}

async function sendLink(email: string) {
  const r = await fetch(`${SB}/auth/v1/otp?redirect_to=${encodeURIComponent(APP + '/')}`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, create_user: false }),
  });
  if (!r.ok) throw new Error(`otp_${r.status}`);
}

async function userFromToken(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!token) return null;
  const r = await fetch(`${SB}/auth/v1/user`, { headers: { apikey: ANON, authorization: `Bearer ${token}` } });
  if (!r.ok) return null;
  return { user: await r.json(), token };
}

// ---------- Stripe ----------
async function stripe(path: string, params?: Record<string, string>) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: params ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${STRIPE_KEY}`, ...(params ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
    body: params ? new URLSearchParams(params) : undefined,
  });
  const body = await r.json();
  if (!r.ok) throw new Error(`stripe_${r.status}_${body?.error?.code ?? ''}`);
  return body;
}

const isPaid = (s: any) =>
  s && s.metadata?.app === 'rauhnaechte' && s.status === 'complete' &&
  (s.payment_status === 'paid' || s.payment_status === 'no_payment_required') &&
  s.currency === 'eur' && s.amount_total >= 50 && s.amount_total === Number(s.metadata?.price_cents ?? DEFAULT_PRICE_CENTS) && !!s.livemode === LIVE;

const emailOk = (e: unknown) => typeof e === 'string' && e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

async function checkout(body: any, origin: string) {
  if (body.consent !== true) return json({ error: 'Bitte bestätige den sofortigen Beginn.' }, 400, origin);
  const list = await priceCents();
  const q = body.code ? await quote(body.code, list) : null;
  if (q && q.final === 0) return json({ error: 'Dieser Gutschein schaltet ohne Zahlung frei.' }, 400, origin);
  const price = q ? q.final : list;
  const name = cleanName(body.first_name);
  const p: Record<string, string> = {
    mode: 'payment',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(price),
    'line_items[0][price_data][product_data][name]': PRODUCT,
    'line_items[0][price_data][product_data][description]': 'Begleit-App mit Impulsen als PDF, Video und Audio für alle 12 Rauhnächte',
    'metadata[app]': 'rauhnaechte',
    'metadata[early_start]': 'yes',
    'metadata[price_cents]': String(price),
    'metadata[list_cents]': String(list),
    ...(q ? { 'metadata[code]': q.code, 'payment_intent_data[metadata][code]': q.code } : {}),
    ...(name ? { 'metadata[first_name]': name } : {}),
    'payment_intent_data[metadata][app]': 'rauhnaechte',
    'payment_intent_data[description]': q ? `${PRODUCT} (Gutschein ${q.code})` : PRODUCT,
    locale: 'de',
    billing_address_collection: 'required',
    success_url: `${APP}/?bezahlt={CHECKOUT_SESSION_ID}`,
    cancel_url: `${APP}/?abgebrochen=1`,
  };
  if (emailOk(body.email)) p.customer_email = body.email.trim().toLowerCase();
  const s = await stripe('checkout/sessions', p);
  return json({ url: s.url }, 200, origin);
}

// Nach der Zahlung (session_id) oder später (E-Mail): Zugang prüfen und Login-Link schicken.
async function login(body: any, origin: string) {
  let email = '';
  if (typeof body.session_id === 'string' && /^cs_(test|live)_[A-Za-z0-9]+$/.test(body.session_id)) {
    const s = await stripe(`checkout/sessions/${body.session_id}`);
    if (!isPaid(s)) return json({ error: 'Die Zahlung ist noch nicht abgeschlossen.' }, 402, origin);
    email = String(s.customer_details?.email ?? '').toLowerCase();
    if (!emailOk(email)) return json({ error: 'Keine E-Mail-Adresse zur Zahlung gefunden.' }, 422, origin);
    await grant(email, s);
    await ensureUser(email, cleanName(s.metadata?.first_name));
  } else if (emailOk(body.email)) {
    email = body.email.trim().toLowerCase();
    if (!(await hasAccess(email))) {
      // Zahlung ohne Rückkehr zur App? In Stripe nachsehen.
      const list = await stripe(`checkout/sessions?limit=20&status=complete&customer_details[email]=${encodeURIComponent(email)}`);
      const s = (list.data ?? []).find(isPaid);
      if (s) await grant(email, s);
    }
    if (!(await hasAccess(email))) {
      // Keine Auskunft, ob es die Adresse gibt.
      return json({ ok: true, sent: false }, 200, origin);
    }
  } else {
    return json({ error: 'Bitte gib eine gültige E-Mail-Adresse ein.' }, 400, origin);
  }
  await ensureUser(email);
  await sendLink(email);
  const [n, d] = email.split('@');
  return json({ ok: true, sent: true, to: `${n.slice(0, 2)}…@${d}` }, 200, origin);
}

// ---------- Push ----------
let vapidReady: Promise<string> | null = null;
function vapid() {
  return (vapidReady ??= (async () => {
    const rows = await rest('rpc/rauhnacht_vapid_get', { method: 'POST', body: '{}' });
    let k = rows?.[0];
    if (!k) {
      const g = webpush.generateVAPIDKeys();
      await rest('rpc/rauhnacht_vapid_set', { method: 'POST', body: JSON.stringify({ pub: g.publicKey, priv: g.privateKey }) });
      k = { public_key: g.publicKey, private_key: g.privateKey };
    }
    webpush.setVapidDetails('mailto:mail@kindsein.online', k.public_key, k.private_key);
    return k.public_key as string;
  })());
}

// Berliner Datum → Nachricht für morgens/abends, oder null außerhalb der Rauhnächte.
function message(slot: 'morning' | 'evening', now = new Date()) {
  const parts = new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now);
  const get = (t: string) => Number(parts.find(p => p.type === t)?.value);
  const m = get('month'), d = get('day');
  // Erinnerungen nur vom 25. Dezember bis 6. Januar (jedes Jahr)
  if (!((m === 12 && d >= 25) || (m === 1 && d <= 6))) return null;
  if (m === 1 && d === 6) {
    return slot === 'morning'
      ? { night: 12, title: 'Die zwölf Rauhnächte sind vollendet ✨', body: 'Nimm Dir heute einen Moment für Deinen Rückblick – Dein Journal wartet auf Dich.' }
      : null;
  }
  const MONTHS = ['', 'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  // Nacht n beginnt am Abend des (23+n). Dezember; n=1 → 24./25.12., n=8 → 31.12./1.1., n=12 → 4./5.1.
  const eveningNight = m === 12 && d >= 24 ? d - 23 : m === 1 && d <= 4 ? d + 8 : m === 12 && d === 23 ? 0 : null;
  const morningNight = m === 12 && d >= 25 ? d - 24 : m === 1 && d <= 5 ? d + 7 : m === 12 && d === 24 ? 0 : null;
  if (slot === 'evening') {
    if (eveningNight === null) return null;
    if (eveningNight === 0) return { night: 0, title: 'Morgen beginnen die Rauhnächte', body: 'Nimm Dir heute Abend Zeit für Deine Einstimmung und Deine 13 Wünsche.' };
    return { night: eveningNight, title: `Heute Nacht: ${eveningNight}. Rauhnacht`, body: `Sie steht für den ${MONTHS[eveningNight]}. Dein Abendritual wartet auf Dich.` };
  }
  if (morningNight === null) return null;
  if (morningNight === 0) return { night: 0, title: 'Heute Abend beginnen die Rauhnächte', body: 'Guten Morgen! Deine Einstimmung ist bereit.' };
  return { night: morningNight, title: `Guten Morgen ✨ ${morningNight}. Rauhnacht`, body: `Dein Impuls für den Tag – Monat ${MONTHS[morningNight]}.` };
}

async function sendTo(subs: any[], payload: any) {
  let sent = 0, failed = 0;
  await Promise.all(subs.map(async (row) => {
    try {
      await webpush.sendNotification(row.subscription, JSON.stringify(payload), { TTL: 6 * 3600, urgency: 'high' });
      sent++;
    } catch (e: any) {
      failed++;
      if (e?.statusCode === 404 || e?.statusCode === 410) {
        await rest(`rauhnacht_push?endpoint=eq.${encodeURIComponent(row.endpoint)}`, { method: 'DELETE' }).catch(() => {});
      }
    }
  }));
  return { sent, failed };
}

async function cron(req: Request, _body: any) {
  if (!env.RN_CRON_SECRET || req.headers.get('x-rn-secret') !== env.RN_CRON_SECRET) return json({ error: 'forbidden' }, 403);
  // Läuft alle 15 Minuten. Jedes Gerät hat eigene Uhrzeiten; die Datenbank gibt nur fällige,
  // noch nicht versorgte Geräte heraus und markiert sie sofort (kein Doppelversand).
  const now = new Date();
  const day = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
  const time = now.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', hour12: false });
  const out: Record<string, unknown> = {};
  for (const slot of ['morning', 'evening'] as const) {
    const msg = message(slot, now);
    if (!msg) { out[slot] = 'outside'; continue; }
    const subs = await rest(`rpc/rauhnacht_push_claim`, { method: 'POST', body: JSON.stringify({ slot, today: day, now_t: time }) }) ?? [];
    if (!subs.length) { out[slot] = 0; continue; }
    await vapid();
    const res = await sendTo(subs, { ...msg, url: `${APP}/#nacht-${msg.night}`, tag: `rn-${day}-${slot}` });
    out[slot] = res;
    await fetch(`${SB}/rest/v1/rauhnacht_push_log?on_conflict=day,slot`, {
      method: 'POST',
      headers: { apikey: SERVICE, authorization: `Bearer ${SERVICE}`, 'content-type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ day, slot, ...res }),
    }).catch(() => {});
  }
  return json({ ok: true, time, ...out });
}

async function testPush(req: Request, origin: string) {
  const who = await userFromToken(req);
  if (!who) return json({ error: 'Bitte melde Dich an.' }, 401, origin);
  await vapid();
  const subs = await rest(`rauhnacht_push?user_id=eq.${who.user.id}&select=endpoint,subscription`) ?? [];
  if (!subs.length) return json({ error: 'Auf diesem Gerät sind Erinnerungen noch nicht aktiv.' }, 404, origin);
  const res = await sendTo(subs, { title: 'Erinnerungen sind aktiv 🌙', body: 'So sieht Deine Rauhnacht-Erinnerung aus.', url: `${APP}/`, tag: 'rn-test' });
  return json({ ok: true, ...res }, 200, origin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin') ?? '';
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== 'POST') return json({ error: 'method' }, 405, origin);
  let body: any = {};
  try { body = await req.json(); } catch { /* leer */ }
  try {
    switch (body.action) {
      case 'checkout': return await checkout(body, origin);
      case 'code': return await checkCode(body, origin);
      case 'redeem': return await redeem(body, origin);
      case 'login': return await login(body, origin);
      case 'vapid': return json({ key: await vapid() }, 200, origin);
      case 'test-push': return await testPush(req, origin);
      case 'cron': return await cron(req, body);
      default: return json({ error: 'unknown_action' }, 400, origin);
    }
  } catch (e) {
    if (e instanceof Nope) return json({ error: e.message }, 400, origin);
    console.error(JSON.stringify({ action: body.action, error: String((e as Error)?.message ?? e) }));
    const code = String((e as Error)?.message ?? '').match(/^[a-z_]+_\d{3}(_[a-z_]+)?/)?.[0] ?? 'internal';
    return json({ error: 'Das hat gerade nicht geklappt. Bitte versuche es gleich noch einmal.', code }, 500, origin);
  }
});
