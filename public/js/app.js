// ZeroDrive · gestionale. Applicazione a pagina singola (nessuna dipendenza).
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
let S = { cfg: null, me: null };
let C = null; // costanti
const DO = {}; // azioni dei pulsanti

// ---------------- rete ----------------
async function rpc(a, p = {}) {
  const r = await fetch('/api/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ a, ...p }) });
  const j = await r.json().catch(() => ({ error: 'Risposta non valida dal server.' }));
  if (r.status === 401) { location.href = j.login ? '/' : '/api/auth?op=logout'; throw new Error('login'); }
  if (r.status === 403 && j.mustChange) { boot(); throw new Error('login'); }
  if (!r.ok) throw new Error(j.error || 'Errore');
  return j;
}
function toast(msg, err) {
  const d = document.createElement('div');
  d.className = 'toast' + (err ? ' err' : '');
  d.textContent = msg;
  $('#toasts').append(d);
  setTimeout(() => d.remove(), err ? 6000 : 3500);
}
async function safe(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; } catch (e) { if (e.message !== 'login') toast(e.message, true); return null; }
}

// ---------------- modali ----------------
function modal(html) {
  return new Promise((res) => {
    const ov = document.createElement('div');
    ov.className = 'ov';
    ov.innerHTML = `<div class="modal">${html}</div>`;
    document.body.append(ov);
    const close = (v) => { ov.remove(); res(v); };
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(null); });
    ov.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => close(null)));
    const f = $('form', ov);
    if (f) {
      f.addEventListener('submit', (e) => { e.preventDefault(); close(Object.fromEntries(new FormData(f))); });
      const first = f.querySelector('input,textarea,select'); if (first) first.focus();
    }
  });
}
const ask = (title, fields, ok = 'Conferma', intro = '') => modal(`<form><h3>${esc(title)}</h3>${intro ? `<p class="mut">${intro}</p>` : ''}${fields.map((f) =>
  `<label>${esc(f.label)}</label>` + (f.type === 'textarea'
    ? `<textarea name="${f.k}" ${f.req ? 'required minlength="3"' : ''} placeholder="${esc(f.ph || '')}"></textarea>`
    : f.type === 'select'
      ? `<select name="${f.k}">${f.opts.map(([v, l]) => `<option value="${esc(v)}" ${v === f.val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
      : `<input name="${f.k}" value="${esc(f.val || '')}" ${f.req ? 'required' : ''} placeholder="${esc(f.ph || '')}" autocomplete="off">`)).join('')}
  <div class="row" style="margin-top:18px"><button class="btn">${esc(ok)}</button><button type="button" class="btn sec" data-close>Annulla</button></div></form>`);
const confirmBox = (title, text, ok = 'Conferma') => modal(`<form><h3>${esc(title)}</h3><p>${text}</p><div class="row" style="margin-top:14px"><button class="btn">${esc(ok)}</button><button type="button" class="btn sec" data-close>Annulla</button></div></form>`);
const motivo = (title) => ask(title, [{ k: 'motivo', label: 'Motivo (obbligatorio)', type: 'textarea', req: true }], 'Conferma');

// ---------------- utilità UI ----------------
const tag = (s) => `<span class="tag ${esc(s)}">${esc({ attesa: '⏳ In attesa', preso: '🟡 In carico', completato: '✅ Completato', annullato: '❌ Annullato', approvato: '✅ Approvato', approvata: '✅ Approvata', rifiutata: '❌ Rifiutata', rifiutato: '❌ Rifiutato', licenziato: '🔥 Licenziato', colloquio: '📝 Colloquio', attivo: 'Attivo' }[s] || s)}</span>`;
const lvl = (k) => C.RUOLO[k || 'dip'];
const roleTag = (k) => `${lvl(k).emoji} ${lvl(k).nome}`;
const carb = (k) => `${C.CARB[k].emoji} ${C.CARB[k].nome}`;
const empty = (t) => `<div class="empty">${t}</div>`;
const pager = (l, key) => l.tot > 1 ? `<div class="pager"><button class="btn sec sm" data-do="pg" data-a='${JSON.stringify({ key, d: -1 })}' ${l.pg === 0 ? 'disabled' : ''}>◀</button><span class="mut">Pagina ${l.pg + 1} / ${l.tot} · ${l.count} elementi</span><button class="btn sec sm" data-do="pg" data-a='${JSON.stringify({ key, d: 1 })}' ${l.pg >= l.tot - 1 ? 'disabled' : ''}>▶</button></div>` : '';
const btn = (name, a, label, cls = '') => `<button class="btn ${cls} sm" data-do="${name}" data-a='${esc(JSON.stringify(a))}'>${label}</button>`;
const kpi = (n, l) => `<div class="kpi"><b>${n ?? 0}</b><span>${l}</span></div>`;

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]');
  if (!b || b.disabled) return;
  const fn = DO[b.dataset.do];
  if (!fn) return;
  b.disabled = true;
  try { await fn(JSON.parse(b.dataset.a || '{}'), b); } catch (er) { if (er.message !== 'login') toast(er.message, true); } finally { b.disabled = false; }
});

// ---------------- pagine ----------------
const P = () => S.me.perms;
const PAGES = [
  { id: 'home', t: 'Home', i: '🏠', ok: () => true },
  { id: 'rifornimenti', t: 'Rifornimenti', i: '⛽', ok: () => true },
  { id: 'trasferimenti', t: 'Trasferimenti', i: '🔁', ok: () => true },
  { id: 'turni', t: 'Turni cassa', i: '🕒', ok: () => true },
  { id: 'richieste', t: 'Coda Gestione', i: '📥', ok: () => P().prendiRif || P().colloqui || P().collegamenti },
  { id: 'assunzioni', t: 'Assunzioni', i: '📝', ok: () => P().assunzioni },
  { id: 'stats', t: 'Statistiche', i: '📊', ok: () => true },
  { id: 'segnalazioni', t: 'Segnalazioni', i: '🚨', ok: () => true },
  { id: 'lista', t: 'Dipendenti', i: '👥', ok: () => true },
  { id: 'gestione', t: 'Gestione', i: '🛠', ok: () => P().assunzioni },
  { id: 'archivio', t: 'Archivio', i: '🗄', ok: () => P().archivio },
  { id: 'storico', t: 'Storico', i: '📜', ok: () => P().archivio },
  { id: 'ora', t: 'Ora RP', i: '🎮', ok: () => true },
];
const NAV_HIDE = new Set(['home']);
let badges = {};
const view = {}; // stato per pagina (paginazione ecc.)

