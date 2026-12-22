# CagliariGPG P2.1 — Rapporto test

> Documento storico della versione indicata; per P2.2.1 vedi `tests/p221-corrections-report.md`.


Data: 21 dicembre 2026

## Validatore contenuti

```text
Concetti/domande: 460 (60×5 core + 80 inglese + 80 informatica)
Casi: 48 (a bivi nativi: 48, 96 nodi)
Dispense: 7, 72 pagine (11+11+10+10+11+9+10)
Mapping legacy: 500
Opzione più lunga corretta stretta: 108/460 = 23.5%
Cue inclusivi: più-lunga 142/460 = 30.9%, più-corta 129/460 = 28.0%, ogni materia ≤35%
Bivi: migliore posizione 32/32/32, più-lunga 32/96, prima+più-lunga 0/96
VALIDAZIONE SUPERATA (warning: trap penale 38/60)
```

## Test automatici

- `node tests/run-tests.mjs` → **29/29 superati** (regressioni P0/P1/P2 adattate a P2.1: badge, cache version, bivi nativi 48/48 con fallback su fixture, versione app).
- `node tests/p21-regressions.mjs` → **59/59 superati**: fuzz import backup/legacy/profili/challenge, escaping, audio mock/invarianti, cue/bivi, fonti, storage/quota/multi-tab/reset, legacy detection, TTS/informatica/tema/a11y statici, PWA/CSP, migrazione P2→P2.1 lossless, backup round-trip, timer/orale/XP anti-farming.
- `node --check assets/app.js` e `node --check service-worker.js` superati.
- Smoke HTTP locale e ZIP estratto con validatore/test rieseguiti: vedi rapporto correzioni e consegna.

## Non dichiarato come testato

Browser/dispositivo Android reale, installazione PWA, offline reale, update P2→P2.1 su GitHub Pages, microfono, voci TTS, TalkBack e backup legacy reali: da collaudare con `CHECKLIST-COLLAUDO.md`. GitHub non aggiornato: pubblicazione a cura di Piergiorgio dopo revisione.

## Aggiornamento P2.2 Percorso libero

- Validatore contenuti superato: 460 domande, 48 casi, 7 dispense, 500 mapping legacy; warning non bloccante trap penale 38/60.
- `node tests/run-tests.mjs`: 29/29 superati.
- `node tests/p21-regressions.mjs`: 59/59 superate.
- `node tests/p22-regressions.mjs`: 14/14 superate.
- Dettagli, criteri completamento e limiti: `tests/p22-percorso-libero-report.md`.
