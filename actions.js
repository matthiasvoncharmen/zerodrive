// Tutte le funzioni del bot, portate sul sito. Ogni azione riceve (ctx, parametri) e restituisce JSON.
import * as DB from './db.js';
import {
  GESTIONE_CHAT_ID, DIPENDENTI_CHAT_ID, LV, RUOLO, TURNI, CASSE, CARB, TIPI, GIORNI, CLIENT_CONSTS, NON_DIP,
  TURNO_ANTICIPO_MIN, OWNER_IDS,
} from './consts.js';
import {
  Err, esc, hhmm, page, parseDataIt, parseOraRp, calibraRp, rpNow, fmtRp, dataRp, minutiRp, wdRp,
  secPerMin, RE_TG, romeStamp,
} from './util.js';
import { kbRif, kbTra, kbCol, kbLink, kbAuto } from './kb.js';
import { sendTo, editMsg, tagInvisibili, TITOLO, SEP, kbSito, mention, chi, linkX, linkTg } from './tg.js';
import { passwordCasuale, creaCred, verificaPw, controllaNuovaPw, impostaPwCasuale, inviaCredenziali } from './cred.js';
import {
  need, needMe, puoSu, livelloX, stamp, rpDate, nickOf, etichetta, openWeek, ensureWeek, addLog, notify, tgId,
} from './ctx.js';

const NIENTE = '—';
const clean = (s, max = 300) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const motivoObbl = (s) => {
  const m = clean(s, 400);
  if (m.length < 3) throw new Err('Scrivi il motivo (almeno 3 caratteri).');
  return m;
};
const lvNome = (x) => RUOLO[x.ruolo || 'dip']?.nome || 'Dipendente';

// ---------- messaggi nel gruppo Gestione ----------
async function gestione(testo, path = 'richieste', dmin = 2, escludi = null, ctx) {
  const tags = ctx ? tagInvisibili(ctx.dips, dmin, escludi) : '';
  return sendTo(GESTIONE_CHAT_ID, `${testo}${tags}`, { reply_markup: path && typeof path === 'object' ? path : undefined });
}
const gAggiorna = (rec, testo) => (rec.gmid ? editMsg(GESTIONE_CHAT_ID, rec.gmid, testo, kbAuto(rec)) : null);

// ---------- testi (identici a quelli del bot) ----------
const NOMEC = { benzina: 'Benzina', diesel: 'Diesel' };
const EMOC = { benzina: '🟢', diesel: '🟡' };
const txtRif = (r) => {
  const c = r.carburante;
  let t = `${TITOLO}\n\n⛽️ <b>RICHIESTA RIFORNIMENTO ${EMOC[c]}</b> | #Rifornimento\n\n` +
    `👤 <b>Nick Richiedente:</b> ${esc(r.nick)}\n⛽️ <b>Tipo Carburante:</b> ${NOMEC[c]} ${EMOC[c]}\n🕒 <b>Data ed ora Richiesta:</b> ${esc(r.data)}`;
  if (['preso', 'completato'].includes(r.stato)) t += `\n\n🟡 Rifornimento preso in carico da ${chi(r.gestore_tg, r.gestore)}...`;
  if (r.stato === 'completato') t += `\n\n✅ Rifornimento completato da ${chi(r.gestore_tg, r.gestore)}`;
  if (r.stato === 'annullato') t += `\n\n❌ Rifornimento annullato da ${chi(r.annullato_da_tg, r.annullato_da)}\n📝 <b>Motivo:</b> ${esc(r.motivo || '—')}`;
  return t;
};
const txtTra = (t) => {
  let s = `${TITOLO}\n\n🚗 <b>RICHIESTA TRASFERIMENTO</b> | #Trasferimento\n\n👤 <b>Richiedente:</b> ${esc(t.nick)}\n\n` +
    `📤 <b>Cliente che trasferisce:</b> ${esc(t.nick1)} (${linkTg(t.tg1)})\n📥 <b>Cliente che riceve:</b> ${esc(t.nick2)} (${linkTg(t.tg2)})\n\n🕒 <b>Data ed ora Richiesta:</b> ${esc(t.data)}`;
  if (['preso', 'completato'].includes(t.stato)) s += `\n\n🟡 Trasferimento preso in carico da ${chi(t.gestore_tg, t.gestore)}...`;
  if (t.stato === 'completato') s += `\n\n✅ Trasferimento completato da ${chi(t.gestore_tg, t.gestore)}`;
  if (t.stato === 'annullato') s += `\n\n❌ Trasferimento annullato da ${chi(t.annullato_da_tg, t.annullato_da)}\n📝 <b>Motivo:</b> ${esc(t.motivo || '—')}`;
  return s;
};
const txtCol = (x) => {
  const tg = x.tg || x.user_id ? linkX(x, x.tg || 'Profilo') : '—';
  let t = `${TITOLO}\n\n📝 <b>NUOVO COLLOQUIO</b> | #Assunzione\n\n👤 <b>Nick:</b> ${esc(x.nick)}\n📲 <b>Telegram:</b> ${tg}\n` +
    `📄 <b>Numero contratto RP:</b> ${esc(x.contratto)}\n📅 <b>Data assunzione:</b> ${esc(x.data_assunzione)}\n🧾 <b>Assunto tramite:</b> ${esc(TIPI[x.tipo] || x.tipo)}\n\n` +
    `🖊 <b>Registrato da:</b> ${chi(x.registrato_da_uid, x.registrato_da)}\n🕒 <b>Data registrazione:</b> ${esc(x.data_reg)}`;
  if (x.rinviato_da) {
    t += `\n\n🔄 Colloquio rinviato da ${esc(x.rinviato_da)}`;
    if (x.motivo_rinvio) t += `\n📝 <b>Motivo rinvio:</b> ${esc(x.motivo_rinvio)}`;
  }
  if (x.colloquio === 'preso') t += `\n\n🟡 Colloquio preso in carico da ${chi(x.gestore_tg, x.gestore)}...`;
  if (x.colloquio === 'approvato') t += `\n\n✅ Colloquio approvato da ${chi(x.gestore_tg, x.gestore)}`;
  if (x.colloquio === 'rifiutato') t += `\n\n❌ Colloquio rifiutato da ${chi(x.annullato_da_tg, x.annullato_da)}\n📝 <b>Motivo:</b> ${esc(x.motivo || '—')}`;
  return t;
};
const txtLink = (c, x) => {
  const uname = c.username ? `@${c.username}` : 'nessun @';
  return `${TITOLO}\n\n🔗 <b>RICHIESTA COLLEGAMENTO</b> | #Collegamento\n\n👤 <b>Nick dipendente:</b> ${esc(x.nick)}\n` +
    `🙋 <b>Account Telegram:</b> ${mention(c.user_id, c.nome)} (${esc(uname)})\n🆔 <b>ID:</b> <code>${c.user_id}</code>\n🕒 <b>Data:</b> ${esc(c.data)}`;
};
const hdr = `${TITOLO}\n\n`;

