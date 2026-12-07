// /api/auth?op=telegram (callback del Login Widget) | op=logout | op=dev (solo sviluppo) | op=config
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