function shell(inner) {
  const u = S.me.profilo;
  const cur = location.hash.replace('#/', '') || 'home';
  const nav = PAGES.filter((p) => p.ok()).map((p) => `<a href="#/${p.id}" class="${cur === p.id ? 'on' : ''}">${p.i} ${p.t}${badges[p.id] ? `<span class="badge">${badges[p.id]}</span>` : ''}</a>`).join('');
  app.innerHTML = `<header class="top"><div class="bar">
    <a class="brand" href="#/"><img src="/img/logo-256.png" alt=""><span>ZERO<b>DRIVE</b></span></a>
    <nav class="main" id="nav">${nav}</nav>
    <div class="userbox">${S.cfg.session.photo ? `<img class="avatar" src="${esc(S.cfg.session.photo)}" alt="">` : ''}<span class="nm">${esc(u.nick)}<br><span class="mut sm">${roleTag(u.ruolo)}${S.me.owner ? ' · Owner' : ''}</span></span>
    <a class="iconbtn" href="#/account" title="Password">🔑</a><a class="iconbtn" href="#/avvisi" title="Avvisi">🔔${S.me.unread ? `<span class="badge" style="position:absolute;top:-4px;right:-6px">${S.me.unread}</span>` : ''}</a>
    <a class="btn sec sm" href="/api/auth?op=logout">Esci</a></div>
    <button class="burger" id="burger">☰</button></div></header>
    <main>${inner}</main>
    <footer>🚗 ZeroDrive · Gestionale interno · Dati sincronizzati in tempo reale</footer>`;
  $('#burger').onclick = () => $('#nav').classList.toggle('open');
}

async function refreshBadges() {
  try {
    if (!(P().prendiRif || P().colloqui || P().collegamenti)) return;
    const q = await rpc('coda');
    const n = q.rif.filter((x) => x.stato === 'attesa').length + q.tra.filter((x) => x.stato === 'attesa').length + q.col.length + q.link.length;
    badges.richieste = n || '';
  } catch {}
}

async function render() {
  if (!S.me || S.me.nonDip) return;
  const id = location.hash.replace(/^#\//, '').split('?')[0] || 'home';
  const page = PAGES.find((p) => p.id === id) || (['avvisi', 'account'].includes(id) ? { id } : null);
  const R = RENDER[page ? page.id : 'home'];
  if (page && page.ok && !page.ok()) return (location.hash = '#/');
  S.me = await rpc('me');
  await refreshBadges();
  let html = '';
  try { html = await R(); } catch (e) { if (e.message === 'login') return; html = `<div class="err-box">${esc(e.message)}</div>`; }
  shell(html);
  window.scrollTo(0, 0);
  if (AFTER[page ? page.id : 'home']) AFTER[page ? page.id : 'home']();
}
const reload = () => render();
window.addEventListener('hashchange', render);

const head = (icon, title, extra = '') => `<div class="pagehead"><h1>${icon} ${title}</h1><span class="sp"></span>${extra}</div>`;
const clockHtml = () => (S.me.rp ? `<span class="clock">🎮 ${esc(S.me.rp.ora)}</span>` : `<span class="clock" style="color:var(--warn)">🎮 ora RP non impostata</span>`);

// ---- item card builders ----
function rifCard(r, acts = true) {
  const mio = r.user_id === S.me.uid;
  let a = '';
  if (acts) {
    if (r.stato === 'attesa' && P().prendiRif) a += btn('take', { k: 'rif', id: r.id }, '🟡 Prendi in carico', 'cy');
    if (r.stato === 'preso' && P().prendiRif) a += btn('done', { k: 'rif', id: r.id }, '✅ Segna completato', 'ok');
    if (['attesa', 'preso'].includes(r.stato) && (P().prendiRif || (mio && r.stato === 'attesa'))) a += btn('cancel', { k: 'rif', id: r.id }, '❌ Annulla', 'bad');
  }
  return `<div class="item"><div class="body"><b>${carb(r.carburante)}</b> ${tag(r.stato)}<br><span class="mut sm">👤 ${esc(r.nick)} · 🕒 ${esc(r.data)}</span>
    ${r.gestore ? `<br><span class="sm">${r.stato === 'completato' ? '✅ Completato' : '🟡 Preso in carico'} da <b>${esc(r.gestore)}</b></span>` : ''}
    ${r.motivo ? `<br><span class="sm" style="color:var(--bad)">❌ ${esc(r.annullato_da)}: ${esc(r.motivo)}</span>` : ''}</div><div class="act">${a}</div></div>`;
}
function traCard(t, acts = true) {
  const mio = t.user_id === S.me.uid;
  let a = '';
  if (acts) {
    if (t.stato === 'attesa' && P().prendiTra) a += btn('take', { k: 'tra', id: t.id }, '🟡 Prendi in carico', 'cy');
    if (t.stato === 'preso' && P().prendiTra) a += btn('done', { k: 'tra', id: t.id }, '✅ Segna completato', 'ok');
    if (['attesa', 'preso'].includes(t.stato) && (P().prendiTra || (mio && t.stato === 'attesa'))) a += btn('cancel', { k: 'tra', id: t.id }, '❌ Annulla', 'bad');
  }
  return `<div class="item"><div class="body"><b>🔁 Trasferimento</b> ${tag(t.stato)}<br>1️⃣ ${esc(t.nick1)} <span class="mut">(${esc(t.tg1)})</span><br>2️⃣ ${esc(t.nick2)} <span class="mut">(${esc(t.tg2)})</span>
    <br><span class="mut sm">👤 ${esc(t.nick)} · 🕒 ${esc(t.data)}</span>${t.gestore ? `<br><span class="sm">In carico a <b>${esc(t.gestore)}</b></span>` : ''}
    ${t.motivo ? `<br><span class="sm" style="color:var(--bad)">❌ ${esc(t.annullato_da)}: ${esc(t.motivo)}</span>` : ''}</div><div class="act">${a}</div></div>`;
}
function colCard(x, acts = true) {
  let a = '';
  if (acts && P().colloqui) {
    if (x.colloquio === 'attesa') a += btn('col', { op: 'take', id: x.id }, '🟡 Prendi in carico', 'cy');
    if (x.colloquio === 'preso') a += btn('col', { op: 'approva', id: x.id }, '✅ Approva', 'ok') + btn('col', { op: 'rinvia', id: x.id }, '🔄 Rinvia', 'sec');
    if (P().assunzioni) a += btn('col', { op: 'annulla', id: x.id }, '❌ Annulla', 'bad');
  }
  return `<div class="item"><div class="body"><b>📝 ${esc(x.nick)}</b> ${tag(x.colloquio === 'preso' ? 'preso' : 'attesa')}<br>
    <span class="mut sm">${esc(x.tg || x.user_id || '—')} · Contratto n. ${esc(x.contratto)} · ${esc(x.data_assunzione)} · ${esc(C.TIPI[x.tipo] || x.tipo)}<br>Registrato da ${esc(x.registrato_da)}</span>
    ${x.gestore ? `<br><span class="sm">In carico a <b>${esc(x.gestore)}</b></span>` : ''}${x.motivo_rinvio ? `<br><span class="sm" style="color:var(--warn)">🔄 ${esc(x.rinviato_da)}: ${esc(x.motivo_rinvio)}</span>` : ''}</div><div class="act">${a}</div></div>`;
}

// ---- azioni generiche ----
DO.take = async ({ k, id }) => { if (await safe(() => rpc(k + '.take', { id }), 'Preso in carico')) reload(); };
DO.done = async ({ k, id }) => { if (await safe(() => rpc(k + '.done', { id }), 'Completato')) reload(); };
DO.cancel = async ({ k, id }) => {
  const m = await motivo('Annulla richiesta'); if (!m) return;
  if (await safe(() => rpc(k + '.cancel', { id, motivo: m.motivo }), 'Richiesta annullata')) reload();
};
DO.col = async ({ op, id }) => {
  let p = { id };
  if (op === 'rinvia' || op === 'annulla') { const m = await motivo(op === 'rinvia' ? 'Rinvia colloquio' : 'Annulla colloquio'); if (!m) return; p.motivo = m.motivo; }
  if (await safe(() => rpc('col.' + op, p), 'Fatto')) reload();
};
DO.pg = ({ key, d }) => { view[key] = (view[key] || 0) + d; reload(); };

const RENDER = {}; const AFTER = {};

// ---- HOME ----
RENDER.home = async () => {
  const q = P().prendiRif || P().colloqui ? await rpc('coda').catch(() => null) : null;
  const tiles = PAGES.filter((p) => p.ok() && !NAV_HIDE.has(p.id) && p.id !== 'ora').map((p) => {
    const desc = { rifornimenti: 'Richiedi benzina o diesel e controlla lo stato', trasferimenti: 'Richiedi un trasferimento', turni: 'Segna il tuo turno in cassa', richieste: 'Prendi in carico richieste e colloqui', assunzioni: 'Registra nuovi dipendenti', stats: 'Le tue statistiche e quelle del team', segnalazioni: 'Segnala un collega', lista: 'Tutti i dipendenti ZeroDrive', gestione: 'Gradi, modifiche e licenziamenti', archivio: 'Settimane passate', storico: 'Assunzioni, licenziamenti e log' }[p.id];
    return `<a class="card link" href="#/${p.id}"><div class="ic">${p.i}</div><h3>${p.t}${badges[p.id] ? `<span class="badge">${badges[p.id]}</span>` : ''}</h3><span class="mut sm">${desc}</span></a>`;
  }).join('');
  const w = S.me.settimana;
  return `<section class="hero"><div><h1>Benvenuto, ${esc(S.me.profilo.nick)}!</h1><p>${roleTag(S.me.profilo.ruolo)} in ZeroDrive. ${w ? `Settimana <b>${w.numero}</b> in corso dal ${esc(w.inizio)}.` : 'Nessuna settimana attiva: si aprirà alla prima richiesta.'}</p><div class="row" style="margin-top:18px">${clockHtml()}<a class="btn big" href="#/rifornimenti">⛽ Richiedi rifornimento</a></div></div><img class="logo" src="/img/logo-256.png" alt="ZeroDrive"></section>
  <div class="grid">${tiles}</div>`;
};

// ---- RIFORNIMENTI ----
RENDER.rifornimenti = async () => {
  const m = await rpc('rif.mine');
  return head('⛽', 'Rifornimenti') + `<div class="card warm stack"><h3>Nuova richiesta</h3><p class="mut">Scegli il carburante: la richiesta arriva alla Gestione.</p>
   <div class="choice"><button data-do="rifNew" data-a='{"c":"benzina"}'>🟢 Benzina</button><button data-do="rifNew" data-a='{"c":"diesel"}'>🟡 Diesel</button></div></div>
   <h2 style="margin-top:26px">Il mio stato</h2><div class="stack">${m.items.length ? m.items.map((r) => rifCard(r, false)).join('') : empty('Nessun rifornimento questa settimana.')}</div>`;
};
DO.rifNew = async ({ c }) => {
  if (!(await confirmBox('Conferma richiesta', `Stai richiedendo <b>${carb(c)}</b>.<br>Confermi di avere <b>meno di n.4 taniche</b>?`, 'Sì, invia richiesta'))) return;
  if (await safe(() => rpc('rif.new', { carburante: c }), 'Richiesta inviata alla Gestione ✅')) reload();
};

// ---- TRASFERIMENTI ----
RENDER.trasferimenti = async () => {
  const m = await rpc('tra.mine');
  return head('🔁', 'Trasferimenti') + `<div class="card warm"><h3>Nuova richiesta</h3><form id="ftra"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
   <div><label>1️⃣ Nickname primo giocatore</label><input name="nick1" required></div><div><label>@Telegram primo giocatore</label><input name="tg1" required placeholder="@username"></div>
   <div><label>2️⃣ Nickname secondo giocatore</label><input name="nick2" required></div><div><label>@Telegram secondo giocatore</label><input name="tg2" required placeholder="@username"></div></div>
   <div style="margin-top:16px"><button class="btn">Controlla e invia</button></div></form></div>
   <h2 style="margin-top:26px">Le mie richieste</h2><div class="stack">${m.items.length ? m.items.map((t) => traCard(t, false)).join('') : empty('Nessun trasferimento questa settimana.')}</div>`;
};
AFTER.trasferimenti = () => {
  $('#ftra').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const ok = await confirmBox('Riepilogo trasferimento', `1️⃣ <b>${esc(d.nick1)}</b> (${esc(d.tg1)})<br>2️⃣ <b>${esc(d.nick2)}</b> (${esc(d.tg2)})`, 'Invia richiesta');
    if (ok && (await safe(() => rpc('tra.new', d), 'Richiesta inviata ✅'))) reload();
  };
};