// =====================================================================
//  PROFILO / STATO GENERALE
// =====================================================================
const perms = (lv) => ({
  rifornimenti: lv >= 1,
  prendiRif: lv >= LV.MIN_RIFORNIMENTI,
  trasferimenti: lv >= 1,
  prendiTra: lv >= LV.MIN_TRASFERIMENTI,
  colloqui: lv >= LV.MIN_COLLOQUI,
  collegamenti: lv >= LV.MIN_COLLEGAMENTI,
  statAltri: lv >= LV.MIN_STAT_ALTRI,
  turniRiepilogo: lv >= LV.MIN_TURNI,
  assunzioni: lv >= LV.MIN_ASSUNZIONI,
  archivio: lv >= LV.MIN_ARCHIVIO,
  settimana: lv >= LV.MIN_SETTIMANA,
  oraGioco: lv >= 5,
  gradoMax: lv >= 99 ? 6 : lv - 1,
});

const rpInfo = (ctx) => {
  const r = rpDate(ctx);
  return r ? { ora: fmtRp(r), min: minutiRp(r), data: dataRp(r), wd: wdRp(r), sec_min: secPerMin(ctx.cal) } : null;
};

async function me(ctx) {
  const base = { consts: CLIENT_CONSTS, user: ctx.user, rp: rpInfo(ctx), real: romeStamp(ctx.now) };
  if (!ctx.me) {
    const coll = Object.values(await DB.getColl());
    const pend = coll.find((c) => c.user_id === ctx.user.id && c.stato === 'attesa') || null;
    const ultima = coll.filter((c) => c.user_id === ctx.user.id && c.stato === 'rifiutata').sort((a, b) => b.id - a.id)[0];
    const liberi = Object.values(ctx.dips).filter((x) => x.stato === 'attivo' && !x.user_id)
      .map((x) => ({ id: x.id, nick: x.nick, ruolo: x.ruolo || 'dip' })).sort((a, b) => a.nick.localeCompare(b.nick));
    return { ...base, uid: ctx.user.id, nonDip: true, msg: NON_DIP, pending: pend, rifiutata: ultima || null, liberi };
  }
  const unread = (await DB.notifList(ctx.user.id)).filter((n) => !n.read).length;
  const w = ctx.cur;
  return {
    ...base, uid: ctx.user.id, mustChange: !!(ctx.user.pwd && ctx.dip?.cred?.must_change), viaPassword: !!ctx.user.pwd, hasPassword: !!ctx.dip?.cred, profilo: ctx.me, lv: ctx.lv, owner: ctx.owner, ruolo: RUOLO[ctx.me.ruolo || 'dip'],
    perms: perms(ctx.lv), settimana: w, unread,
  };
}

// =====================================================================
//  RIFORNIMENTI
// =====================================================================
async function rifNew(ctx, p) {
  const m = needMe(ctx);
  if (!CARB[p.carburante]) throw new Err('Carburante non valido.');
  const w = await ensureWeek(ctx);
  const r = {
    id: await DB.newId(), dip_id: m.id, user_id: ctx.user.id, nick: m.nick, carburante: p.carburante,
    data: stamp(ctx), stato: 'attesa', gestore: null, gestore_id: null, data_presa: null, data_fine: null,
    sett: w.id, motivo: null,
  };
  r.gmid = await gestione(txtRif(r), kbRif(r.id, 'attesa'), LV.MIN_RIFORNIMENTI, null, ctx);
  await DB.putItem('rif', r);
  await DB.openAdd('rif', r.id, r.sett);
  return { ok: true, item: r };
}

async function loadItem(kind, id) {
  const r = await DB.getItem(kind, String(id));
  if (!r) throw new Err('Richiesta non trovata.', 404);
  return r;
}

const gestoreId = (ctx) => (ctx.me.virtuale ? ctx.me.id : ctx.me.id);

async function takeGeneric(ctx, kind, p, lvMin, txt, label, notifyTxt) {
  need(ctx, lvMin, `Solo ${RUOLO[Object.keys(RUOLO).find((k) => RUOLO[k].lv === lvMin)].nome}+ può prendere in carico.`);
  return DB.withLock(`${kind}:${p.id}`, async () => {
    const r = await loadItem(kind, p.id);
    if (r.stato !== 'attesa') throw new Err('Già presa in carico o chiusa.', 409);
    Object.assign(r, { stato: 'preso', gestore: etichetta(ctx), gestore_id: gestoreId(ctx), gestore_tg: tgId(ctx), data_presa: stamp(ctx) });
    await DB.putItem(kind, r);
    await gAggiorna(r, txt(r));
    await notify(r.user_id, notifyTxt(r, ctx), '#/rifornimenti');
    return { ok: true, item: r };
  });
}
async function doneGeneric(ctx, kind, p, lvMin, txt, notifyTxt) {
  need(ctx, lvMin);
  return DB.withLock(`${kind}:${p.id}`, async () => {
    const r = await loadItem(kind, p.id);
    if (r.stato !== 'preso') throw new Err('La richiesta non è in carico.', 409);
    if (r.gestore_id !== gestoreId(ctx) && ctx.lv < LV.MIN_ASSUNZIONI) {
      throw new Err('Può completarla solo chi l\'ha presa in carico (o un Vice Direttore+).', 403);
    }
    r.stato = 'completato';
    r.data_fine = stamp(ctx);
    r.completato_da = etichetta(ctx);
    await DB.putItem(kind, r);
    await DB.openDel(kind, r.id);
    await gAggiorna(r, txt(r));
    await notify(r.user_id, notifyTxt(r, ctx), '#/rifornimenti');
    return { ok: true, item: r };
  });
}
async function cancelGeneric(ctx, kind, p, lvMin, txt, notifyTxt) {
  const motivo = motivoObbl(p.motivo);
  return DB.withLock(`${kind}:${p.id}`, async () => {
    const r = await loadItem(kind, p.id);
    if (!['attesa', 'preso'].includes(r.stato)) throw new Err('Richiesta già chiusa.', 409);
    const mio = r.user_id === ctx.user.id && r.stato === 'attesa';
    if (!mio && ctx.lv < lvMin) throw new Err('Non hai il grado per annullare.', 403);
    if (r.stato === 'preso' && r.gestore_id && r.gestore_id !== ctx.me.id && ctx.lv < LV.MIN_ASSUNZIONI) throw new Err(`Solo ${r.gestore} (o un Vice Direttore) può annullarla.`, 403);
    Object.assign(r, {
      stato: 'annullato', motivo, annullato_da: etichetta(ctx), annullato_da_id: ctx.me.id, annullato_da_tg: tgId(ctx), data_annullo: stamp(ctx),
    });
    await DB.putItem(kind, r);
    await DB.openDel(kind, r.id);
    await gAggiorna(r, txt(r));
    if (r.user_id !== ctx.user.id) await notify(r.user_id, notifyTxt(r, ctx), '#/rifornimenti');
    return { ok: true, item: r };
  });
}
const NOMEC2 = (r) => NOMEC[r.carburante];
const avv = (r, em, azione, per) => `${TITOLO}\n\n${em} <b>${esc(r.nick)}</b>, il tuo ${azione} è stato ${per}`;
const rifN = {
  take: (r, ctx) => avv(r, '🟡', `rifornimento di <b>${NOMEC2(r)}</b>`, `preso in carico da ${chi(tgId(ctx), etichetta(ctx))}.`),
  done: (r) => avv(r, '✅', `rifornimento di <b>${NOMEC2(r)}</b>`, 'completato.'),
  cancel: (r, ctx) => `${TITOLO}\n\n❌ Il tuo rifornimento è stato <b>annullato</b> da ${chi(tgId(ctx), etichetta(ctx))}.\n📝 <b>Motivo:</b> ${esc(r.motivo)}`,
};
const traN = {
  take: (r, ctx) => avv(r, '🟡', `trasferimento da <b>${esc(r.nick1)}</b> a <b>${esc(r.nick2)}</b>`, `preso in carico da ${chi(tgId(ctx), etichetta(ctx))}.`),
  done: (r) => avv(r, '✅', `trasferimento da <b>${esc(r.nick1)}</b> a <b>${esc(r.nick2)}</b>`, 'completato.'),
  cancel: (r, ctx) => `${TITOLO}\n\n❌ Il tuo trasferimento è stato <b>annullato</b> da ${chi(tgId(ctx), etichetta(ctx))}.\n📝 <b>Motivo:</b> ${esc(r.motivo)}`,
};

