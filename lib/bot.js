// Il bot Telegram di ZeroDrive, ricostruito sopra gli stessi dati e la stessa logica del sito.
// Funziona via webhook (api/tg.js): stessi menu, bottoni e messaggi del bot originale.
import * as DB from './db.js';
import { cmd as kv } from './kv.js';
import { buildCtx, nickTg } from './ctx.js';
import { ACTIONS, aggiornaLista, promemoria } from './actions.js';
import { api, sendTo, editMsg, deleteMsg, mention, chi, linkX, TITOLO, esc, siteUrl } from './tg.js';
import { Btn, Kb } from './kb.js';
import {
  LV, RUOLO, TURNI, CASSE, CARB, TIPI, GIORNI, LOG_TIPI, OWNER_IDS, GESTIONE_CHAT_ID, NON_DIP_BOT,
} from './consts.js';
import {
  Err, hhmm, page, fmtRp, rpNow, wdRp, dataRp, minutiRp, dayNum, secPerMin, RE_TG, RE_ORA_RP,
} from './util.js';

// ---------------------------------------------------------------- utilità
const ROLE_ORDER = ['dir', 'vice', 'dealer', 'man', 'resp', 'dip'];
const ruolo = (x) => RUOLO[x.ruolo || 'dip'];
const home = () => [Btn('🏠 Menu', 'm:home')];
const coppie = (b) => { const o = []; for (let i = 0; i < b.length; i += 2) o.push(b.slice(i, i + 2)); return o; };
const albero = (t, righe) => [t, ...righe.map((r, i) => (i === righe.length - 1 ? '┗ ' : '┣ ') + r)].join('\n');
const alberoVoci = (t, voci) => {
  const out = [t];
  voci.forEach(([txt, subs], i) => {
    const ult = i === voci.length - 1;
    out.push((ult ? '┗ ' : '┣ ') + txt);
    for (const s of subs) out.push((ult ? '      ' : '┃     ') + s);
  });
  return out.join('\n');
};
const nav = (pre, pg, tot) => {
  if (tot <= 1) return [];
  const r = [];
  if (pg > 0) r.push(Btn('◀️', `${pre}:${pg - 1}`));
  r.push(Btn(`${pg + 1}/${tot}`, 'noop'));
  if (pg < tot - 1) r.push(Btn('▶️', `${pre}:${pg + 1}`));
  return [r];
};
const nickDi = (ctx, id, fb = '?') => ctx.dips[id]?.nick || fb;
const T = (s) => `${TITOLO}\n\n${s}`;
const byIdDesc = (a, b) => Number(b.id) - Number(a.id);

// stato della conversazione (come context.user_data del bot)
const stKey = (uid) => `zd:st:${uid}`;
const stGet = async (uid) => { const v = await DB.cmd('GET', stKey(uid)); return v ? JSON.parse(v) : {}; };
const stSet = (uid, o) => DB.cmd('SET', stKey(uid), JSON.stringify(o), 'EX', '3600');
const stClear = (uid) => DB.cmd('DEL', stKey(uid));
const motKey = (chat, uid) => `zd:mot:${chat}:${uid}`;

// ---------------------------------------------------------------- statistiche
const turniGruppi = (tur) => {
  const g = {};
  for (const t of [...tur].sort((a, b) => a.id - b.id)) (g[`${t.data_rp}|${t.tipo}`] ||= []).push(t);
  return Object.values(g).sort((a, b) => Math.max(...b.map((t) => +t.id)) - Math.max(...a.map((t) => +t.id)));
};
const persone = (t) => [[t.dip_id, t.nick, 'tit'], ...(t.sost && t.sost.stato === 'ok' ? [[t.sost.dip_id, t.sost.nick, 'sost']] : [])];
function statTurni(tur, id) {
  const c = { tot: 0, mat: 0, pom: 0, c1: 0, c2: 0, sost: 0 };
  for (const t of tur) for (const [d, , r] of persone(t)) if (d === id) { c.tot++; c[t.tipo]++; c[`c${t.cassa}`]++; if (r === 'sost') c.sost++; }
  return c;
}
const rigaTurni = (c) => albero(`🕒 <b>Turni: ${c.tot}</b>`, [
  `🌅 Mattutini: ${c.mat}  ·  🌇 Pomeridiani: ${c.pom}`, `💰 Cassa 1: ${c.c1}  ·  💰 Cassa 2: ${c.c2}`, `🤝 Co-firmati: ${c.sost}`]);
const intestSett = (w) => (w ? `📅 <b>Settimana ${w.numero}</b> · ${esc(w.inizio)} → ${esc(w.fine || 'in corso')}` : '📅 Nessuna settimana in corso');

function bloccoStat(ctx, x, wk) {
  const mie = wk.rif.filter((r) => r.dip_id === x.id);
  const b = mie.filter((r) => r.carburante === 'benzina').length;
  let t = `${ruolo(x).emoji} <b>${esc(x.nick)}</b>\n⛽️ Rifornimenti richiesti: <b>${mie.length}</b>\n      🟢 Benzina: ${b}  ·  🟡 Diesel: ${mie.length - b}\n✅ Completati: <b>${mie.filter((r) => r.stato === 'completato').length}</b>`;
  const gest = wk.rif.filter((r) => r.gestore_id === x.id);
  if (gest.length) t += `\n🛠 Rifornimenti gestiti: <b>${gest.length}</b>  (✅ ${gest.filter((r) => r.stato === 'completato').length})`;
  const mt = wk.tra.filter((r) => r.dip_id === x.id);
  if (mt.length) t += `\n🚗 Trasferimenti richiesti: <b>${mt.length}</b>  (✅ ${mt.filter((r) => r.stato === 'completato').length})`;
  const gt = wk.tra.filter((r) => r.gestore_id === x.id);
  if (gt.length) t += `\n🛠 Trasferimenti gestiti: <b>${gt.length}</b>  (✅ ${gt.filter((r) => r.stato === 'completato').length})`;
  const reg = wk.log.filter((l) => l.tipo === 'col_reg' && l.da_id === x.id).length;
  const app = wk.log.filter((l) => l.tipo === 'col_appr' && l.da_id === x.id).length;
  if (reg || app) t += `\n📝 Colloqui registrati: <b>${reg}</b>  ·  assunzioni approvate: <b>${app}</b>`;
  return `${t}\n\n${rigaTurni(statTurni(wk.tur, x.id))}`;
}
function bloccoGenerale(ctx, wk) {
  const n = (l, f) => l.filter(f).length;
  const b = n(wk.rif, (r) => r.carburante === 'benzina');
  const cnt = (tipo) => n(wk.log, (l) => l.tipo === tipo);
  const gr = turniGruppi(wk.tur);
  const mat = gr.filter((g) => g[0].tipo === 'mat').length;
  let t = `🏢 <b>Generali</b>\n👥 Dipendenti attivi: <b>${n(Object.values(ctx.dips), (x) => x.stato === 'attivo')}</b>\n\n` +
    `⛽️ Rifornimenti: <b>${wk.rif.length}</b>\n      🟢 Benzina: ${b}  ·  🟡 Diesel: ${wk.rif.length - b}\n` +
    `      ✅ Completati: ${n(wk.rif, (r) => r.stato === 'completato')}  ·  🔧 In corso: ${n(wk.rif, (r) => r.stato === 'preso')}  ·  ⏳ In attesa: ${n(wk.rif, (r) => r.stato === 'attesa')}  ·  ❌ Annullati: ${n(wk.rif, (r) => r.stato === 'annullato')}\n\n` +
    `🚗 Trasferimenti: <b>${wk.tra.length}</b>\n      ✅ Completati: ${n(wk.tra, (r) => r.stato === 'completato')}  ·  ❌ Annullati: ${n(wk.tra, (r) => r.stato === 'annullato')}\n\n` +
    `🕒 Turni svolti: <b>${gr.length}</b>\n      🌅 Mattutini: ${mat}  ·  🌇 Pomeridiani: ${gr.length - mat}\n\n` +
    `📝 Colloqui registrati: <b>${cnt('col_reg')}</b>\n      ✅ Assunzioni: ${cnt('col_appr')}  ·  🔄 Rinvii: ${cnt('col_rinv')}  ·  ❌ Rifiutati: ${cnt('col_rif')}\n` +
    `🔥 Licenziamenti: <b>${cnt('lic')}</b>\n🚨 Segnalazioni: <b>${wk.seg.length}</b>`;
  const med = ['🥇', '🥈', '🥉'];
  const top = (arr) => { const m = {}; for (const k of arr) m[k] = (m[k] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 3); };
  const t1 = top(wk.rif.map((r) => r.dip_id));
  if (t1.length) t += '\n\n🏆 <b>Più richieste</b>\n' + t1.map(([d, c], i) => `${med[i]} ${esc(nickDi(ctx, d))} — ${c}`).join('\n');
  const t2 = top(wk.rif.filter((r) => r.stato === 'completato' && r.gestore).map((r) => r.gestore));
  if (t2.length) t += '\n\n🛠 <b>Più rifornimenti completati</b>\n' + t2.map(([g, c], i) => `${med[i]} ${esc(g)} — ${c}`).join('\n');
  const t3 = top(wk.tur.flatMap((t_) => persone(t_).map((p) => p[0])));
  if (t3.length) t += '\n\n🕒 <b>Più turni</b>\n' + t3.map(([d, c], i) => `${med[i]} ${esc(nickDi(ctx, d))} — ${c}`).join('\n');
  return t;
}

