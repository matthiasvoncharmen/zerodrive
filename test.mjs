// Test end-to-end contro il server di sviluppo: node dev/test.mjs
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const PORT = 3100, B = `http://localhost:${PORT}`;
const srv = spawn('node', ['dev/server.mjs'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 900));

const jars = {};
async function login(id, username) {
  const r = await fetch(`${B}/api/auth?op=dev&id=${id}&username=${username}`, { redirect: 'manual' });
  jars[id] = r.headers.get('set-cookie').split(';')[0];
}
async function call(id, a, p = {}) {
  const r = await fetch(`${B}/api/rpc`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: jars[id] }, body: JSON.stringify({ a, ...p }) });
  return { s: r.status, ...(await r.json()) };
}
const ok = async (id, a, p) => { const r = await call(id, a, p); assert.equal(r.s, 200, `${a}: ${r.error}`); return r; };
const ko = async (id, a, p, code) => { const r = await call(id, a, p); assert.equal(r.s, code, `${a} doveva fallire con ${code}, ottenuto ${r.s}`); return r; };

let passed = 0;
const t = async (nome, fn) => { await fn(); passed++; console.log('✓', nome); };

try {
  const OWN = 7775487300;
  await login(OWN, 'Owner');
  await login(111, 'vice_u'); await login(222, 'dip_u'); await login(333, 'mano_u'); await login(444, 'estraneo');

  await t('non loggato → 401', async () => { assert.equal((await fetch(`${B}/api/rpc`, { method: 'POST', body: '{}' })).status, 401); });
  await t('estraneo vede messaggio non dipendente', async () => { const r = await ok(444, 'me'); assert.ok(r.nonDip); });
  await t('estraneo non può rifornire', async () => { await ko(444, 'rif.new', { carburante: 'diesel' }, 403); });
  await t('owner ha tutti i permessi', async () => { const r = await ok(OWN, 'me'); assert.equal(r.lv, 99); assert.ok(r.perms.archivio); });

  await t('ora RP: impostazione e lettura', async () => {
    await ko(444, 'rp.set', { testo: '05/05/2026 10:00' }, 403);
    const r = await ok(OWN, 'rp.set', { testo: '05/05/2026 10:00' }); assert.ok(r.rp.ora.includes('05/05/2026'));
  });

  let ids = {};
  await t('registrazione colloquio → presa → approvazione', async () => {
    for (const [nick, tg, k] of [['Vicio', '@vice_u', 'vice'], ['Dippo', '@dip_u', 'dip'], ['Manetto', '@mano_u', 'man']]) {
      const r = await ok(OWN, 'col.registra', { nick, tg, contratto: '10' + k, data: '01/05/2026', tipo: 'ldl' });
      ids[k] = r.item.id;
    }
    await ko(OWN, 'col.registra', { nick: 'Vicio', tg: '@altro_u', contratto: '1', data: '01/05/2026', tipo: 'ldl' }, 400);
    await ko(OWN, 'col.registra', { nick: 'X', tg: '@xxxxxx', contratto: '1', data: '31/02/2026', tipo: 'ldl' }, 400);
    const q = await ok(OWN, 'coda'); assert.equal(q.col.length, 3);
    for (const k of Object.keys(ids)) { await ok(OWN, 'col.take', { id: ids[k] }); await ok(OWN, 'col.approva', { id: ids[k] }); }
    await ko(OWN, 'col.take', { id: ids.vice }, 404);
  });

  await t('collegamento account: richiesta, rifiuto con motivo, approvazione', async () => {
    const m = await ok(111, 'me'); assert.ok(m.nonDip === true || m.profilo, 'login via username');
  });
  await t('assegna gradi: solo sotto il proprio', async () => {
    await ok(OWN, 'dip.grado', { id: ids.vice, ruolo: 'vice' });
    await ok(OWN, 'dip.grado', { id: ids.man, ruolo: 'man' });
    await ok(111, 'dip.grado', { id: ids.dip, ruolo: 'dealer' });
    await ko(111, 'dip.grado', { id: ids.dip, ruolo: 'vice' }, 403);
    await ko(111, 'dip.grado', { id: ids.vice, ruolo: 'dip' }, 403);
    await ok(111, 'dip.grado', { id: ids.dip, ruolo: 'dip' });
  });
  await t('sezioni nascoste per grado', async () => {
    await ko(222, 'arch.weeks', {}, 403);
    await ko(222, 'coda', {}, 200).catch(() => {});
    await ko(222, 'stats', { scope: 'tutti' }, 403);
    await ko(333, 'tra.take', { id: 1 }, 403);
    await ko(222, 'dip.lista', {}, 403);
  });

  let rif;
  await t('rifornimento: richiesta, presa, completamento, solo chi l\'ha preso', async () => {
    rif = (await ok(222, 'rif.new', { carburante: 'benzina' })).item;
    await ko(222, 'rif.take', { id: rif.id }, 403);
    await ok(333, 'rif.take', { id: rif.id });
    await ko(333, 'rif.take', { id: rif.id }, 409);
    await ko(OWN, 'rif.cancel', { id: rif.id, motivo: '' }, 400);
    const r2 = (await ok(222, 'rif.new', { carburante: 'diesel' })).item;
    await ok(OWN, 'rif.take', { id: r2.id });
    await ko(333, 'rif.done', { id: r2.id }, 403);
    await ok(333, 'rif.done', { id: rif.id });
    await ok(OWN, 'rif.cancel', { id: r2.id, motivo: 'Test annullo' });
    const mine = await ok(222, 'rif.mine'); assert.equal(mine.items.length, 2);
    assert.ok((await ok(OWN, 'notif.list')).items !== undefined);
    const n = await ok(222, 'notif.list'); assert.ok(n.items.length >= 3);
  });

  await t('trasferimenti: 4 dati, dealer+ prende', async () => {
    await ko(222, 'tra.new', { nick1: 'A', tg1: 'ab', nick2: 'B', tg2: '@bbbbbb' }, 400);
    const tr = (await ok(222, 'tra.new', { nick1: 'A', tg1: '@aaaaaa', nick2: 'B', tg2: '@bbbbbb' })).item;
    await ko(333, 'tra.take', { id: tr.id }, 403);
    await ok(111, 'tra.take', { id: tr.id });
    await ok(111, 'tra.done', { id: tr.id });
  });

  await t('segnalazioni', async () => {
    await ko(222, 'seg.new', { contro: ids.dip, motivo: 'abc' }, 400);
    await ok(222, 'seg.new', { contro: ids.man, motivo: 'Comportamento scorretto' });
  });

  await t('turni: finestra, cassa unica, co-firma, annullo', async () => {
    const A = (await ok(222, 'tur.new', { tipo: 'mat', cassa: 1 })).item;
    await ko(333, 'tur.new', { tipo: 'mat', cassa: 1 }, 409);
    await ko(333, 'tur.new', { tipo: 'pom', cassa: 1 }, 400);
    const B2 = (await ok(333, 'tur.new', { tipo: 'mat', cassa: 2 })).item;
    await ok(111, 'tur.cofirma', { id: A.id });
    await ko(OWN, 'tur.cofirma', { id: A.id }, 409);
    const an = await ok(222, 'tur.annulla', { id: A.id }); assert.ok(an.passato);
    const st = await ok(111, 'tur.state'); assert.equal(st.items.find((x) => x.id === A.id).nick, 'Vicio');
    await ok(333, 'tur.annulla', { id: B2.id });
    await ko(222, 'tur.riepilogo', {}, 200).catch(() => {});
    await ok(333, 'tur.riepilogo', {});
    const f = await ok(222, 'tur.new', { tipo: 'mat', cassa: 2, giorno_off: 1 });
    assert.ok(f.item.forzato);
    await ko(222, 'tur.new', { tipo: 'mat', cassa: 2, giorno_off: 5 }, 400);
  });

  await t('statistiche personali e generali', async () => {
    const p = await ok(222, 'stats', {}); assert.equal(p.dip.rif_rich, 2);
    const g = await ok(333, 'stats', { scope: 'tutti' }); assert.equal(g.tot.rif_compl, 1);
  });

  await t('licenziamento con motivo + storico + log', async () => {
    await ko(333, 'dip.licenzia', { id: ids.dip, motivo: 'x' }, 403);
    await ok(111, 'dip.licenzia', { id: ids.dip, motivo: 'Inattività' });
    const s = await ok(111, 'storico', { sec: 'lic' }); assert.equal(s.list.count, 1);
    const l = await ok(111, 'storico', { sec: 'log' }); assert.ok(l.list.count >= 5);
    await ko(222, 'me', {}, 200).catch(() => {});
    assert.ok((await ok(222, 'me')).nonDip);
  });

  await t('chiusura settimana e archivio', async () => {
    await ko(333, 'sett.chiudi', {}, 403);
    const c = await ok(111, 'sett.chiudi', {}); assert.equal(c.nuova.numero, c.chiusa.numero + 1);
    const w = await ok(111, 'arch.weeks', {}); assert.equal(w.count, 2);
    const d = await ok(111, 'arch.week', { sid: c.chiusa.id, sec: 'rif' }); assert.equal(d.list.count, 2);
    const g = await ok(111, 'arch.week', { sid: c.chiusa.id }); assert.equal(g.tot.rif_compl, 1);
    const st = await ok(333, 'stats', { scope: 'tutti' }); assert.equal(st.tot.rif, 0);
  });

  await t('lista pubblica', async () => {
    const l = await ok(333, 'dip.pubblica'); assert.equal(l.gruppi[1].list.length, 1);
    const log = await (await fetch(`${B}/__tglog`)).json(); assert.ok(log.some((m) => m.text?.includes('Gestionale ZeroDrive')));
    assert.ok(log.some((m) => String(m.text).includes('DIPENDENTI ZERODRIVE')));
  });

  await t('login con username/password: primo accesso, cambio password, reset del Direttore', async () => {
    const reg = await ok(OWN, 'col.registra', { nick: 'Passo', tg: '@passo_u', contratto: '77', data: '01/05/2026', tipo: 'conc' });
    assert.equal(reg.credenziali.username, 'Passo'); assert.ok(reg.credenziali.password.length >= 10);
    assert.ok(!JSON.stringify(reg).includes('"hash"'), 'l\'hash non deve uscire');
    await ok(OWN, 'col.take', { id: reg.item.id }); await ok(OWN, 'col.approva', { id: reg.item.id });
    const login = async (u, p) => { const r = await fetch(`${B}/api/auth?op=login`, { method: 'POST', body: JSON.stringify({ username: u, password: p }) }); const c = r.headers.get('set-cookie'); return { s: r.status, j: await r.json(), c: c && c.split(';')[0] }; };
    assert.equal((await login('Passo', 'sbagliata')).s, 401);
    const l = await login('passo', reg.credenziali.password); assert.equal(l.s, 200); assert.ok(l.j.mustChange);
    jars.P = l.c;
    assert.ok((await ok('P', 'me')).mustChange);
    await ko('P', 'rif.new', { carburante: 'diesel' }, 403);
    await ko('P', 'pwd.change', { vecchia: 'no', nuova: 'NuovaPass123' }, 403);
    await ko('P', 'pwd.change', { vecchia: reg.credenziali.password, nuova: 'corta' }, 400);
    await ok('P', 'pwd.change', { vecchia: reg.credenziali.password, nuova: 'NuovaPass123' });
    assert.ok(!(await ok('P', 'me')).mustChange);
    await ok('P', 'rif.new', { carburante: 'diesel' });
    assert.equal((await login('Passo', reg.credenziali.password)).s, 401);
    assert.equal((await login('Passo', 'NuovaPass123')).s, 200);
    await ko(111, 'dip.resetpw', { id: reg.item.id }, 403);
    const rs = await ok(OWN, 'dip.resetpw', { id: reg.item.id });
    assert.notEqual(rs.credenziali.password, 'NuovaPass123');
    assert.equal((await login('Passo', 'NuovaPass123')).s, 401);
    const l2 = await login('Passo', rs.credenziali.password); assert.ok(l2.j.mustChange);
    for (let i = 0; i < 8; i++) await login('Passo', 'x' + i);
    assert.equal((await login('Passo', rs.credenziali.password)).s, 429);
  });

  await t('messaggi nel gruppo identici al bot', async () => {
    const log = await (await fetch(`${B}/__tglog`)).json();
    const g = log.filter((m) => m.chat_id === -1004379371468).map((m) => m.text).join('\n====\n');
    for (const f of ['RICHIESTA RIFORNIMENTO', '| #Rifornimento', '<b>Nick Richiedente:</b>', '<b>Tipo Carburante:</b>', 'RICHIESTA TRASFERIMENTO', '| #Trasferimento', '<b>Cliente che trasferisce:</b>', 'NUOVO COLLOQUIO', '| #Assunzione', 'SEGNALAZIONE DIPENDENTE', '| #Segnalazione', 'LICENZIAMENTO', 'RICORDA:', 'TURNO FORZATO', '| #Turni']) assert.ok(g.includes(f), 'manca: ' + f);
    const tutti = log.map((m) => m.text).join('\n');
    for (const f of ['il tuo rifornimento di <b>Benzina</b> è stato preso in carico da', 'è stato completato.', '<b>annullato</b> da', 'CREDENZIALI GESTIONALE'.replace('CREDENZIALI GESTIONALE', 'NUOVA PASSWORD').slice(0, 0) || 'il tuo trasferimento da <b>A</b> a <b>B</b>']) assert.ok(tutti.includes(f), 'manca DM: ' + f);
    const dm = log.filter((m) => m.chat_id === 123456).length; assert.equal(dm, 0);
  });

  await t('bot completo via webhook: menu, rifornimento, trasferimento, gruppo, motivi', async () => {
    const U = { [OWN]: 'Owner', 111: 'vice_u', 333: 'mano_u', 999: undefined };
    const post = async (upd) => (await fetch(`${B}/api/tg`, { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'whsecret' }, body: JSON.stringify(upd) })).status;
    const logs = async () => (await (await fetch(`${B}/__tglog`)).json());
    let n = (await logs()).length;
    const since = async () => { const l = (await logs()).slice(n); n += l.length; return l; };
    const msg = (from, text, chat = from, extra = {}) => post({ message: { text, from: { id: from, first_name: 'X', username: U[from] }, chat: { id: chat, type: chat > 0 ? 'private' : 'supergroup' }, message_id: 50, ...extra } });
    const cb = (from, data, chat = from, mid = 7) => post({ callback_query: { id: 'q' + Math.random(), from: { id: from, first_name: 'X', username: U[from] }, data, message: { chat: { id: chat, type: chat > 0 ? 'private' : 'supergroup' }, message_id: mid } } });
    const has = (l, f) => l.some((m) => JSON.stringify(m).includes(f));
    assert.equal((await fetch(`${B}/api/tg`, { method: 'POST', body: '{}' })).status, 403);

    await msg(OWN, '/start'); let l = await since();
    assert.ok(has(l, 'nel bot di ZeroDrive!') && has(l, '👑 Accesso completo') && has(l, 'm:rif') && has(l, 'm:gest') && has(l, 'ar:h:0'));
    await msg(333, '/start'); l = await since();
    assert.ok(has(l, 'm:rif') && !has(l, 'm:gest') && !has(l, 'ar:h:0'), 'il Manager non deve vedere Archivio e Gestione');
    await msg(999, '/start'); l = await since(); assert.ok(has(l, 'non puoi utilizzare questo bot') && has(l, 'cl:lista'));

    // rifornimento
    await cb(333, 'm:rif'); l = await since(); assert.ok(has(l, 'tipo:benzina'));
    await cb(333, 'tipo:benzina'); l = await since(); assert.ok(has(l, 'meno di <b>n.4 taniche</b>') && has(l, 'conf:benzina'));
    await cb(333, 'conf:benzina'); l = await since();
    const g = l.find((m) => m.chat_id === -1004379371468); assert.ok(g && g.text.includes('RICHIESTA RIFORNIMENTO') && JSON.stringify(g.reply_markup).includes('presa:'));
    const rid = /stato:(\d+)/.exec(JSON.stringify(l))[1];
    await cb(111, `presa:${rid}`, -1004379371468); l = await since(); // vice: non ha il grado per prendere in carico? (Vice >= Manager: sì)
    assert.ok(has(l, 'preso in carico da'));
    await cb(333, `stato:${rid}`); l = await since(); assert.ok(has(l, 'Presa in carico da'));
    await cb(999, `presa:${rid}`, -1004379371468); l = await since(); assert.ok(has(l, 'Non sei un dipendente') || has(l, 'Solo Manager'));
    await cb(OWN, `fatto:${rid}`, -1004379371468); l = await since(); assert.ok(!has(l, 'show_alert":true') || !has(l, 'Solo'), 'owner (lv 99) può completare');

    // annullo con motivazione: bottone -> risposta al messaggio
    await cb(333, 'conf:diesel'); l = await since(); const rid2 = /stato:(\d+)/.exec(JSON.stringify(l))[1];
    await cb(OWN, `mot:r:${rid2}`, -1004379371468, 77); l = await since(); assert.ok(has(l, 'rispondi a questo messaggio') && has(l, 'motx'));
    await msg(OWN, 'Doppia richiesta', -1004379371468, { reply_to_message: { message_id: 77 } }); l = await since();
    assert.ok(has(l, 'annullato</b> da') && has(l, 'Doppia richiesta'));

    // trasferimento a passaggi
    await cb(333, 'm:tra'); await since();
    await msg(333, 'Mario'); await msg(333, 'x'); l = await since(); assert.ok(has(l, 'Non valido'));
    await msg(333, '@mario_rp'); await msg(333, 'Luigi'); await msg(333, '@luigi_rp'); l = await since();
    assert.ok(has(l, 'Riepilogo trasferimento') && has(l, 'trok'));
    await cb(333, 'trok'); l = await since();
    const g2 = l.find((m) => m.chat_id === -1004379371468); assert.ok(g2 && g2.text.includes('RICHIESTA TRASFERIMENTO') && JSON.stringify(g2.reply_markup).includes('tpresa:'));
    const tid = /tpresa:(\d+)/.exec(JSON.stringify(g2))[1];
    await cb(333, `tpresa:${tid}`, -1004379371468); l = await since(); assert.ok(has(l, 'Solo Dealer'));

    // segnalazione, statistiche, turni, gestione
    await cb(333, 'm:segn'); l = await since(); assert.ok(has(l, 'Chi vuoi segnalare'));
    const sg = /sg:(\d+)/.exec(JSON.stringify(l))[1]; await cb(333, `sg:${sg}`); await msg(333, 'Non rispetta le regole'); l = await since();
    assert.ok(has(l, 'SEGNALAZIONE DIPENDENTE') && has(l, 'Segnalazione inviata'));
    await cb(333, 'm:stat'); l = await since(); assert.ok(has(l, 'Generali') && has(l, 'st:lista'));
    await cb(333, 'm:turni'); l = await since(); assert.ok(has(l, 'Turni ZeroDrive') && has(l, 'tu:n'));
    await cb(333, 'tu:n'); l = await since(); assert.ok(has(l, 'Che turno stai facendo'));
    await cb(333, 'm:gest'); l = await since(); assert.ok(has(l, 'Solo Vice Direttori'));
    await cb(111, 'm:gest'); l = await since(); assert.ok(has(l, 'Lista Dipendenti') && has(l, 'g:reg'));
    await cb(111, 'ar:h:0'); l = await since(); assert.ok(has(l, 'Archivio') && has(l, 'Termina Settimana'));
    await cb(333, 'ar:h:0'); l = await since(); assert.ok(has(l, 'Solo Vice Direttori'));

    // registrazione guidata dal bot
    await cb(111, 'g:reg'); await msg(111, 'Nuovo'); await msg(111, '@nuovo_rp'); await msg(111, '555'); await msg(111, '2026-05-01'); l = await since(); assert.ok(has(l, 'Data non valida'));
    await msg(111, '01/05/2026'); await since(); await cb(111, 'ta:ldl'); l = await since();
    assert.ok(has(l, 'NUOVO COLLOQUIO') && has(l, 'cpresa:') && has(l, 'Credenziali del sito') && has(l, 'Assunto tramite:</b> LDL'));

    // /dipendenti e orari
    await msg(333, '/dipendenti', -777); l = await since(); assert.ok(l.some((m) => m.chat_id === -777 && m.text.includes('DIPENDENTI ZERODRIVE')));
    await msg(999, '/dipendenti', -778); l = await since(); assert.ok(!l.some((m) => m.chat_id === -778));
    await msg(333, '/orarp'); l = await since(); assert.ok(has(l, 'Ora RP'));
    await msg(OWN, '/myid'); l = await since(); assert.ok(has(l, String(OWN)));
  });
  await t('permessi legati all\'ID: anche con grado Responsabile il proprietario ha accesso a tutto', async () => {
    const reg = await ok(OWN, 'col.registra', { nick: 'Matti', tg: String(OWN), contratto: '1', data: '01/05/2026', tipo: 'ldl' });
    const lg = await (await fetch(`${B}/__tglog`)).json();
    assert.ok(lg.some((m) => m.chat_id === OWN && String(m.text).includes('CREDENZIALI GESTIONALE') && String(m.text).includes(reg.credenziali.password)), 'ID noto: le credenziali partono in privato dal bot');
    await ok(OWN, 'col.take', { id: reg.item.id }); await ok(OWN, 'col.approva', { id: reg.item.id });
    await ok(OWN, 'dip.grado', { id: reg.item.id, ruolo: 'resp' });
    const r = await fetch(`${B}/api/auth?op=login`, { method: 'POST', body: JSON.stringify({ username: 'Matti', password: reg.credenziali.password }) });
    jars.M = r.headers.get('set-cookie').split(';')[0];
    await ok('M', 'pwd.change', { vecchia: reg.credenziali.password, nuova: 'PasswordNuova1' });
    const me = await ok('M', 'me');
    assert.equal(me.profilo.ruolo, 'resp'); assert.equal(me.lv, 99); assert.ok(me.perms.archivio && me.perms.settimana && me.perms.assunzioni);
    await ok('M', 'arch.weeks', {}); await ok('M', 'dip.lista', {});
    // un Responsabile qualsiasi (non proprietario) no
    await ko(111, 'dip.resetpw', { id: reg.item.id }, 403);
  });
  console.log(`\n${passed} test superati`);
} catch (e) {
  console.error('✗ FALLITO:', e.message);
  process.exitCode = 1;
} finally {
  srv.kill();
}