async function mine(ctx, kind) {
  const m = needMe(ctx);
  const w = ctx.cur;
  const list = w ? (await DB.loadWeek(w.id))[kind] : [];
  return { items: list.filter((x) => x.dip_id === m.id).sort((a, b) => b.id - a.id).slice(0, 40) };
}

async function traNew(ctx, p) {
  const m = needMe(ctx);
  const n1 = clean(p.nick1, 60), n2 = clean(p.nick2, 60);
  if (!n1 || !n2) throw new Err('Inserisci i due nickname.');
  if (!RE_TG.test(String(p.tg1 || '').trim()) || !RE_TG.test(String(p.tg2 || '').trim())) {
    throw new Err('Gli username Telegram non sono validi (5-32 caratteri, lettere, numeri e _).');
  }
  const at = (s) => '@' + String(s).trim().replace(/^@/, '');
  const w = await ensureWeek(ctx);
  const t = {
    id: await DB.newId(), dip_id: m.id, user_id: ctx.user.id, nick: m.nick, nick1: n1, tg1: at(p.tg1), nick2: n2,
    tg2: at(p.tg2), data: stamp(ctx), stato: 'attesa', gestore: null, gestore_id: null, data_presa: null,
    data_fine: null, sett: w.id, motivo: null,
  };
  t.gmid = await gestione(txtTra(t), kbTra(t.id, 'attesa'), LV.MIN_TRASFERIMENTI, null, ctx);
  await DB.putItem('tra', t);
  await DB.openAdd('tra', t.id, t.sett);
  return { ok: true, item: t };
}

// =====================================================================
//  CODA GESTIONE
// =====================================================================
async function coda(ctx) {
  needMe(ctx);
  const open = await DB.openAll();
  const refs = Object.entries(open).map(([k, sid]) => ({ kind: k.split(':')[0], id: k.split(':')[1], sid }));
  const items = await DB.getRefs(refs);
  const rif = ctx.lv >= LV.MIN_RIFORNIMENTI ? items.filter((x) => CARB[x.carburante]) : [];
  const tra = ctx.lv >= LV.MIN_TRASFERIMENTI ? items.filter((x) => x.nick1) : [];
  const col = ctx.lv >= LV.MIN_COLLOQUI
    ? Object.values(ctx.dips).filter((x) => x.stato === 'colloquio' && ['attesa', 'preso'].includes(x.colloquio)) : [];
  const link = ctx.lv >= LV.MIN_COLLEGAMENTI
    ? Object.values(await DB.getColl()).filter((c) => c.stato === 'attesa') : [];
  const by = (a, b) => Number(a.id) - Number(b.id);
  return { rif: rif.sort(by), tra: tra.sort(by), col: col.sort(by), link: link.sort(by) };
}

// =====================================================================
//  COLLOQUI / ASSUNZIONI
// =====================================================================
function parseTg(v) {
  const s = String(v ?? '').trim();
  if (/^\d{5,15}$/.test(s)) return { user_id: Number(s), tg: '' };
  if (RE_TG.test(s)) return { user_id: null, tg: '@' + s.replace(/^@/, '') };
  throw new Err('Inserisci un @username Telegram valido oppure l\'ID numerico.');
}

async function colRegistra(ctx, p) {
  need(ctx, LV.MIN_ASSUNZIONI, 'Solo un Vice Direttore+ può registrare un dipendente.');
  const nick = clean(p.nick, 60);
  if (!nick) throw new Err('Inserisci il nickname.');
  const t = parseTg(p.tg);
  const contratto = clean(p.contratto, 30);
  if (!contratto) throw new Err('Inserisci il numero di contratto RP.');
  const d = parseDataIt(p.data);
  if (!d) throw new Err('Data non valida: usa GG/MM/AAAA.');
  if (!TIPI[p.tipo]) throw new Err('Scegli come è stato assunto.');
  const clash = Object.values(ctx.dips).find((x) => ['attivo', 'colloquio'].includes(x.stato) && (
    x.nick.toLowerCase() === nick.toLowerCase() || (t.user_id && x.user_id === t.user_id)
    || (t.tg && (x.tg || '').toLowerCase() === t.tg.toLowerCase())));
  if (clash) throw new Err(`Esiste già un dipendente "${clash.nick}" con questi dati.`);
  const x = {
    id: await DB.newId(), nick, tg: t.tg, user_id: t.user_id, contratto, data_assunzione: dataRp(d), tipo: p.tipo,
    stato: 'colloquio', colloquio: 'attesa', gestore: null, gestore_id: null, ruolo: 'dip',
    registrato_da: etichetta(ctx), registrato_da_id: ctx.me.id, registrato_da_uid: tgId(ctx), data_reg: stamp(ctx),
  };
  const pw = passwordCasuale();
  x.cred = creaCred(pw, true);
  x.gmid = await gestione(txtCol(x), kbCol(x.id, 'attesa'), LV.MIN_COLLOQUI, null, ctx);
  await DB.saveDip(x);
  await addLog(ctx, 'col_reg', x, etichetta(ctx), ctx.me.id, `${x.tipo} · contratto ${x.contratto}`);
  // credenziali: arrivano in privato dal bot se il dipendente ha già un ID Telegram; altrimenti si consegnano a mano
  const inviate = await inviaCredenziali(x, pw);
  return { ok: true, item: pubDip(x), credenziali: { username: x.nick, password: pw, inviate } };
}