// ---- CODA ----
RENDER.richieste = async () => {
  const q = await rpc('coda');
  const sec = (t, l, f) => (l.length ? `<h2 style="margin-top:22px">${t} <span class="badge">${l.length}</span></h2><div class="stack">${l.map(f).join('')}</div>` : '');
  const linkCard = (c) => `<div class="item"><div class="body"><b>🔗 ${esc(c.nome)}</b> ${c.username ? `<span class="mut">@${esc(c.username)}</span>` : ''}<br><span class="sm mut">ID ${c.user_id} · vuole il profilo: <b style="color:var(--txt)">${esc(S.nicks?.[c.dip_id] || 'dipendente #' + c.dip_id)}</b><br>${esc(c.data)}</span></div><div class="act">${btn('link', { op: 'approva', id: c.id }, '✅ Conferma', 'ok')}${btn('link', { op: 'rifiuta', id: c.id }, '❌ Rifiuta', 'bad')}</div></div>`;
  if (q.link.length) { const l = await rpc('dip.pubblica'); S.nicks = {}; l.gruppi.forEach((g) => g.list.forEach((x) => (S.nicks[x.id] = x.nick))); }
  const html = sec('⛽ Rifornimenti', q.rif, (r) => rifCard(r)) + sec('🔁 Trasferimenti', q.tra, (t) => traCard(t)) + sec('📝 Colloqui', q.col, (x) => colCard(x)) + sec('🔗 Collegamenti account', q.link, linkCard);
  return head('📥', 'Coda Gestione') + (html || empty('🎉 Nessuna richiesta da gestire.'));
};
DO.link = async ({ op, id }) => {
  let p = { id };
  if (op === 'rifiuta') { const m = await motivo('Rifiuta collegamento'); if (!m) return; p.motivo = m.motivo; }
  if (await safe(() => rpc('link.' + op, p), 'Fatto')) reload();
};

