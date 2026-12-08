// /api/auth?op=telegram (callback del Login Widget) | op=logout | op=dev (solo sviluppo) | op=config
import * as DB from '../lib/db.js';
import crypto from 'node:crypto';
import { cmd as kv } from '../lib/kv.js';
import { verificaPw, tentativi, tentativoFallito, tentativiReset } from '../lib/cred.js';
import { creaSessione, cookieSet, cookieClear, verificaTelegram, leggiSessione, motivoTelegram } from '../lib/session.js';

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const op = url.searchParams.get('op') || 'telegram';
  const q = Object.fromEntries(url.searchParams.entries());
  delete q.op;

  if (op === 'config') {
    res.setHeader('Content-Type', 'application/json');
    const s = leggiSessione(req);
    return res.status(200).end(JSON.stringify({
      bot: (process.env.BOT_USERNAME || '').trim().replace(/^@/, ''), dev: !!process.env.DEV_LOGIN,
      session: s ? { id: s.id, name: s.name, username: s.username, photo: s.photo } : null,
    }));
  }
  if (op === 'diag') {
    // controllo della configurazione del login Telegram (nessun dato segreto)
    res.setHeader('Content-Type', 'application/json');
    const tok = (process.env.BOT_TOKEN || '').trim();
    const env = (process.env.BOT_USERNAME || '').trim().replace(/^@/, '');
    let me = null;
    if (tok) { try { me = (await (await fetch(`https://api.telegram.org/bot${tok}/getMe`)).json()); } catch {} }
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return res.status(200).end(JSON.stringify({
      BOT_TOKEN: tok ? 'impostato' : 'MANCANTE',
      token_valido: !!(me && me.ok), bot_del_token: me?.ok ? me.result.username : null,
      BOT_USERNAME: env || 'MANCANTE', coincidono: !!(me?.ok && me.result.username.toLowerCase() === env.toLowerCase()),
      dominio_da_usare_in_setdomain: host, SESSION_SECRET: process.env.SESSION_SECRET ? 'impostato' : 'MANCANTE',
      WEBHOOK_SECRET: process.env.WEBHOOK_SECRET ? 'impostato' : 'non impostato (serve per /start e /dipendenti)',
      SITE_URL: process.env.SITE_URL || 'non impostato',
    }, null, 2));
  }
  if (op === 'qr_start') {
    res.setHeader('Content-Type', 'application/json');
    const bot = (process.env.BOT_USERNAME || '').trim().replace(/^@/, '');
    if (!bot || !(process.env.BOT_TOKEN || process.env.DEV_LOGIN)) return res.status(400).end(JSON.stringify({ error: 'Accesso con Telegram non configurato sul server.' }));
    try {
      const t = crypto.randomBytes(24).toString('base64url');
      await kv('SET', 'zd:lg:' + t, '1', 'EX', 300);
      return res.status(200).end(JSON.stringify({ token: t, link: `https://t.me/${bot}?start=login_${t}` }));
    } catch (e) { return res.status(500).end(JSON.stringify({ error: e.message })); }
  }
  if (op === 'qr_poll') {
    res.setHeader('Content-Type', 'application/json');
    const t = String(q.t || '');
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(t)) return res.status(400).end(JSON.stringify({ error: 'Token non valido.' }));
    try {
      const v = await kv('GET', 'zd:lg:' + t);
      if (!v) return res.status(200).end(JSON.stringify({ status: 'scaduto' }));
      let o = null; try { o = JSON.parse(v); } catch {}
      if (!o || !o.ok) return res.status(200).end(JSON.stringify({ status: 'attesa' }));
      await kv('DEL', 'zd:lg:' + t);
      res.setHeader('Set-Cookie', cookieSet(creaSessione({ id: o.id, name: o.name, username: o.username })));
      return res.status(200).end(JSON.stringify({ status: 'ok' }));
    } catch (e) { return res.status(500).end(JSON.stringify({ error: e.message })); }
  }
  if (op === 'login') {
    res.setHeader('Content-Type', 'application/json');
    const out = (c, o) => res.status(c).end(JSON.stringify(o));
    if (req.method !== 'POST') return out(405, { error: 'Metodo non consentito.' });
    let raw = '';
    for await (const c of req) raw += c;
    let b = {};
    try { b = JSON.parse(raw || '{}'); } catch {}
    const user = String(b.username || '').trim();
    const pw = String(b.password || '');
    if (!user || !pw) return out(400, { error: 'Inserisci username e password.' });
    try {
      const k = await tentativi(user);
      const KO = async () => { await tentativoFallito(k); return out(401, { error: 'Username o password errati.' }); };
      const dips = Object.values(await DB.getDips());
      const x = dips.find((d) => d.stato === 'attivo' && d.nick.toLowerCase() === user.toLowerCase());
      if (!x || !x.cred || !verificaPw(x.cred, pw)) return KO();
      await tentativiReset(k);
      res.setHeader('Set-Cookie', cookieSet(creaSessione({ id: x.user_id || -Number(x.id), dip: x.id, name: x.nick })));
      return out(200, { ok: true, mustChange: !!x.cred.must_change });
    } catch (e) {
      return out(e.status || 500, { error: e.message });
    }
  }
  if (op === 'logout') {
    res.setHeader('Set-Cookie', cookieClear());
    res.statusCode = 302;
    res.setHeader('Location', '/');
    return res.end();
  }
  if (op === 'dev') {
    if (!process.env.DEV_LOGIN) return res.status(404).end('Non disponibile');
    const id = Number(q.id);
    if (!id) return res.status(400).end('id mancante');
    res.setHeader('Set-Cookie', cookieSet(creaSessione({ id, name: q.name || 'Dev ' + id, username: q.username || '' })));
    res.statusCode = 302;
    res.setHeader('Location', '/');
    return res.end();
  }
  const u = verificaTelegram(q);
  if (!u) {
    res.statusCode = 302;
    res.setHeader('Location', `/?errore=${motivoTelegram(q)}`);
    return res.end();
  }
  res.setHeader('Set-Cookie', cookieSet(creaSessione(u)));
  res.statusCode = 302;
  res.setHeader('Location', '/');
  res.end();
}