async function colCtx(ctx, id) {
  need(ctx, LV.MIN_COLLOQUI);
  const x = ctx.dips[id] || (await DB.hGet(DB.K.dip, String(id)));
  if (!x || x.stato !== 'colloquio') throw new Err('Colloquio non trovato.', 404);
  return x;
}
async function colTake(ctx, p) {
  return DB.withLock('col:' + p.id, async () => {
    const x = await colCtx(ctx, p.id);
    if (x.colloquio !== 'attesa') throw new Err('Già preso in carico.', 409);
    Object.assign(x, { colloquio: 'preso', gestore: etichetta(ctx), gestore_id: ctx.me.id, gestore_tg: tgId(ctx) });
    await DB.saveDip(x);
    await addLog(ctx, 'col_presa', x, etichetta(ctx), ctx.me.id);
    await gAggiorna(x, txtCol(x));
    return { ok: true, item: pubDip(x) };
  });
}
async function colApprova(ctx, p) {
  return DB.withLock('col:' + p.id, async () => {
    const x = await colCtx(ctx, p.id);
    if (x.colloquio !== 'preso') throw new Err('Il colloquio non è in carico.', 409);
    if (x.gestore_id !== ctx.me.id && ctx.lv < LV.MIN_ASSUNZIONI) throw new Err('Solo chi lo ha preso in carico può approvare.', 403);
    Object.assign(x, { colloquio: 'approvato', stato: 'attivo', data_approvazione: stamp(ctx), ruolo: 'dip' });
    await DB.saveDip(x);
    await addLog(ctx, 'col_appr', x, etichetta(ctx), ctx.me.id);
    await gAggiorna(x, txtCol(x));
    ctx.listDirty = true;
    await notify(x.registrato_da_uid, `✅ Il colloquio di <b>${esc(x.nick)}</b> è stato approvato da ${chi(tgId(ctx), etichetta(ctx))}.\nOra può accedere al gestionale con le credenziali ricevute.`, '#/assunzioni');
    return { ok: true, item: pubDip(x) };
  });
}
async function colRinvia(ctx, p) {
  const motivo = motivoObbl(p.motivo);
  return DB.withLock('col:' + p.id, async () => {
    const x = await colCtx(ctx, p.id);
    if (x.colloquio !== 'preso') throw new Err('Il colloquio non è in carico.', 409);
    if (x.gestore_id !== ctx.me.id && ctx.lv < LV.MIN_ASSUNZIONI) throw new Err('Solo chi lo ha preso in carico può rinviarlo.', 403);
    Object.assign(x, { colloquio: 'attesa', rinviato_da: etichetta(ctx), motivo_rinvio: motivo, gestore: null, gestore_id: null });
    await DB.saveDip(x);
    await addLog(ctx, 'col_rinv', x, etichetta(ctx), ctx.me.id, motivo);
    await gAggiorna(x, txtCol(x));
    await notify(x.registrato_da_uid, `🔄 Il colloquio di <b>${esc(x.nick)}</b> è stato <b>rinviato</b> da ${chi(tgId(ctx), etichetta(ctx))}.\n📝 <b>Motivo:</b> ${esc(motivo)}`, '#/assunzioni');
    return { ok: true, item: pubDip(x) };
  });
}
async function colAnnulla(ctx, p) {
  need(ctx, LV.MIN_ASSUNZIONI, 'Solo un Vice Direttore+ può annullare un colloquio.');
  const motivo = motivoObbl(p.motivo);
  return DB.withLock('col:' + p.id, async () => {
    const x = await colCtx(ctx, p.id);
    Object.assign(x, { colloquio: 'rifiutato', stato: 'rifiutato', motivo, annullato_da: etichetta(ctx), annullato_da_tg: tgId(ctx) });
    await DB.saveDip(x);
    await addLog(ctx, 'col_rif', x, etichetta(ctx), ctx.me.id, motivo);
    await gAggiorna(x, txtCol(x));
    return { ok: true, item: pubDip(x) };
  });
}

// =====================================================================
//  COLLEGAMENTO ACCOUNT
// =====================================================================
async function linkRequest(ctx, p) {
  if (ctx.me) throw new Err('Il tuo account è già collegato.');
  const x = ctx.dips[p.dip_id];
  if (!x || x.stato !== 'attivo' || x.user_id) throw new Err('Dipendente non disponibile per il collegamento.');
  const all = Object.values(await DB.getColl());
  if (all.some((c) => c.user_id === ctx.user.id && c.stato === 'attesa')) throw new Err('Hai già una richiesta in attesa.');
  const c = {
    id: await DB.newId(), dip_id: x.id, user_id: ctx.user.id, username: ctx.user.username, nome: ctx.user.name,
    data: stamp(ctx), stato: 'attesa',
  };
  await DB.saveColl(c);
  c.gmid = await gestione(txtLink(c, x), kbLink(c.id), LV.MIN_COLLEGAMENTI, null, ctx);
  await DB.saveColl(c);
  return { ok: true, item: c };
}
async function linkDecide(ctx, p, ok) {
  need(ctx, LV.MIN_COLLEGAMENTI);
  const motivo = ok ? '' : motivoObbl(p.motivo);
  return DB.withLock('link:' + p.id, async () => {
    const c = await DB.hGet(DB.K.coll, String(p.id));
    if (!c || c.stato !== 'attesa') throw new Err('Richiesta non trovata o già gestita.', 409);
    const x = ctx.dips[c.dip_id];
    if (ok) {
      if (!x || x.stato !== 'attivo' || x.user_id) throw new Err('Il dipendente non è più collegabile.', 409);
      x.user_id = c.user_id;
      x.tg = c.username ? '@' + c.username : x.tg;
      await DB.saveDip(x);
      await addLog(ctx, 'coll', x, etichetta(ctx), ctx.me.id);
      ctx.listDirty = true;
    }
    Object.assign(c, { stato: ok ? 'approvata' : 'rifiutata', deciso_da: etichetta(ctx), motivo });
    await DB.saveColl(c);
    await gAggiorna(c, txtLink(c, x || { nick: '?' }) + (ok ? `\n\n✅ Approvata da ${chi(tgId(ctx), etichetta(ctx))}` : `\n\n❌ Rifiutata da ${chi(tgId(ctx), etichetta(ctx))}\n📝 <b>Motivo:</b> ${esc(motivo)}`));
    await notify(c.user_id, ok ? `✅ Account collegato a <b>${esc(x.nick)}</b>!\nApri il gestionale per usare tutte le funzioni.` : `❌ La tua richiesta di collegamento è stata rifiutata da ${chi(tgId(ctx), etichetta(ctx))}.\n📝 <b>Motivo:</b> ${esc(motivo)}`, '#/');
    return { ok: true };
  });
}

// =====================================================================
//  SEGNALAZIONI
// =====================================================================
async function segNew(ctx, p) {
  const m = needMe(ctx);
  const c = ctx.dips[p.contro];
  if (!c || c.stato !== 'attivo') throw new Err('Collega non valido.');
  if (c.id === m.id) throw new Err('Non puoi segnalare te stesso.');
  const motivo = motivoObbl(p.motivo);
  const w = await ensureWeek(ctx);
  const s = {
    id: await DB.newId(), da: m.id, contro: c.id, da_nick: m.nick, contro_nick: c.nick, motivo, data: stamp(ctx), sett: w.id,
  };
  await DB.putItem('seg', s);
  await gestione(`${TITOLO}\n\n🚨 <b>SEGNALAZIONE DIPENDENTE</b> | #Segnalazione\n\n👤 <b>Dipendente segnalato:</b> ${linkX(c)}\n🙋 <b>Segnalato da:</b> ${linkX(m)}\n🕒 <b>Data ed ora:</b> ${esc(s.data)}\n\n📝 <b>Motivo:</b> ${esc(motivo)}`, 'archivio');
  return { ok: true, item: s };
}