// ---------------------------------------------------------------- blocchi (archivio / storico)
const bloccoRif = (ctx, r) => {
  const c = CARB[r.carburante];
  const det = [`🕒 Richiesto: ${r.data}`];
  if (['preso', 'completato'].includes(r.stato)) det.push(`🟡 Preso in carico da <b>${esc(r.gestore)}</b>${r.data_presa ? ' · ' + r.data_presa : ''}`);
  if (r.stato === 'completato') det.push('✅ Completato' + (r.data_fine ? ': ' + r.data_fine : ''));
  else if (r.stato === 'preso') det.push('🔧 In lavorazione');
  else if (r.stato === 'annullato') det.push(`❌ Annullato da ${esc(r.annullato_da || '?')}`, `📝 Motivo: ${esc(r.motivo || '—')}`);
  else det.push('⏳ In attesa');
  return albero(`${c.emoji} <b>${c.nome}</b> — ${esc(nickDi(ctx, r.dip_id, r.nick))}`, det);
};
const bloccoTra = (ctx, t) => {
  const det = [`🕒 Richiesto: ${t.data}`];
  if (['preso', 'completato'].includes(t.stato)) det.push(`🟡 Preso in carico da <b>${esc(t.gestore)}</b>${t.data_presa ? ' · ' + t.data_presa : ''}`);
  if (t.stato === 'completato') det.push('✅ Completato' + (t.data_fine ? ': ' + t.data_fine : ''));
  else if (t.stato === 'preso') det.push('🔧 In lavorazione');
  else if (t.stato === 'annullato') det.push(`❌ Annullato da ${esc(t.annullato_da || '?')}`, `📝 Motivo: ${esc(t.motivo || '—')}`);
  else det.push('⏳ In attesa');
  return albero(`🚗 <b>${esc(t.nick1)}</b> → <b>${esc(t.nick2)}</b> — ${esc(nickDi(ctx, t.dip_id, t.nick))}`, det);
};
const bloccoLog = (ctx, l) => {
  const [em, nome] = LOG_TIPI[l.tipo] || ['▫️', l.tipo];
  const det = [`🕒 ${l.t}`];
  if (l.info) det.push(`🧾 ${esc(l.info)}`);
  det.push(`👤 ${esc(l.da)}`);
  return albero(`${em} <b>${nome}</b> — ${esc(nickDi(ctx, l.dip_id, l.nick))}`, det);
};
const bloccoSegn = (ctx, s) => albero(`🚨 <b>${esc(nickDi(ctx, s.contro, s.contro_nick))}</b> segnalato da ${esc(nickDi(ctx, s.da, s.da_nick))}`, [`🕒 ${s.data}`, `📝 ${esc(s.motivo)}`]);
const bloccoTurno = (ctx, gr) => {
  const t0 = gr[0];
  const T0 = TURNI[t0.tipo];
  const voci = [[`🕘 Orario: ${hhmm(T0.ini)} → ${hhmm(T0.fin)} RP`, []]];
  for (const c of CASSE) {
    const r = gr.find((t) => t.cassa === c);
    if (!r) { voci.push([`💰 Cassa ${c}: <i>libera</i>`, []]); continue; }
    const subs = [];
    if (r.sost && r.sost.stato === 'ok') subs.push(`🤝 Co-firmato da <b>${esc(nickDi(ctx, r.sost.dip_id, r.sost.nick))}</b> · ${r.sost.ora_rp || '—'} RP`);
    const fl = [r.forzato ? 'giorno' : null, r.forzato_ora ? 'orario' : null].filter(Boolean);
    if (fl.length) { const s = fl.join(' e '); subs.push(`⚠️ ${s[0].toUpperCase() + s.slice(1)} forzato`); }
    voci.push([`💰 Cassa ${c}: <b>${esc(nickDi(ctx, r.dip_id, r.nick))}</b> · firmato ${r.ora_rp} RP`, subs]);
  }
  return alberoVoci(`${T0.emoji} <b>Turno ${T0.nome}</b> — ${t0.giorno} ${t0.data_rp}`, voci);
};
const rigaTurnoCompatta = (ctx, tt, dipId) => {
  const T0 = TURNI[tt.tipo];
  const sost = tt.sost && tt.sost.stato === 'ok' ? tt.sost : null;
  let extra = '';
  if (tt.dip_id !== dipId) extra = ` · 🤝 co-firmato (turno di ${esc(nickDi(ctx, tt.dip_id, tt.nick))})`;
  else if (sost) extra = ` · 🤝 con ${esc(nickDi(ctx, sost.dip_id, sost.nick))}`;
  return `${T0.emoji} ${T0.nome} · ${tt.giorno.slice(0, 3)} ${tt.data_rp} · 💰 Cassa ${tt.cassa}${extra}`;
};
const bloccoAssunto = (x) => {
  const det = [`📅 Assunzione: ${esc(x.data_assunzione || '—')} · ${esc(TIPI[x.tipo] || x.tipo || '—')}`, `📄 Contratto: ${esc(x.contratto || '—')}`];
  if (x.registrato_da) det.push(`🖊 Registrato da: ${esc(x.registrato_da)}`);
  if (x.data_approvazione) det.push(`✅ Approvato: ${x.data_approvazione} · ${esc(x.gestore || '—')}`);
  if (x.stato === 'licenziato') det.push(`🔥 Licenziato: ${x.data_licenziamento || '—'} · ${esc(x.licenziato_da || '—')}`, `📝 Motivo: ${esc(x.motivo_licenziamento || 'Non registrato')}`);
  det.push(x.stato === 'attivo' ? '🟢 Attivo' : '🔥 Licenziato');
  return albero(`${ruolo(x).emoji} <b>${esc(x.nick)}</b>`, det);
};
const bloccoLicenziato = (ctx, l) => {
  const e = ctx.dips[l.dip_id] || {};
  return albero(`🔥 <b>${esc(nickDi(ctx, l.dip_id, l.nick))}</b>`, [`🕒 ${l.t}`, `📄 Contratto: ${esc(e.contratto || '—')}`, `🖊 Licenziato da: ${esc(l.da)}`, `📝 Motivo: ${esc(e.motivo_licenziamento || 'Non registrato')}`]);
};

// ---------------------------------------------------------------- schermate
function menu(ctx, iniziale = false) {
  const x = ctx.dip;
  const nome = x ? x.nick : nickTg(ctx.user);
  const info = [];
  if (x) info.push(`${ruolo(x).emoji} Grado: <b>${ruolo(x).nome}</b>`);
  if (ctx.owner) info.push('👑 Accesso completo');
  const testo = T(`Benvenuto <b>${esc(nome)}</b> nel bot di ZeroDrive!\n${info.length ? info.join('\n') + '\n\n' : '\n'}Coi bottoni sotto puoi scegliere l'operazione da eseguire:`);
  const u = siteUrl();
  if (iniziale && u.startsWith('http')) {
    return [testo, { inline_keyboard: [[{ text: '🌐 Apri il gestionale', url: u }], [Btn('🤖 Usa il bot', 'm:home')]] }];
  }
  const r = [];
  if (ctx.me) r.push([Btn('⛽️ Richiesta Rifornimento', 'm:rif')], [Btn('🚗 Richiesta Trasferimento', 'm:tra')], [Btn('🕒 Turni', 'm:turni')]);
  r.push([Btn('📊 Statistiche', 'm:stat')]);
  if (ctx.me) r.push([Btn('🧑‍✈️ Segnalazione Dipendenti', 'm:segn')]);
  if (ctx.lv >= LV.MIN_ASSUNZIONI) r.push([Btn('──────────────', 'noop')]);
  if (ctx.lv >= LV.MIN_ASSUNZIONI) r.push([Btn('⚙️ Gestione Dipendenti', 'm:gest')]);
  if (u.startsWith('http')) r.push([Btn('🏠 Home', 'm:start')]);
  return [testo, Kb(r)];
}
const confRif = (c) => T(`⛽️ Sei sicuro di avere meno di <b>n.4 taniche</b> di <b>${CARB[c].nome}</b> ${CARB[c].emoji}?`);
const kbConf = (c) => Kb([[Btn('✅ Conferma Rifornimento', `conf:${c}`), Btn('❌ Annulla Rifornimento', 'ann')]]);

function listaDip(ctx) {
  const m = Object.values(ctx.dips).filter((x) => x.stato === 'attivo')
    .sort((a, b) => ROLE_ORDER.indexOf(a.ruolo || 'dip') - ROLE_ORDER.indexOf(b.ruolo || 'dip') || a.id - b.id);
  const r = coppie(m.slice(0, 90).map((x) => Btn(`${ruolo(x).emoji} ${x.nick}`, `gd:${x.id}`)));
  r.push([Btn('➕ Registra dipendente', 'g:reg')], [Btn('🔄 Aggiorna lista pubblica', 'g:pub')], home());
  return [T('📋 <b>Lista Dipendenti:</b>' + (m.length ? '' : '\n\nNessun dipendente attivo.')), Kb(r)];
}
function scheda(ctx, x) {
  const r = ruolo(x);
  const tg = x.tg || x.user_id ? linkX(x, x.tg || 'Profilo') : '—';
  let t = T(`${r.emoji} <b>${esc(x.nick)}</b>\n\n🏷 <b>Grado:</b> ${r.nome}\n📲 <b>Telegram:</b> ${tg} (${x.user_id ? '✅ collegato' : '⚠️ non collegato'})\n📄 <b>Numero contratto RP:</b> ${esc(x.contratto)}\n📅 <b>Data assunzione:</b> ${esc(x.data_assunzione)}\n🧾 <b>Assunto tramite:</b> ${esc(TIPI[x.tipo] || x.tipo)}`);
  const rows = [];
  if (ctx.lv >= 99 || ctx.lv > r.lv) {
    const ok = Object.entries(RUOLO).filter(([, v]) => ctx.lv >= 99 || v.lv < ctx.lv);
    rows.push(...coppie(ok.map(([k, v]) => Btn((k === (x.ruolo || 'dip') ? '✅ ' : '') + `${v.emoji} ${v.nome}`, `rl:${x.id}:${k}`))));
    rows.push([Btn('✏️ Nick', `mod:${x.id}:nick`), Btn('✏️ @ / ID', `mod:${x.id}:tg`), Btn('✏️ Contratto', `mod:${x.id}:con`)]);
    rows.push([Btn('🔥 Licenzia', `lic:${x.id}`)]);
  } else t += '\n\n🔒 Grado pari o superiore al tuo: non modificabile.';
  rows.push([Btn('⬅️ Lista Dipendenti', 'g:menu')]);
  return [t, Kb(rows)];
}
const confLic = (e, m) => [T(`🔥 Sei sicuro di voler licenziare <b>${esc(e.nick)}</b> (contratto ${esc(e.contratto)})?\n\n📝 <b>Motivo:</b> ${esc(m)}`),
  Kb([[Btn('🔥 Conferma', `licok:${e.id}`), Btn('❌ Annulla', `gd:${e.id}`)]])];

