// Server locale di prova: database finto (in memoria) + login di sviluppo. NON serve su Vercel.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 3000);
const KV_PORT = PORT + 1;

// ---------- finto Upstash Redis ----------
const store = new Map();
const hash = (k) => { if (!store.has(k)) store.set(k, new Map()); return store.get(k); };
function run([c, ...a]) {
  switch (String(c).toUpperCase()) {
    case 'INCR': { const v = Number(store.get(a[0]) || 0) + 1; store.set(a[0], v); return v; }
    case 'HGETALL': { const h = store.get(a[0]); return h ? [...h].flat() : []; }
    case 'HGET': return store.get(a[0])?.get(String(a[1])) ?? null;
    case 'HSET': { const h = hash(a[0]); let n = 0; for (let i = 1; i < a.length; i += 2) { if (!h.has(String(a[i]))) n++; h.set(String(a[i]), a[i + 1]); } return n; }
    case 'HDEL': { const h = store.get(a[0]); return h && h.delete(String(a[1])) ? 1 : 0; }
    case 'SET': {
      if (a.includes('NX') && store.has(a[0])) return null;
      store.set(a[0], a[1]);
      const i = a.indexOf('PX'), j = a.indexOf('EX');
      if (i > -1) setTimeout(() => store.delete(a[0]), Number(a[i + 1])).unref();
      if (j > -1) setTimeout(() => store.delete(a[0]), Number(a[j + 1]) * 1000).unref();
      return 'OK';
    }
    case 'GET': return store.get(a[0]) ?? null;
    case 'EXPIRE': return 1;
    case 'DEL': return store.delete(a[0]) ? 1 : 0;
    default: throw new Error('comando non supportato: ' + c);
  }
}
http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const out = JSON.parse(raw).map((c) => { try { return { result: run(c) }; } catch (e) { return { error: e.message }; } });
  res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(out));
}).listen(KV_PORT);

process.env.KV_REST_API_URL = `http://127.0.0.1:${KV_PORT}`;
process.env.KV_REST_API_TOKEN = 'dev';
process.env.DEV_LOGIN = '1';
process.env.SESSION_SECRET ||= 'dev-secret';

const rpc = (await import('../api/rpc.js')).default;
const auth = (await import('../api/auth.js')).default;
process.env.WEBHOOK_SECRET ||= 'whsecret';
const tg = (await import('../api/tg.js')).default;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json' };

http.createServer(async (req, res) => {
  res.status = (c) => { res.statusCode = c; return res; };
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/api/rpc') return await rpc(req, res);
    if (u.pathname === '/api/auth') return await auth(req, res);
    if (u.pathname === '/api/tg') return await tg(req, res);
    if (u.pathname === '/__tglog') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(globalThis.__TG_LOG || [])); }
    let f = path.join(root, 'public', u.pathname === '/' ? 'index.html' : u.pathname);
    if (!f.startsWith(path.join(root, 'public'))) { res.statusCode = 403; return res.end(); }
    if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'public', 'index.html');
    res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
    res.end(fs.readFileSync(f));
  } catch (e) { console.error(e); res.statusCode = 500; res.end(String(e)); }
}).listen(PORT, () => console.log(`ZeroDrive dev su http://localhost:${PORT}  (login rapido: /api/auth?op=dev&id=7775487300&username=SecretMattiii)`));
