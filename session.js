import crypto from 'node:crypto';

const COOKIE = 'zd_session';
const MAX_AGE = 30 * 24 * 3600;

const secret = () => process.env.SESSION_SECRET || process.env.BOT_TOKEN || 'dev-secret-cambiami';
const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function creaSessione(u) {
  const body = b64(JSON.stringify({
    id: u.id, dip: u.dip || null, name: u.name || '', username: u.username || '', photo: u.photo || '',
    exp: Math.floor(Date.now() / 1000) + MAX_AGE,
  }));
  return `${body}.${sign(body)}`;
}

export function leggiSessione(req) {
  const raw = (req.headers.cookie || '').split(';').map((s) => s.trim()).find((s) => s.startsWith(COOKIE + '='));
  if (!raw) return null;
  const val = decodeURIComponent(raw.slice(COOKIE.length + 1));
  const [body, sig] = val.split('.');
  if (!body || !sig) return null;
  const att = Buffer.from(sign(body));
  const got = Buffer.from(sig);
  if (att.length !== got.length || !crypto.timingSafeEqual(att, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return s.exp > Date.now() / 1000 ? s : null;
  } catch {
    return null;
  }
}

const secure = () => (process.env.NODE_ENV === 'development' || process.env.DEV_LOGIN ? '' : '; Secure');
export const cookieSet = (val) =>
  `${COOKIE}=${encodeURIComponent(val)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure()}`;
export const cookieClear = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure()}`;

// Verifica i dati del Telegram Login Widget
export function verificaTelegram(q) {
  const tok = (process.env.BOT_TOKEN || '').trim();
  if (!tok || !q.hash || !q.id) return null;
  const check = Object.keys(q).filter((k) => k !== 'hash').sort().map((k) => `${k}=${q[k]}`).join('\n');
  const key = crypto.createHash('sha256').update(tok).digest();
  const h = crypto.createHmac('sha256', key).update(check).digest('hex');
  const a = Buffer.from(h);
  const b = Buffer.from(String(q.hash));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Date.now() / 1000 - Number(q.auth_date) > 86400) return null;
  return {
    id: Number(q.id),
    name: [q.first_name, q.last_name].filter(Boolean).join(' '),
    username: q.username || '',
    photo: q.photo_url || '',
  };
}

// Perché il login Telegram è stato rifiutato (per mostrare un messaggio utile)
export function motivoTelegram(q) {
  if (!(process.env.BOT_TOKEN || '').trim()) return 'config';
  if (!q.hash || !q.id || !q.auth_date) return 'campi';
  if (!verificaTelegram({ ...q, auth_date: Math.floor(Date.now() / 1000) }) && !verificaTelegram(q)) {
    // hash errato: il token non è quello del bot che mostra il pulsante
    const scaduto = Date.now() / 1000 - Number(q.auth_date) > 86400;
    return scaduto ? 'scaduto' : 'hash';
  }
  return 'scaduto';
}
