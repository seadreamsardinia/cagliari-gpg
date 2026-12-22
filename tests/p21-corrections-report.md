# CagliariGPG P2.1 — Rapporto correzioni (audit → fix → test)

> Documento storico della versione indicata; per P2.2.1 vedi `tests/p221-corrections-report.md`.


Data: 21 dicembre 2026 · Versione: 0.3.1-p2.1 · Schema dati: v4 invariato.
Base: audit pre-consegna P2 (NO-GO consegna definitiva) + roadmap v1.1 residui Fase 0–5.
Verifiche rieseguite dal coordinatore sul pacchetto finale: validatore contenuti, 29 test esistenti adattati, 59 regressioni P2.1 (`tests/p21-regressions.mjs`), `node --check` app/service worker, smoke HTTP locale, ZIP estratto con test rieseguiti. Non dichiarati: collaudo Android reale, installazione/offline reale, microfono/TTS/TalkBack reali (checklist in `CHECKLIST-COLLAUDO.md`).

## Mapping

| Audit / roadmap | Correzione P2.1 | Test |
|---|---|---|
| P0-1 import HTML injection/crash persistente | `sanitizeState` campo-per-campo, limiti, clamp, `__proto__` rifiutato, escaping sistematico, `safeUrl` https, checksum = integrità non autenticità | Regressioni A1–A6, D1, E1–E3 |
| P0-2 audio scartato ricompare, microfono non fermo | Token anti-resurrezione, chunk ignorati dopo scarto, stop tracce a ogni uscita, anti-doppio-avvio, limiti 360 s/10 MB | F1 (mock/invarianti), F2 |
| C-P1-1 bivi prevedibili 36/36 | Bivi nativi 48/48 (96 nodi), posizione migliore 32/32/32, più-lunga 32/96, prima+più-lunga 0; shuffle per tentativo anche fallback, fallback senza cue inverso | G1–G4, validatore |
| C-P1-2 cue lunghezza | Ribilanciamento privacy/TULPS più-corta e amministrativo/informatica più-lunga inclusiva; validatore ranghi/pari merito per materia ≤35% entrambe le direzioni (totale 30,9% / 28,0%) | G5, validatore |
| C-P1-3 `q.penale.p2-040` fuorviante | Riscritta distinguendo relazione interna (libera valutazione) e verbale art. 255 Reg. TULPS (fede fino a prova contraria), fonte primaria Gazzetta | G6 |
| C-P1-4 fonti amministrativo invisibili | 49 fonti con label/type/ancore articolo; validatore fonti renderizzabili; fonti generiche migliorate (112 nazionale, LearnEnglish, EUR-Lex ancorato) | H1–H3 |
| C-P1-5 dispense non allineate | Integrazioni in 43 sezioni, PDF rigenerati v2.1, 72 pagine, pagine/link/lessonRef validati | H4, validatore |
| Legacy stesso dominio assente | `detectLegacyStorage` Base/Avanzata/hub, proposta guidata, conferma edizione, mai automatico, chiavi intatte | J1–J2 |
| Storage corrotto/quota/merge/multi-tab/reset | Cascata v4→v3→v2 con copia diagnostica, commit transazionale, merge per id con anteprima, XP dichiarati limitati, listener storage, reset completo `cagliari_gpg_*` con backup preventivo | I1–I5, A4–A5, O6 |
| Legacy bordi (extra, duplicato blocca nuovo) | `rawPayload` minimizzato, fingerprint su payload minimizzato, duplicato saltato, anteprima sostituzione completa | B1–B4 |
| Service worker/CSP | Precache singolo asset `response.ok`, shell critica atomica nel senso anti-mix, cache `cagliari-gpg-p2-1-v1`, update controllato/`registration.update()`, barre senza stili inline | L1–L3 |
| Timer/orale/XP farming/profilo dichiarato | Avvisi 5/1 min, scadenza in primo piano, orale senza reveal prematuro e ripresa fase/tempi, readiness da profilo, sottotetti/durate minime/diagnosi-missione anti-farming, "ufficiale dichiarato" | O1–O7, C3, M4 |
| TTS inglese assente | Lab ascolto voce/velocità/fallback, ascolto in quiz/orale, `lang="en"` | K1 |
| Informatica solo MCQ | 4 ordinamenti + 4 scenari interattivi con XP anti-abuso | K2 |
| Tema scuro/a11y residui | Tema auto/light/dark + contrasto, testo uniforme, nav leggibile, tab pattern/frecce, link esterni ↗, sicurezza non preselezionata, onboarding | K3–K4 |
| Migrazione/backup | Schema v4 invariato, P2→P2.1 lossless e idempotente, backup v2/v3/v4, schema futuro rifiutato, round-trip, audio escluso, data Europe/Rome, avviso in chiaro | M1–M3, N1–N3 |
| Documentazione post-pubblicazione | README/CHANGELOG P2.1, guida aggiornamento repository esistente, checklist collaudo; tests/tools mantenuti consapevolmente (nessun segreto) | Revisione documenti |

## Residui onesti

- Preset simulazione ancora ipotetico: numero quesiti, durata, distribuzione e penalità ufficiali non risultano pubblicati; aggiornare quando Comune/InPA/Commissione li pubblicheranno.
- Regolamento interno, procedure Ente/Prefettura, piano emergenza e criteri Commissione non forniti; nessuna revisione legale esterna completa.
- Collaudo reale Android/Chrome (installazione, offline, update P2→P2.1, microfono, voci TTS, TalkBack, import reali) da completare con la checklist prima dell'uso stabile.
- Backup non cifrato per scelta architetturale statica: mitigato da avviso esplicito e custodia fuori dal telefono.
- XP dichiarati senza eventi sono limitati (+400) ma non "provati": accettabile per app personale offline; padronanza/readiness restano ancorate a evidenze di studio.
- Warning validatore: flag `trap` su 38/60 domande penale, significato didattico ridotto (non bloccante).