// ---- ASSUNZIONI ----
RENDER.assunzioni = async () => {
  const q = await rpc('coda');
  return head('📝', 'Assunzioni e colloqui') + `<div class="card warm"><h3>Registra un nuovo dipendente</h3><form id="fcol"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
   <div><label>Nickname</label><input name="nick" required></div><div><label>@Telegram oppure ID numerico</label><input name="tg" required placeholder="@username"></div>
   <div><label>Numero contratto RP</label><input name="contratto" required></div><div><label>Data assunzione (GG/MM/AAAA)</label><input name="data" required placeholder="01/05/2026"></div>
   <div><label>Assunto tramite</label><select name="tipo">${Object.entries(C.TIPI).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
   <div style="margin-top:16px"><button class="btn">Registra e invia alla Gestione</button></div></form></div>
   <h2 style="margin-top:26px">Colloqui aperti</h2><div class="stack">${q.col.length ? q.col.map((x) => colCard(x)).join('') : empty('Nessun colloquio aperto.')}</div>`;
};
AFTER.assunzioni = () => {
  $('#fcol').onsubmit = async (e) => { e.preventDefault(); const r = await safe(() => rpc('col.registra', Object.fromEntries(new FormData(e.target))), 'Colloquio registrato ✅'); if (r) { await credModal(r.credenziali); reload(); } };
};

// ---- TURNI ----
RENDER.turni = async () => {
  const st = await rpc('tur.state');
  const t = view.turSum && P().turniRiepilogo ? await rpc('tur.riepilogo', {}) : null;
  const me = S.me.profilo;
  const items = st.items.map((x) => {
    const mio = x.dip_id === me.id, cos = x.sost && x.sost.dip_id === me.id;
    const recente = [st.oggi, st.ieri].includes(x.data_rp);
    let a = '';
    if (!x.sost && !mio && recente) a += btn('tur', { op: 'cofirma', id: x.id }, '✍️ Co-firma', 'cy');
    if (x.sost && (mio || cos || P().assunzioni)) a += btn('tur', { op: 'rimuovi', id: x.id }, 'Rimuovi co-firma', 'sec');
    if (mio || P().assunzioni) a += btn('tur', { op: 'annulla', id: x.id }, '🗑 Annulla turno', 'bad');
    return `<div class="item"><div class="body"><b>${C.TURNI[x.tipo].emoji} ${C.TURNI[x.tipo].nome} · Cassa ${x.cassa}</b> ${x.forzato || x.forzato_ora ? '<span class="tag attesa">⚠️ forzato</span>' : ''}<br>
     <span class="sm">👤 <b>${esc(x.nick)}</b>${x.sost ? ` · ✍️ co-firma <b>${esc(x.sost.nick)}</b>` : ''}</span><br><span class="mut sm">${esc(x.giorno)} ${esc(x.data_rp)} · ${esc(x.ora_rp)} RP</span></div><div class="act">${a}</div></div>`;
  }).join('');
  const btns = Object.keys(C.TURNI).map((k) => C.CASSE.map((c) => `<button data-do="turNew" data-a='{"tipo":"${k}","cassa":${c}}' ${st.finestre && !st.finestre[k] ? 'style="opacity:.55"' : ''}>${C.TURNI[k].emoji} ${C.TURNI[k].nome}<br><span class="mut sm">Cassa ${c}</span></button>`).join('')).join('');
  return head('🕒', 'Turni cassa', clockHtml() + (P().turniRiepilogo ? `<button class="btn sec sm" data-do="turSum">📋 ${view.turSum ? 'Nascondi' : 'Mostra'} riepilogo</button>` : '')) +
   `<div class="card warm stack"><h3>Segna il tuo turno</h3><p class="mut sm">Mattutino 09:00–14:00 · Pomeridiano 16:00–21:00 (ora RP, anticipo 30 min). La domenica la cassa è chiusa. Una sola persona per cassa.</p>
   ${S.me.rp ? '' : '<div class="err-box">L\'ora RP non è impostata: chiedi a un Vice Direttore.</div>'}<div class="choice">${btns}</div>
   <details><summary class="mut sm" style="cursor:pointer">Ho dimenticato di segnare? Forza giorno / ora</summary><div class="row"><div style="flex:1"><label>Giorni di differenza (−3 … +3)</label><input id="dOff" type="number" min="-3" max="3" value="0"></div><div style="flex:1"><label>Ore di differenza (−3 … +3)</label><input id="hOff" type="number" min="-3" max="3" value="0"></div></div><p class="sm mut">La Gestione riceve un avviso sui turni forzati.</p></details></div>` +
   (t ? `<h2 style="margin-top:22px">Riepilogo settimana</h2><div class="tw"><table><tr><th>Dipendente</th><th>🌅 Mat.</th><th>🌇 Pom.</th><th>✍️ Co-firme</th><th>⚠️ Forzati</th></tr>${t.per.map((p) => `<tr><td>${esc(p.nick)}</td><td>${p.mat}</td><td>${p.pom}</td><td>${p.cofirma}</td><td>${p.forzati}</td></tr>`).join('') || '<tr><td colspan=5 class="mut">Nessun turno.</td></tr>'}</table></div>` : '') +
   `<h2 style="margin-top:26px">Turni della settimana</h2><div class="stack">${items || empty('Nessun turno registrato.')}</div>`;
};
DO.turSum = () => { view.turSum = !view.turSum; reload(); };
DO.turNew = async ({ tipo, cassa }) => {
  const p = { tipo, cassa, giorno_off: $('#dOff')?.value || 0, ora_off: $('#hOff')?.value || 0 };
  if (await safe(() => rpc('tur.new', p), 'Turno registrato ✅')) reload();
};
DO.tur = async ({ op, id }) => {
  if (op === 'annulla' && !(await confirmBox('Annulla turno', 'Vuoi annullare questo turno? Se c\'è una co-firma, il co-firmatario diventa titolare.', 'Sì, annulla'))) return;
  if (await safe(() => rpc('tur.' + op, { id }), 'Fatto')) reload();
};

