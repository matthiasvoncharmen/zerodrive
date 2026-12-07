// Unico endpoint autenticato: POST /api/rpc  { a: "azione", ...parametri }
import { leggiSessione } from '../lib/session.js';
import { buildCtx } from '../lib/ctx.js';
import { ACTIONS, aggiornaLista } from '../lib/actions.js';

export const config = { maxDuration: 30 };

async function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = '';
  for await (const c of req) raw += c;
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const send = (code, o) => res.status(code).end(JSON.stringify(o));
  if (req.method !== 'POST') return send(405, { error: 'Metodo non consentito.' });
  const s = leggiSessione(req);
  if (!s) return send(401, { error: 'Accedi con Telegram.', login: true });
  const { a, ...p } = await body(req);
  const fn = ACTIONS[a];
  if (!fn) return send(404, { error: 'Azione sconosciuta.' });
  try {
    const ctx = await buildCtx(s);
    if (ctx.user.pwd && ctx.dip?.cred?.must_change && !['me', 'pwd.change'].includes(a)) {
      return send(403, { error: 'Devi prima cambiare la password.', mustChange: true });
    }
    const out = await fn(ctx, p);
    if (ctx.listDirty) aggiornaLista(ctx).catch((e) => console.warn('lista', e.message));
    return send(200, out);
  } catch (e) {
    if (e.status) return send(e.status, { error: e.message });
    console.error(a, e);
    return send(500, { error: 'Errore interno: ' + e.message });
  }
}
