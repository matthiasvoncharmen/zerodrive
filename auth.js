// /api/auth?op=telegram (callback del Login Widget) | op=logout | op=dev (solo sviluppo) | op=config
import * as DB from '../lib/db.js';
import { verificaPw, tentativi, tentativoFallito, tentativiReset } from '../lib/cred.js';
import { OWNER_IDS } from '../lib/consts.js';
import crypto from 'node:crypto';
import { creaSessione, cookieSet, cookieClear, verificaTelegram, leggiSessione } from '../lib/session.js';

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  const op = url.searchParams.get('op') || 'telegram';
  const q = Object.fromEntries(url.searchParams.entries());
  delete q.op;

  if (op === 'config') {
    res.setHeader('Content-Type', 'application/json');
    const s = leggiSessione(req);
    return res.status(200).end(JSON.stringify({
      bot: process.env.BOT_USERNAME || '', dev: !!process.env.DEV_LOGIN,
      session: s ? { id: s.id, name: s.name, username: s.username, photo: s.photo } : null,
    }));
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
      // proprietario: username "owner" + OWNER_PASSWORD (facoltativo, impostato su Vercel)
      if (process.env.OWNER_PASSWORD && user.toLowerCase() === (process.env.OWNER_USERNAME || 'owner').toLowerCase()) {
        const a1 = crypto.createHash('sha256').update(pw).digest();
        const b1 = crypto.createHash('sha256').update(process.env.OWNER_PASSWORD).digest();
        if (!crypto.timingSafeEqual(a1, b1)) return KO();
        await tentativiReset(k);
        const id = [...OWNER_IDS][0];
        res.setHeader('Set-Cookie', cookieSet(creaSessione({ id, name: 'Owner', username: '' })));
        return out(200, { ok: true });
      }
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
    res.setHeader('Location', '/?errore=login');
    return res.end();
  }
  res.setHeader('Set-Cookie', cookieSet(creaSessione(u)));
  res.statusCode = 302;
  res.setHeader('Location', '/');
  res.end();
}