// ---- STATISTICHE ----
const statTable = (per) => `<div class="tw"><table><tr><th>Dipendente</th><th>⛽ Rich.</th><th>⛽ Compl.</th><th>⛽ Gestiti</th><th>🔁 Rich.</th><th>🔁 Gestiti</th><th>🕒 Turni</th><th>🚨 Fatte</th><th>🚨 Ricev.</th></tr>${per.map((x) => `<tr><td>${esc(x.nick)}</td><td>${x.rif_rich}</td><td>${x.rif_compl}</td><td>${x.rif_gest}</td><td>${x.tra_rich}</td><td>${x.tra_gest}</td><td>${x.turni + x.turni_cofirma}</td><td>${x.seg_fatte}</td><td>${x.seg_ricev}</td></tr>`).join('') || '<tr><td colspan=9 class="mut">Nessun dato.</td></tr>'}</table></div>`;
const totKpi = (t) => `<div class="kpis">${kpi(t.rif_compl, '⛽ Rifornimenti completati')}${kpi(t.benzina, '🟢 Benzina')}${kpi(t.diesel, '🟡 Diesel')}${kpi(t.rif_ann, 'Rif. annullati')}${kpi(t.tra_compl, '🔁 Trasferimenti')}${kpi(t.seg, '🚨 Segnalazioni')}${kpi(t.turni, '🕒 Turni')}</div>`;
RENDER.stats = async () => {
  const tab = view.statTab || 'me';
  const tabs = P().statAltri ? `<div class="tabs"><button class="${tab === 'me' ? 'on' : ''}" data-do="statTab" data-a='{"t":"me"}'>👤 Le mie</button><button class="${tab === 'all' ? 'on' : ''}" data-do="statTab" data-a='{"t":"all"}'>📊 Generali</button><button class="${tab === 'one' ? 'on' : ''}" data-do="statTab" data-a='{"t":"one"}'>🔎 Per dipendente</button></div>` : '';
  const w = S.me.settimana;
  const sub = `<p class="mut">${w ? `Settimana ${w.numero} · dal ${esc(w.inizio)}` : 'Nessuna settimana attiva'}</p>`;
  let body = '';
  if (tab === 'me') {
    const r = await rpc('stats', {}); const d = r.dip;
    body = `<div class="kpis">${kpi(d.rif_rich, '⛽ Rifornimenti richiesti')}${kpi(d.rif_compl, '⛽ Completati')}${kpi(d.rif_gest, '⛽ Gestiti da me')}${kpi(d.tra_rich, '🔁 Trasferimenti')}${kpi(d.tra_gest, '🔁 Gestiti da me')}${kpi((d.turni || 0) + (d.turni_cofirma || 0), '🕒 Turni')}${kpi(d.seg_fatte, '🚨 Segnalazioni fatte')}</div>`;
  } else if (tab === 'all') {
    const r = await rpc('stats', { scope: 'tutti' }); body = totKpi(r.tot) + '<h2 style="margin-top:20px">Per dipendente</h2>' + statTable(r.per);
  } else {
    const l = (await rpc('dip.pubblica')).gruppi.flatMap((g) => g.list);
    const sel = view.statDip || '';
    body = `<label>Dipendente</label><select id="statSel"><option value="">— scegli —</option>${l.map((x) => `<option value="${x.id}" ${String(x.id) === String(sel) ? 'selected' : ''}>${esc(x.nick)}</option>`).join('')}</select>`;
    if (sel) { const d = (await rpc('stats', { dip_id: sel })).dip; body += `<div class="kpis" style="margin-top:16px">${kpi(d.rif_rich, '⛽ Richiesti')}${kpi(d.rif_compl, '⛽ Completati')}${kpi(d.rif_gest, '⛽ Gestiti')}${kpi(d.tra_rich, '🔁 Trasferimenti')}${kpi(d.tra_gest, '🔁 Gestiti')}${kpi((d.turni || 0) + (d.turni_cofirma || 0), '🕒 Turni')}${kpi(d.seg_fatte, '🚨 Fatte')}${kpi(d.seg_ricev, '🚨 Ricevute')}</div>`; }
  }
  return head('📊', 'Statistiche') + tabs + sub + body;
};
AFTER.stats = () => { const s = $('#statSel'); if (s) s.onchange = () => { view.statDip = s.value; reload(); }; };
DO.statTab = ({ t }) => { view.statTab = t; reload(); };

// ---- SEGNALAZIONI ----
RENDER.segnalazioni = async () => {
  const l = (await rpc('dip.pubblica')).gruppi.flatMap((g) => g.list).filter((x) => x.id !== S.me.profilo.id);
  return head('🚨', 'Segnalazioni') + `<div class="card warm"><form id="fseg"><label>Collega da segnalare</label><select name="contro">${l.map((x) => `<option value="${x.id}">${esc(x.nick)}</option>`).join('')}</select>
   <label>Motivo</label><textarea name="motivo" required minlength="3"></textarea><div style="margin-top:14px"><button class="btn bad">Invia segnalazione</button></div></form></div>`;
};
AFTER.segnalazioni = () => { $('#fseg').onsubmit = async (e) => { e.preventDefault(); if (await safe(() => rpc('seg.new', Object.fromEntries(new FormData(e.target))), 'Segnalazione inviata alla Gestione')) { e.target.reset(); } }; };

// ---- LISTA PUBBLICA ----
RENDER.lista = async () => {
  const r = await rpc('dip.pubblica');
  return head('👥', 'Dipendenti ZeroDrive') + `<div class="grid">${r.gruppi.filter((g) => g.list.length).map((g) => `<div class="card grp"><h3>${g.emoji} ${g.titolo} (${g.list.length})</h3><ul>${g.list.map((x) => `<li>→ ${x.user_id ? `<a href="tg://user?id=${x.user_id}">${esc(x.nick)}</a>` : x.tg ? `<a href="https://t.me/${esc(x.tg.replace('@', ''))}" target="_blank" rel="noopener">${esc(x.nick)}</a>` : esc(x.nick)}</li>`).join('')}</ul></div>`).join('')}</div>`;
};

