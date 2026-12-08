# ZeroDrive · Gestionale web

Stesse funzioni del bot Telegram (rifornimenti, trasferimenti, colloqui/assunzioni, collegamento account,
segnalazioni, statistiche, turni cassa con co-firma, archivio settimane, storico, gestione dipendenti,
lista pubblica, ora RP), con gli stessi permessi per grado. Le sezioni non consentite sono nascoste.
L'owner (ID 7775487300) vede tutto.

## Pubblicare su Vercel (circa 10 minuti)
1. Carica questa cartella su un repository GitHub e importalo su vercel.com ("Add New → Project"). Nessun build da configurare.
2. In Vercel: **Storage → Create → Upstash Redis** (piano gratuito) e collegalo al progetto: imposta da solo `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
3. In **Settings → Environment Variables** aggiungi (vedi `.env.example`):
   - `BOT_TOKEN` e `BOT_USERNAME` (il bot usato per il login e per le notifiche; senza @)
   - `SESSION_SECRET` = una stringa lunga casuale
   - `SITE_URL` = https://tuo-sito.vercel.app
4. Su BotFather: `/setdomain` → scegli il bot → inserisci il dominio del sito (senza https://). Serve per il pulsante "Accedi con Telegram".
5. Rifai il deploy. Alla prima apertura accedi con l'account owner.

## Il bot Telegram (ospitato sullo stesso Vercel)
Il bot è stato ricostruito dentro il sito (`lib/bot.js`, `api/tg.js`): stesso `/start` con i bottoni, rifornimenti, trasferimenti,
turni, statistiche, segnalazioni, archivio, storico, gestione dipendenti, collegamento account, bottoni e motivazioni nel gruppo Gestione,
`/dipendenti`, `/orarp`, `/oragioco`, `/myid`, `/chatid`, `/benzina`, `/diesel`. Usa **gli stessi dati del sito**: quello che fai da una parte compare subito nell'altra.
1. Su Vercel aggiungi `WEBHOOK_SECRET` (una stringa casuale, solo lettere e numeri) e rifai il deploy.
2. Apri una volta nel browser: `https://TUO-SITO/api/tg?setup=1&key=IL_TUO_WEBHOOK_SECRET` → deve rispondere `"ok":true`.
3. Spegni il bot Python: bot Python e webhook non possono funzionare insieme.

## Se il login con Telegram non funziona
Apri `https://TUO-SITO/api/auth?op=diag`: mostra se BOT_TOKEN e BOT_USERNAME corrispondono allo stesso bot e quale dominio inserire in `/setdomain`.

## Accesso
- **Username e password** (anche senza bot): quando registri un dipendente il sito genera una password casuale. Username = nick.
  Gli arriva in privato dal bot (se ha già un ID Telegram e ha avviato il bot), altrimenti ti viene mostrata una volta sola per consegnargliela.
  Al primo accesso deve scegliere una nuova password. Il **Direttore** può reimpostarla da Gestione → scheda dipendente → "Reimposta password" (nuova password casuale, da cambiare al primo accesso).
- **Telegram**: resta disponibile come alternativa (serve `BOT_USERNAME` e `/setdomain`).
- **Permessi completi**: sono legati al tuo ID Telegram (`OWNER_IDS`), non a una password: qualunque grado tu abbia in lista, hai accesso a tutto. Per essere riconosciuto entra almeno una volta con Telegram (o fatti collegare l'ID).
- Dopo 8 password errate l'username si blocca per 15 minuti.

## Note importanti
- Il sito ha un **database proprio** (Redis): non legge il `dati.json` del bot. Per questo conviene che
  i dipendenti vengano registrati dal sito. Puoi tenere il bot acceso o spegnerlo: il sito invia da solo le
  notifiche nei gruppi Gestione/Dipendenti e in privato (con lo stesso bot). Per non avere due sistemi
  che scrivono la lista dipendenti, spegni il bot quando passi al sito, oppure usa `TG_NOTIFY=0` per non inviare nulla.
- Se il token è stato esposto, rigeneralo con `/revoke` su BotFather e aggiornalo su Vercel.

## Prova in locale
`node dev/server.mjs` (database finto in memoria, accesso rapido) · test: `node dev/test.mjs`


## Accesso con Telegram (tramite bot)
Il pulsante «Accedi con Telegram» apre il bot, che chiede conferma in privato; poi il sito entra da solo. Non usa più il Login Widget (nessun /setdomain). Serve che il webhook sia attivo: apri `/api/tg?setup=1&key=WEBHOOK_SECRET`.
