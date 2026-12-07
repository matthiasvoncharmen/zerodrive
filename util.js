import { GIORNI } from './consts.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

const pad = (n) => String(n).padStart(2, '0');
export const hhmm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

// ---- ora reale (Roma) nel formato del bot: "05/05/2026, 16:31" ----
const romeFmt = new Intl.DateTimeFormat('it-IT', {
  timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
export function romeStamp(ms = Date.now()) {
  const p = Object.fromEntries(romeFmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year}, ${p.hour}:${p.minute}`;
}

// ---- ora RP: 1 minuto di gioco = 7 secondi reali (si autocalibra) ----
export const SEC_REALI_PER_MIN_RP = 7;
export const VEL_MIN_INTERVALLO = 1800;
// Le date RP "naive" sono rappresentate come Date in UTC: si leggono con getUTC*.
export const wdRp = (d) => (d.getUTCDay() + 6) % 7; // 0 = lunedì
export const fmtRp = (d) =>
  `${GIORNI[wdRp(d)].slice(0, 3)} ${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
export const dataRp = (d) => `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
export const minutiRp = (d) => d.getUTCHours() * 60 + d.getUTCMinutes();
export const dayNum = (d) => Math.floor(d.getTime() / 86400000);

export function secPerMin(cal) {
  const v = Number(cal && cal.sec_min);
  return v > 0 ? v : SEC_REALI_PER_MIN_RP;
}
export function rpNow(cal, nowMs = Date.now()) {
  if (!cal) return null;
  const base = Date.parse(cal.rp + 'Z');
  if (Number.isNaN(base)) return null;
  return new Date(base + ((nowMs / 1000 - cal.reale) * 1000 * 60) / secPerMin(cal));
}
export function oraStamp(cal, nowMs = Date.now()) {
  const t = romeStamp(nowMs);
  const rp = rpNow(cal, nowMs);
  return rp ? `${t} · 🎮 ${fmtRp(rp)}` : t;
}

export const RE_ORA_RP = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})/;

export function parseOraRp(testo) {
  const m = RE_ORA_RP.exec(testo || '');
  if (!m) return null;
  const [g, mo, an, h, mi] = m.slice(1).map(Number);
  const d = new Date(Date.UTC(an, mo - 1, g, h, mi));
  if (d.getUTCDate() !== g || d.getUTCMonth() !== mo - 1 || h > 23 || mi > 59) return null;
  return d;
}

// Nuova calibrazione. Se ce n'era una (e sono passati >= 30 min reali) ricalcola la velocità.
export function calibraRp(prima, dt, tsSec = Date.now() / 1000, secMin = null) {
  const vecchia = secPerMin(prima);
  let nuova = secMin != null ? secMin : vecchia;
  const rap = { scarto: null, velocita: null, vecchia };
  if (prima && secMin == null) {
    const base = Date.parse(prima.rp + 'Z');
    const reali = tsSec - prima.reale;
    const previsto = base + (reali * 1000 * 60) / vecchia;
    rap.scarto = (previsto - dt.getTime()) / 60000; // >0 = il sito era avanti
    const rpMin = (dt.getTime() - base) / 60000;
    if (reali >= VEL_MIN_INTERVALLO && rpMin > 0) {
      const v = reali / rpMin;
      if (v >= 3 && v <= 15) { nuova = v; rap.velocita = v; }
    }
  }
  const cal = {
    reale: tsSec, rp: dt.toISOString().slice(0, 19),
    sec_min: Math.round(nuova * 10000) / 10000, scarto: rap.scarto,
  };
  return { cal, rap };
}

// ---- validazioni ----
export const RE_TG = /^@?[A-Za-z0-9_]{5,32}$/;
export function parseDataIt(t) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((t || '').trim());
  if (!m) return null;
  const [g, mo, an] = m.slice(1).map(Number);
  const d = new Date(Date.UTC(an, mo - 1, g));
  return d.getUTCDate() === g && d.getUTCMonth() === mo - 1 && an > 1999 ? d : null;
}

export const page = (items, pg, size) => {
  const tot = Math.max(1, Math.ceil(items.length / size));
  const p = Math.max(0, Math.min(Number(pg) || 0, tot - 1));
  return { items: items.slice(p * size, (p + 1) * size), pg: p, tot, count: items.length };
};

export class Err extends Error {
  constructor(msg, status = 400) {
    super(msg);
    this.status = status;
  }
}
