# Changelog

## 0.3.0-p2 — 21 dicembre 2026

P2 cumulativa sopra P0/P1, senza pubblicazione. Schema utente v3 → v4 con migrazione senza perdita da legacy/P0/P1.

### Novità
- Banca dati ampliata a 460 domande/concetti distinti: 60 per ciascuna materia core, 80 inglese operativo, 80 informatica pratica; 48 casi, 18 nuovi a bivi nativi.
- Profili esame breve/standard/intensivo/personalizzato con editor, penalità, distribuzione separabile, import/export e snapshot storico; preset ancora ipotetici in assenza di criteri ufficiali pubblicati.
- PWA installabile/offline con manifest, icone maskable, service worker versionato, cache JSON/PDF, update prompt e fallback.
- Urna orale, audio locale facoltativo, simulazione orale completa e casi a bivi con rubrica/debrief.
- Gamification personale: XP anti-abuso, gradi, badge, mappa Cagliari, missioni settimanali, serie con recupero, record e sfide asincrone locali.
- Test estesi a contenuti 460/48, migrazioni, profili, orale, bivi, gamification e PWA statica.

## 0.2.0-p1 — 21 dicembre 2026

Motore didattico sopra la P0, senza pubblicazione. Schema utente v2 → v3 con migrazione senza perdita (stato locale P0 e backup P0 accettati; import legacy invariato).

### Novità
- Diagnosi facoltativa/saltabile/ripetibile: 14 attività, risultati per materia, seeding prudente.
- Missione quotidiana adattiva 5/10/15/20 minuti (default 15), obiettivo 6 giorni/settimana modificabile, composizione senza duplicati (ripassi, nuovi/fragili, trabocchetti, mini-caso, micro-inglese), ripresa, storico, riposo settimanale non punitivo.
- Ripasso programmato trasparente: errore coda breve+1g, incerto 1g, abbastanza sicuro 3g, sicuro 7→14→30g; lapse, tetto giornaliero/redistribuzione arretrati, date Europe/Rome.
- Padronanza concetto/materia/argomento (7 stati), accuratezza recente/storica, calibrazione sicurezza, argomenti deboli, readiness qualitativa prudente.
- Piano di studio (minuti/giorni/data obiettivo facoltativa), prossima azione, vista settimana.
- Feedback con fonte e sezione dispensa/prontuario; segnalazione possibile errore con nota locale copiabile/esportabile; cronologia tentativi/missioni/diagnosi/simulazioni.
- Accessibilità: testo, contrasto elevato, riduzione animazioni. Nessun account/backend/notifiche/tracciamento; niente mappa/badge/XP P2.
- Materiali: 5 dispense riscritte e verificate sulle fonti ufficiali + nuove Dispensa 6 Inglese operativo e Dispensa 7 Informatica pratica; 43 sezioni HTML/PDF collegate a 94 domande e 30 casi, prontuario unico.
- Test estesi: regressioni P0, migrazione P0→P1, diagnosi, missioni vuoto/importato/arretrati, SRS/date, statistiche/piano, link lezione, smoke.

## 0.1.0-p0 — 21 dicembre 2026

Prima versione unificata CagliariGPG pronta per revisione e pubblicazione su GitHub Pages.

### Contenuti

- Deduplicati 500 record legacy in 94 concetti distinti: 68 dalla Base e 26 dall’Avanzata.
- Separati inglese operativo e informatica.
- Verificate le domande sulle fonti normative o didattiche dichiarate in ciascun record.
- Riscritti distrattori e spiegazioni per ridurre l’indizio dell’opzione più lunga.
- Deduplicati i casi: 24 Base + 6 Avanzata realmente nuovi.
- Prontuario unico e ricercabile; collegate le cinque dispense PDF.
- Rimossi conteggi gonfiati e scadenza domanda già superata.

### Dati e compatibilità

- Mappa completa dei 500 ID legacy verso concetti e opzioni stabili.
- Importazione JSON legacy con conferma edizione, anteprima, unione, sostituzione protetta, annullamento e idempotenza.
- Schema utente locale versione 2 con tentativi, sicurezza, tempi e stato per concetto.
- Backup nuovo formato con metadati e checksum SHA-256.

### Studio e simulazione

- Quiz per materia, nuovi, errori/fragili, trabocchetti e segnalibri.
- Opzioni mescolate a ogni tentativo e domande riprovabili in nuove sessioni.
- Simulazione ipotetica 30 domande/35 minuti, stratificata e senza concetti ripetuti.
- Timer, navigazione, contrassegni, autosave, ripresa, consegna bloccata e report per materia.
- Profilo prova configurabile per l’aggiornamento alle modalità ufficiali.

### Limiti

- Banca dati iniziale di 94 concetti.
- Niente account, backend, notifiche, tracciamento, PWA offline completa o gamification evoluta.
- Pubblicazione subordinata a revisione finale.