// ---- GESTIONE DIPENDENTI ----
RENDER.gestione = async () => {
  const r = await rpc('dip.lista');
  view.dips = Object.fromEntries(r.list.map((x) => [x.id, x])); view.gradoMax = r.gradoMax;
  return head('🛠', 'Gestione dipendenti', `<button class="btn sec sm" data-do="listaTg">📢 Aggiorna lista su Telegram</button>`) +
   `<div class="grid">${r.list.map((x) => `<button class="card link" style="text-align:left;cursor:pointer" data-do="scheda" data-a='{"id":"${x.id}"}'><b>${lvl(x.ruolo).emoji} ${esc(x.nick)}</b><br><span class="mut sm">${esc(lvl(x.ruolo).nome)} · contratto ${esc(x.contratto)}</span></button>`).join('')}</div>`;
};
DO.listaTg = async () => { await safe(() => rpc('lista.aggiorna'), 'Lista aggiornata nel gruppo Dipendenti'); };
DO.scheda = async ({ id }) => {
  const x = view.dips[id];
  const me = S.me;
  const mio = me.owner || me.lv > C.LV_OF(x.ruolo);
  const grades = Object.entries(C.RUOLO).filter(([, v]) => v.lv <= view.gradoMax).sort((a, b) => b[1].lv - a[1].lv);
  const html = `<h3>${lvl(x.ruolo).emoji} ${esc(x.nick)}</h3><p class="sm mut">${esc(x.tg || '')} ${x.user_id ? 'ID ' + x.user_id : '(account non collegato)'}<br>Contratto n. ${esc(x.contratto)} · assunto il ${esc(x.data_assunzione)} (${esc(C.TIPI[x.tipo] || x.tipo)})</p>
   ${mio ? `<label>Grado</label><div class="row">${grades.map(([k, v]) => `<button class="btn sm ${x.ruolo === k ? '' : 'sec'}" data-do="grado" data-a='{"id":"${x.id}","r":"${k}"}'>${v.emoji} ${v.nome}</button>`).join('') || '<span class="mut sm">Nessun grado assegnabile.</span>'}</div>` : '<p class="mut sm">Grado pari o superiore al tuo: non modificabile.</p>'}
   <label>Modifica</label><div class="row"><button class="btn sec sm" data-do="edit" data-a='{"id":"${x.id}","c":"nick"}'>✏️ Nick</button><button class="btn sec sm" data-do="edit" data-a='{"id":"${x.id}","c":"tg"}'>✏️ @ / ID</button><button class="btn sec sm" data-do="edit" data-a='{"id":"${x.id}","c":"contratto"}'>✏️ Contratto</button></div>
   ${mio ? `<div class="row" style="margin-top:18px"><button class="btn bad sm" data-do="fire" data-a='{"id":"${x.id}"}'>🔥 Licenzia</button>${me.lv >= 6 ? `<button class="btn sec sm" data-do="resetpw" data-a='{"id":"${x.id}"}'>🔑 Reimposta password</button>` : ''}</div>` : ''}<div class="row" style="margin-top:18px"><button class="btn sec" data-close>Chiudi</button></div>`;
  modal(html);
};
document.addEventListener('click', (e) => { if (e.target.closest('.modal [data-do]:not([data-do="scheda"])')) setTimeout(() => document.querySelector('.ov')?.remove(), 0); });
DO.grado = async ({ id, r }) => { if (await safe(() => rpc('dip.grado', { id, ruolo: r }), 'Grado aggiornato')) reload(); };
DO.edit = async ({ id, c }) => {
  const lab = { nick: 'Nuovo nickname', tg: 'Nuovo @username o ID numerico', contratto: 'Nuovo numero contratto' }[c];
  const v = await ask('Modifica dipendente', [{ k: 'valore', label: lab, req: true }], 'Salva'); if (!v) return;
  if (await safe(() => rpc('dip.modifica', { id, campo: c, valore: v.valore }), 'Modificato')) reload();
};
DO.resetpw = async ({ id }) => {
  const x = view.dips[id];
  if (!(await confirmBox('Reimposta password', `Generare una nuova password casuale per <b>${esc(x.nick)}</b>? Quella attuale smette di funzionare e dovrà cambiarla al primo accesso.`, 'Genera'))) return;
  const r = await safe(() => rpc('dip.resetpw', { id }));
  if (r) credModal(r.credenziali, '🔑 Nuova password');
};
DO.fire = async ({ id }) => {
  const x = view.dips[id];
  const m = await ask(`Licenzia ${x.nick}`, [{ k: 'motivo', label: 'Motivo del licenziamento (lascia vuoto per "Senza motivo")', type: 'textarea' }], 'Continua');
  if (!m) return;
  if (!(await confirmBox('Conferma licenziamento', `Licenziare <b>${esc(x.nick)}</b>?<br>Motivo: ${esc(m.motivo || 'Senza motivo')}`, 'Sì, licenzia'))) return;
  const r = await safe(() => rpc('dip.licenzia', { id, motivo: m.motivo }));
  if (r) { await modal(`<h3>🔥 Licenziamento registrato</h3><p>⚠️ Ricordati di fare il licenziamento in gioco con il numero di contratto:</p><p class="px" style="color:var(--gold);font-size:18px">${esc(r.contratto)}</p><button class="btn" data-close>Ok</button>`); reload(); }
};

// ---- ARCHIVIO ----
const SECS = { dip: '👥 Dipendenti', rif: '⛽ Rifornimenti', tra: '🔁 Trasferimenti', seg: '🚨 Segnalazioni', log: '📝 Assunzioni e log', tur: '🕒 Turni' };
const logLine = (l) => { const [i, n] = C.LOG_TIPI[l.tipo] || ['•', l.tipo]; return `<div class="item"><div class="body"><b>${i} ${n}</b> · ${esc(l.nick)}<br><span class="mut sm">da ${esc(l.da)} · ${esc(l.t)}${l.info ? ' · ' + esc(l.info) : ''}</span></div></div>`; };
RENDER.archivio = async () => {
  const sid = view.arSid, sec = view.arSec;
  if (!sid) {
    const l = await rpc('arch.weeks', { pg: view.arW || 0 }); view.arW = l.pg;
    const w = S.me.settimana;
    return head('🗄', 'Archivio', (P().settimana ? (w ? `<button class="btn bad sm" data-do="chiudiSett">⏹ Termina settimana ${w.numero}</button>` : `<button class="btn ok sm" data-do="apriSett">▶️ Inizia settimana</button>`) : '')) +
     `<div class="stack">${l.items.map((x) => `<button class="item" style="width:100%;text-align:left;cursor:pointer;color:inherit" data-do="arWeek" data-a='{"id":"${x.id}"}'><div class="body"><b>Settimana ${x.numero}</b> ${tag(x.stato === 'attiva' ? 'preso' : 'completato')} ${x.stato === 'attiva' ? 'In corso' : 'Chiusa'}<br><span class="mut sm">Dal ${esc(x.inizio)}${x.fine ? ' al ' + esc(x.fine) : ''}</span></div></button>`).join('') || empty('Nessuna settimana.')}</div>` + pager(l, 'arW');
  }
  const key = 'ar_' + sec;
  const d = await rpc('arch.week', { sid, sec, pg: view[key] || 0 });
  if (d.list) view[key] = d.list.pg;
  const tabs = `<div class="tabs"><button class="${!sec ? 'on' : ''}" data-do="arSec" data-a='{"s":""}'>📈 Generale</button>${Object.entries(SECS).map(([k, v]) => `<button class="${sec === k ? 'on' : ''}" data-do="arSec" data-a='{"s":"${k}"}'>${v}</button>`).join('')}</div>`;
  let body = totKpi(d.tot);
  if (sec) {
    const L = d.list;
    const f = { dip: (x) => '', rif: (r) => rifCard(r, false), tra: (t) => traCard(t, false), log: logLine,
      seg: (s) => `<div class="item"><div class="body"><b>🚨 ${esc(s.da_nick)} → ${esc(s.contro_nick)}</b><br>${esc(s.motivo)}<br><span class="mut sm">${esc(s.data)}</span></div></div>`,
      tur: (t) => `<div class="item"><div class="body"><b>${C.TURNI[t.tipo].emoji} ${C.TURNI[t.tipo].nome} · cassa ${t.cassa}</b> ${t.forzato || t.forzato_ora ? '⚠️' : ''}<br>${esc(t.nick)}${t.sost ? ' · co-firma ' + esc(t.sost.nick) : ''}<br><span class="mut sm">${esc(t.data_rp)} ${esc(t.ora_rp)}</span></div></div>` };
    body = sec === 'dip' ? statTable(L.items) + pager(L, key) : `<div class="stack">${L.items.map(f[sec]).join('') || empty('Nessun elemento.')}</div>` + pager(L, key);
  }
  return head('🗄', `Settimana ${d.week.numero}`, `<button class="btn sec sm" data-do="arBack">◀ Tutte le settimane</button>`) + `<p class="mut">Dal ${esc(d.week.inizio)}${d.week.fine ? ' al ' + esc(d.week.fine) : ' (in corso)'}</p>` + tabs + body;
};
DO.arWeek = ({ id }) => { view.arSid = id; view.arSec = ''; reload(); };
DO.arSec = ({ s }) => { view.arSec = s; reload(); };
DO.arBack = () => { view.arSid = null; reload(); };
DO.chiudiSett = async () => { if (!(await confirmBox('Termina settimana', 'Le statistiche vengono archiviate e ne parte subito una nuova. Confermi?', 'Termina'))) return; if (await safe(() => rpc('sett.chiudi'), 'Settimana chiusa, nuova iniziata')) reload(); };
DO.apriSett = async () => { if (await safe(() => rpc('sett.apri'), 'Settimana iniziata')) reload(); };

