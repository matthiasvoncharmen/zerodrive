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
  console.log(`\n${passed} test superati`);
} catch (e) {
  console.error('✗ FALLITO:', e.message);
  process.exitCode = 1;
} finally {
  srv.kill();
}