// =====================================================================
//  STATISTICHE
// =====================================================================
function calcStats(wk, dips) {
  const per = {};
  const get = (id, nick) => (per[id] ||= { id, nick: nick || nickOfMap(dips, id), rif_rich: 0, rif_compl: 0, rif_gest: 0, tra_rich: 0, tra_compl: 0, tra_gest: 0, seg_fatte: 0, seg_ricev: 0, turni: 0, turni_cofirma: 0 });
  for (const r of wk.rif) {
    get(r.dip_id, r.nick).rif_rich++;
    if (r.stato === 'completato') {
      get(r.dip_id, r.nick).rif_compl++;
      if (r.gestore_id != null) get(r.gestore_id, r.gestore).rif_gest++;
    }
  }
  for (const t of wk.tra) {
    get(t.dip_id, t.nick).tra_rich++;
    if (t.stato === 'completato') {
      get(t.dip_id, t.nick).tra_compl++;
      if (t.gestore_id != null) get(t.gestore_id, t.gestore).tra_gest++;
    }
  }
  for (const s of wk.seg) { get(s.da, s.da_nick).seg_fatte++; get(s.contro, s.contro_nick).seg_ricev++; }
  for (const t of wk.tur) {
    get(t.dip_id, t.nick).turni++;
    if (t.sost) get(t.sost.dip_id, t.sost.nick).turni_cofirma++;
  }
  const tot = Object.values(per).reduce((a, x) => {
    for (const k of Object.keys(x)) if (typeof x[k] === 'number' && k !== 'id') a[k] = (a[k] || 0) + x[k];
    return a;
  }, {});
  const cnt = (l, f) => l.filter(f).length;
  return {
    per: Object.values(per),
    tot: {
      rif: wk.rif.length, rif_compl: cnt(wk.rif, (x) => x.stato === 'completato'), rif_ann: cnt(wk.rif, (x) => x.stato === 'annullato'),
      benzina: cnt(wk.rif, (x) => x.carburante === 'benzina' && x.stato === 'completato'),
      diesel: cnt(wk.rif, (x) => x.carburante === 'diesel' && x.stato === 'completato'),
      tra: wk.tra.length, tra_compl: cnt(wk.tra, (x) => x.stato === 'completato'), tra_ann: cnt(wk.tra, (x) => x.stato === 'annullato'),
      seg: wk.seg.length, turni: wk.tur.length, log: wk.log.length, ...(!Object.keys(tot).length ? {} : {}),
    },
  };
}
const nickOfMap = (dips, id) => dips[id]?.nick || String(id);

async function stats(ctx, p) {
  const m = needMe(ctx);
  const sid = p.sid || ctx.cur?.id;
  if (p.sid && ctx.lv < LV.MIN_ARCHIVIO) throw new Err('Archivio riservato.', 403);
  const wk = await DB.loadWeek(sid);
  const s = calcStats(wk, ctx.dips);
  const tutti = p.scope === 'tutti' || p.dip_id;
  if (tutti && ctx.lv < LV.MIN_STAT_ALTRI) throw new Err('Statistiche riservate ai Manager+.', 403);
  const week = sid ? (ctx.weeks[sid] || null) : null;
  if (p.dip_id) {
    const x = s.per.find((y) => String(y.id) === String(p.dip_id)) || { id: p.dip_id, nick: nickOfMap(ctx.dips, p.dip_id) };
    return { week, dip: x };
  }
  if (tutti) return { week, tot: s.tot, per: s.per.sort((a, b) => b.rif_compl + b.tra_compl - (a.rif_compl + a.tra_compl)) };
  return { week, dip: s.per.find((y) => y.id === m.id) || { id: m.id, nick: m.nick }, tot: undefined };
}

