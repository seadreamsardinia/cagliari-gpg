# CagliariGPG P2.1 completa

Web app statica, mobile-first, installabile e offline per prepararsi al concorso per Guardia Particolare Giurata del Comune di Cagliari. La P2.1 contiene integralmente P0, P1 e P2 e corregge i rilievi dell'audit pre-consegna, inclusi i residui di roadmap. Nessun account, backend, notifica o tracciamento: progressi e registrazioni restano sul dispositivo.

Versione app: **0.3.1-p2.1** · Schema dati utente: **v4** (invariato rispetto alla P2: aggiornamento senza perdita di progressi).

## Contenuti

- **460 domande/concetti distinti**: TULPS/DM 269 60, penale/procedura 60, TUEL 60, amministrativo 60, privacy 60, inglese operativo 80, informatica pratica 80. ID e conceptId invariati rispetto alla P2.
- **48 casi operativi distinti**, tutti con rubrica e **bivi nativi per tutti i 48** (96 nodi); scelte mescolate a ogni tentativo, posizione/lunghezza della scelta migliore non deterministiche.
- Cue di lunghezza monitorati dal validatore in entrambe le direzioni, pari merito inclusi: più-lunga inclusiva 142/460 (30,9%), più-corta inclusiva 129/460 (28,0%), ogni materia ≤35%.
- 7 dispense aggiornate P2.1, **72 pagine**, 43 sezioni ricercabili collegate a domande/casi con pagina PDF corretta.
- Mappa completa dei 500 ID legacy e recupero JSON Base/Avanzata, più rilevamento guidato delle chiavi legacy sullo stesso dominio (mai import automatico).

## Studio, simulazioni, orale

- Onboarding primo avvio con importazione legacy evidente; diagnosi, missione quotidiana 5/10/15/20 minuti, ripasso programmato, padronanza/statistiche e piano settimanale.
- Quiz riprovabile, opzioni mescolate, sicurezza dichiarata (nessuna preselezione), fonti con etichetta visibile e sezione dispensa.
- **Ascolto inglese** con sintesi vocale del dispositivo (voce/velocità, fallback dichiarato) in laboratorio, quiz e orale; contenuti inglesi con `lang="en"`.
- **Informatica interattiva**: ordinamento di azioni e scenari sequenziali con progresso e XP anti-abuso.
- Preset breve/standard/intensivo e profilo personalizzato; avvisi timer a 5 e 1 minuto, controllo scadenza al ritorno in primo piano. I preset restano **ipotetici** finché Comune/InPA/Commissione non pubblicano numero quesiti, durata, distribuzione e penalità; un profilo importato dichiarato "ufficiale" è etichettato come dichiarato, non verificato.
- Urna orale con preparazione/esposizione, niente scaletta prima del tentativo, ripresa con fase e tempi; audio facoltativo solo locale, scarto reale, microfono fermato a ogni uscita, limiti durata/dimensione, mai nel backup.
- Gamification personale con XP anti-farming (sottotetti per attività, durate minime, diagnosi/missione non farmabili), gradi, badge, mappa, missioni settimanali, serie con recupero e sfide locali.

## Dati, sicurezza, compatibilità

- Import backup/legacy/profili/challenge con validazione profonda e normalizzazione: limiti di dimensione/stringhe/array/date, chiavi pericolose rifiutate, escaping sistematico, niente HTML injection né crash persistenti. Il checksum è integrità, non autenticità dell'origine.
- Merge sicuro con anteprima; XP dichiarati senza eventi limitati (+400 max non verificabili), tetto giornaliero applicato anche agli import.
- Recupero automatico da chiavi P1/P0 se la v4 è corrotta (copia diagnostica conservata); errori di quota senza falsi successi; multi-tab con merge; reset completo di tutte le chiavi `cagliari_gpg_*` dopo backup preventivo.
- Backup non cifrato: l'app avvisa di custodirlo; nome file con data Europe/Rome. Audio escluso dal backup.
- Tema chiaro/scuro/automatico, contrasto elevato, testo grande uniforme, movimento ridotto, navigazione leggibile, pattern tab corretto, link esterni segnalati.

## PWA offline

Manifest e icone 192/512/maskable con percorsi relativi; service worker `cagliari-gpg-p2-1-v1` resiliente: precache per singolo asset con controllo `response.ok`, un 404 opzionale non blocca l'installazione, shell critica incompleta mantiene la versione precedente (niente combinazioni miste), aggiornamento solo dopo conferma e salvataggio riuscito. Barre di progresso compatibili con la CSP senza indebolirla.

## Aggiornamento del repository esistente

Vedi `GUIDA-AGGIORNAMENTO.md`: sostituire il contenuto del repository `cagliari-gpg` con il contenuto di questa cartella (non la cartella stessa), senza toccare il repository della vecchia app. I progressi sul telefono non dipendono dai file del repository e restano intatti; esportare comunque un backup prima dell'aggiornamento.

`tests/` e `tools/` restano nel pacchetto per manutenzione e trasparenza (validatore e regressioni rieseguibili); non contengono segreti né dati personali. Se si preferisce un repository pubblico minimale, possono essere rimossi dopo l'aggiornamento senza effetto sull'app, conservandone una copia locale.

## Validazione e test

```bash
python3 tools/validate-content.py .
node tests/run-tests.mjs
node tests/p21-regressions.mjs
node --check assets/app.js
node --check service-worker.js
```

Rapporti: `tests/p21-corrections-report.md` (mapping audit→fix→test), `tests/test-report.md`, `tests/content-validation-report.md`, `tests/official-exam-research.md`. Checklist telefono: `CHECKLIST-COLLAUDO.md`.

## Limiti noti

- Modalità ufficiali della prova non ancora pubblicate nelle fonti consultate: preset ipotetici.
- Regolamento interno, procedure Ente/Prefettura, piano di emergenza e criteri della Commissione non forniti; nessuna revisione legale esterna.
- Installazione PWA, offline reale, microfono, voci TTS e TalkBack richiedono collaudo sul telefono Android (checklist allegata); non dichiarati come testati in questo ambiente.
