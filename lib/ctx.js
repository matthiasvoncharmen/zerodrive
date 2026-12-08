// Contesto di una richiesta: chi è l'utente, che grado ha, settimana in corso, ora RP.
import * as DB from './db.js';
import { pairs } from './kv.js';
import { OWNER_IDS, RUOLO } from './consts.js';
import { Err, oraStamp, romeStamp, rpNow } from './util.js';
import { sendTo, TITOLO, esc } from './tg.js';

const J = (v) => (v == null ? null : JSON.parse(v));

export const nickTg = (u) => (u.username ? '@' + u.username : (u.name || '').split(' ')[0] || 'Utente');

export async function buildCtx(session) {
  const [d, c, w] = await DB.pipeline([
    ['HGETALL', DB.K.dip], ['HGET', DB.K.cfg, 'rp'], ['HGETALL', DB.K.sett],
  ]);
  const dips = pairs(d);
  let user = { id: session.id, name: session.name || '', username: session.username || '', photo: session.photo || '' };
  let dipLogin = null;
  if (session.dip) {
    // accesso con username e password: l'utente è il dipendente stesso
    dipLogin = dips[session.dip];
    if (!dipLogin || dipLogin.stato !== 'attivo') throw new Err('Accesso non più valido: contatta la Gestione.', 401);
    user = { id: dipLogin.user_id || -Number(dipLogin.id), name: dipLogin.nick, username: '', photo: '', pwd: true };
  }
  const ctx = {
    user, dips, cal: J(c), weeks: pairs(w), listDirty: false,
    owner: OWNER_IDS.has(user.id), now: Date.now(),
  };
  ctx.dip = dipLogin || findDip(ctx.dips, user);
  if (ctx.dip && !user.pwd) {
    // aggiorno ID e @ in automatico (come fa il bot ad ogni uso)
    const uname = user.username ? '@' + user.username : '';
    let changed = false;
    if (ctx.dip.user_id !== user.id) { ctx.dip.user_id = user.id; changed = true; }
    if ((ctx.dip.tg || '') !== uname) { ctx.dip.tg = uname; changed = true; }
    if (changed) { await DB.saveDip(ctx.dip); ctx.listDirty = true; }
  }
  // il proprietario può usare tutte le sezioni anche senza essere in lista
  ctx.me = ctx.dip || (ctx.owner ? {
    id: 'o' + user.id, nick: nickTg(user), user_id: user.id, tg: user.username ? '@' + user.username : '',
    ruolo: 'dir', stato: 'attivo', contratto: '—', data_assunzione: '—', tipo: '—', virtuale: true,
  } : null);
  ctx.lv = ctx.owner ? 99 : ctx.dip ? RUOLO[ctx.dip.ruolo || 'dip']?.lv || 1 : 0;
  ctx.cur = Object.values(ctx.weeks).find((x) => x.stato === 'attiva') || null;
  return ctx;
}

function findDip(dips, user) {
  const att = Object.values(dips).filter((x) => x.stato === 'attivo');
  const byId = att.find((x) => x.user_id === user.id);
  if (byId) return byId;
  const un = (user.username || '').toLowerCase();
  if (!un) return null;
  return att.find((x) => !x.user_id && (x.tg || '').replace(/^@/, '').toLowerCase() === un) || null;
}

export const stamp = (ctx) => oraStamp(ctx.cal, ctx.now);
export const rpDate = (ctx) => rpNow(ctx.cal, ctx.now);
export const etichetta = (ctx) => (ctx.me ? ctx.me.nick : nickTg(ctx.user));
export const nickOf = (ctx, id, fb = '?') => ctx.dips[id]?.nick || fb;

export function need(ctx, lv, msg) {
  if (ctx.lv < lv) throw new Err(msg || 'Non hai il grado necessario.', 403);
}
export function needMe(ctx, msg = 'Solo i dipendenti registrati possono farlo.') {
  if (!ctx.me) throw new Err(msg, 403);
  return ctx.me;
}
export const livelloX = (x) => RUOLO[x.ruolo || 'dip']?.lv || 1;
// Si può agire solo su chi ha un grado inferiore (il proprietario su tutti)
export const puoSu = (ctx, target) => ctx.lv >= 99 || ctx.lv > livelloX(target);

// ---- settimane ----
export async function openWeek(ctx, nome, id) {
  return DB.withLock('week', async () => {
    ctx.weeks = pairs(await DB.cmd('HGETALL', DB.K.sett));
    const att = Object.values(ctx.weeks).find((x) => x.stato === 'attiva');
    if (att && nome === 'Automatico') { ctx.cur = att; return att; }
    const numero = Math.max(0, ...Object.values(ctx.weeks).map((x) => Number(x.numero))) + 1;
    const w = {
      id: String(numero), numero, inizio: stamp(ctx), fine: null, stato: 'attiva',
      aperta_da: nome, aperta_da_id: id, chiusa_da: null, chiusa_da_id: null,
    };
    await DB.saveWeek(w);
    ctx.weeks[w.id] = w;
    ctx.cur = w;
    return w;
  });
}
export async function ensureWeek(ctx) {
  return ctx.cur || openWeek(ctx, 'Automatico', null);
}

// ---- log (assunzioni, licenziamenti, gradi, ...) ----
export async function addLog(ctx, tipo, x, daNome, daId, info = '') {
  const w = await ensureWeek(ctx);
  const rec = {
    id: await DB.newId(), sett: w.id, t: stamp(ctx), tipo, dip_id: x.id, nick: x.nick,
    da: daNome, da_id: daId, info,
  };
  await DB.putItem('log', rec);
  return rec;
}

// ---- avvisi all'utente: nel sito (campanella) e, se possibile, su Telegram ----
// `html` è il testo HTML identico a quello del bot; nella campanella del sito viene mostrato senza tag.
export async function notify(uid, html, link = '') {
  if (!uid) return;
  const plain = String(html).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/━+/g, '').replace(/\s*\n\s*/g, ' ').trim();
  try {
    await DB.notifAdd(uid, { id: await DB.newId(), t: romeStamp(), text: plain, link, read: false });
  } catch (e) {
    console.warn('notifica', e.message);
  }
  if (uid > 0) await sendTo(uid, html).catch(() => {}); // gli ID negativi sono account con sola password
}
// ID Telegram reale dell'utente (null se accede solo con password e non è collegato)
export const tgId = (ctx) => (ctx.user.id > 0 ? ctx.user.id : null);