// =====================================================================
//  TURNI CASSA
// =====================================================================
const giornoRp = (d) => dataRp(d);
function turnoFinestra(tipo, min) {
  const t = TURNI[tipo];
  return min >= t.ini - TURNO_ANTICIPO_MIN && min <= t.fin;
}
async function turniState(ctx) {
  needMe(ctx);
  const rp = rpDate(ctx);
  const w = ctx.cur;
  const list = w ? (await DB.loadWeek(w.id)).tur : [];
  const out = { rp: rpInfo(ctx), items: list.sort((a, b) => Number(b.id) - Number(a.id)) };
  if (rp) {
    const oggi = giornoRp(rp);
    const ieri = giornoRp(new Date(rp.getTime() - 86400000));
    out.oggi = oggi;
    out.ieri = ieri;
    out.finestre = Object.fromEntries(Object.keys(TURNI).map((k) => [k, turnoFinestra(k, minutiRp(rp))]));
  }
  return out;
}
async function turnoNew(ctx, p) {
  const m = needMe(ctx);
  const rp = rpDate(ctx);
  if (!rp) throw new Err('L\'ora RP non è calibrata: chiedi a un Vice Direttore di impostarla.');
  if (!TURNI[p.tipo]) throw new Err('Turno non valido.');
  if (!CASSE.includes(Number(p.cassa))) throw new Err('Cassa non valida.');
  const cassa = Number(p.cassa);
  const dOff = Math.trunc(Number(p.giorno_off) || 0);
  const hOff = Math.trunc(Number(p.ora_off) || 0);
  // orario RP corretto (in minuti dalla mezzanotte), come nel bot; ha la precedenza sulle ore
  const mOff = p.ora_min != null ? Math.round(Number(p.ora_min) - minutiRp(rp)) : hOff * 60;
  if (Math.abs(dOff) > 3) throw new Err('Puoi forzare il giorno al massimo di ±3 giorni.');
  if (Math.abs(mOff) > 180) throw new Err('Puoi forzare l\'orario al massimo di ±3 ore rispetto all\'ora RP.');
  const eff = new Date(rp.getTime() + dOff * 86400000 + mOff * 60000);
  if (wdRp(eff) === 6) throw new Err('La domenica la cassa è chiusa.');
  const min = minutiRp(eff);
  const forzato = dOff !== 0, forzatoOra = mOff !== 0;
  if (!turnoFinestra(p.tipo, min)) {
    const t = TURNI[p.tipo];
    throw new Err(`Il turno ${t.nome} è ${hhmm(t.ini)}–${hhmm(t.fin)} (RP, con ${TURNO_ANTICIPO_MIN} min di anticipo). Ora considerata: ${hhmm(min)}.`);
  }
  const w = await ensureWeek(ctx);
  const dataR = giornoRp(eff);
  return DB.withLock('turni', async () => {
    const tutti = (await DB.loadWeek(w.id)).tur;
    const stessi = tutti.filter((t) => t.data_rp === dataR && t.tipo === p.tipo);
    if (stessi.some((t) => t.cassa === cassa)) throw new Err(`La cassa ${cassa} è già occupata in questo turno.`, 409);
    if (stessi.some((t) => t.dip_id === m.id || (t.sost && t.sost.dip_id === m.id))) throw new Err('Hai già un turno in questa fascia.', 409);
    const t = {
      id: await DB.newId(), dip_id: m.id, user_id: ctx.user.id, nick: m.nick, tipo: p.tipo, cassa,
      data_rp: dataR, giorno: GIORNI[wdRp(eff)], ora_rp: hhmm(min), data: stamp(ctx), sett: w.id, sost: null,
      forzato, data_bot: dataRp(rp), forzato_ora: forzatoOra, ora_bot: hhmm(minutiRp(rp)),
    };
    await DB.putItem('tur', t);
    if (forzato || forzatoOra) {
      const cosa = [forzato ? 'GIORNO' : null, forzatoOra ? 'ORARIO' : null].filter(Boolean).join(' E ');
      await gestione(
        `${TITOLO}\n\n⚠️ <b>${cosa} TURNO FORZATO</b> | #Turni\n\n👤 <b>Dipendente:</b> ${chi(tgId(ctx), m.nick)}\n` +
        `${TURNI[t.tipo].emoji} <b>Turno:</b> ${TURNI[t.tipo].nome} · 💰 Cassa ${cassa}\n` +
        `${forzato ? `📅 <b>Giorno scelto:</b> ${esc(t.giorno)} ${esc(t.data_rp)}\n` : ''}${forzatoOra ? `🕐 <b>Orario scelto:</b> ${esc(t.ora_rp)} RP\n` : ''}` +
        `🎮 <b>Secondo il sito:</b> ${esc(fmtRp(rp))}\n🕒 <b>Data ed ora:</b> ${esc(t.data)}\n\nSe l'ora RP è sfasata, ricalibrala dalla pagina Ora RP del sito.`,
        'turni', LV.MIN_ASSUNZIONI, tgId(ctx), ctx);
    }
    return { ok: true, item: t };
  });
}
async function turnoCofirma(ctx, p) {
  const m = needMe(ctx);
  const rp = rpDate(ctx);
  if (!rp) throw new Err('Ora RP non calibrata.');
  return DB.withLock('turni', async () => {
    const t = await loadItem('tur', p.id);
    if (t.sost) throw new Err('Questo turno ha già una co-firma.', 409);
    if (t.dip_id === m.id) throw new Err('Sei già il titolare del turno.');
    const oggi = giornoRp(rp), ieri = giornoRp(new Date(rp.getTime() - 86400000));
    if (![oggi, ieri].includes(t.data_rp)) throw new Err('Puoi co-firmare solo turni di oggi o di ieri (ora RP).');
    const tutti = (await DB.loadWeek(t.sett)).tur;
    if (tutti.some((x) => x.data_rp === t.data_rp && x.tipo === t.tipo && (x.dip_id === m.id || x.sost?.dip_id === m.id))) {
      throw new Err('Hai già un turno in questa fascia.', 409);
    }
    t.sost = { dip_id: m.id, nick: m.nick, user_id: ctx.user.id, stato: 'ok', data: stamp(ctx), ora_rp: hhmm(minutiRp(rp)) };
    await DB.putItem('tur', t);
    return { ok: true, item: t };
  });
}
async function turnoRimuoviCofirma(ctx, p) {
  const m = needMe(ctx);
  return DB.withLock('turni', async () => {
    const t = await loadItem('tur', p.id);
    if (!t.sost) throw new Err('Nessuna co-firma da rimuovere.');
    if (![t.dip_id, t.sost.dip_id].includes(m.id) && ctx.lv < LV.MIN_ASSUNZIONI) throw new Err('Non puoi rimuovere questa co-firma.', 403);
    t.sost = null;
    await DB.putItem('tur', t);
    return { ok: true, item: t };
  });
}
async function turnoAnnulla(ctx, p) {
  const m = needMe(ctx);
  return DB.withLock('turni', async () => {
    const t = await loadItem('tur', p.id);
    if (t.dip_id !== m.id && ctx.lv < LV.MIN_ASSUNZIONI) throw new Err('Puoi annullare solo il tuo turno.', 403);
    await addLog(ctx, 'turno_ann', { id: t.dip_id, nick: t.nick }, etichetta(ctx), m.id,
      `${TURNI[t.tipo].nome} · cassa ${t.cassa} · ${t.data_rp}`);
    if (t.sost) {
      Object.assign(t, { dip_id: t.sost.dip_id, user_id: t.sost.user_id, nick: t.sost.nick, sost: null });
      await DB.putItem('tur', t);
      return { ok: true, item: t, passato: true };
    }
    await DB.delItem('tur', t.id);
    return { ok: true, deleted: true };
  });
}
async function turniRiepilogo(ctx, p) {
  need(ctx, LV.MIN_TURNI);
  const sid = p.sid || ctx.cur?.id;
  if (p.sid && ctx.lv < LV.MIN_ARCHIVIO) throw new Err('Archivio riservato.', 403);
  const wk = await DB.loadWeek(sid);
  const per = {};
  for (const t of wk.tur) {
    (per[t.dip_id] ||= { id: t.dip_id, nick: t.nick, mat: 0, pom: 0, cofirma: 0, forzati: 0 })[t.tipo]++;
    if (t.forzato || t.forzato_ora) per[t.dip_id].forzati++;
    if (t.sost) (per[t.sost.dip_id] ||= { id: t.sost.dip_id, nick: t.sost.nick, mat: 0, pom: 0, cofirma: 0, forzati: 0 }).cofirma++;
  }
  return { week: ctx.weeks[sid] || null, per: Object.values(per).sort((a, b) => b.mat + b.pom - (a.mat + a.pom)), totale: wk.tur.length };
}

// =====================================================================
//  SETTIMANE / ARCHIVIO / STORICO
// =====================================================================
async function settChiudi(ctx) {
  need(ctx, LV.MIN_SETTIMANA);
  return DB.withLock('weekclose', async () => {
    const w = await ensureWeek(ctx);
    const wk = await DB.loadWeek(w.id);
    const s = calcStats(wk, ctx.dips);
    Object.assign(w, { stato: 'chiusa', fine: stamp(ctx), chiusa_da: etichetta(ctx), chiusa_da_id: ctx.me.id });
    await DB.saveWeek(w);
    ctx.cur = null;
    ctx.weeks[w.id] = w;
    const nuova = await openWeek(ctx, etichetta(ctx), ctx.me.id);
    const t = s.tot;
    await gestione(
      `${TITOLO}\n\n📅 <b>Settimana ${w.numero} chiusa</b> da ${esc(etichetta(ctx))}\n${SEP}\n` +
      `⛽ Rifornimenti completati: <b>${t.rif_compl}</b> (🟢 ${t.benzina} · 🟡 ${t.diesel}) · annullati ${t.rif_ann}\n` +
      `🔁 Trasferimenti completati: <b>${t.tra_compl}</b> · annullati ${t.tra_ann}\n🚨 Segnalazioni: ${t.seg}\n🕒 Turni: ${t.turni}\n\n` +
      `▶️ Settimana <b>${nuova.numero}</b> iniziata.`, 'archivio', LV.MIN_ASSUNZIONI, null, ctx);
    return { ok: true, chiusa: w, nuova };
  });
}
async function settApri(ctx) {
  need(ctx, LV.MIN_SETTIMANA);
  if (ctx.cur) throw new Err('C\'è già una settimana attiva.');
  return { ok: true, nuova: await openWeek(ctx, etichetta(ctx), ctx.me.id) };
}