// ---- STORICO ----
RENDER.storico = async () => {
  const sec = view.stSec || 'ass';
  const d = await rpc('storico', { sec, pg: view.stPg || 0 }); view.stPg = d.list.pg;
  const tabs = `<div class="tabs">${[['ass', '✅ Assunti'], ['lic', '🔥 Licenziati'], ['log', '📜 Log completo']].map(([k, v]) => `<button class="${sec === k ? 'on' : ''}" data-do="stSec" data-a='{"s":"${k}"}'>${v}</button>`).join('')}</div>`;
  const row = (x) => sec === 'log' ? logLine(x) : `<div class="item"><div class="body"><b>${lvl(x.ruolo).emoji} ${esc(x.nick)}</b> ${tag(x.stato)}<br><span class="mut sm">Contratto n. ${esc(x.contratto)} · assunto il ${esc(x.data_assunzione)} (${esc(C.TIPI[x.tipo] || x.tipo)})${x.stato === 'licenziato' ? `<br>🔥 ${esc(x.data_licenziamento)} da ${esc(x.licenziato_da)}<br>Motivo: ${esc(x.motivo_licenziamento || 'Senza motivo')}` : ''}</span></div></div>`;
  return head('📜', 'Storico dipendenti') + tabs + `<div class="stack">${d.list.items.map(row).join('') || empty('Nessun elemento.')}</div>` + pager(d.list, 'stPg');
};
DO.stSec = ({ s }) => { view.stSec = s; view.stPg = 0; reload(); };

// ---- ORA RP ----
RENDER.ora = async () => {
  const r = await rpc('rp.get');
  const adm = P().oraGioco;
  return head('🎮', 'Ora di gioco (RP)', clockHtml()) + `<div class="card"><p>🕒 Ora reale: <b>${esc(r.real)}</b></p><p>🎮 Ora RP: <b>${r.rp ? esc(r.rp.ora) : 'non impostata'}</b>${r.rp ? ` <span class="mut sm">(1 minuto RP = ${Number(r.rp.sec_min).toFixed(2)} s reali)</span>` : ''}</p></div>` +
   (adm ? `<div class="card warm" style="margin-top:14px"><h3>Calibra l'orologio</h3><p class="mut sm">Guarda l'ora in gioco e scrivila: il sito si ricalibra da solo (e impara la velocità se le calibrazioni sono distanti almeno 30 min).</p>
    <form id="frp" class="row"><input name="testo" placeholder="GG/MM/AAAA HH:MM" style="max-width:260px"><button class="btn">Imposta ora</button></form>
    <form id="fvel" class="row" style="margin-top:12px"><input name="vel" placeholder="Secondi reali per minuto RP (es. 7)" style="max-width:260px"><button class="btn sec">Imposta velocità</button><button type="button" class="btn bad sm" data-do="rpOff">Disattiva</button></form></div>` : '');
};
AFTER.ora = () => {
  const f = $('#frp'); if (f) f.onsubmit = async (e) => { e.preventDefault(); const r = await safe(() => rpc('rp.set', Object.fromEntries(new FormData(f))), 'Ora RP impostata'); if (r) { if (r.rap?.scarto != null) toast(`Scarto precedente: ${r.rap.scarto.toFixed(1)} min`); reload(); } };
  const v = $('#fvel'); if (v) v.onsubmit = async (e) => { e.preventDefault(); if (await safe(() => rpc('rp.set', Object.fromEntries(new FormData(v))), 'Velocità impostata')) reload(); };
};
DO.rpOff = async () => { if (await safe(() => rpc('rp.set', { off: true }), 'Orologio RP disattivato')) reload(); };

// ---- ACCOUNT / PASSWORD ----
RENDER.account = async () => head('🔑', 'Il mio account') + `<div class="card warm" style="max-width:520px"><p class="mut">Username di accesso: <b style="color:var(--txt)">${esc(S.me.profilo.nick)}</b></p>
  <form id="fpw">${S.me.viaPassword ? '<label>Password attuale</label><input type="password" name="vecchia" required autocomplete="current-password">' : ''}
  <label>Nuova password (almeno 8 caratteri)</label><input type="password" name="nuova" required minlength="8" autocomplete="new-password">
  <div style="margin-top:14px"><button class="btn">Salva password</button></div></form></div>`;
AFTER.account = () => { $('#fpw').onsubmit = async (e) => { e.preventDefault(); if (await safe(() => rpc('pwd.change', Object.fromEntries(new FormData(e.target))), 'Password aggiornata ✅')) e.target.reset(); }; };
const credModal = (c, titolo = '🔑 Credenziali di accesso') => modal(`<h3>${titolo}</h3><p class="sm">${c.inviate ? '✅ Le credenziali sono state inviate in privato dal bot.' : '⚠️ Il bot non può scrivergli in privato (non ha ancora un ID Telegram o non ha avviato il bot). <b>Consegna tu queste credenziali</b>:'}</p>
  <div class="card" style="user-select:all"><div class="mut sm">Username</div><b>${esc(c.username)}</b><div class="mut sm" style="margin-top:8px">Password temporanea</div><b class="px" style="font-size:14px;color:var(--gold)">${esc(c.password)}</b></div>
  <p class="sm mut">Al primo accesso dovrà scegliere una nuova password. Questa schermata non si può rivedere.</p><button class="btn" data-close>Ho copiato, chiudi</button>`);

// ---- AVVISI ----
RENDER.avvisi = async () => {
  const r = await rpc('notif.list'); await rpc('notif.read', { all: true });
  return head('🔔', 'Avvisi') + `<div class="card">${r.items.map((n) => `<div class="notif ${n.read ? '' : 'new'}">${esc(n.text)}<br><span class="mut sm">${esc(n.t)}</span></div>`).join('') || empty('Nessun avviso.')}</div>`;
};

