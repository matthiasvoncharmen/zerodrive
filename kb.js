// Tastiere inline dei messaggi nel gruppo Gestione (stesse del bot originale).
export const Btn = (text, callback_data) => ({ text, callback_data });
export const Kb = (rows) => ({ inline_keyboard: rows });
export const kbRif = (id, stato) => {
  const ann = [Btn('❌ Annulla', `mot:r:${id}`)];
  if (stato === 'attesa') return Kb([[Btn('🟡 Prendi in carico', `presa:${id}`)], ann]);
  if (stato === 'preso') return Kb([[Btn('✅ Segna completato', `fatto:${id}`)], ann]);
  return null;
};
export const kbTra = (id, stato) => {
  const ann = [Btn('❌ Annulla', `mot:t:${id}`)];
  if (stato === 'attesa') return Kb([[Btn('🟡 Prendi in carico', `tpresa:${id}`)], ann]);
  if (stato === 'preso') return Kb([[Btn('✅ Segna completato', `tfatto:${id}`)], ann]);
  return null;
};
export const kbCol = (id, colloquio) => {
  if (colloquio === 'attesa') return Kb([[Btn('🟡 Prendi in carico colloquio', `cpresa:${id}`)]]);
  if (colloquio === 'preso') return Kb([[Btn('✅ Approva', `capprova:${id}`), Btn('🔄 Rinvia', `mot:c:${id}`)]]);
  return null;
};
export const kbLink = (id, stato = 'attesa') => (stato === 'attesa'
  ? Kb([[Btn('✅ Conferma', `clok:${id}`), Btn('❌ Rifiuta', `mot:l:${id}`)]]) : null);
// tastiera giusta in base al tipo di record
export function kbAuto(rec) {
  if (rec.carburante) return kbRif(rec.id, rec.stato);
  if (rec.nick1) return kbTra(rec.id, rec.stato);
  if (rec.colloquio !== undefined) return kbCol(rec.id, rec.colloquio);
  if (rec.username !== undefined && rec.nome !== undefined) return kbLink(rec.id, rec.stato);
  return null;
}