async function archWeeks(ctx, p) {
  need(ctx, LV.MIN_ARCHIVIO);
  const list = Object.values(ctx.weeks).sort((a, b) => b.numero - a.numero);
  return page(list, p.pg, 8);
}
async function archWeek(ctx, p) {
  need(ctx, LV.MIN_ARCHIVIO);
  const w = ctx.weeks[p.sid];
  if (!w) throw new Err('Settimana non trovata.', 404);
  const wk = await DB.loadWeek(w.id);
  const s = calcStats(wk, ctx.dips);
  const sec = p.sec || null;
  const out = { week: w, tot: s.tot };
  if (!sec) return out;
  const SIZE = { dip: 20, rif: 8, tra: 6, seg: 6, log: 8, tur: 4 };
  if (!SIZE[sec]) throw new Err('Sezione non valida.');
  const byIdDesc = (a, b) => Number(b.id) - Number(a.id);
  const src = sec === 'dip' ? s.per.sort((a, b) => a.nick.localeCompare(b.nick)) : wk[sec].sort(byIdDesc);
  out.sec = sec;
  out.list = page(src, p.pg, SIZE[sec]);
  return out;
}

async function storico(ctx, p) {
  need(ctx, LV.MIN_ARCHIVIO);
  const dips = Object.values(ctx.dips);
  let src = [];
  if (p.sec === 'lic') src = dips.filter((x) => x.stato === 'licenziato').sort((a, b) => Number(b.id) - Number(a.id));
  else if (p.sec === 'log') {
    const sids = Object.keys(ctx.weeks);
    src = (await DB.weeksItems('log', sids)).sort((a, b) => Number(b.id) - Number(a.id));
  } else src = dips.filter((x) => ['attivo', 'licenziato'].includes(x.stato)).sort((a, b) => Number(b.id) - Number(a.id));
  return { sec: p.sec || 'ass', list: page(src, p.pg, 6) };
}

// =====================================================================
//  GESTIONE DIPENDENTI
// =====================================================================
const pubDip = (x) => ({
  id: x.id, nick: x.nick, tg: x.tg, user_id: x.user_id, contratto: x.contratto, data_assunzione: x.data_assunzione,
  tipo: x.tipo, ruolo: x.ruolo || 'dip', stato: x.stato, data_approvazione: x.data_approvazione,
});
async function dipLista(ctx) {
  need(ctx, LV.MIN_ASSUNZIONI);
  const l = Object.values(ctx.dips).filter((x) => x.stato === 'attivo')
    .sort((a, b) => livelloX(b) - livelloX(a) || a.nick.localeCompare(b.nick));
  return { list: l.map(pubDip), gradoMax: perms(ctx.lv).gradoMax };
}
async function dipTarget(ctx, id) {
  need(ctx, LV.MIN_ASSUNZIONI);
  const x = ctx.dips[id];
  if (!x || x.stato !== 'attivo') throw new Err('Dipendente non trovato.', 404);
  return x;
}
async function dipGrado(ctx, p) {
  const x = await dipTarget(ctx, p.id);
  const nuovo = RUOLO[p.ruolo];
  if (!nuovo) throw new Err('Grado non valido.');
  if (!puoSu(ctx, x)) throw new Err('Non puoi modificare un grado pari o superiore al tuo.', 403);
  if (ctx.lv < 99 && nuovo.lv >= ctx.lv) throw new Err('Puoi assegnare solo gradi inferiori al tuo.', 403);
  const prima = lvNome(x);
  x.ruolo = p.ruolo;
  await DB.saveDip(x);
  await addLog(ctx, 'grado', x, etichetta(ctx), ctx.me.id, `${prima} → ${nuovo.nome}`);
  ctx.listDirty = true;
  await notify(x.user_id || -Number(x.id), `🏷 Il tuo grado è ora: ${nuovo.emoji} <b>${esc(nuovo.nome)}</b>.`, '#/');
  return { ok: true, item: pubDip(x) };
}
async function dipModifica(ctx, p) {
  const x = await dipTarget(ctx, p.id);
  if (!puoSu(ctx, x) && x.id !== ctx.me.id) throw new Err('Non puoi modificare questo dipendente.', 403);
  const v = clean(p.valore, 60);
  if (p.campo === 'nick') {
    if (!v) throw new Err('Nickname vuoto.');
    x.nick = v;
  } else if (p.campo === 'tg') {
    const t = parseTg(v);
    if (t.user_id) x.user_id = t.user_id; else { x.tg = t.tg; }
  } else if (p.campo === 'contratto') {
    if (!v) throw new Err('Numero contratto vuoto.');
    x.contratto = v;
  } else throw new Err('Campo non valido.');
  await DB.saveDip(x);
  ctx.listDirty = true;
  return { ok: true, item: pubDip(x) };
}
async function dipLicenzia(ctx, p) {
  const x = await dipTarget(ctx, p.id);
  if (!puoSu(ctx, x)) throw new Err('Non puoi licenziare un grado pari o superiore al tuo.', 403);
  const motivo = clean(p.motivo, 400) || 'Non specificato';
  Object.assign(x, {
    stato: 'licenziato', licenziato_da: etichetta(ctx), licenziato_da_id: ctx.me.id, data_licenziamento: stamp(ctx),
    motivo_licenziamento: motivo,
  });
  await DB.saveDip(x);
  await addLog(ctx, 'lic', x, etichetta(ctx), ctx.me.id, motivo);
  await gestione(
    `${TITOLO}\n\n🔥 <b>LICENZIAMENTO</b> | #Licenziamento\n\n👤 <b>Nick:</b> ${esc(x.nick)}\n📲 <b>Telegram:</b> ${linkX(x, x.tg || 'Profilo')}\n` +
    `🖊 <b>Licenziato da:</b> ${chi(tgId(ctx), etichetta(ctx))}\n📝 <b>Motivo:</b> ${esc(motivo)}\n🕒 <b>Data:</b> ${esc(x.data_licenziamento)}\n\n${promemoria(x)}`,
    'archivio');
  ctx.listDirty = true;
  return { ok: true, contratto: x.contratto };
}

export const promemoria = (e) => (['', '—'].includes(e.contratto)
  ? '⚠️ <b>RICORDA:</b> effettua il licenziamento in gioco. Il numero di contratto non è registrato.'
  : `⚠️ <b>RICORDA:</b> effettua il licenziamento in gioco con il numero di contratto: <code>${esc(e.contratto)}</code>`);