async function schermaTurni(ctx) {
  const wk = await DB.loadWeek(ctx.cur?.id);
  const rp = rpNow(ctx.cal, ctx.now);
  const orari = Object.values(TURNI).map((v) => `${v.emoji} ${v.nome}: ${hhmm(v.ini)} → ${hhmm(v.fin)}`).join('\n');
  let t = T(`🕒 <b>Turni ZeroDrive</b>\n${rp ? `🎮 Ora RP: <b>${fmtRp(rp)}</b>\n` : '🎮 Ora RP non calibrata\n'}\n📋 <b>Orari</b> (Lun–Sab, domenica chiuso)\n${orari}\n💰 ${CASSE.length} casse, un dipendente per cassa\n\n🤝 <b>Co-firma</b>: se un collega deve andare via, ti unisci al suo turno e conta per entrambi.`);
  const rows = [];
  if (ctx.me) {
    const mie = wk.tur.filter((tt) => persone(tt).some((p) => p[0] === ctx.me.id)).sort(byIdDesc);
    t += `\n\n🧑 <b>I tuoi turni</b> · ${intestSett(ctx.cur)}\n${rigaTurni(statTurni(wk.tur, ctx.me.id))}`;
    if (mie.length) t += '\n\n📌 <b>Ultimi turni</b>\n' + mie.slice(0, 3).map((tt) => '• ' + rigaTurnoCompatta(ctx, tt, ctx.me.id)).join('\n');
    rows.push([Btn('➕ Segna turno', 'tu:n'), Btn('🤝 Co-firma un turno', 'tu:co')]);
    if (mie.length) rows.push([Btn('🗑 Annulla un mio turno', 'tu:mi')]);
  }
  if (ctx.lv >= LV.MIN_TURNI) rows.push([Btn('📋 Riepilogo turni', 'tu:r:0')]);
  rows.push(home());
  return [t, Kb(rows)];
}
function schermaSegna(ctx, st) {
  const rp = rpNow(ctx.cal, ctx.now);
  const forz = st.fg ? new Date(Number(st.fg)) : null; // giorno forzato (UTC "naive")
  const giorno = forz || rp;
  let intest = `🎮 Il bot segna: ${fmtRp(rp)}`;
  if (forz) intest += `\n⚠️ Giorno forzato: <b>${GIORNI[wdRp(forz)]} ${dataRp(forz)}</b>`;
  if (st.fo != null) intest += `\n⚠️ Orario forzato: <b>${hhmm(st.fo)} RP</b>`;
  const forza = [];
  if (!forz) forza.push([Btn('📆 Giorno sbagliato? Forzalo', 'tu:fg')]);
  if (st.fo == null) forza.push([Btn('🕐 Orario sbagliato? Forzalo', 'tu:fo')]);
  let t, rows;
  if (wdRp(giorno) === 6) {
    t = T(`🕒 <b>Segna turno</b>\n${intest}\n\nSecondo il bot oggi è domenica e ZeroDrive è chiuso. Se il giorno è sbagliato puoi forzarlo.`);
    rows = forza;
  } else {
    t = T(`🕒 <b>Segna turno</b>\n${intest}\n\nChe turno stai facendo?`);
    rows = Object.entries(TURNI).map(([k, v]) => [Btn(`${v.emoji} ${v.nome} · ${hhmm(v.ini)}–${hhmm(v.fin)}`, `tu:t:${k}`)]).concat(forza);
  }
  return [t, Kb([...rows, [Btn('⬅️ Indietro', 'm:turni')]])];
}

