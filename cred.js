// Credenziali: username = nick del dipendente, password casuale da cambiare al primo accesso.
import crypto from 'node:crypto';
import * as DB from './db.js';
import { Err, esc } from './util.js';
import { sendTo, siteUrl, TITOLO } from './tg.js';

const ALFABETO = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'; // senza caratteri ambigui

export function passwordCasuale(n = 10) {
  let s = '';
  for (let i = 0; i < n; i++) s += ALFABETO[crypto.randomInt(ALFABETO.length)];
  return s;
}
const hash = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');

export function creaCred(pw, mustChange = true) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { salt, hash: hash(pw, salt), must_change: mustChange };
}
export function verificaPw(cred, pw) {
  if (!cred || typeof pw !== 'string') return false;
  const a = Buffer.from(hash(pw, cred.salt));
  const b = Buffer.from(cred.hash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function controllaNuovaPw(pw) {
  if (typeof pw !== 'string' || pw.length < 8) throw new Err('La nuova password deve avere almeno 8 caratteri.');
  if (pw.length > 100) throw new Err('Password troppo lunga.');
}

// Assegna una nuova password casuale (da cambiare al primo accesso). Ritorna la password in chiaro.
export async function impostaPwCasuale(x) {
  const pw = passwordCasuale();
  x.cred = creaCred(pw, true);
  await DB.saveDip(x);
  return pw;
}

// Invia le credenziali in privato dal bot (se il dipendente ha un ID Telegram noto)
export async function inviaCredenziali(x, pw, reset = false) {
  if (!x.user_id) return false;
  const url = siteUrl();
  const id = await sendTo(
    x.user_id,
    `${TITOLO}\n\n🔑 <b>${reset ? 'NUOVA PASSWORD' : 'CREDENZIALI GESTIONALE'}</b>\n\n` +
    `${url ? `🌐 <b>Sito:</b> ${esc(url)}\n` : ''}👤 <b>Username:</b> <code>${esc(x.nick)}</code>\n🔒 <b>Password:</b> <code>${esc(pw)}</code>\n\n` +
    '⚠️ Al primo accesso dovrai scegliere una nuova password.');
  return !!id;
}

// Blocco anti tentativi ripetuti: 8 errori ogni 15 minuti per username
export async function tentativi(nick) {
  const k = 'zd:fail:' + String(nick).toLowerCase();
  const n = Number((await DB.cmd('GET', k)) || 0);
  if (n >= 8) throw new Err('Troppi tentativi: riprova tra 15 minuti.', 429);
  return k;
}
export async function tentativoFallito(k) {
  await DB.pipeline([['INCR', k], ['EXPIRE', k, '900']]);
}
export const tentativiReset = (k) => DB.cmd('DEL', k);