// ---------- lista pubblica ----------
const ORDINE = ['dir', 'vice', 'dealer', 'man', 'resp', 'dip'];
function gruppi(dips) {
  const att = Object.values(dips).filter((x) => x.stato === 'attivo');
  return ORDINE.map((k) => ({
    k, ...RUOLO[k], list: att.filter((x) => (x.ruolo || 'dip') === k).sort((a, b) => a.nick.localeCompare(b.nick)),
  }));
}
async function dipPubblica(ctx) {
  needMe(ctx);
  return {
    gruppi: gruppi(ctx.dips).map((g) => ({
      k: g.k, emoji: g.emoji, titolo: g.titolo, list: g.list.map((x) => ({ id: x.id, nick: x.nick, tg: x.tg, user_id: x.user_id })),
    })),
  };
}
export function testoLista(dips) {
  const righe = [];
  for (const g of gruppi(dips)) {
    if (!g.list.length) continue;
    righe.push(`<b>${g.emoji}|${g.titolo} (${g.list.length})</b>`);
    for (const x of g.list) {
      const href = x.user_id ? `tg://user?id=${x.user_id}` : x.tg ? `https://t.me/${x.tg.replace(/^@/, '')}` : null;
      righe.push(href ? `→ <a href="${href}">${esc(x.nick)}</a>` : `→ ${esc(x.nick)}`);
    }
    righe.push('');
  }
  const chunks = [];
  let cur = '<b>🟠DIPENDENTI ZERODRIVE🟠</b>\n\n';
  for (const r of righe) {
    if (cur.length + r.length + 1 > 3800) { chunks.push(cur); cur = ''; }
    cur += r + '\n';
  }
  chunks.push(cur);
  return chunks;
}
export async function aggiornaLista(ctx) {
  const dips = await DB.getDips();
  const chunks = testoLista(dips);
  const st = (await DB.cfgGet('lista')) || { mids: [] };
  const chat = st.chat_id || DIPENDENTI_CHAT_ID;
  const mids = [];
  for (let i = 0; i < chunks.length; i++) {
    let mid = st.mids[i];
    if (mid) {
      const r = await editMsg(chat, mid, chunks[i], { inline_keyboard: [] });
      if (r && r.ok === false && !/not modified/i.test(r.description || '')) mid = null;
    }
    if (!mid) mid = await sendTo(chat, chunks[i]);
    mids.push(mid);
  }
  await DB.cfgSet('lista', { chat_id: chat, mids });
}

// =====================================================================
//  ORA RP
// =====================================================================
async function rpGet(ctx) {
  needMe(ctx);
  return { rp: rpInfo(ctx), real: romeStamp(ctx.now), cal: ctx.lv >= 5 ? ctx.cal : undefined };
}
async function rpSet(ctx, p) {
  need(ctx, 5, 'Solo un Vice Direttore+ può impostare l\'ora di gioco.');
  const ts = ctx.now / 1000;
  if (p.off) { await DB.cmd('HDEL', DB.K.cfg, 'rp'); return { ok: true, rp: null }; }
  let res;
  if (p.vel != null && p.vel !== '') {
    const v = Number(String(p.vel).replace(',', '.'));
    if (!(v >= 3 && v <= 15)) throw new Err('La velocità deve essere tra 3 e 15 secondi reali per minuto RP.');
    const now = rpNow(ctx.cal, ctx.now);
    if (!now) throw new Err('Imposta prima l\'ora RP.');
    res = calibraRp(ctx.cal, now, ts, v);
  } else {
    const d = parseOraRp(p.testo);
    if (!d) throw new Err('Formato ora non valido: scrivi GG/MM/AAAA HH:MM.');
    res = calibraRp(ctx.cal, d, ts);
  }
  await DB.cfgSet('rp', res.cal);
  ctx.cal = res.cal;
  return { ok: true, rp: rpInfo(ctx), rap: res.rap };
}

// =====================================================================
//  PASSWORD
// =====================================================================
async function pwdChange(ctx, p) {
  const x = ctx.dip;
  if (!x) throw new Err('Il cambio password è per i dipendenti registrati.', 403);
  if (ctx.user.pwd && x.cred && !verificaPw(x.cred, String(p.vecchia || ''))) throw new Err('La password attuale non è corretta.', 403);
  controllaNuovaPw(p.nuova);
  if (ctx.user.pwd && x.cred && verificaPw(x.cred, p.nuova)) throw new Err('Scegli una password diversa da quella attuale.');
  x.cred = creaCred(p.nuova, false);
  await DB.saveDip(x);
  return { ok: true };
}
async function dipResetPw(ctx, p) {
  if (ctx.lv < 6) throw new Err('Solo il Direttore può reimpostare le password.', 403);
  const x = ctx.dips[p.id];
  if (!x || x.stato !== 'attivo') throw new Err('Dipendente non trovato.', 404);
  const pw = await impostaPwCasuale(x);
  const inviata = await inviaCredenziali(x, pw, true);
  return { ok: true, credenziali: { username: x.nick, password: pw, inviate: inviata } };
}

// =====================================================================
//  AVVISI
// =====================================================================
async function notifList(ctx) {
  return { items: await DB.notifList(ctx.user.id) };
}
async function notifRead(ctx, p) {
  const l = await DB.notifList(ctx.user.id);
  for (const n of l) if (!n.read && (p.all || String(n.id) === String(p.id))) { n.read = true; await DB.notifSave(ctx.user.id, n); }
  return { ok: true };
}

// =====================================================================
//  DISPATCH
// =====================================================================
export const ACTIONS = {
  me,
  'rif.new': rifNew,
  'rif.mine': (c) => mine(c, 'rif'),
  'rif.take': (c, p) => takeGeneric(c, 'rif', p, LV.MIN_RIFORNIMENTI, txtRif, 'rif', rifN.take),
  'rif.done': (c, p) => doneGeneric(c, 'rif', p, LV.MIN_RIFORNIMENTI, txtRif, rifN.done),
  'rif.cancel': (c, p) => cancelGeneric(c, 'rif', p, LV.MIN_RIFORNIMENTI, txtRif, rifN.cancel),
  'tra.new': traNew,
  'tra.mine': (c) => mine(c, 'tra'),
  'tra.take': (c, p) => takeGeneric(c, 'tra', p, LV.MIN_TRASFERIMENTI, txtTra, 'tra', traN.take),
  'tra.done': (c, p) => doneGeneric(c, 'tra', p, LV.MIN_TRASFERIMENTI, txtTra, traN.done),
  'tra.cancel': (c, p) => cancelGeneric(c, 'tra', p, LV.MIN_TRASFERIMENTI, txtTra, traN.cancel),
  coda,
  'col.registra': colRegistra,
  'col.take': colTake,
  'col.approva': colApprova,
  'col.rinvia': colRinvia,
  'col.annulla': colAnnulla,
  'link.request': linkRequest,
  'link.approva': (c, p) => linkDecide(c, p, true),
  'link.rifiuta': (c, p) => linkDecide(c, p, false),
  'seg.new': segNew,
  stats,
  'tur.state': turniState,
  'tur.new': turnoNew,
  'tur.cofirma': turnoCofirma,
  'tur.rimuovi': turnoRimuoviCofirma,
  'tur.annulla': turnoAnnulla,
  'tur.riepilogo': turniRiepilogo,
  'sett.chiudi': settChiudi,
  'sett.apri': settApri,
  'arch.weeks': archWeeks,
  'arch.week': archWeek,
  storico,
  'dip.lista': dipLista,
  'dip.grado': dipGrado,
  'dip.modifica': dipModifica,
  'dip.licenzia': dipLicenzia,
  'dip.pubblica': dipPubblica,
  'lista.aggiorna': async (c) => { need(c, LV.MIN_ASSUNZIONI); await aggiornaLista(c); return { ok: true }; },
  'rp.get': rpGet,
  'rp.set': rpSet,
  'pwd.change': pwdChange,
  'dip.resetpw': dipResetPw,
  'notif.list': notifList,
  'notif.read': notifRead,
};
export { OWNER_IDS };