// ---------------- avvio / login / collegamento ----------------
function loginScreen(cfg, err) {
  const widget = `<form id="flogin" class="card warm"><h3>Accedi</h3><label>Username (il tuo nick)</label><input name="username" required autocomplete="username"><label>Password</label><input type="password" name="password" required autocomplete="current-password"><div id="lerr"></div><div style="margin-top:14px"><button class="btn">Entra</button></div></form>${cfg.bot ? '<p class="mut sm" style="margin:16px 0 8px">oppure</p><button type="button" class="btn sec" id="tgb">✈️ Accedi con Telegram</button><div id="tgs" class="mut sm" style="margin-top:10px"></div>' : ''}`;
  const dev = cfg.dev ? `<form action="/api/auth" class="card" style="margin-top:16px"><input type="hidden" name="op" value="dev"><h3>Accesso di sviluppo</h3><label>ID Telegram</label><input name="id" value="7775487300"><label>Username</label><input name="username" value="SecretMattiii"><div style="margin-top:12px"><button class="btn">Entra</button></div></form>` : '';
  app.innerHTML = `<header class="top"><div class="bar"><a class="brand"><img src="/img/logo-256.png" alt=""><span>ZERO<b>DRIVE</b></span></a></div></header><main><section class="hero"><div><h1>Gestionale ZeroDrive</h1><p>Rifornimenti, trasferimenti, turni in cassa, colloqui e statistiche: tutto in un unico gestionale.</p>${err ? `<div class="err-box">${{ config: 'Accesso con Telegram non configurato sul server (manca BOT_TOKEN).', hash: 'Telegram ha risposto ma la firma non torna: BOT_TOKEN non è il token del bot indicato in BOT_USERNAME. Apri /api/auth?op=diag per controllare.', scaduto: 'Accesso scaduto, riprova.', campi: 'Risposta di Telegram incompleta, riprova.' }[err] || 'Accesso con Telegram non riuscito, riprova.'}</div>` : ''}<div style="margin-top:22px">${widget}</div>${dev}</div><img class="logo" src="/img/logo-256.png" alt="ZeroDrive"></section></main><footer>🚗 ZeroDrive · Accesso riservato ai dipendenti</footer>`;
  $('#flogin').onsubmit = async (e) => {
    e.preventDefault();
    const r = await fetch('/api/auth?op=login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) return boot(); // ricarica lo stato: se serve cambia password
    $('#lerr').innerHTML = `<div class="err-box">${esc(j.error || 'Accesso non riuscito')}</div>`;
  };
  if (cfg.bot && $('#tgb')) $('#tgb').onclick = async () => {
    const st = $('#tgs');
    const w = window.open('', '_blank');
    const r = await fetch('/api/auth?op=qr_start');
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { if (w) w.close(); st.innerHTML = `<div class="err-box">${esc(j.error || 'Errore')}</div>`; return; }
    if (w) w.location = j.link; else st.innerHTML = `<a href="${j.link}" target="_blank" rel="noopener">Apri Telegram</a><br>`;
    st.innerHTML += '⏳ In attesa di conferma su Telegram… premi <b>Conferma accesso</b> nel messaggio del bot.';
    const t0 = Date.now();
    const iv = setInterval(async () => {
      if (Date.now() - t0 > 300000 || !document.body.contains(st)) return clearInterval(iv);
      const p = await (await fetch('/api/auth?op=qr_poll&t=' + encodeURIComponent(j.token))).json().catch(() => ({}));
      if (p.status === 'ok') { clearInterval(iv); boot(); }
      else if (p.status === 'scaduto') { clearInterval(iv); st.innerHTML = '<div class="err-box">Richiesta scaduta, riprova.</div>'; }
    }, 2000);
  };
}
function nonDipScreen(me) {
  const pend = me.pending, rif = me.rifiutata;
  app.innerHTML = `<header class="top"><div class="bar"><a class="brand"><img src="/img/logo-256.png" alt=""><span>ZERO<b>DRIVE</b></span></a><span class="sp" style="flex:1"></span><a class="btn sec sm" href="/api/auth?op=logout">Esci</a></div></header><main style="max-width:640px"><div class="card warm stack"><h1 style="font-size:16px">${pend ? '⏳ Richiesta inviata' : 'Collega il tuo account'}</h1>
   ${pend ? `<p>La tua richiesta di collegamento è in attesa di conferma da un Manager o superiore.</p>` : `<p>${esc(me.msg)}</p><p class="mut">Se sei già un dipendente, scegli il tuo nickname: un Manager+ confermerà il collegamento.</p>
   ${rif ? `<div class="err-box">Richiesta precedente rifiutata: ${esc(rif.motivo || '')}</div>` : ''}
   <label>Il mio nickname</label><select id="lk">${me.liberi.map((x) => `<option value="${x.id}">${esc(x.nick)}</option>`).join('')}</select>
   <button class="btn" data-do="linkReq" ${me.liberi.length ? '' : 'disabled'}>Invia richiesta di collegamento</button>`}</div></main>`;
}
DO.linkReq = async () => { if (await safe(() => rpc('link.request', { dip_id: $('#lk').value }), 'Richiesta inviata ✅')) boot(); };

function changeScreen() {
  app.innerHTML = `<header class="top"><div class="bar"><a class="brand"><img src="/img/logo-256.png" alt=""><span>ZERO<b>DRIVE</b></span></a><span style="flex:1"></span><a class="btn sec sm" href="/api/auth?op=logout">Esci</a></div></header><main style="max-width:520px"><div class="card warm"><h1 style="font-size:15px">🔑 Scegli la tua password</h1><p class="mut">Stai usando una password temporanea: prima di continuare scegline una tua (almeno 8 caratteri).</p>
  <form id="fpw0"><label>Password temporanea</label><input type="password" name="vecchia" required autocomplete="current-password"><label>Nuova password</label><input type="password" name="nuova" required minlength="8" autocomplete="new-password"><label>Ripeti nuova password</label><input type="password" name="rip" required minlength="8" autocomplete="new-password"><div style="margin-top:14px"><button class="btn">Salva e continua</button></div></form></div></main>`;
  $('#fpw0').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (d.nuova !== d.rip) return toast('Le due password non coincidono.', true);
    if (await safe(() => rpc('pwd.change', { vecchia: d.vecchia, nuova: d.nuova }), 'Password aggiornata ✅')) boot();
  };
}

async function boot() {
  const cfg = await (await fetch('/api/auth?op=config')).json();
  S.cfg = cfg;
  if (!cfg.session) return loginScreen(cfg, new URLSearchParams(location.search).get('errore'));
  S.me = await rpc('me');
  C = S.me.consts;
  C.LV_OF = (k) => C.RUOLO[k || 'dip'].lv;
  if (S.me.nonDip) return nonDipScreen(S.me);
  if (S.me.mustChange) return changeScreen();
  if (!location.hash) location.hash = '#/';
  render();
  setInterval(() => { if (!document.querySelector('.ov') && document.visibilityState === 'visible' && !document.activeElement?.matches('input,textarea,select')) render(); }, 45000);
}
boot();
