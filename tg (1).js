// Notifiche Telegram (gruppo Gestione, messaggi privati, lista dipendenti).
// Tutto è "best effort": se il bot non è configurato o Telegram risponde con un errore il sito continua.
// TG_NOTIFY=0 spegne ogni invio a Telegram.
import { esc } from './util.js';
import { OWNER_IDS, RUOLO } from './consts.js';

const token = () => (process.env.BOT_TOKEN || '').trim();
export const siteUrl = () => (process.env.SITE_URL || '').replace(/\/$/, '');
export const tgOn = () => !!token() && process.env.TG_NOTIFY !== '0';

export async function api(method, params) {
  if (!tgOn()) {
    // senza bot configurato (sviluppo) registro i messaggi invece di inviarli
    (globalThis.__TG_LOG ||= []).push({ method, ...params });
    return null;
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params),
    });
    return await r.json();
  } catch (e) {
    console.warn('Telegram', method, e.message);
    return null;
  }
}

const NOPREV = { is_disabled: true };

export const SEP = '━━━━━━━━━━━━━━━━';
export const TITOLO = `🚗 <b>Gestionale ZeroDrive</b> 🚗\n${SEP}`;

// Pulsante "Apri nel gestionale" sotto i messaggi del gruppo
export function kbSito(path = 'richieste') {
  const u = siteUrl();
  if (!u.startsWith('http')) return undefined;
  return { inline_keyboard: [[{ text: '🌐 Apri nel gestionale', url: `${u}/#/${path}` }]] };
}

export async function sendTo(chat, text, extra = {}) {
  const r = await api('sendMessage', {
    chat_id: chat, text, parse_mode: 'HTML', link_preview_options: NOPREV, ...extra,
  });
  return r && r.ok ? r.result.message_id : null;
}

export async function editMsg(chat, mid, text, kb) {
  if (!mid) return null;
  return api('editMessageText', {
    chat_id: chat, message_id: mid, text, parse_mode: 'HTML', link_preview_options: NOPREV,
    reply_markup: kb || { inline_keyboard: [] },
  });
}

export const deleteMsg = (chat, mid) => api('deleteMessage', { chat_id: chat, message_id: mid });

// Menzioni invisibili (carattere a larghezza zero): notificano chi ha grado >= minimo
export function tagInvisibili(dips, minimo, escludiId = null) {
  const ids = new Set(OWNER_IDS);
  for (const x of Object.values(dips)) {
    if (x.stato === 'attivo' && x.user_id && (RUOLO[x.ruolo || 'dip']?.lv || 1) >= minimo) ids.add(x.user_id);
  }
  ids.delete(escludiId);
  return [...ids].sort((a, b) => a - b).map((i) => `<a href="tg://user?id=${i}">⁠</a>`).join('');
}

export const mention = (uid, nome) => `<a href="tg://user?id=${uid}">${esc(nome)}</a>`;
// nome cliccabile tramite ID Telegram (se c'è)
export const chi = (uid, nome) => (uid > 0 ? mention(uid, nome) : esc(nome || ''));
export function linkX(x, testo) {
  const t = esc(testo || x.nick);
  if (x.user_id) return `<a href="tg://user?id=${x.user_id}">${t}</a>`;
  if (x.tg) return `<a href="https://t.me/${x.tg.replace(/^@/, '')}">${t}</a>`;
  return t;
}
export const linkTg = (tg) => { const u = String(tg).replace(/^@/, ''); return `<a href="https://t.me/${esc(u)}">@${esc(u)}</a>`; };
export { esc };
