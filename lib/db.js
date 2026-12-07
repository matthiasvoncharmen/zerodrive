// Livello dati: stessa struttura di dati.json del bot, salvata in Redis.
//   zd:dip            hash  id -> dipendente
//   zd:coll           hash  id -> richiesta di collegamento account
//   zd:sett           hash  id -> settimana
//   zd:rif:{sid}      hash  rifornimenti della settimana     (idem tra, turni, segn, log)
//   zd:idx:{kind}     hash  id -> sid (per ritrovare una richiesta dal suo id)
//   zd:open           hash  "kind:id" -> sid   (richieste ancora aperte, per la coda Gestione)
//   zd:cfg            hash  rp (calibrazione ora RP), lista (messaggi Telegram della lista)
//   zd:notif:{uid}    hash  id -> avviso per l'utente
//   zd:n              contatore degli id
import { cmd, pipeline, pairs } from './kv.js';
import { Err } from './util.js';
export { cmd, pipeline };

export const K = {
  dip: 'zd:dip', coll: 'zd:coll', sett: 'zd:sett', cfg: 'zd:cfg', open: 'zd:open', n: 'zd:n',
};
export const wk = (kind, sid) => `zd:${kind}:${sid || '0'}`;
export const idx = (kind) => `zd:idx:${kind}`;
export const notifKey = (uid) => `zd:notif:${uid}`;
const J = JSON.stringify;

export async function newId() {
  return String(await cmd('INCR', K.n));
}

export async function hMap(key) {
  return pairs(await cmd('HGETALL', key));
}
export async function hAll(key) {
  return Object.values(await hMap(key));
}
export async function hGet(key, f) {
  const r = await cmd('HGET', key, f);
  return r == null ? null : JSON.parse(r);
}
export async function hSet(key, f, v) {
  await cmd('HSET', key, f, J(v));
}
export async function hDel(key, f) {
  await cmd('HDEL', key, f);
}

// ---- dipendenti, collegamenti, settimane ----
export const getDips = () => hMap(K.dip);
export const saveDip = (x) => hSet(K.dip, x.id, x);
export const getColl = () => hMap(K.coll);
export const saveColl = (c) => hSet(K.coll, c.id, c);
export const getWeeks = () => hMap(K.sett);
export const saveWeek = (w) => hSet(K.sett, w.id, w);

// ---- elementi per settimana ----
export async function weekItems(kind, sid) {
  return hAll(wk(kind, sid));
}
export async function weeksItems(kind, sids) {
  const res = await pipeline(sids.map((s) => ['HGETALL', wk(kind, s)]));
  return res.flatMap((r) => Object.values(pairs(r)));
}
export async function getItem(kind, id) {
  const sid = await cmd('HGET', idx(kind), id);
  if (sid == null) return null;
  return hGet(wk(kind, sid), id);
}
export async function putItem(kind, rec) {
  const sid = String(rec.sett ?? '0');
  await pipeline([
    ['HSET', wk(kind, sid), rec.id, J(rec)],
    ['HSET', idx(kind), rec.id, sid],
  ]);
}
export async function delItem(kind, id) {
  const sid = await cmd('HGET', idx(kind), id);
  if (sid == null) return;
  await pipeline([['HDEL', wk(kind, sid), id], ['HDEL', idx(kind), id]]);
}

// ---- richieste aperte (coda Gestione) ----
export const openAdd = (kind, id, sid) => cmd('HSET', K.open, `${kind}:${id}`, String(sid ?? '0'));
export const openDel = (kind, id) => cmd('HDEL', K.open, `${kind}:${id}`);
export async function openAll() {
  const r = await cmd('HGETALL', K.open);
  const o = {};
  if (Array.isArray(r)) for (let i = 0; i < r.length; i += 2) o[r[i]] = r[i + 1];
  else if (r) Object.assign(o, r);
  return o;
}

// ---- configurazione ----
export const cfgGet = (f) => hGet(K.cfg, f);
export const cfgSet = (f, v) => hSet(K.cfg, f, v);
export const cfgDel = (f) => hDel(K.cfg, f);

// ---- avvisi per utente ----
export async function notifAdd(uid, rec) {
  await hSet(notifKey(uid), rec.id, rec);
}
export async function notifList(uid) {
  const l = (await hAll(notifKey(uid))).sort((a, b) => Number(b.id) - Number(a.id));
  if (l.length > 40) {
    const old = l.slice(40);
    await pipeline(old.map((n) => ['HDEL', notifKey(uid), n.id]));
  }
  return l.slice(0, 40);
}
export async function notifSave(uid, rec) {
  await hSet(notifKey(uid), rec.id, rec);
}

// ---- tutto quello che appartiene a una settimana, in una sola richiesta ----
export const KINDS = ['rif', 'tra', 'tur', 'seg', 'log'];
export async function loadWeek(sid) {
  const o = { rif: [], tra: [], tur: [], seg: [], log: [] };
  if (sid == null) return o;
  const res = await pipeline(KINDS.map((k) => ['HGETALL', wk(k, sid)]));
  KINDS.forEach((k, i) => { o[k] = Object.values(pairs(res[i])); });
  return o;
}

// Più richieste aperte note come {kind, id, sid}
export async function getRefs(refs) {
  if (!refs.length) return [];
  const res = await pipeline(refs.map((r) => ['HGET', wk(r.kind, r.sid), r.id]));
  return res.map((v) => (v == null ? null : JSON.parse(v))).filter(Boolean);
}

// Blocco temporaneo su una risorsa: evita che due persone prendano in carico la stessa richiesta.
export async function withLock(name, fn, ttlMs = 8000) {
  const key = 'zd:lock:' + name;
  const tok = Math.random().toString(36).slice(2);
  for (let i = 0; i < 14; i++) {
    const ok = await cmd('SET', key, tok, 'NX', 'PX', String(ttlMs));
    if (ok) {
      try {
        return await fn();
      } finally {
        await cmd('DEL', key);
      }
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Err('Operazione in corso, riprova tra un attimo.', 409);
}
