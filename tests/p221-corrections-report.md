# Rapporto correzioni P2.2.1 — audit P2.2 → fix → test

> Documento storico della P2.2.1, superata dalla P2.3 “Semplice”: vedi `tests/p23-semplice-report.md`.

Versione **0.4.1-p2.2.1**, schema v5, cache `cagliari-gpg-p2-2-1-v1`. Pacchetto locale di revisione: **nulla pubblicato dall’agente**.

Destinazione decisa da Piergiorgio: sovrascrittura del repository esistente **`seadreamsardinia/cagliari-gpg`** (app più recente, attualmente P2.1), sito **https://seadreamsardinia.github.io/cagliari-gpg/**. La vecchia app/repository `seadreamsardinia/cagliari-gpg-concorso` sarà eliminata da Piergiorgio solo dopo verifica P2.2.1 online/funzionante in `cagliari-gpg`. Il figlio riparte da zero, senza migrazione P2.1, esclusivamente su tablet Android.

| Audit | Correzione P2.2.1 | Regressione/probe |
|---|---|---|
| P0.1 Da consolidare/needsReview | Fragilità separata da ripasso ravvicinato; sicurezza 1/2/3 corretta non blocca; dettaglio fragili/soglia 25%/eccesso/azione | `p221-regressions` 1–2: 460 corretti ×3, 43 confermate, 48 casi ⇒ 43/43, 100%, stima 0 per sicurezza 1–4; fragilità vera resta Da consolidare |
| P1.1 partenza da zero | Onboarding/Home/guide senza recupero in primo piano; chiave P2.2.1 separata; dati precedenti rilevati non caricati/cancellati; conferma/reset mirato e verifica 0%, 0/43, 43 da iniziare | Test 3 + checklist/guida |
| P1.2 stima sessioni | Unità lavoro concetti/lezioni/casi, floor matematico, ritmo reale robusto; da zero 15′ 66–103 | Test 4 |
| P1.3 tetto ripassi | Tetto sostanziale review-like anche filler; nessun dovuto ⇒ items vuoti, motivo e UI disabilitata | Test 5: 40 scaduti, cap rispettato 5/15/30′ |
| P1.4 ripresa | Simulazione submitted ignorata; attività realmente aperte e alternative multiple | Test 6 |
| P1.5 casi | Seen/attempted/review/completed distinti; Da ripassare/sola lettura/bivi insufficienti-critici non completano; peso casi proporzionato; filler etichettati completamento | Test 7: singolo caso inglese 1,5% materia |
| P1.6 percentuale | Avanzamento ponderato ~30/55/fino 15, un decimale, cap 99,9 con residui, conteggi grezzi e categorie concetti | Test 8 |
| P1.7 dati futuri | Snapshot rotanti A/B, readback, corrupt rotante, tetti/budget ridotti, trim solo storico pesante, backup dimensione/avviso | Test 9 |
| P1.8 import sessione/diagnosi | Index clamp, risultati validati contro item, conteggi ricalcolati, niente XP/auto-completamento | Test 10 |
| P1.9 multi-tab | Rilettura esterno, merge in save/commit merge, annullamento sostituzione/reset/undo se altra scheda ha lavoro, storage busy completo | Test 11 statico/core |
| P1.10 bivi/TTS | Rimossi “senza attendere indicazioni” e “subito, ora”, label ripetute contenute, feedback non ripetitivi; TTS/lang da classificazione stem/opzioni | Test 12 + validatore |
| P1.11 pubblicazione | Guida sovrascrittura `cagliari-gpg`, confronto root P2.1 ed eliminazione solo residui non più nel pacchetto, root attesa, commit/deployment, titolo/badge, offline, reset 0%, `cagliari-gpg-concorso` eliminata solo dopo verifica | Test 13 |

## Verifiche da eseguire sul pacchetto finale

- Validatore contenuti.
- `node tests/run-tests.mjs`
- `node tests/p21-regressions.mjs`
- `node tests/p22-regressions.mjs`
- `node tests/p221-regressions.mjs`
- `node --check assets/app.js`
- `node --check service-worker.js`
- Smoke HTTP locale.
- ZIP estratto e test rieseguiti.
- P2.2 originale/ZIP intatti; nessun backup personale/audio nel pacchetto.

Gli esiti numerici finali sono riportati nella consegna al parent e devono coincidere con l’esecuzione sul pacchetto ZIP estratto.

## Residui onesti

- Collaudo tablet Android reale ancora necessario: installazione, offline/modalità aereo, portrait/landscape, reset 0%, TTS, microfono, TalkBack, PDF, backup/import reali.
- Preset simulazione ipotetici finché modalità ufficiali non pubblicate.
- Backup non cifrato, da conservare fuori dal tablet.
- Nessuna revisione legale esterna completa; regolamento interno/procedure Ente-Prefettura/criteri Commissione non forniti.
- Warning validatore non bloccante: flag trabocchetto su 38/60 domande penale.
- Pubblicazione e successiva eliminazione di `cagliari-gpg-concorso` restano gesti di Piergiorgio dopo revisione/verifica.
