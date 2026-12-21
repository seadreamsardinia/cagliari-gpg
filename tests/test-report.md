# CagliariGPG P2 — Rapporto test

Data: 21 dicembre 2026

## Validatore contenuti

```text
Concetti/domande: 460
Materie: {'tulps': 60, 'penale': 60, 'tuel': 60, 'amministrativo': 60, 'privacy': 60, 'inglese': 80, 'informatica': 80}
Casi: 48 (a bivi nativi: 18)
Dispense: 7 (schema lessons v3)
Mapping legacy: 500
Opzione più lunga corretta: 113/460 = 24.6%
VALIDAZIONE SUPERATA
```

Controlli aggiuntivi: conteggi target per materia, opzione più lunga ≤35% complessiva e per materia, ID/concept/stem/opzioni non duplicati, fonti HTTPS, lessonRef 460/460 e 48/48, mappe complete, rubriche casi, grafi bivi, profili esame, manifest/icone/service worker/offline e percorsi relativi.

## Test automatici Node: 29/29 superati

- Regressioni P0/P1: legacy Base/Avanzata/entrambi/conflitti/invalidi/null/array/corrotto/idempotenza/sostituzione/annullamento, backup, SRS/date, diagnosi, missioni, statistiche/piano, lessons/link.
- 200 simulazioni stratificate senza concetti ripetuti; punteggio/report.
- Migrazione P0 v2 e P1 v3 → P2 v4 senza perdita; XP migrato prudente una tantum, nessuna serie inventata.
- Profili esame: preset, inglese/informatica separabili/escludibili, penalità, validazione banca dati.
- Urna orale: estrazioni, timer, rubrica, errori critici, riprogramma deboli, simulazione orale completa.
- Casi a bivi: schema nativo, fallback rubrica, dimensioni punteggio, debrief, errori critici.
- Gamification: XP anti-abuso/tetti/diminishing, gradi, badge, mappa, missioni settimanali, recupero, sfide locali.
- PWA statica: manifest, icone PNG 192/512/maskable, service worker, offline, percorsi relativi.
- Scala reale 460 domande/48 casi: selezione, missione, diagnosi, orale, statistiche.
- `node --check assets/app.js` e `node --check service-worker.js` superati.

## Smoke HTTP locale

28 endpoint HTTP 200: pagina/offline/manifest/service worker, CSS/JS, 5 icone, 8 JSON, 7 PDF, README e CHANGELOG.

## Non dichiarato come testato

- Browser reale/dispositivo Android, installazione PWA, offline reale, update prompt e registrazione audio: non eseguiti in questo ambiente.
- Backup legacy reali: non forniti; usate fixture controllate.
- GitHub Pages: non pubblicato, come richiesto.
