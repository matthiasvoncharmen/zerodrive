// Webhook del bot Telegram. Il bot vero (menu, bottoni, comandi) è in lib/bot.js.
// Configurazione: apri una volta  https://TUO-SITO/api/tg?setup=1&key=WEBHOOK_SECRET
import crypto from 'node:crypto';
import { handleUpdate } from '../lib/bot.js';
import { api } from '../lib/tg.js';

export const config = { maxDuration: 30 };
const secret = () => (process.env.WEBHOOK_SECRET || '').trim();
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const send = (c, o) => { res.statusCode = c; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };

  if (req.method === 'GET') {
    if (url.searchParams.get('setup') !== '1') return send(200, { ok: true, webhook: !!secret() });
    if (!secret() || !same(url.searchParams.get('key') || '', secret())) return send(403, { ok: false, error: 'Chiave errata o WEBHOOK_SECRET non impostato.' });
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const r = await api('setWebhook', { url: `https://${host}/api/tg`, secret_token: secret(), allowed_updates: ['message', 'callback_query'], drop_pending_updates: false });
    return send(200, r || { ok: false, error: 'BOT_TOKEN non impostato.' });
  }
  if (!secret() || !same(req.headers['x-telegram-bot-api-secret-token'] || '', secret())) return send(403, { ok: false });

  let raw = '';
  for await (const c of req) raw += c;
  let upd = {};
  try { upd = JSON.parse(raw); } catch { return send(200, { ok: true }); }
  try { await handleUpdate(upd); } catch (e) { console.error('tg', e); }
  return send(200, { ok: true });
}
