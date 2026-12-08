// Costanti del gestionale: stesse regole e stessi gradi del bot Telegram.

export const OWNER_IDS = new Set(
  (process.env.OWNER_IDS || '7775487300').split(',').map((s) => Number(s.trim())).filter(Boolean)
);
export const GESTIONE_CHAT_ID = Number(process.env.GESTIONE_CHAT_ID || '-1004379371468');
export const DIPENDENTI_CHAT_ID = Number(process.env.DIPENDENTI_CHAT_ID || '-1003981761882');

// Livelli: dipendente=1, responsabile=2, manager=3, dealer=4, vice=5, direttore=6
export const LV = {
  MIN_COLLOQUI: 2,      // Responsabile+  -> prendere in carico e completare i colloqui
  MIN_STAT_ALTRI: 3,    // Manager+       -> statistiche generali e dei singoli dipendenti
  MIN_RIFORNIMENTI: 3,  // Manager+       -> prendere in carico i rifornimenti
  MIN_COLLEGAMENTI: 3,  // Manager+       -> approvare i collegamenti account
  MIN_TRASFERIMENTI: 4, // Dealer+        -> prendere in carico e completare i trasferimenti
  MIN_ASSUNZIONI: 5,    // Vice Direttore+-> assumere, licenziare, gradi, modifiche
  MIN_ARCHIVIO: 5,      // Vice Direttore+-> archivio completo e storico dipendenti
  MIN_SETTIMANA: 5,     // Vice Direttore+-> iniziare / terminare la settimana
  MIN_TURNI: 2,         // Responsabile+  -> riepilogo e statistiche dei turni
};

export const RUOLO = {
  dir: { emoji: '🦁', titolo: 'DIRETTORE', nome: 'Direttore', lv: 6 },
  vice: { emoji: '🐼', titolo: 'VICE DIRETTORI', nome: 'Vice Direttore', lv: 5 },
  dealer: { emoji: '🐬', titolo: 'DEALER', nome: 'Dealer', lv: 4 },
  man: { emoji: '🐥', titolo: 'MANAGER', nome: 'Manager', lv: 3 },
  resp: { emoji: '🐷', titolo: 'RESPONSABILI', nome: 'Responsabile', lv: 2 },
  dip: { emoji: '🐒', titolo: 'DIPENDENTI', nome: 'Dipendente', lv: 1 },
};

// Turni cassa (orari RP, in minuti dalla mezzanotte)
export const TURNI = {
  mat: { emoji: '🌅', nome: 'Mattutino', ini: 9 * 60, fin: 14 * 60 },
  pom: { emoji: '🌇', nome: 'Pomeridiano', ini: 16 * 60, fin: 21 * 60 },
};
export const CASSE = [1, 2];
export const FINESTRA_TURNO = true;
export const TURNO_ANTICIPO_MIN = 30;

export const CARB = {
  benzina: { emoji: '🟢', nome: 'Benzina' },
  diesel: { emoji: '🟡', nome: 'Diesel' },
};
export const TIPI = { ldl: 'LDL', vip: 'Lavoro VIP', conc: 'Concorso' };
export const GIORNI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];

export const LOG_TIPI = {
  col_reg: ['📝', 'Colloquio registrato'],
  col_presa: ['🟡', 'Colloquio preso in carico'],
  col_rinv: ['🔄', 'Colloquio rinviato'],
  col_appr: ['✅', 'Assunzione approvata'],
  col_rif: ['❌', 'Colloquio rifiutato'],
  lic: ['🔥', 'Licenziamento'],
  grado: ['🏷', 'Cambio grado'],
  coll: ['🔗', 'Account collegato'],
  turno_ann: ['🗑', 'Turno annullato'],
};

// Quello che serve anche al frontend
export const CLIENT_CONSTS = { LV, RUOLO, TURNI, CASSE, CARB, TIPI, GIORNI, LOG_TIPI };
export const NON_DIP_BOT = '🚫 Non sei un dipendente ZeroDrive e non puoi utilizzare questo bot.';
export const NON_DIP = 'Non sei un dipendente ZeroDrive e non puoi utilizzare questo sito.';
