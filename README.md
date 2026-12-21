# CagliariGPG P2 completa

Web app statica, mobile-first, installabile e offline per prepararsi al concorso per Guardia Particolare Giurata del Comune di Cagliari. La P2 contiene integralmente P0 e P1 e aggiunge espansione contenuti, profili esame, PWA, urna orale e gamification personale. Nessun account, backend, notifica o tracciamento.

## Contenuti

- **460 domande/concetti distinti**: TULPS/DM 269 60, penale/procedura 60, TUEL 60, amministrativo 60, privacy 60, inglese operativo 80, informatica pratica 80.
- ID delle 94 domande P0/P1 invariati; 366 nuove domande verificate su fonti ufficiali o didattiche affidabili, con spiegazioni dei distrattori e collegamento alla dispensa.
- **48 casi operativi distinti**, tutti con rubrica; 18 nuovi casi a bivi nativi e fallback a bivi dalla rubrica per gli altri.
- 7 dispense aggiornate P1, 63 pagine, 43 sezioni ricercabili e collegate a domande/casi.
- Mappa completa dei 500 ID legacy e recupero JSON Base/Avanzata.

## Studio e simulazioni

- Diagnosi, missione quotidiana 5/10/15/20 minuti, ripasso programmato, padronanza/statistiche e piano settimanale P1.
- Quiz riprovabile, opzioni mescolate, sicurezza, fonti e sezione dispensa.
- Preset breve/standard/intensivo e profilo personalizzato: numero, durata, punti corretta/errata/vuota, soglia, distribuzione per materia, inglese/informatica separati o esclusi, stato ipotesi/ufficiale, fonte/data/istruzioni.
- Import/export profili esame; storico simulazioni con snapshot del profilo usato.
- Al 21/12/2026 le fonti ufficiali consultate confermano scritta max 30 e soglia 21/30, ma **non** numero quesiti, durata, distribuzione o punteggi unitari/penalità: i preset restano ipotesi. Dettagli in `tests/official-exam-research.md`.

## Orale e casi a bivi

- Urna orale per materia, domanda, caso, inglese e informatica; preparazione ed esposizione configurabili, scaletta/modello dopo il tentativo, griglia, errori critici, riprogramma dei concetti deboli e storico.
- Registrazione audio facoltativa solo locale, con fallback e cancellazione; l'audio non viene caricato né incluso nel backup.
- Simulazione orale completa: materie, caso, inglese e informatica, con incrementi di riferimento max 1,5 punti ciascuno e report prudente.
- Casi a bivi con punteggi sicurezza/legalità/comunicazione/documentazione e debrief.

## Gamification personale

XP anti-abuso con tetti e rendimenti decrescenti, 7 gradi, badge, mappa stilizzata di Cagliari, missioni settimanali, serie con recupero, record personali e sfide asincrone tramite codice locale. Nessuna classifica pubblica e nessuna notifica. Suoni disattivati per impostazione predefinita; movimento ridotto rispettato.

## PWA offline

Manifest, icone 192/512/maskable, service worker versionato e cache di shell, CSS/JS, JSON, icone e PDF. Aggiornamenti proposti con conferma, fallback offline e istruzioni di installazione Android/iOS. Tutti i percorsi sono relativi e compatibili con sottopercorsi GitHub Pages.

## Dati e compatibilità

Schema utente v4. Stato locale e backup P0 v2/P1 v3 vengono migrati senza perdita; le vecchie chiavi non vengono cancellate. Import legacy Base/Avanzata invariato. Backup P2 con checksum SHA-256; audio escluso. Conservare periodicamente una copia del backup fuori dal telefono.

## Pubblicazione su GitHub Pages

1. Creare un repository GitHub, ad esempio `cagliari-gpg`.
2. Caricare **il contenuto** di questa cartella nella root del branch scelto, con `index.html` nella root.
3. Aprire **Settings → Pages**, scegliere **Deploy from a branch**, branch `main`, cartella `/ (root)`.
4. Aprire l'URL pubblicato da smartphone Android e verificare installazione, offline, quiz, orale, simulazione, PDF e importazioni.

Per prova locale usare un server HTTP, ad esempio `python3 -m http.server 8000` dalla cartella dell'app; non aprire soltanto `index.html` da file locale.

## Validazione e test

```bash
python3 tools/validate-content.py .
node tests/run-tests.mjs
node --check assets/app.js
node --check service-worker.js
```

Rapporti: `tests/test-report.md`, `tests/content-validation-report.md`, `tests/official-exam-research.md`, oltre ai rapporti P0/P1 conservati.

## Limiti noti

- Modalità ufficiali della prova non ancora pubblicate nelle fonti consultate: preset ipotetici.
- Regolamento interno, procedure dell'Ente/Prefettura, piano di emergenza e criteri della Commissione non forniti; checklist operative da confermare con disposizioni interne.
- Nessuna revisione legale esterna; inglese/informatica sono supporti didattici, non programma ufficiale dettagliato.
- PWA, audio e interfaccia richiedono prova finale su Android/Chrome e GitHub Pages pubblicato.
- Pubblicazione subordinata alla revisione di Piergiorgio.

## Checklist di revisione

Verificare su Android: installazione PWA e riapertura offline; importazione anteprima JSON reali e backup P0/P1; diagnosi e missione; simulazione con profilo personalizzato e penalità; urna orale con timer/audio; caso a bivi; mappa/badge/sfida; apertura PDF; backup P2 esportato e reimportato; leggibilità con testo ingrandito.
