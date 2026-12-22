# CagliariGPG P2.2 — report Percorso libero

> Documento storico della versione indicata; per P2.2.1 vedi `tests/p221-corrections-report.md`.


Versione app **0.4.0-p2.2**, schema dati **v5**, service worker cache **cagliari-gpg-p2-2-v1**.

## Perché questa versione

Il figlio di Piergiorgio è turnista e userà l’app esclusivamente su tablet Android. Non può seguire un programma regolare: deve poter iniziare una nuova lezione o riprendere una lezione in qualunque momento, tenendo sotto controllo progressi e distanza dal completamento del corso.

La P2.2 cambia quindi il centro dell’esperienza, senza buttare contenuti, progressi o protezioni P2.1.

## Cosa cambia

### Home percorso libero

- Azioni grandi: **Riprendi da dove eri rimasto** quando esiste attività/lezione in corso, altrimenti **Inizia la prossima lezione**; **Nuova lezione** sempre disponibile.
- Durate libere **5/10/15/20/30 minuti**, avviabili in qualunque momento e più volte al giorno.
- Nessun “Missione di oggi”, obiettivo 6 giorni/settimana, serie/streak, recupero giorno saltato o linguaggio di ritardo/debito in primo piano.
- XP/badge/mappa restano in Progressi come motivazione facoltativa; bonus sessione XP una volta al giorno e anti-farming preservati.
- Ripassi suggeriti con tetto per sessione in ogni modalità; gli altri restano suggerimenti, non arretrati.

### 43 lezioni

Le 43 sezioni delle 7 dispense diventano lezioni ordinate per materia: TULPS 6, penale 7, TUEL 6, amministrativo 6, privacy 6, inglese 6, informatica 6. Ogni lezione mostra stato, materia, titolo, concetti affrontati/totali, consolidati, casi svolti/totali, ultima attività, cosa manca e azione Apri/Inizia/Riprendi/Rivedi. La scelta libera è sempre possibile; “Nuova lezione” propone la prossima non iniziata nel percorso consigliato.

Stati: **Da iniziare**, **In corso**, **Completata**, **Da consolidare**.

### Criteri di completamento lezione

Una lezione è completata solo se:

1. lo studente conferma esplicitamente **“Ho studiato questa sezione”**;
2. ha affrontato almeno il **70% dei concetti collegati**;
3. almeno il **60% dei concetti affrontati** ha almeno una risposta corretta;
4. ha svolto i casi collegati richiesti: **20% arrotondato per eccesso, minimo 1, massimo 3**, se presenti.

Se i criteri sono raggiunti ma oltre il **25% dei concetti** è fragile/da verificare, lo stato è **Da consolidare** e la lezione conta **0,75**. Aprire pagina/PDF segna solo “vista/in corso”; visto, completato e consolidato/padroneggiato restano distinti.

### Distanza dal completamento

Home e Progressi mostrano percentuale complessiva, lezioni completate/totali e rimanenti, concetti incontrati/consolidati/da consolidare, casi svolti/totali e rimanenti, percentuali per le 7 materie e stima prudente in sessioni.

Formula: materie con casi **50% lezioni + 35% concetti consolidati/padroneggiati + 15% casi**; materie senza casi **60% lezioni + 40% concetti**. La stima usa lavoro restante e ritmo reale mediano se esistono almeno 3 sessioni completate; altrimenti dichiara l’assunzione e dà un intervallo. Nessuna data promessa.

Readiness/preparazione resta separata dal completamento. I preset simulazione restano ipotesi finché le modalità ufficiali non sono pubblicate.

### Dati e tablet

- Schema v5: `lessonProgress`, `course`, `preferredSessionMinutes`; sessioni con `sessionKind`, `lessonId`, `subject`.
- Migrazione lossless da v2/v3/v4; sanitizzazione, import/export, merge e reset gestiscono i nuovi campi; chiavi pericolose e valori ostili normalizzati/scartati.
- Vecchie chiavi locali non cancellate automaticamente; nessun backup personale nel pacchetto.
- Layout tablet portrait/landscape, contenuto fino a 1080 px, azioni principali min-height 64 px, badge P2.2 visibile sopra 420 px, manifest orientamento libero.

## Cosa resta uguale

- 460 domande/concetti distinti e 48 casi a bivi nativi.
- 7 dispense, 43 sezioni, fonti, spiegazioni distrattori e mappe complete.
- Import legacy Base/Avanzata e rilevamento guidato stesso dominio.
- Backup checksum, validazione import, audio locale con scarto reale, TTS inglese, informatica interattiva, urna/simulazione orale, tema scuro e accessibilità P2.1.
- Nessun account/backend/notifiche/tracciamento; PWA offline con update controllato.

## Verifiche eseguite

- Validatore contenuti: **superato** — 460 domande, 48 casi bivi nativi, 7 dispense/72 pagine, 500 mapping legacy, opzione più lunga stretta 108/460 = 23,5%; unico warning non bloccante: flag trap su 38/60 domande penale.
- Test esistenti adattati: **29/29 superati**.
- Regressioni P2.1 preservate: **59/59 superate**.
- Regressioni P2.2 nuove: **14/14 superate** — percorso 43 lezioni, criteri vista/conferma/completamento/da-consolidare, percentuali, stima, nuova lezione/ripresa, sessioni 5–30 e multiple, tetto ripassi, migrazione v4→v5, backup merge, import malevolo, XP anti-farming, PWA/tablet/testi.
- `node --check assets/app.js` e `node --check service-worker.js`: superati.
- Smoke HTTP locale e ZIP estratto: verificati prima della consegna; numeri finali nel report al parent.

## Limiti onesti e collaudo richiesto

- Preset simulazione ancora ipotetici finché Comune/InPA/Commissione non pubblicano numero quesiti, durata, distribuzione e penalità.
- Regolamento interno, procedure Ente/Prefettura, piano emergenza e criteri Commissione non forniti; nessuna revisione legale esterna completa.
- Backup non cifrato per scelta architetturale statica: conservarlo fuori dal tablet e non caricarlo nel repository pubblico.
- Da provare sul tablet reale: installazione, aggiornamento da P2.1 con progressi presenti, offline/modalità aereo, portrait/landscape, nuova lezione/ripresa, sessioni multiple, conferma studio/criteri, percentuali, import/backup, TTS, audio, TalkBack, simulazione/orale/casi.
- I test automatici non sostituiscono il collaudo sul dispositivo né la pubblicazione GitHub da parte di Piergiorgio.