// ---------------------------------------------------------------- invio / modifica
const answer = (q, text, alert = false) => api('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text, show_alert: alert } : {}) });
async function scr(q, testo, kb) {
  await editMsg(q.message.chat.id, q.message.message_id, testo, kb || { inline_keyboard: [] });
  await answer(q);
}
const reply = (chat, testo, kb) => sendTo(chat, testo, kb ? { reply_markup: kb } : {});

const PERM_GRUPPO = {
  presa: [LV.MIN_RIFORNIMENTI, 'Solo Manager o grado superiore possono prendere in carico i rifornimenti.', 'rif.take'],
  fatto: [LV.MIN_RIFORNIMENTI, 'Solo Manager o grado superiore possono gestire i rifornimenti.', 'rif.done'],
  tpresa: [LV.MIN_TRASFERIMENTI, 'Solo Dealer o grado superiore possono gestire i trasferimenti.', 'tra.take'],
  tfatto: [LV.MIN_TRASFERIMENTI, 'Solo Dealer o grado superiore possono gestire i trasferimenti.', 'tra.done'],
  cpresa: [LV.MIN_COLLOQUI, 'Solo Responsabili o grado superiore possono gestire i colloqui.', 'col.take'],
  capprova: [LV.MIN_COLLOQUI, 'Solo Responsabili o grado superiore possono gestire i colloqui.', 'col.approva'],
  clok: [LV.MIN_COLLEGAMENTI, 'Solo Manager o grado superiore possono approvare i collegamenti.', 'link.approva'],
};
const ANNULLABILI = {
  r: [LV.MIN_RIFORNIMENTI, 'Rifornimento', 'rif.cancel'], t: [LV.MIN_TRASFERIMENTI, 'Trasferimento', 'tra.cancel'],
  c: [LV.MIN_COLLOQUI, 'Colloquio', 'col.rinvia'], l: [LV.MIN_COLLEGAMENTI, 'Collegamento', 'link.rifiuta'],
};

// ---------------------------------------------------------------- callback
async function callback(q) {
  const user = q.from;
  const p = (q.data || '').split(':');
  const a = p[0];
  const uid = user.id;
  const ctx = await buildCtx({ id: uid, name: [user.first_name, user.last_name].filter(Boolean).join(' '), username: user.username || '' });
  const out = { ctx };
  try { await callbackInner(q, p, a, ctx); } catch (e) {
    if (e instanceof Err) await answer(q, e.message, true); else { console.error('bot cb', q.data, e); await answer(q, 'Errore, riprova.', true); }
  }
  return out;
}

async function callbackInner(q, p, a, ctx) {
  const uid = q.from.id;
  const chat = q.message?.chat?.id;
  const me = ctx.me;
  if (a === 'noop') return answer(q);
  if (a === 'lgok' || a === 'lgno') {
    const k = 'zd:lg:' + p[1];
    const v = await kv('GET', k);
    if (!v) return scr(q, '⌛ Richiesta di accesso scaduta. Torna sul sito e riprova.');
    if (a === 'lgno') { await kv('DEL', k); return scr(q, '❌ Accesso annullato.'); }
    const u = q.from;
    await kv('SET', k, JSON.stringify({ ok: 1, id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(' '), username: u.username || '' }), 'EX', 120);
    return scr(q, '✅ Accesso confermato. Torna al sito: stai per entrare.');
  }

  // bottoni nel gruppo Gestione
  if (PERM_GRUPPO[a]) {
    const [min, err, act] = PERM_GRUPPO[a];
    if (ctx.lv < min) return answer(q, err, true);
    await ACTIONS[act](ctx, { id: p[1] });
    return answer(q);
  }
  // annulla / rifiuta con motivazione: si risponde al messaggio
  if (a === 'mot') {
    const [tipo, rid] = [p[1], p[2]];
    const an = ANNULLABILI[tipo];
    if (!an) return answer(q);
    if (ctx.lv < an[0]) return answer(q, 'Non hai il grado necessario per annullare questa richiesta.', true);
    const etich = me ? me.nick : nickTg(ctx.user);
    const prompt = await api('sendMessage', {
      chat_id: chat, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_to_message_id: q.message.message_id,
      text: `✍️ ${mention(uid, etich)}, <b>rispondi a questo messaggio</b> con la ` + (tipo === 'c' ? 'motivazione del rinvio del colloquio.' : `motivazione dell'annullamento (${an[1].toLowerCase()}).`),
      reply_markup: Kb([[Btn('🚫 Lascia perdere', 'motx')]]),
    });
    const pid = prompt?.result?.message_id || 0;
    await DB.cmd('SET', motKey(chat, uid), JSON.stringify({ tipo, id: rid, req_msg: q.message.message_id, prompt_msg: pid }), 'EX', '3600');
    return answer(q);
  }
  if (a === 'motx') {
    const v = await DB.cmd('GET', motKey(chat, uid));
    const pend = v ? JSON.parse(v) : null;
    if (!pend || pend.prompt_msg !== q.message.message_id) return answer(q, 'Solo chi ha premuto Annulla può chiudere questa richiesta.', true);
    await DB.cmd('DEL', motKey(chat, uid));
    await deleteMsg(chat, q.message.message_id);
    return answer(q, 'Annullamento interrotto.');
  }

  // collegamento account
  if (a === 'cl' || a === 'cs') {
    if (ctx.dip) return answer(q, 'Il tuo account è già collegato.', true);
    if (a === 'cl') {
      const liberi = Object.values(ctx.dips).filter((e) => e.stato === 'attivo' && !e.user_id).sort((x, y) => x.id - y.id);
      if (!liberi.length) return answer(q, 'Non ci sono dipendenti da collegare.', true);
      return scr(q, T('🔗 <b>Chi sei?</b>\nScegli il tuo nick dalla lista:'), Kb(coppie(liberi.slice(0, 90).map((e) => Btn(e.nick, `cs:${e.id}`)))));
    }
    await ACTIONS['link.request'](ctx, { dip_id: p[1] });
    return scr(q, T('✅ Richiesta inviata alla Gestione.\nRiceverai un avviso appena verrà approvata.'));
  }

  if (!me && ctx.lv === 0) return answer(q, 'Non sei un dipendente ZeroDrive.', true);
  const nome = me ? me.nick : nickTg(ctx.user);
  const st = await stGet(uid);

  // ---- menu
  if (a === 'm') {
    const sez = p[1];
    await stClear(uid);
    if (sez === 'home') { const [t, k] = menu(ctx); return scr(q, t, k); }
    if (sez === 'start') { const [t, k] = menu(ctx, true); return scr(q, t, k); }
    const needMe = (m) => { if (!me) { answer(q, m, true); return true; } return false; };
    if (sez === 'tra') {
      if (needMe('Solo i dipendenti registrati possono richiedere trasferimenti.')) return;
      await stSet(uid, { s: 'tr_nick1', tr: {} });
      return scr(q, T('🚗 <b>Richiesta trasferimento veicolo</b>\n\n1/4 — Scrivi il <b>nick</b> del cliente che <b>trasferisce</b> il veicolo:'), Kb([[Btn('❌ Annulla', 'm:home')]]));
    }
    if (sez === 'rif') {
      if (needMe('Solo i dipendenti registrati possono richiedere rifornimenti.')) return;
      return scr(q, T(`⛽️ <b>${esc(nome)}</b>, clicca sopra al tipo di rifornimento che ti occorre:`), Kb([[Btn('Benzina 🟢', 'tipo:benzina'), Btn('Diesel 🟡', 'tipo:diesel')], home()]));
    }
    if (sez === 'stat') {
      const wk = await DB.loadWeek(ctx.cur?.id);
      let t = T(`📊 <b>Statistiche</b>\n${intestSett(ctx.cur)}`);
      const rows = [];
      if (me) t += '\n\n' + bloccoStat(ctx, me, wk);
      if (ctx.lv >= LV.MIN_STAT_ALTRI) { t += '\n\n' + bloccoGenerale(ctx, wk); rows.push([Btn('👥 Statistiche dipendenti', 'st:lista')]); }
      rows.push(home());
      return scr(q, t, Kb(rows));
    }
    if (sez === 'segn') {
      if (needMe('Solo i dipendenti registrati possono segnalare.')) return;
      const altri = Object.values(ctx.dips).filter((e) => e.stato === 'attivo' && e.id !== me.id).sort((x, y) => x.id - y.id);
      if (!altri.length) return answer(q, 'Non ci sono altri dipendenti da segnalare.', true);
      return scr(q, T('🧑‍✈️ <b>Chi vuoi segnalare?</b>'), Kb([...coppie(altri.slice(0, 90).map((e) => Btn(e.nick, `sg:${e.id}`))), home()]));
    }
    if (sez === 'turni') { const [t, k] = await schermaTurni(ctx); return scr(q, t, k); }
    if (sez === 'gest') {
      if (ctx.lv < LV.MIN_ASSUNZIONI) return answer(q, 'Solo Vice Direttori o grado superiore.', true);
      const [t, k] = listaDip(ctx); return scr(q, t, k);
    }
    return answer(q);
  }

  // ---- turni
  if (a === 'tu') return turniCb(q, p, ctx, st);

  // ---- statistiche degli altri
  if (a === 'st') {
    if (ctx.lv < LV.MIN_STAT_ALTRI) return answer(q, 'Solo Manager o grado superiore.', true);
    if (p[1] === 'lista') {
      const m = Object.values(ctx.dips).filter((e) => e.stato === 'attivo').sort((x, y) => x.id - y.id);
      return scr(q, T('👥 <b>Statistiche dipendenti</b>\nScegli un dipendente:'), Kb([...coppie(m.slice(0, 90).map((e) => Btn(`${ruolo(e).emoji} ${e.nick}`, `st:${e.id}`))), [Btn('⬅️ Indietro', 'm:stat')]]));
    }
    const e = ctx.dips[p[1]];
    if (!e) return answer(q, 'Dipendente non trovato.', true);
    const wk = await DB.loadWeek(ctx.cur?.id);
    return scr(q, T(`📊 <b>Statistiche</b>\n${intestSett(ctx.cur)}\n\n${bloccoStat(ctx, e, wk)}`), Kb([[Btn('⬅️ Indietro', 'st:lista')]]));
  }

  // ---- rifornimento
  if (a === 'tipo') { if (!me) return answer(q, 'Non sei un dipendente registrato.', true); return scr(q, confRif(p[1]), kbConf(p[1])); }
  if (a === 'ann') return scr(q, T('❌ Richiesta di rifornimento annullata.'), Kb([home()]));
  if (a === 'conf') {
    if (!me) return answer(q, 'Non sei un dipendente registrato.', true);
    const r = (await ACTIONS['rif.new'](ctx, { carburante: p[1] })).item;
    const c = CARB[p[1]];
    return scr(q, T(`⛽️ <b>${esc(me.nick)}</b>, la tua richiesta di rifornimento di <b>${c.nome}</b> ${c.emoji} è stata inoltrata alla Gestione, puoi visualizzare il suo stato qui sotto ⬇️`), Kb([[Btn('🔎 Visualizza lo Stato', `stato:${r.id}`)], home()]));
  }
  if (a === 'stato') {
    const r = await DB.getItem('rif', p[1]);
    if (!r) return answer(q, 'Richiesta non trovata.', true);
    const s = { attesa: '⏳ In attesa di essere presa in carico.', preso: `🟡 Presa in carico da ${r.gestore}.`, completato: `✅ Completata da ${r.gestore}.`, annullato: `❌ Annullata da ${r.annullato_da || 'la Gestione'}.\nMotivo: ${(r.motivo || '—').slice(0, 100)}` }[r.stato];
    return answer(q, `Rifornimento ${CARB[r.carburante].nome}\n${s}`, true);
  }

  // ---- trasferimento
  if (a === 'trok') {
    if (!me || !st.tr || st.s !== 'tr_conf') return answer(q, 'Sessione scaduta, riparti dal menu.', true);
    await ACTIONS['tra.new'](ctx, st.tr);
    await stClear(uid);
    return scr(q, T(`🚗 <b>${esc(me.nick)}</b>, la tua richiesta di trasferimento è stata inoltrata alla Gestione. Riceverai un avviso quando verrà presa in carico, completata o annullata.`), Kb([home()]));
  }

  // ---- segnalazione
  if (a === 'sg') {
    if (!me) return answer(q, 'Non sei un dipendente registrato.', true);
    const b = ctx.dips[p[1]];
    if (!b) return answer(q, 'Dipendente non trovato.', true);
    await stSet(uid, { s: 'segn_motivo', segn: p[1] });
    return scr(q, T(`🧑‍✈️ Scrivi in chat il motivo della segnalazione di <b>${esc(b.nick)}</b>:`), Kb([[Btn('❌ Annulla', 'm:home')]]));
  }

  // ---- storico / archivio (Vice+)
  if (a === 'sto' || a === 'ar') return answer(q, '🗂 Archivio e storico sono disponibili solo sul gestionale.', true);

  // ---- gestione dipendenti (Vice+)
  if (['g', 'gd', 'rl', 'mod', 'lic', 'licskip', 'licok', 'ta'].includes(a)) return gestioneCb(q, p, a, ctx, st);
  return answer(q);
}

// ---------------------------------------------------------------- turni (callback)
async function turniCb(q, p, ctx, st) {
  const uid = q.from.id;
  const sez = p[1];
  const me = ctx.me;
  const rp = rpNow(ctx.cal, ctx.now);
  if (sez === 'r' || sez === 'l') {
    if (ctx.lv < LV.MIN_TURNI) return answer(q, 'Solo Responsabili o grado superiore.', true);
    const pg = Number(p[2]) || 0;
    const wk = await DB.loadWeek(ctx.cur?.id);
    const gr = turniGruppi(wk.tur);
    if (sez === 'r') {
      let t = T(`📋 <b>Turni — Riepilogo</b>\n${intestSett(ctx.cur)}\n\n`);
      t += gr.length ? '🕘 <b>Ultimo turno effettuato</b>\n' + bloccoTurno(ctx, gr[0]) + '\n\n' : 'Nessun turno registrato in questa settimana.\n\n';
      const dati = Object.values(ctx.dips).filter((x) => x.stato === 'attivo').map((x) => [x, statTurni(wk.tur, x.id)]).sort((a, b) => b[1].tot - a[1].tot || a[0].id - b[0].id);
      const pp = page(dati, pg, 10);
      t += '👥 <b>Turni per dipendente</b>\n<i>🕒 totale  ·  🌅 mattutini  ·  🌇 pomeridiani  ·  💰1 / 💰2 casse</i>\n' +
        (pp.items.map(([x, c]) => `${ruolo(x).emoji} <b>${esc(x.nick)}</b> — 🕒 <b>${c.tot}</b>  ·  🌅 ${c.mat}  ·  🌇 ${c.pom}  ·  💰1: ${c.c1}  ·  💰2: ${c.c2}`).join('\n') || 'Nessun dipendente.');
      return scr(q, t, Kb([...nav('tu:r', pp.pg, pp.tot), [Btn('📜 Ultimi turni', 'tu:l:0')], [Btn('⬅️ Turni', 'm:turni')]]));
    }
    const pp = page(gr, pg, 5);
    const t = T(`📜 <b>Ultimi turni</b>\n${intestSett(ctx.cur)}\n\n` + (pp.items.length ? pp.items.map((g) => bloccoTurno(ctx, g)).join('\n\n') : 'Nessun turno registrato.'));
    return scr(q, t, Kb([...nav('tu:l', pp.pg, pp.tot), [Btn('⬅️ Riepilogo', 'tu:r:0')]]));
  }
  if (!me) return answer(q, 'Solo i dipendenti registrati possono usare i turni.', true);
  const wk = await DB.loadWeek(ctx.cur?.id);
  const needRp = () => { if (!rp) { answer(q, 'L\'ora RP non è calibrata: avvisa un Vice Direttore.', true); return true; } return false; };

  if (sez === 'n' || sez === 'fg' || sez === 'sg' || sez === 'fo') {
    if (needRp()) return;
    const s2 = { ...st };
    if (sez === 'n' && !p[2]) { delete s2.fg; delete s2.fo; delete s2.s; }
    if (sez === 'sg') { s2.fg = Number(p[2]); }
    if (sez === 'fg') {
      const rows = [];
      for (const off of [-3, -2, -1, 1, 2, 3]) {
        const d = new Date(rp.getTime() + off * 86400000);
        if (wdRp(d) === 6) continue;
        rows.push(Btn(`${GIORNI[wdRp(d)].slice(0, 3)} ${dataRp(d)}${off === -1 ? ' (ieri)' : off === 1 ? ' (domani)' : ''}`, `tu:sg:${new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), rp.getUTCHours(), rp.getUTCMinutes())).getTime()}`));
      }
      return scr(q, T(`📆 <b>Forza il giorno</b>\n🎮 Il bot segna: ${fmtRp(rp)}\n\nScegli il giorno corretto. ⚠️ La Gestione verrà avvisata.`), Kb([...coppie(rows), [Btn('⬅️ Indietro', 'tu:n:k')]]));
    }
    if (sez === 'fo') {
      await stSet(uid, { ...s2, s: 'tu_ora' });
      return scr(q, T(`🕐 <b>Forza l'orario</b>\n🎮 Il bot segna: <b>${hhmm(minutiRp(rp))} RP</b>\n\n✍️ Scrivi in chat l'<b>orario RP corretto</b> (es. <code>09:40</code>).\n⚠️ La Gestione verrà avvisata.`), Kb([[Btn('❌ Annulla', 'tu:n:k')]]));
    }
    delete s2.s;
    await stSet(uid, s2);
    const [t, k] = schermaSegna(ctx, s2);
    return scr(q, t, k);
  }

  const forzDay = () => (st.fg ? new Date(Number(st.fg)) : null);
  if (sez === 't' || sez === 'c') {
    if (needRp()) return;
    const k = p[2];
    if (!TURNI[k]) return answer(q);
    const forz = forzDay();
    const giorno = forz || rp;
    const dataR = dataRp(giorno);
    const min = st.fo != null ? st.fo : minutiRp(rp);
    const T0 = TURNI[k];
    const occupate = Object.fromEntries(wk.tur.filter((x) => x.data_rp === dataR && x.tipo === k).map((x) => [x.cassa, x]));
    if (sez === 't') {
      if (wdRp(giorno) === 6) return answer(q, 'Di domenica ZeroDrive è chiuso.', true);
      if (min < T0.ini - 30 || min >= T0.fin) return answer(q, `Il turno ${T0.nome.toLowerCase()} è ${hhmm(T0.ini)}–${hhmm(T0.fin)} RP: ora sono le ${hhmm(min)} RP. Se l'orario è sbagliato puoi forzarlo.`, true);
      if (Object.keys(occupate).length >= CASSE.length) return answer(q, 'Entrambe le casse sono già occupate.', true);
      const rows = CASSE.map((c) => (occupate[c] ? Btn(`🔒 Cassa ${c} · ${occupate[c].nick}`, 'noop') : Btn(`💰 Cassa ${c}`, `tu:c:${k}:${c}`)));
      let nota = '';
      if (forz) nota += `\n⚠️ Giorno forzato: <b>${GIORNI[wdRp(forz)]} ${dataR}</b>`;
      if (st.fo != null) nota += `\n⚠️ Orario forzato: <b>${hhmm(st.fo)} RP</b>`;
      return scr(q, T(`${T0.emoji} <b>Turno ${T0.nome}</b>\n🎮 ${fmtRp(rp)}${nota}\n\nA quale cassa sei?`), Kb([rows, [Btn('⬅️ Indietro', 'tu:n:k')]]));
    }
    const params = { tipo: k, cassa: Number(p[3]) };
    if (forz) params.giorno_off = dayNum(forz) - dayNum(rp);
    if (st.fo != null) params.ora_min = st.fo;
    const tt = (await ACTIONS['tur.new'](ctx, params)).item;
    await stSet(uid, {});
    let t = T(`✅ <b>Turno registrato</b>\n\n${T0.emoji} <b>${T0.nome}</b> · ${hhmm(T0.ini)} → ${hhmm(T0.fin)} RP\n📅 ${tt.giorno} ${tt.data_rp}\n💰 Cassa <b>${tt.cassa}</b>\n🖊 Firmato alle <b>${tt.ora_rp} RP</b>`);
    if (tt.forzato || tt.forzato_ora) t += `\n\n⚠️ ${[tt.forzato ? 'Giorno' : null, tt.forzato_ora ? 'orario' : null].filter(Boolean).join(' e ')} forzato: la Gestione è stata avvisata.`;
    return scr(q, t, Kb([[Btn('🗑 Annulla questo turno', `tu:x:${tt.id}`)], home()]));
  }

  if (sez === 'co') {
    const aperti = wk.tur.sort(byIdDesc).filter((t_) => {
      if (t_.dip_id === me.id || t_.sost) return false;
      if (wk.tur.some((x) => x.data_rp === t_.data_rp && x.tipo === t_.tipo && persone(x).some((pp) => pp[0] === me.id))) return false;
      if (rp) { const [g, m, y] = t_.data_rp.split('/').map(Number); const dd = dayNum(rp) - Math.floor(Date.UTC(y, m - 1, g) / 86400000); return dd >= 0 && dd <= 1; }
      return true;
    });
    if (!aperti.length) return answer(q, 'Non ci sono turni a cui co-firmarti (solo oggi o ieri, ora RP).', true);
    return scr(q, T('🤝 <b>Co-firma un turno</b>\n\nScegli il turno del collega a cui ti unisci: conterà per entrambi e il collega riceverà un avviso.'),
      Kb([...aperti.slice(0, 8).map((t_) => [Btn(`${TURNI[t_.tipo].emoji} ${t_.nick} · ${t_.giorno.slice(0, 3)} ${t_.data_rp.slice(0, 5)} · 💰${t_.cassa}`, `tu:cf:${t_.id}`)]), [Btn('⬅️ Indietro', 'm:turni')]]));
  }
  if (sez === 'mi') {
    const mie = wk.tur.filter((t_) => persone(t_).some((pp) => pp[0] === me.id)).sort(byIdDesc).slice(0, 8);
    if (!mie.length) return answer(q, 'Non hai turni da annullare in questa settimana.', true);
    return scr(q, T('🗑 <b>Annulla un turno</b>\nScegli il turno da annullare (solo settimana in corso):'),
      Kb([...mie.map((t_) => [Btn(`🗑 ${TURNI[t_.tipo].emoji} ${t_.giorno.slice(0, 3)} ${t_.data_rp.slice(0, 5)} · 💰${t_.cassa}${t_.dip_id !== me.id ? ' · 🤝 co-firma' : ''}`, `tu:x:${t_.id}`)]), [Btn('⬅️ Indietro', 'm:turni')]]));
  }
  const tt = await DB.getItem('tur', p[2]);
  if (!tt) return answer(q, 'Turno non trovato.', true);
  const T0 = TURNI[tt.tipo];
  if (sez === 'cf') {
    const r = (await ACTIONS['tur.cofirma'](ctx, { id: tt.id })).item;
    if (r.user_id > 0) await sendTo(r.user_id, `🤝 <b>${esc(me.nick)}</b> si è co-firmato nel tuo turno:\n\n${T0.emoji} <b>${T0.nome}</b> · ${r.giorno} ${r.data_rp} · 💰 Cassa ${r.cassa}\n\nIl turno conta per entrambi. Se non è corretto puoi rimuovere la co-firma.`, { reply_markup: Kb([[Btn('❌ Rimuovi co-firma', `tu:cx:${r.id}`)]]) });
    return scr(q, T(`✅ <b>Co-firma registrata</b>\n\n${T0.emoji} <b>${T0.nome}</b> · ${r.giorno} ${r.data_rp}\n💰 Cassa ${r.cassa} · con <b>${esc(r.nick)}</b>\n\nIl turno conta per entrambi.`), Kb([[Btn('🗑 Annulla la mia co-firma', `tu:cx:${r.id}`)], home()]));
  }
  if (sez === 'cx') {
    const altro = me.id === tt.dip_id ? tt.sost?.user_id : tt.user_id;
    await ACTIONS['tur.rimuovi'](ctx, { id: tt.id });
    if (altro > 0) await sendTo(altro, `🤝 La co-firma sul turno ${T0.emoji} ${T0.nome} del ${tt.data_rp} (cassa ${tt.cassa}) è stata rimossa da <b>${esc(me.nick)}</b>.`);
    return scr(q, T('✅ Co-firma rimossa.'), Kb([home()]));
  }
  if (sez === 'x' || sez === 'xo') {
    const tit = tt.dip_id === me.id;
    const sost = tt.sost && tt.sost.stato === 'ok' ? tt.sost : null;
    if (!tit && !(sost && sost.dip_id === me.id)) return answer(q, 'Non sei segnato in questo turno.', true);
    if (sez === 'x') {
      const avv = tit && sost ? `🤝 <b>${esc(sost.nick)}</b> resterà nel turno come titolare della cassa.` : tit ? 'Il turno verrà rimosso e non conterà più nelle statistiche.' : `Verrà rimossa solo la tua co-firma: il turno di <b>${esc(tt.nick)}</b> resta.`;
      return scr(q, T(`🗑 <b>Annullare questo turno?</b>\n\n${rigaTurnoCompatta(ctx, tt, me.id)}\n\n${avv}`), Kb([[Btn('🗑 Sì, annulla', `tu:xo:${tt.id}`), Btn('⬅️ No', 'm:turni')]]));
    }
    const altro = tit && sost ? sost.user_id : !tit ? tt.user_id : null;
    await ACTIONS['tur.annulla'](ctx, { id: tt.id });
    if (altro > 0) await sendTo(altro, `🗑 <b>${esc(me.nick)}</b> ha annullato la sua presenza nel turno ${T0.emoji} ${T0.nome} del ${tt.data_rp} (cassa ${tt.cassa}).`);
    return scr(q, T('✅ <b>Turno annullato.</b>'), Kb([home()]));
  }
  return answer(q);
}

// ---------------------------------------------------------------- storico / archivio
async function listaPag(q, titolo, blocchi, pre, pg, back) {
  const pp = page(blocchi, pg, 6);
  const t = T(`${titolo}\n📊 Totale: <b>${blocchi.length}</b>\n\n` + (pp.items.length ? pp.items.join('\n\n') : 'Nessun elemento.'));
  return scr(q, t, Kb([...nav(pre, pp.pg, pp.tot), back]));
}
async function storicoCb(q, p, ctx) {
  if (ctx.lv < LV.MIN_ARCHIVIO) return answer(q, 'Solo Vice Direttori o grado superiore.', true);
  const dips = Object.values(ctx.dips);
  const logs = (await DB.weeksItems('log', Object.keys(ctx.weeks))).sort((a, b) => b.id - a.id);
  const ass = dips.filter((x) => ['attivo', 'licenziato'].includes(x.stato)).sort(byIdDesc);
  const lic = logs.filter((l) => l.tipo === 'lic');
  const gen = logs.filter((l) => LOG_TIPI[l.tipo] && l.tipo !== 'turno_ann');
  const pg = Number(p[2]) || 0;
  const back = [Btn('⬅️ Storico', 'sto:h')];
  if (p[1] === 'a') return listaPag(q, '✅ <b>Dipendenti assunti</b>', ass.map(bloccoAssunto), 'sto:a', pg, back);
  if (p[1] === 'l') return listaPag(q, '🔥 <b>Dipendenti licenziati</b>', lic.map((l) => bloccoLicenziato(ctx, l)), 'sto:l', pg, back);
  if (p[1] === 'g') return listaPag(q, '📝 <b>Log completo</b>', gen.map((l) => bloccoLog(ctx, l)), 'sto:g', pg, back);
  return scr(q, T('📜 <b>Storico dipendenti</b>\nAssunzioni, licenziamenti e log di sempre, indipendenti dalle settimane.'),
    Kb([[Btn(`✅ Assunti (${ass.length})`, 'sto:a:0'), Btn(`🔥 Licenziati (${lic.length})`, 'sto:l:0')], [Btn(`📝 Log completo (${gen.length})`, 'sto:g:0')], [Btn('⬅️ Archivio', 'ar:h:0')]]));
}

async function archivioCb(q, p, ctx) {
  if (ctx.lv < LV.MIN_ARCHIVIO) return answer(q, 'Solo Vice Direttori o grado superiore.', true);
  const sez = p[1];
  const nome = ctx.me ? ctx.me.nick : nickTg(ctx.user);
  const etichSett = (st) => (st.stato === 'attiva' ? `🟢 Settimana ${st.numero} · in corso` : `📁 Settimana ${st.numero} · ${(st.inizio || '').slice(0, 10)} → ${(st.fine || '').slice(0, 10)}`);
  if (sez === 'h') {
    const tutte = Object.values(ctx.weeks).sort((a, b) => b.numero - a.numero);
    const pp = page(tutte, Number(p[2]) || 0, 8);
    const rows = [[Btn('📜 Storico dipendenti', 'sto:h')]];
    if (ctx.lv >= LV.MIN_SETTIMANA) rows.push([ctx.cur ? Btn(`⏹ Termina Settimana ${ctx.cur.numero}`, 'ar:fine') : Btn('▶️ Inizia settimana', 'ar:inizia')]);
    rows.push(...pp.items.map((s) => [Btn(etichSett(s), `ar:w:${s.id}`)]), ...nav('ar:h', pp.pg, pp.tot), home());
    return scr(q, T('🗂 <b>Archivio</b>\n' + (tutte.length ? 'Seleziona una settimana:' : 'Nessuna settimana presente.')), Kb(rows));
  }
  if (['inizia', 'fine', 'fineok'].includes(sez)) {
    if (ctx.lv < LV.MIN_SETTIMANA) return answer(q, 'Solo Vice Direttori o grado superiore.', true);
    if (sez === 'inizia') {
      if (ctx.cur) return answer(q, 'C\'è già una settimana in corso.', true);
      const { nuova } = await ACTIONS['sett.apri'](ctx, {});
      await sendTo(GESTIONE_CHAT_ID, T(`▶️ <b>SETTIMANA ${nuova.numero} INIZIATA</b> | #Archivio\n\n🖊 <b>Avviata da:</b> ${chi(ctx.user.id, nome)}\n🕒 <b>Data:</b> ${esc(nuova.inizio)}`));
      return archivioCb(q, ['ar', 'h', '0'], await refresh(ctx));
    }
    if (!ctx.cur) return answer(q, 'Nessuna settimana in corso.', true);
    if (sez === 'fine') return scr(q, T(`⏹ Vuoi terminare la <b>Settimana ${ctx.cur.numero}</b>?\n\nLe statistiche verranno azzerate e inizierà la <b>Settimana ${ctx.cur.numero + 1}</b>. Tutti i dati restano nell'archivio.`), Kb([[Btn('⏹ Conferma', 'ar:fineok'), Btn('❌ Annulla', 'ar:h:0')]]));
    const att = ctx.cur;
    const r = await ACTIONS['sett.chiudi'](ctx, {});
    return scr(q, T(`✅ <b>Settimana ${att.numero}</b> conclusa e salvata nell'archivio.\n▶️ <b>Settimana ${r.nuova.numero}</b> iniziata: statistiche azzerate.`), Kb([[Btn('🗂 Archivio', 'ar:h:0')], home()]));
  }
  const sid = p[2];
  const w = ctx.weeks[sid];
  if (!w) return answer(q, 'Settimana non trovata.', true);
  const wk = await DB.loadWeek(sid);
  const pg = Number(p[3]) || 0;
  const num = w.numero;
  const lista = (titolo, blocchi, size) => {
    const pp = page(blocchi, pg, size);
    return scr(q, T(`${titolo} · <b>Settimana ${num}</b>\n📊 Totale: <b>${blocchi.length}</b>\n\n` + (pp.items.length ? pp.items.join('\n\n') : 'Nessun elemento in questa settimana.')), Kb([...nav(`ar:${sez}:${sid}`, pp.pg, pp.tot), [Btn('⬅️ Settimana', `ar:w:${sid}`)]]));
  };
  if (sez === 'w') {
    const gr = turniGruppi(wk.tur);
    let t = T(`🗂 <b>Settimana ${w.numero}</b> — ${w.stato === 'attiva' ? '🟢 In corso' : '📁 Conclusa'}\n🕒 Inizio: ${esc(w.inizio)}\n🏁 Fine: ${esc(w.fine || 'in corso')}`);
    if (w.chiusa_da) t += `\n🖊 Chiusa da: ${esc(w.chiusa_da)}`;
    t += '\n\n' + bloccoGenerale(ctx, wk);
    const lg = wk.log.filter((l) => LOG_TIPI[l.tipo]).length;
    return scr(q, t, Kb([
      [Btn('👥 Dipendenti', `ar:d:${sid}:0`), Btn(`⛽️ Rifornimenti (${wk.rif.length})`, `ar:r:${sid}:0`)],
      [Btn(`🚗 Trasferimenti (${wk.tra.length})`, `ar:t:${sid}:0`), Btn(`🚨 Segnalazioni (${wk.seg.length})`, `ar:s:${sid}:0`)],
      [Btn(`📝 Assunzioni e log (${lg})`, `ar:c:${sid}:0`), Btn(`🕒 Turni (${gr.length})`, `ar:u:${sid}:0`)],
      [Btn('⬅️ Archivio', 'ar:h:0')]]));
  }
  if (sez === 'd') {
    const dati = [];
    for (const x of Object.values(ctx.dips)) {
      if (!['attivo', 'licenziato'].includes(x.stato)) continue;
      const nr = wk.rif.filter((r) => r.dip_id === x.id).length, ng = wk.rif.filter((r) => r.gestore_id === x.id).length, nt = statTurni(wk.tur, x.id).tot;
      if (x.stato === 'licenziato' && nr + ng + nt === 0) continue;
      dati.push([x, nr, ng, nt]);
    }
    dati.sort((a, b) => b[1] + b[2] + b[3] - (a[1] + a[2] + a[3]) || a[0].id - b[0].id);
    const pp = page(dati, pg, 20);
    return scr(q, T(`👥 <b>Dipendenti</b> · Settimana ${num}\n⛽ = rifornimenti richiesti  ·  🛠 = rifornimenti gestiti  ·  🕒 = turni\nScegli un dipendente per vedere i dettagli:`),
      Kb([...coppie(pp.items.map(([x, a, g, u]) => Btn(`${ruolo(x).emoji} ${x.nick} · ⛽${a} 🛠${g} 🕒${u}`, `ar:e:${sid}:${x.id}`))), ...nav(`ar:d:${sid}`, pp.pg, pp.tot), [Btn('⬅️ Settimana', `ar:w:${sid}`)]]));
  }
  if (sez === 'e') {
    const x = ctx.dips[p[3]];
    if (!x) return answer(q, 'Dipendente non trovato.', true);
    const ic = { attesa: '⏳', preso: '🔧', completato: '✅', annullato: '❌' };
    const riga = (r, mostra) => `${CARB[r.carburante].emoji} ${CARB[r.carburante].nome} · ${r.data}${mostra ? ' · ' + esc(nickDi(ctx, r.dip_id, r.nick)) : r.gestore ? ' · da ' + esc(r.gestore) : ''} · ${ic[r.stato]}`;
    const mie = wk.rif.filter((r) => r.dip_id === x.id).sort(byIdDesc), gest = wk.rif.filter((r) => r.gestore_id === x.id).sort(byIdDesc);
    let t = T(`📊 <b>Dipendente</b>\n${intestSett(w)}\n\n${bloccoStat(ctx, x, wk)}`);
    if (x.stato === 'licenziato') t += '\n🔥 Dipendente licenziato';
    if (mie.length) t += '\n\n⛽️ <b>Richieste</b>\n' + mie.slice(0, 8).map((r) => riga(r, false)).join('\n') + (mie.length > 8 ? `\n… e altre ${mie.length - 8}` : '');
    if (gest.length) t += '\n\n🛠 <b>Gestiti</b>\n' + gest.slice(0, 8).map((r) => riga(r, true)).join('\n') + (gest.length > 8 ? `\n… e altri ${gest.length - 8}` : '');
    const mt = wk.tur.filter((tt) => persone(tt).some((pp) => pp[0] === x.id)).sort(byIdDesc);
    if (mt.length) t += '\n\n🕒 <b>Turni</b>\n' + mt.slice(0, 8).map((tt) => rigaTurnoCompatta(ctx, tt, x.id)).join('\n') + (mt.length > 8 ? `\n… e altri ${mt.length - 8}` : '');
    return scr(q, t, Kb([[Btn('⬅️ Dipendenti', `ar:d:${sid}:0`)], [Btn('🗂 Settimana', `ar:w:${sid}`)]]));
  }
  if (sez === 'r') return lista('⛽️ <b>Rifornimenti</b>', wk.rif.sort(byIdDesc).map((r) => bloccoRif(ctx, r)), 8);
  if (sez === 't') return lista('🚗 <b>Trasferimenti</b>', wk.tra.sort(byIdDesc).map((t_) => bloccoTra(ctx, t_)), 6);
  if (sez === 'c') return lista('📝 <b>Assunzioni e log</b>', wk.log.filter((l) => LOG_TIPI[l.tipo]).sort((a, b) => a.id - b.id).reverse().map((l) => bloccoLog(ctx, l)), 8);
  if (sez === 's') return lista('🚨 <b>Segnalazioni</b>', wk.seg.sort(byIdDesc).map((s) => bloccoSegn(ctx, s)), 6);
  if (sez === 'u') {
    const gr = turniGruppi(wk.tur);
    const pp = page(gr, pg, 4);
    let t = T(`🕒 <b>Turni</b> · <b>Settimana ${num}</b>\n📊 Turni svolti: <b>${gr.length}</b>\n`);
    if (pp.pg === 0) {
      const righe = Object.values(ctx.dips).filter((x) => ['attivo', 'licenziato'].includes(x.stato)).map((x) => [x, statTurni(wk.tur, x.id)])
        .filter(([x, c]) => c.tot || x.stato === 'attivo').sort((a, b) => b[1].tot - a[1].tot || a[0].id - b[0].id).slice(0, 25);
      if (righe.length) t += '\n👥 <b>Turni per dipendente</b>\n<i>🕒 totale  ·  🌅 mattutini  ·  🌇 pomeridiani  ·  💰1 / 💰2 casse</i>\n' + righe.map(([x, c]) => `${ruolo(x).emoji} <b>${esc(x.nick)}</b> — 🕒 <b>${c.tot}</b>  ·  🌅 ${c.mat}  ·  🌇 ${c.pom}  ·  💰1: ${c.c1}  ·  💰2: ${c.c2}`).join('\n');
    }
    t += '\n\n📜 <b>Elenco turni</b>\n' + (pp.items.length ? pp.items.map((g) => bloccoTurno(ctx, g)).join('\n\n') : 'Nessun turno in questa settimana.');
    return scr(q, t, Kb([...nav(`ar:u:${sid}`, pp.pg, pp.tot), [Btn('⬅️ Settimana', `ar:w:${sid}`)]]));
  }
  return answer(q);
}
const refresh = async (ctx) => { const c = await buildCtx({ id: ctx.user.id, name: ctx.user.name, username: ctx.user.username }); return c; };

// ---------------------------------------------------------------- gestione dipendenti (callback)
async function gestioneCb(q, p, a, ctx, st) {
  const uid = q.from.id;
  if (ctx.lv < LV.MIN_ASSUNZIONI) return answer(q, 'Solo Vice Direttori o grado superiore.', true);
  if (a === 'g') {
    await stClear(uid);
    if (p[1] === 'menu') { const [t, k] = listaDip(ctx); return scr(q, t, k); }
    if (p[1] === 'reg') { await stSet(uid, { s: 'reg_nick', reg: {} }); return scr(q, T('📝 <b>Registrazione dipendente</b>\n\n1/5 — Scrivi il <b>Nick</b> del dipendente:'), Kb([[Btn('❌ Annulla', 'g:menu')]])); }
    if (p[1] === 'pub') { await aggiornaLista(ctx); return answer(q, 'Lista aggiornata ✅', true); }
    return answer(q);
  }
  if (a === 'ta') {
    if (!st.reg || st.s !== 'reg_tipo') return answer(q, 'Sessione scaduta, riparti da Gestione Dipendenti.', true);
    const r = await ACTIONS['col.registra'](ctx, { ...st.reg, tipo: p[1] });
    await stClear(uid);
    await scr(q, T(`✅ Colloquio di <b>${esc(r.item.nick)}</b> inviato alla Gestione. Riceverai un avviso quando verrà approvato o rinviato.`), Kb([[Btn('⬅️ Lista Dipendenti', 'g:menu')]]));
    const c = r.credenziali;
    return sendTo(q.message.chat.id, T(`🔑 <b>Credenziali del sito per ${esc(c.username)}</b>\n\n👤 <b>Username:</b> <code>${esc(c.username)}</code>\n🔒 <b>Password:</b> <code>${esc(c.password)}</code>\n\n${c.inviate ? '✅ Inviate anche in privato al dipendente dal bot.' : '⚠️ Il dipendente non è raggiungibile dal bot: consegnagli tu queste credenziali.'}\nAl primo accesso dovrà cambiare la password.`));
  }
  const e = ctx.dips[p[1]];
  if (!e || e.stato !== 'attivo') return answer(q, 'Dipendente non trovato.', true);
  if (a === 'gd') { const [t, k] = scheda(ctx, e); return scr(q, t, k); }
  if (!(ctx.lv >= 99 || ctx.lv > ruolo(e).lv)) return answer(q, 'Non puoi modificare un grado pari o superiore al tuo.', true);
  if (a === 'rl') {
    await ACTIONS['dip.grado'](ctx, { id: e.id, ruolo: p[2] });
    const c2 = await refresh(ctx);
    const [t, k] = scheda(c2, c2.dips[e.id]);
    return scr(q, t, k);
  }
  if (a === 'mod') {
    const dom = { nick: 'Scrivi il nuovo <b>Nick</b>:', tg: 'Scrivi il nuovo <b>@username</b> oppure l\'<b>ID Telegram</b> numerico:', con: 'Scrivi il nuovo <b>numero contratto</b>:' }[p[2]];
    await stSet(uid, { s: 'mod', mod_id: e.id, campo: p[2] });
    return scr(q, T(`✏️ <b>${esc(e.nick)}</b>\n\n${dom}`), Kb([[Btn('❌ Annulla', `gd:${e.id}`)]]));
  }
  if (a === 'lic') {
    await stSet(uid, { s: 'lic_motivo', lic_id: e.id });
    return scr(q, T(`🔥 Licenziamento di <b>${esc(e.nick)}</b>\n\nScrivi in chat il <b>motivo del licenziamento</b>:`), Kb([[Btn('⏭ Senza motivo', `licskip:${e.id}`)], [Btn('❌ Annulla', `gd:${e.id}`)]]));
  }
  if (a === 'licskip') {
    await stSet(uid, { lic_id: e.id, lic_motivo: 'Non specificato' });
    const [t, k] = confLic(e, 'Non specificato');
    return scr(q, t, k);
  }
  if (a === 'licok') {
    if (st.lic_id !== e.id || !st.lic_motivo) return answer(q, 'Sessione scaduta: riparti da 🔥 Licenzia.', true);
    await ACTIONS['dip.licenzia'](ctx, { id: e.id, motivo: st.lic_motivo });
    await stClear(uid);
    return scr(q, T(`🔥 <b>${esc(e.nick)}</b> è stato rimosso dai dipendenti e non può più usare il bot.\n\n${promemoria(e)}`), Kb([[Btn('⬅️ Lista Dipendenti', 'g:menu')]]));
  }
  return answer(q);
}

// ---------------------------------------------------------------- testo libero (passaggi guidati)
async function testo(msg, ctx) {
  const uid = msg.from.id;
  const chat = msg.chat.id;
  const t = (msg.text || '').trim().slice(0, 200);
  const st = await stGet(uid);
  if (!st.s) return;
  const me = ctx.me;
  const rep = (txt, kb) => reply(chat, txt, kb);
  const annTr = Kb([[Btn('❌ Annulla', 'm:home')]]);

  if (st.s === 'tu_ora') {
    const rp = rpNow(ctx.cal, ctx.now);
    if (!me || !rp) return stClear(uid);
    const m = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(t);
    if (!m) return rep('⚠️ Scrivi l\'orario RP nel formato HH:MM (es. 09:40).');
    const min = Number(m[1]) * 60 + Number(m[2]);
    if (Math.abs(min - minutiRp(rp)) > 180) return rep('⚠️ L\'orario può differire al massimo di 3 ore da quello segnato dal bot.');
    const s2 = { ...st, fo: min }; delete s2.s;
    await stSet(uid, s2);
    const [tx, kb] = schermaSegna(ctx, s2);
    return rep(tx, kb);
  }
  if (st.s === 'segn_motivo') {
    if (!me) return stClear(uid);
    await ACTIONS['seg.new'](ctx, { contro: st.segn, motivo: t });
    await stClear(uid);
    return rep(T('✅ Segnalazione inviata alla Gestione.'), Kb([home()]));
  }
  if (st.s.startsWith('tr_')) {
    if (!me) return stClear(uid);
    const tr = st.tr || {};
    if (st.s === 'tr_nick1') { tr.nick1 = t; await stSet(uid, { s: 'tr_tg1', tr }); return rep('2/4 — Scrivi l\'<b>@ Telegram</b> del cliente che <b>trasferisce</b> (es. @username):', annTr); }
    if (st.s === 'tr_tg1' || st.s === 'tr_tg2') {
      if (!RE_TG.test(t)) return rep('⚠️ Non valido. Scrivi un @username (es. @username):');
      const tg = '@' + t.replace(/^@/, '');
      if (st.s === 'tr_tg1') { tr.tg1 = tg; await stSet(uid, { s: 'tr_nick2', tr }); return rep('3/4 — Scrivi il <b>nick</b> del cliente che <b>riceve</b> il veicolo:', annTr); }
      tr.tg2 = tg; await stSet(uid, { s: 'tr_conf', tr });
      return rep(T(`🚗 <b>Riepilogo trasferimento</b>\n\n📤 <b>Cliente che trasferisce:</b> ${esc(tr.nick1)} (${esc(tr.tg1)})\n📥 <b>Cliente che riceve:</b> ${esc(tr.nick2)} (${esc(tr.tg2)})\n\nVuoi inviare la richiesta alla Gestione?`), Kb([[Btn('✅ Invia richiesta', 'trok')], [Btn('❌ Annulla', 'm:home')]]));
    }
    if (st.s === 'tr_nick2') { tr.nick2 = t; await stSet(uid, { s: 'tr_tg2', tr }); return rep('4/4 — Scrivi l\'<b>@ Telegram</b> del cliente che <b>riceve</b> (es. @username):', annTr); }
    return;
  }
  if (st.s === 'lic_motivo') {
    const e = ctx.dips[st.lic_id];
    if (ctx.lv < LV.MIN_ASSUNZIONI || !e || e.stato !== 'attivo') return stClear(uid);
    await stSet(uid, { lic_id: e.id, lic_motivo: t });
    const [tx, kb] = confLic(e, t);
    return rep(tx, kb);
  }
  if (ctx.lv < LV.MIN_ASSUNZIONI || !(st.s.startsWith('reg') || st.s === 'mod')) return stClear(uid);
  if (st.s === 'mod') {
    const e = ctx.dips[st.mod_id];
    if (!e || e.stato !== 'attivo') return stClear(uid);
    try { await ACTIONS['dip.modifica'](ctx, { id: e.id, campo: st.campo === 'con' ? 'contratto' : st.campo, valore: t }); } catch (er) { return rep(`⚠️ ${esc(er.message)}`); }
    await stClear(uid);
    return rep(T(`✅ Dati di <b>${esc(e.nick)}</b> aggiornati.`), Kb([[Btn('⬅️ Scheda', `gd:${e.id}`)]]));
  }
  const reg = st.reg || {};
  const annReg = Kb([[Btn('❌ Annulla', 'g:menu')]]);
  if (st.s === 'reg_nick') { reg.nick = t; await stSet(uid, { s: 'reg_tg', reg }); return rep('2/5 — Scrivi l\'<b>@ Telegram</b> del dipendente (es. @username) oppure il suo <b>ID</b> numerico:', annReg); }
  if (st.s === 'reg_tg') {
    if (!/^\d{5,15}$/.test(t) && !RE_TG.test(t)) return rep('⚠️ Non valido. Scrivi un @username (es. @username) oppure un ID numerico:');
    const dup = Object.values(ctx.dips).find((v) => ['colloquio', 'attivo'].includes(v.stato) && ((/^\d+$/.test(t) && v.user_id === Number(t)) || (!/^\d+$/.test(t) && (v.tg || '').toLowerCase() === '@' + t.replace(/^@/, '').toLowerCase())));
    if (dup) return rep('⚠️ Questo account è già registrato o ha un colloquio in corso.');
    reg.tg = t; await stSet(uid, { s: 'reg_contratto', reg });
    return rep('3/5 — Scrivi il <b>numero contratto in RP</b>:', annReg);
  }
  if (st.s === 'reg_contratto') { reg.contratto = t; await stSet(uid, { s: 'reg_data', reg }); return rep('4/5 — Scrivi la <b>data di assunzione</b> (GG/MM/AAAA):', annReg); }
  if (st.s === 'reg_data') {
    if (!/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(t)) return rep('⚠️ Data non valida. Usa il formato GG/MM/AAAA:');
    reg.data = t; await stSet(uid, { s: 'reg_tipo', reg });
    return rep('5/5 — Il dipendente è stato assunto tramite:', Kb([[Btn('LDL', 'ta:ldl'), Btn('Lavoro VIP', 'ta:vip'), Btn('Concorso', 'ta:conc')], [Btn('❌ Annulla', 'g:menu')]]));
  }
}

// ---------------------------------------------------------------- comandi
async function comando(cmd, args, msg, ctx) {
  const chat = msg.chat.id;
  const priv = msg.chat.type === 'private';
  const rep = (t, kb) => reply(chat, t, kb);
  if (cmd === 'myid') return api('sendMessage', { chat_id: chat, text: `Il tuo ID: ${msg.from.id}` });
  if (cmd === 'chatid') return api('sendMessage', { chat_id: chat, text: `ID chat: ${chat}` });
  switch (cmd) {
    case 'start': {
      if (!priv) return;
      await stClear(msg.from.id);
      if (/^login_[A-Za-z0-9_-]{16,64}$/.test(args[0] || '')) {
        const tk = args[0].slice(6);
        const ok = await kv('GET', 'zd:lg:' + tk);
        if (!ok) return api('sendMessage', { chat_id: chat, text: '⌛ Richiesta di accesso scaduta. Torna sul sito e riprova.' });
        return api('sendMessage', {
          chat_id: chat, parse_mode: 'HTML',
          text: `🔐 <b>Accesso al Gestionale ZeroDrive</b>\n${'━'.repeat(16)}\nVuoi accedere al sito come <b>${esc(nickTg(ctx.user) || msg.from.first_name || '')}</b>?\n\n⚠️ Se non hai richiesto tu questo accesso, premi Annulla.`,
          reply_markup: Kb([[Btn('✅ Conferma accesso', 'lgok:' + tk), Btn('❌ Annulla', 'lgno:' + tk)]]),
        });
      }
      if (!ctx.dip && ctx.lv === 0) {
        const liberi = Object.values(ctx.dips).some((e) => e.stato === 'attivo' && !e.user_id);
        return api('sendMessage', {
          chat_id: chat, text: NON_DIP_BOT + (liberi ? '\n\nSe fai parte del team, collega il tuo account qui sotto.' : ''),
          ...(liberi ? { reply_markup: Kb([[Btn('🔗 Lavoro in ZeroDrive: collega il mio account', 'cl:lista')]]) } : {}),
        });
      }
      const [t, k] = menu(ctx, true);
      return rep(t, k);
    }
    case 'benzina': case 'diesel': {
      if (!priv) return;
      if (!ctx.me) return api('sendMessage', { chat_id: chat, text: NON_DIP_BOT });
      return rep(confRif(cmd), kbConf(cmd));
    }
    case 'dipendenti': {
      // la lista automatica si crea nella chat dove si scrive il comando
      if (ctx.lv < 1) return;
      const v = await DB.cfgGet('lista');
      if (v) for (const mid of v.mids || []) await deleteMsg(v.chat_id, mid);
      await DB.cfgSet('lista', { chat_id: chat, mids: [] });
      return aggiornaLista(ctx);
    }
    case 'orarp': {
      if (ctx.lv < 1) return;
      const rp = rpNow(ctx.cal, ctx.now);
      return rep(rp ? `🎮 Ora RP: <b>${GIORNI[wdRp(rp)]} ${dataRp(rp)} ${hhmm(minutiRp(rp))}</b>` : '🎮 L\'ora RP non è ancora calibrata.');
    }
    case 'oragioco': {
      if (ctx.lv < LV.MIN_ASSUNZIONI) return;
      const arg = args.join(' ').trim();
      try {
        if (arg.toLowerCase() === 'off') { await ACTIONS['rp.set'](ctx, { off: true }); return rep('🎮 Ora RP disattivata.'); }
        const mv = /^vel\w*\s+(\d+(?:[.,]\d+)?)$/i.exec(arg);
        if (mv) { const r = await ACTIONS['rp.set'](ctx, { vel: mv[1] }); return rep(`✅ Velocità impostata: 1 min RP = <b>${Number(r.rp.sec_min).toFixed(2)} s</b> reali`); }
        if (arg) { const r = await ACTIONS['rp.set'](ctx, { testo: arg }); return rep(`✅ Ora RP calibrata: <b>${esc(r.rp.ora)}</b>${r.rap?.scarto != null && Math.abs(r.rap.scarto) >= 0.5 ? `\n📏 Scarto: ${r.rap.scarto > 0 ? 'avanti' : 'indietro'} di ${Math.abs(r.rap.scarto).toFixed(0)} min RP` : ''}`); }
      } catch (e) { return rep(`⚠️ ${esc(e.message)}`); }
      const rp = rpNow(ctx.cal, ctx.now);
      if (!rp) return rep('🎮 <b>Ora RP — Pannello</b>\n\nOra RP non calibrata.\n\nCalibra con /oragioco GG/MM/AAAA HH:MM oppure inoltrami il messaggio del bot orario.');
      return rep(`🎮 <b>Ora RP — Pannello</b>\n\n🕒 <b>${GIORNI[wdRp(rp)]} ${dataRp(rp)} ${hhmm(minutiRp(rp))}</b>\n⏱ Velocità: 1 min RP = ${secPerMin(ctx.cal).toFixed(2)} s reali\n\n<b>Comandi</b>\n/oragioco GG/MM/AAAA HH:MM — calibra a mano\n/oragioco velocita 7.4 — imposta la velocità\n/oragioco off — disattiva\n/orarp — mostra solo l'ora RP (tutti i dipendenti)`);
    }
    default:
  }
}

// ---------------------------------------------------------------- ingresso webhook
export async function handleUpdate(upd) {
  const mk = (u) => buildCtx({ id: u.id, name: [u.first_name, u.last_name].filter(Boolean).join(' '), username: u.username || '' });
  let ctx = null;
  try {
    if (upd.callback_query) {
      const r = await callback(upd.callback_query);
      ctx = r.ctx;
    } else if (upd.message && upd.message.from) {
      const m = upd.message;
      ctx = await mk(m.from);
      const text = m.text || '';
      if (text.startsWith('/')) {
        const [c0, ...args] = text.trim().split(/\s+/);
        await comando(c0.slice(1).split('@')[0].toLowerCase(), args, m, ctx);
      } else if (m.reply_to_message && m.chat.type !== 'private') {
        await motivoGruppo(m, ctx);
      } else if (m.chat.type === 'private') {
        if ((m.via_bot || /orario/i.test(text)) && RE_ORA_RP.test(text) && ctx.lv >= LV.MIN_ASSUNZIONI) {
          const r = await ACTIONS['rp.set'](ctx, { testo: text });
          await sendTo(m.chat.id, `✅ Ora RP calibrata: <b>${esc(r.rp.ora)}</b>`);
        } else await testo(m, ctx);
      }
    }
  } catch (e) {
    console.error('bot', e);
    if (upd.message && e instanceof Err) await sendTo(upd.message.chat.id, `⚠️ ${esc(e.message)}`).catch(() => {});
  }
  if (ctx && ctx.listDirty) await aggiornaLista(ctx).catch((e) => console.warn('lista', e.message));
}

async function motivoGruppo(msg, ctx) {
  const chat = msg.chat.id, uid = msg.from.id;
  const v = await DB.cmd('GET', motKey(chat, uid));
  const pend = v ? JSON.parse(v) : null;
  if (!pend || ![pend.req_msg, pend.prompt_msg].includes(msg.reply_to_message.message_id)) return;
  const motivo = (msg.text || '').trim().slice(0, 300);
  if (!motivo) return;
  await DB.cmd('DEL', motKey(chat, uid));
  const an = ANNULLABILI[pend.tipo];
  let err = null;
  try {
    if (ctx.lv < an[0]) throw new Err('Non hai il grado necessario per annullare questa richiesta.');
    await ACTIONS[an[2]](ctx, { id: pend.id, motivo });
  } catch (e) { err = e.message; }
  if (pend.prompt_msg) await deleteMsg(chat, pend.prompt_msg);
  if (err) await sendTo(chat, `⚠️ ${esc(err)}`, { reply_to_message_id: msg.message_id });
}
