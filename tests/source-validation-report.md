# CagliariGPG P0 — Rapporto fonti, correzioni e validazione contenuti

Data di verifica: 21 dicembre 2026

## Esito sintetico

- Concetti/domande pubblicati: **94**
- Domande verificate: **94**
- Domande ritirate: **0**
- Casi pratici distinti: **30**
- Distribuzione materie: `{"tulps": 20, "penale": 20, "tuel": 17, "amministrativo": 16, "privacy": 12, "inglese": 5, "informatica": 4}`
- Strategia “opzione più lunga”: **20/94 = 21.3%** (limite P0: 35%)
- Modifiche sostanziali domande: **19**
- Modifiche sostanziali casi: **13**
- Risposte corrette cambiate rispetto all’originale: **0**

Ogni domanda pubblicata contiene fonte/riferimento, data di verifica, spiegazione e spiegazioni dei distrattori. Le fonti puntuali sono nei record di `data/questions.json` e `data/cases.json`; questo rapporto raccoglie criteri, correzioni e limiti.

## Bando e profilo prova

Il bando locale conferma: prova scritta a risposta multipla chiusa, ammissione all’orale con almeno 21/30, orale con possibili casi pratici, accertamenti separati di inglese e informatica fino a 1,5 punti ciascuno. Numero quesiti, durata e criteri dettagliati devono ancora essere definiti/comunicati dalla Commissione; pertanto il preset 30 domande/35 minuti resta etichettato come ipotetico e aggiornabile tramite `data/exam-profile.json`.

## Modifiche sostanziali alle domande

- `q.tulps.base-01` — Corretta l'indicazione 'comma 5': la disposizione è l'ultimo comma dell'art. 138 nel testo vigente.
- `q.penale.base-15` — Ristretto lo stem: le cose esposte alla pubblica fede sono procedibili a querela; l'originale le accomunava erroneamente a quelle destinate a pubblico servizio.
- `q.tulps.base-42` — L'elenco riproduce le classi del D.M. 269/2010, non il testo dell'art. 256-bis Reg. TULPS: stem corretto.
- `q.tulps.base-43` — Riformulata: l'originale ignorava la presunzione per servizio armato nei dieci anni precedenti e l'accertamento ex art. 8 L. 110/1975.
- `q.tulps.advanced-03` — L'originale citava l'art. 252 Reg. TULPS, che oggi riguarda i beni in province diverse; la disposizione corretta è l'art. 249.
- `q.tulps.advanced-04` — Corretta l'opzione originale ('annuale/triennale secondo le mansioni'): l'Allegato D prevede documento annuale ed esercitazioni almeno quadrimestrali.
- `q.tulps.advanced-05` — L'originale chiedeva anche delle tariffe ma la risposta corretta non le trattava e citava il R.D.L. 1952/1936: anno corretto in 1935 e risposta completata.
- `q.penale.advanced-06` — Riformulata: l'originale confondeva lesioni stradali, soglia dei 40 giorni e art. 582; la regola attuale è la querela salvo aggravanti indicate.
- `q.penale.advanced-08` — Eliminato il riferimento all'art. 606 c.p. come alternativa: è reato proprio del pubblico ufficiale, qualifica che la GPG non riveste.
- `q.penale.advanced-09` — Ristretta l'opzione originale: le cose esposte alla pubblica fede sono a querela; l'edificio pubblico resta procedibile d'ufficio.
- `q.penale.advanced-10` — Corretta la fattispecie: l'art. 495 c.p. riguarda dichiarazioni al pubblico ufficiale; per l'incaricato di pubblico servizio interrogante rileva l'art. 496 c.p.
- `q.penale.advanced-26` — Precisata l'aggravante: cosa esistente in ufficio pubblico, non genericamente esposta alla pubblica fede.
- `q.amministrativo.base-67` — MODIFICA SOSTANZIALE: corretta aggiornata da 12 a 6 mesi (L. 182/2025); distrattori sostituiti con valori storici plausibili.
- `q.privacy.base-33` — Stem corretto per non presupporre che ogni violazione vada sempre notificata; aggiunta l'eccezione del rischio improbabile.
- `q.inglese.base-37` — Corretto lo stem: chiedeva la “traduzione inglese” di un'espressione già inglese; ora chiede il significato.
- `q.privacy.base-55` — Corretta la spiegazione originaria (“limite assoluto”): l'art. 5-bis richiede valutazione del pregiudizio concreto e prevede accesso parziale.
- `q.privacy.advanced-18` — Stem ammorbidito (“ordinariamente coerente”) ed esplicitata la necessità di fondamento normativo; evitato di attribuire alle Linee Guida EDPB una regola unica per ogni finalità comunale.
- `q.privacy.advanced-19` — Stem ristretto alla fattispecie espressa della lett. c, per non suggerire che sia l'unico caso di DPIA.
- `q.informatica.advanced-20` — Rimossa l'affermazione che una specifica pratica sia sempre “obbligatoria”: formulazione in termini di coerenza con sicurezza/tracciabilità e calibrazione sul rischio.

## Domande ritirate

- Nessuna: i 94 concetti sono stati mantenuti dopo riformulazioni quando necessarie.

## Modifiche sostanziali ai casi

- `case.base-02` — Precisati facoltà ex 383, presupposti 380 e sicurezza.
- `case.base-03` — Non negazione assoluta: accesso valutato dal Titolare ex GDPR.
- `case.base-04` — Precisato ambito art.139 e assenza di poteri PG.
- `case.base-06` — Corretta qualificazione automatica 337.
- `case.base-09` — Precisati giustificato motivo e limiti GPG.
- `case.base-10` — Corretta fattispecie: offerta rifiutata = possibile 322, non corruzione consumata.
- `case.base-11` — Precisato presupposto art.340.
- `case.base-13` — Precisato canale datore/Prefettura e servizio armato.
- `case.base-17` — Corretta idea di divieto generale di ripresa.
- `case.base-18` — Precisato destinatario ex art.927 c.c.
- `case.base-21` — Distinti accesso generale, conduzione e cane guida.
- `case.base-24` — Distinte relazione, verbale ex 255 e denuncia ex 331.
- `case.advanced-03` — Precisato che art.33 è obbligo del Titolare; isolamento secondo procedure IT.

## Limiti e cautele

- La verifica è documentale su fonti ufficiali/didattiche dichiarate nei record; non sostituisce una revisione legale esterna né le procedure interne del Comune o il regolamento di servizio applicabile.
- Videosorveglianza, conservazione/divulgazione immagini, formazione/aggiornamento e attività operative sono formulati senza assoluti quando dipendono da finalità, contesto, valutazione del rischio o procedure dell’ente.
- Inglese e informatica sono separati, ma nella P0 contano soltanto 5 e 4 concetti: sono una base iniziale, non percorsi completi.
- Le dispense PDF restano materiali di ripasso; in caso di divergenza prevalgono bando e fonti normative ufficiali.

## Rapporti di revisione per batch


---

<!-- review-report-a-tulps-penale.md -->

# Revisione A — TULPS e penale (40 domande)

Data di verifica: 2026-12-21. Input: `review-input-a-tulps-penale.json`. Output: `review-output-a-tulps-penale.json`. Nessuna sorgente utente o app data modificata.

## Conteggi

- Domande in input / in output: 40 / 40, stessi `id` e stesso ordine.
- `reviewStatus`: 40 `verificato`, 0 `ritirato` (le domande non difendibili nella forma originale sono state riformulate, vedi sotto).
- Risposta corretta invariata come `correctOptionId` in 40/40 casi; in un caso (`q.penale.advanced-10`) è cambiata la fattispecie indicata dall'opzione corretta (art. 495 → art. 496 c.p.).
- Difficoltà: 18 di livello 1, 16 di livello 2, 6 di livello 3.
- Distribuzione della corretta: a=11, b=9, c=9, d=11.
- Domande con `trap: true`: 23.
- Modifiche sostanziali (`substantiveChange: true`): 12.

## Metrica "corretta più lunga"

Conteggio in caratteri del testo delle opzioni: la risposta corretta è strettamente la più lunga in **12/40 casi = 30,0%**, sotto la soglia del 35% (max 14/40). Casi: `q.penale.base-09`, `q.penale.base-13`, `q.penale.base-46`, `q.penale.base-47`, `q.penale.base-48`, `q.tulps.base-61`, `q.penale.base-63`, `q.penale.base-64`, `q.penale.advanced-07`, `q.penale.advanced-10`, `q.tulps.advanced-25`, `q.penale.advanced-26`. I distrattori sono stati allungati con qualificazioni plausibili e le corrette accorciate dove possibile, senza introdurre ambiguità.

## Modifiche sostanziali (errori originali corretti)

1. `q.tulps.base-01` — L'originale citava l'art. 138, comma 5, TULPS: nel testo vigente la qualità di incaricato di pubblico servizio è nell'ultimo comma. Riferimento corretto.
2. `q.penale.base-15` — L'originale accomunava cose esposte alla pubblica fede e cose destinate a pubblico servizio come procedibili d'ufficio. Errore: ex art. 624 c.p. (D.Lgs. 150/2022) le cose esposte alla pubblica fede restano a querela. Stem ristretto alle cose destinate a pubblico servizio/utilità.
3. `q.tulps.base-42` — L'elenco (ispettiva, fissa, antirapina, antitaccheggio, valori, allarmi) riproduce le classi del D.M. 269/2010, non il testo dell'art. 256-bis Reg. TULPS. Stem corretto.
4. `q.tulps.base-43` — L'originale affermava in assoluto l'obbligo del certificato TSN. L'art. 8 L. 110/1975 prevede accertamento della capacità tecnica e presunzione per servizio armato nei dieci anni antecedenti la prima istanza. Domanda riformulata su quel presupposto.
5. `q.tulps.advanced-03` — L'originale citava l'art. 252 Reg. TULPS per l'indicazione dei beni: l'art. 252 vigente riguarda i beni in province diverse; la dichiarazione con generalità e beni è all'art. 249. Corretto.
6. `q.tulps.advanced-04` — L'originale indicava aggiornamento "annuale/triennale secondo le mansioni". L'Allegato D D.M. 269/2010 prevede documento informativo annuale, libretto di tiro con esercitazioni almeno quadrimestrali e corso annuale di tiro. Corretto.
7. `q.tulps.advanced-05` — Lo stem chiedeva anche delle tariffe, ma la risposta corretta non le trattava e citava il "R.D.L. 1952/1936". Corretto: R.D.L. 26 settembre 1935, n. 1952 (convertito L. 508/1936); questore per le modalità di servizio, prefetto per tabella operazioni/tariffe, licenza e nomina.
8. `q.penale.advanced-06` — L'originale confondeva lesioni stradali, soglia dei 40 giorni e art. 582 c.p. Riformulata sulla regola attuale: art. 582 a querela salvo aggravanti indicate (D.Lgs. 150/2022).
9. `q.penale.advanced-08` — Eliminata l'alternativa "arresto illegale ex art. 606 c.p.": è reato proprio del pubblico ufficiale, qualifica che la GPG non riveste. Resta il sequestro di persona ex art. 605 c.p. per il trattenimento indebito oltre la consegna ex art. 383 c.p.p.
10. `q.penale.advanced-09` — L'opzione originale includeva le cose esposte alla pubblica fede tra le ipotesi d'ufficio: ex art. 635 c.p. quelle sono a querela. Ristretta all'edificio pubblico/destinato a uso pubblico.
11. `q.penale.advanced-10` — L'originale attribuiva all'art. 495 c.p. anche le dichiarazioni all'incaricato di pubblico servizio: l'art. 495 riguarda il pubblico ufficiale; per l'incaricato interrogante rileva l'art. 496 c.p. Fattispecie corretta.
12. `q.penale.advanced-26` — Precisata l'aggravante: cosa esistente in ufficio pubblico (art. 625, n. 7, c.p.), non genericamente esposta alla pubblica fede; procedibilità d'ufficio ex art. 624 c.p.

## Altre correzioni non sostanziali

- `q.tulps.base-02`: data del R.D.L. 1952 corretta in spiegazione (1935, non 1936).
- `q.tulps.base-06`: fonte della validità biennale precisata nell'art. 138 TULPS.
- `q.penale.base-45`: sostituito il distrattore "abuso d'ufficio" (art. 323 c.p. abrogato nel 2024) con l'omessa denuncia del pubblico ufficiale (art. 361 c.p.).
- `q.tulps.base-41`: non indicati termini anticipati di rinnovo (60/90 giorni) perché variano per prefettura; resta la regola "prima della scadenza, al prefetto".
- `q.tulps.advanced-02`: formulazione prudente sulla revoca (previo procedimento, valutazione del caso).
- Bilanciamento di lunghezza/dettaglio delle opzioni e rimozione di assoluti indovinabili in tutto il batch; aggiunte `distractorExplanations` per tutti gli id errati e `topic` specifico.

## Ritiri

Nessuno. Tutte le 40 domande sono risultate difendibili dopo riformulazione dove necessario.

## Fonti principali (ufficiali, per articolo/istituto)

- TULPS (R.D. 773/1931) artt. 133, 134, 138, 139 — Normattiva/Gazzetta Ufficiale.
- Reg. TULPS (R.D. 635/1940) artt. 249, 254, 255, 256-bis — Gazzetta Ufficiale, D.P.R. 153/2008 e note D.M. 56/2015 su Normattiva.
- R.D.L. 26 settembre 1935, n. 1952 — Normattiva.
- D.M. Interno 269/2010 e modifiche D.M. 56/2015 (Allegato D) — Ministero dell'Interno/Prefetture, Gazzetta Ufficiale.
- Legge 110/1975, art. 8 (capacità tecnica, certificato TSN) — Normattiva.
- Codice penale artt. 51, 52, 54, 314, 328, 336, 337, 340, 341-bis, 357-359, 361, 362, 495, 496, 582, 605, 606, 624, 625, 635 — Normattiva; per gli artt. 51, 54, 357-359 la fonte è il testo vigente del codice su Normattiva (pagina dell'atto), per l'art. 496 la banca dati normativa del MEF, per gli artt. 336/341-bis anche il dossier della Camera dei deputati.
- Codice di procedura penale artt. 331, 349, 380, 382, 383 — Normattiva/Gazzetta Ufficiale.
- D.Lgs. 150/2022, art. 2 (procedibilità artt. 582, 624, 635 c.p.) e D.Lgs. 7/2016 (ingiuria) — Normattiva.
- Pagine Prefettura (Ministero dell'Interno) su decreto/rinnovo GPG, porto di pistola e tabella tariffe.

Gli URL in `sources` sono quelli esatti restituiti dalla ricerca; nessuna homepage generica dove era disponibile la pagina dell'articolo.

## Dubbi residui

- Formazione GPG: l'Allegato D D.M. 269/2010 rinvia al decreto ministeriale ex art. 138, comma 2, TULPS sui requisiti minimi professionali e di formazione; se tale decreto è stato emanato successivamente, ore e contenuti del corso iniziale vanno riverificati. La domanda `advanced-04` è formulata sulle previsioni transitorie dell'Allegato D.
- Rinnovo titoli GPG: i termini anticipati di presentazione variano per prefettura (60/90 giorni nelle pagine consultate); la domanda resta sulla regola generale.
- `q.tulps.base-61` (piantonamento): non esiste una norma generale che imponga in astratto l'attesa del cambio; la risposta è ancorata alle norme di servizio approvate dal questore ex R.D.L. 1952/1935, che è la fonte corretta per il caso concreto.
- Revoca per perdita dei requisiti (`advanced-02`): esito e tempi dipendono da procedimento e valutazione prefettizia; la domanda chiede la conseguenza possibile, non automatica.

## Verifica

JSON validato con Python: 40 oggetti, campi esatti richiesti, id e ordine uguali all'input, `correctOptionId` invariato, opzioni a-d, `distractorExplanations` complete per gli id errati, `verifiedAt: "2026-12-21"`, fonti presenti con URL http, metrica longest 12/40 = 30,0%.


---

<!-- review-report-b-tuel-amministrativo.md -->

# Report revisione B — TUEL / Diritto amministrativo (CagliariGPG P0)

Data di verifica: 2026-12-21. Input: 33 domande deduplicate. Output: `review-output-b-tuel-amministrativo.json` (array di 33 oggetti, stessi id e stessi option id a–d dell'input).

## Conteggi
- Domande revisionate: **33**
- Verificate: **33**
- Ritirate: **0** (ogni domanda è risultata difendibile dopo riformulazione/bilanciamento)
- Modifiche sostanziali: **1** (q.amministrativo.base-67)
- Domande con trap: **22**
- Difficoltà: 1: 9, 2: 20, 3: 4
- Ambiti (prefisso topic): Accesso documentale e accesso civico: 1, Codice di comportamento: 1, D.Lgs. 165/2001: 2, L. 241/1990: 12, TUEL: 17

## Metrica lunghezza opzione corretta
Opzione corretta strettamente più lunga (in caratteri) in **3/33 = 9.1%** dei casi (limite richiesto: ≤35%, cioè max 11). ID interessati: q.tuel.base-50, q.amministrativo.base-54, q.amministrativo.advanced-16.
Interventi applicati: rimossi i richiami normativi presenti solo nell'opzione corretta (base-19, base-20, advanced-14), accorciate le corrette-elenco spostando il dettaglio nella spiegazione, allungati i distrattori con qualificazioni della stessa categoria.

## Modifica sostanziale (errore/aggiornamento nell'originale)
- **q.amministrativo.base-67 — termine annullamento d'ufficio**: l'originale indicava 12 mesi. La **L. 2 dicembre 2025, n. 182, art. 1** (in vigore dal 18/12/2025) ha ridotto a **6 mesi** il limite dell'art. 21-nonies, commi 1 e 2-bis, L. 241/1990 per autorizzazioni/vantaggi economici. Corretta aggiornata a 6 mesi; 12 e 18 mesi mantenuti come distrattori storici plausibili. Segnalata come trap «termine aggiornato».

## Altre correzioni rilevanti (non sostanziali: concetto e corretta invariati)
- **q.tuel.base-51**: riferimento corretto — nomina del Segretario art. 99 TUEL (art. 97 = ruolo/funzioni).
- **q.tuel.base-18**: distrattore «rappresentante della comunità locale» (art. 50, comma 5) per testare la distinzione con l'ufficiale del Governo ex art. 54.
- **q.amministrativo.base-26**: distrattore «chiunque senza interesse» = accesso civico generalizzato FOIA (art. 5, comma 2, D.Lgs. 33/2013), distinto dall'accesso documentale ex art. 22 L. 241/1990; fonte ANAC aggiunta.
- **q.amministrativo.base-27**: verificato che il D.P.R. 81/2023 (modifiche al D.P.R. 62/2013) non ha cambiato la soglia orientativa di 150 euro dell'art. 4; i codici di ente possono abbassarla.
- **q.amministrativo.base-30 / advanced-15**: aggiunte le cautele dell'art. 21-octies, comma 2 (vizi formali non invalidanti; eccezione per violazione dell'art. 10-bis).
- **q.amministrativo.base-68**: elenco esclusioni silenzio-assenso completato in spiegazione (rischio idrogeologico, asilo/cittadinanza, pubblica incolumità); stem con «tra l'altro». Nota: il D.L. 19/2026, conv. L. 50/2026, ha modificato l'art. 20, comma 1 e 2-bis, senza cambiare le materie escluse del comma 4.
- **q.tuel.advanced-12**: corretta allineata al testo art. 239 (collaborazione con l'organo consiliare + vigilanza).
- **q.tuel.advanced-14**: distrattore 10 giorni = esecutività ex art. 134, comma 3 (confusione tipica con i 15 di pubblicazione).
- Distrattori implausibili/assurdi sostituiti con alternative della stessa categoria in: base-28, base-52, base-54, advanced-13, advanced-15, advanced-16, advanced-17, advanced-22.
- Assoluti rimossi/attenuati dove rendevano ambigua la risposta (es. «di regola» in base-30).

## Ritiri
Nessuno.

## Fonti ufficiali utilizzate
Solo Normattiva, Gazzetta Ufficiale ed enti ufficiali (Ministero della giustizia, ANAC), con URL esatti restituiti dalla ricerca. Elenco unico (24 URL):
- D.Lgs. 267/2000, art. 36 — Gazzetta Ufficiale: https://www.gazzettaufficiale.it/atto/serie_generale/caricaArticolo?art.versione=1&art.idGruppo=8&art.flagTipoArticolo=0&art.codiceRedazionale=000G0304&art.idArticolo=36&art.idSottoArticolo=1&art.idSottoArticolo1=10&art.dataPubblicazioneGazzetta=2000-09-28&art.progressivo=0
- D.Lgs. 18 agosto 2000, n. 267 (TUEL), art. 134, comma 3 — Normattiva: https://www.normattiva.it/eli/id/2000/09/28/000G0304/ORIGINAL
- D.Lgs. 267/2000, art. 42 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto:2000-08-18;267~art42!vig
- D.Lgs. 267/2000, art. 107 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto:2000-08-18;267~art107!vig
- L. 7 agosto 1990, n. 241, art. 2 — Normattiva: http://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1990-08-07;241!vig=2014-12-23~art2
- L. 241/1990, art. 3 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:legge:1990-08-07;241~art3
- L. 241/1990, art. 22 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:1990;241~art22!vig
- ANAC — Accesso civico generalizzato, artt. 5 e 5-bis D.Lgs. 33/2013: https://www.anticorruzione.it/-/l-accesso-civico-c.d.-generalizzato-artt.-5-co.-2-e-5-bis-d.lgs.-33/2013-
- D.P.R. 16 aprile 2013, n. 62, art. 4 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2013;62~art4!vig=
- D.P.R. 13 giugno 2023, n. 81 (modifiche al D.P.R. 62/2013) — Gazzetta Ufficiale: https://www.gazzettaufficiale.it/eli/id/2023/06/29/23G00092/s
- L. 241/1990, art. 25 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?:1990;241~art25!vig=
- D.Lgs. 165/2001, artt. 55–55-septies — Ministero della giustizia: https://www.giustizia.it/giustizia/it/mg_2_17_1_2_2.wp
- D.Lgs. 27 ottobre 2009, n. 150, art. 69 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2009-10-27;150~art69
- L. 11 febbraio 2005, n. 15, art. 14 (artt. 21-quinquies e 21-nonies L. 241/1990) — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2005;15~art14
- L. 241/1990, art. 7 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1990;241~art7!vig=
- L. 241/1990, art. 10-bis — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:1990;241~art10bis!vig=
- D.Lgs. 267/2000, art. 10 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?:2000;267~art10!vig=
- L. 2 dicembre 2025, n. 182, art. 1 — Normattiva/Gazzetta Ufficiale: https://www.normattiva.it/atto/caricaDettaglioAtto?atto.dataPubblicazioneGazzetta=2025-12-03&atto.codiceRedazionale=25G00190&tipoDettaglio=originario&qId=&classica=true&dataVigenza=&generaTabId=true&bloccoAggiornamentoBreadCrumb=true&title=lbl.dettaglioAtto&tabID=
- L. 241/1990, art. 20 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:1990;241~art20!vig=
- D.Lgs. 267/2000, art. 239 — Normattiva: http://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2000;267~art239
- D.Lgs. 267/2000, art. 124 — Gazzetta Ufficiale: https://www.gazzettaufficiale.it/atto/serie_generale/caricaArticolo?art.versione=1&art.idGruppo=16&art.flagTipoArticolo=0&art.codiceRedazionale=000G0304&art.idArticolo=124&art.idSottoArticolo=1&art.idSottoArticolo1=10&art.dataPubblicazioneGazzetta=2000-09-28&art.progressivo=0
- D.Lgs. 25 maggio 2017, n. 75, art. 15 — Normattiva: http://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2017;75~art15
- D.Lgs. 267/2000, art. 39 — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn%3Anir%3Astato%3Adecreto.legislativo%3A2000-08-18%3B267~art39=
- L. 241/1990, art. 6-bis — Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn%3Anir%3Astato%3Alegge%3A1990-08-07%3B241~art6bis%21vig=

## Dubbi / limiti
- Per alcuni articoli TUEL/L. 241 la ricerca ha restituito l'URL dell'atto su Normattiva (con articolo indicato in label) anziché l'URL del singolo articolo; il contenuto è stato comunque verificato sul testo vigente restituito dalla ricerca.
- La pagina del Ministero della giustizia sugli artt. 55–55-septies D.Lgs. 165/2001 risulta aggiornata al 2018: integrata con Normattiva (D.Lgs. 150/2009 art. 69; D.Lgs. 75/2017 art. 15) per le formulazioni vigenti di 55-bis/55-quater.
- Riforma TUEL annunciata a fine 2026 (DDL delega): al 21/12/2026 non risulta in vigore; le risposte seguono il TUEL vigente. Da riverificare se e quando entreranno in vigore i decreti attuativi, specie su organi provinciali e segretari.
- I termini L. 241 verificati: 30 giorni residuali (art. 2), 10 giorni osservazioni (art. 10-bis), 30 giorni silenzio-rigetto accesso (art. 25), 6 mesi annullamento d'ufficio (art. 21-nonies, post L. 182/2025).

## Validazione
JSON validato con Python: 33 oggetti, id e ordine identici all'input, option id a–d, una sola corretta per domanda, `distractorExplanations` per tutti e soli gli id errati, campi richiesti presenti, `verifiedAt` = 2026-12-21, `reviewStatus` in {verificato, ritirato}.


---

<!-- review-report-c-privacy-inglese-informatica.md -->

# Revisione C — Privacy, inglese, informatica (CagliariGPG P0)

Data di verifica: 2026-12-21

## Esito

- Domande in input: **21** (privacy 12, inglese 5, informatica 4).
- Domande in output: **21**, stessi `id` e stesso ordine dell'input.
- `reviewStatus`: **21 verificato, 0 ritirato**.
- Nessuna domanda è stata ritirata: tutti i concetti erano recuperabili con una sola risposta difendibile dopo le correzioni sotto.
- Difficoltà assegnate: **1 = 11, 2 = 8, 3 = 2**.
- Distribuzione della risposta corretta: a = 5, b = 5, c = 5, d = 6 (posizioni preservate dall'input).
- Domande con `trap: true`: 12, ciascuna con `trapType` esplicito.
- Ogni domanda ha spiegazione della risposta corretta e `distractorExplanations` per tutti e tre i distrattori.

## Metrica lunghezza

Metrica: la risposta corretta è **strettamente la più lunga** (in caratteri, pareggi esclusi) in **5/21 = 23,8%** delle domande, entro il limite del 35%.

Domande in cui la corretta resta la più lunga: `q.privacy.base-32`, `q.privacy.base-33`, `q.privacy.base-55`, `q.privacy.base-35`, `q.privacy.advanced-18`. In questi casi la lunghezza deriva da formulazioni giuridicamente precise (es. termine art. 33, limiti art. 5-bis D.Lgs. 33/2013) e i distrattori sono stati comunque allungati e resi plausibili.

## Modifiche sostanziali (6)

`substantiveChange: true` per:

1. **`q.privacy.base-33` (data breach)** — Lo stem presupponeva che ogni violazione vada notificata. Riformulato in "quando la notifica è richiesta"; la spiegazione aggiunge l'eccezione dell'art. 33: notifica non richiesta se è improbabile un rischio per diritti e libertà.
2. **`q.inglese.base-37` (unattended bag)** — Lo stem chiedeva la "traduzione inglese" di un'espressione già inglese. Corretto in richiesta di significato.
3. **`q.privacy.base-55` (FOIA)** — La spiegazione originaria parlava di "limite assoluto" della protezione dei dati: errato. L'art. 5-bis D.Lgs. 33/2013 richiede un pregiudizio concreto e prevede l'accesso parziale alle parti non coperte dai limiti. Spiegazione riscritta di conseguenza.
4. **`q.privacy.advanced-18` (base giuridica videosorveglianza comunale)** — Stem ammorbidito in "ordinariamente coerente"; esplicitati fondamento normativo (art. 2-ter D.Lgs. 196/2003), inapplicabilità del legittimo interesse alla PA nell'esecuzione dei compiti e possibile disciplina specifica per finalità diverse. Evitato di attribuire alle Linee Guida EDPB 3/2019 una regola unica per ogni finalità.
5. **`q.privacy.advanced-19` (DPIA)** — Stem ristretto alla fattispecie espressa dell'art. 35, par. 3, lett. c, per non suggerire che sia l'unico caso di DPIA obbligatoria; la spiegazione richiama anche il criterio generale del rischio elevato (par. 1).
6. **`q.informatica.advanced-20` (sala controllo)** — Rimossa l'affermazione che una specifica pratica sia sempre "obbligatoria": riformulata come pratica coerente con sicurezza/tracciabilità, con misure da calibrare sul rischio e sulle procedure dell'ente.

## Altre correzioni rilevanti (non sostanziali)

- **`q.privacy.base-32`**: precisati informativa di primo/secondo livello e non necessità di rivelare l'esatta posizione delle telecamere (Garante/EDPB).
- **`q.privacy.base-34`**: rimossa l'affermazione automatica di "illecito penale" per l'estrazione su USB personale; conseguenze disciplinari/penali da valutare nel caso concreto.
- **`q.privacy.base-36`**: distrattori implausibili (amministratore delegato, Garante) sostituiti con ruoli privacy plausibili (Responsabile ex art. 28, Titolare, DPO).
- **`q.privacy.base-56`**: precisata la distinzione DPO/Titolare (il DPO non decide finalità e mezzi).
- **`q.privacy.base-59`**: l'esempio delle immagini video è condizionato all'identificabilità della persona.
- **`q.informatica.base-58`**: precisato che i due fattori devono essere distinti/indipendenti.
- **`q.privacy.advanced-23`**: criterio della ragionevole possibilità di re-identificazione per l'anonimizzazione (considerando 26 GDPR).
- **`q.inglese.advanced-24`**: difficoltà da 3 a 2 (inglese operativo contestuale, non avanzato); segnalazione "secondo le procedure interne".
- Bilanciamento generale delle lunghezze e distrattori resi plausibili in tutto il batch, preservando concetto e identità delle opzioni.

## Fonti utilizzate (tipi dichiarati in ogni domanda)

- **Privacy**: testo ufficiale GDPR su EUR-Lex (normativa UE); D.Lgs. 196/2003 e D.Lgs. 33/2013 su Normattiva (normativa italiana); FAQ/indicazioni e provvedimento del Garante Privacy (autorità di controllo); Linee Guida EDPB 3/2019 (linee guida europee). Il provvedimento Garante 2010 sulla videosorveglianza è citato con la cautela "per quanto compatibile col GDPR".
- **Informatica**: bollettini/indicazioni ACN-CSIRT Italia (autorità nazionale di cybersicurezza) per phishing, dispositivi IoT/telecamere e malware via USB; manuale operativo SPID di AgID (documentazione ufficiale PA) per la definizione di autenticazione multifattore; documentazione ufficiale Microsoft per Windows+L.
- **Inglese**: pagina ufficiale del concorso sul sito del Comune di Cagliari (bando ufficiale — pagina dell'ente) come riferimento di contesto, più Cambridge Dictionary/Grammar e Oxford Learner's Dictionaries dichiarati come **riferimenti didattici/lessicografici**, non fonti normative.

URL esatti riportati in `sources[].url` di ciascuna domanda, copiati dai risultati di ricerca/apertura pagine.

## Dubbi e limiti

- La pagina ufficiale del Comune aperta in revisione conferma il concorso per 8 Guardie particolari giurate, ma nel testo recuperato **non elenca le materie d'esame** (inglese/informatica): per l'inglese la verifica lessicale è quindi affidata ai riferimenti didattici dichiarati, e il bando è citato solo come contesto. Se il PDF integrale del bando è disponibile in locale, conviene confermare lì il perimetro delle prove aggiuntive.
- `q.inglese.advanced-24` è ibrida inglese/sicurezza informatica: resta nel batch inglese, ma potrebbe essere riclassificata in informatica in fase di assemblaggio.
- Le domande di videosorveglianza restano volutamente non assolute: base giuridica, DPIA, conservazione e divulgazione dipendono da finalità, contesto e procedure dell'ente; le spiegazioni lo esplicitano.
- Nessuna verifica è stata fatta su fonti locali/dispense: solo fonti ufficiali o didattiche online, come richiesto.

## Validazione

JSON validato con parsing e controlli automatici: 21 oggetti, `id` identici e nello stesso ordine dell'input, opzioni a–d, `distractorExplanations` completi per i tre distrattori, `difficulty` 1–3, `verifiedAt: "2026-12-21"`, `reviewStatus` in {verificato, ritirato}, fonti con `label`/`url`/`type`. Metrica lunghezza calcolata sui testi finali: 5/21 = 23,8%.


---

<!-- review-report-cases-manual.md -->

# Revisione casi e prontuario CagliariGPG P0 — 2026-12-21

## Esito

Revisionati 30 casi (24 Base + 6 Avanzata) in `review-output-cases.json`: array di 30 oggetti, tutti `reviewStatus: "verificato"`, `verifiedAt: "2026-12-21"`, con 3–6 `keyPoints`, 1–4 `criticalErrors`, materia, difficoltà 1–3 e fonti ufficiali con URL esatti. JSON validato con parser.

**13 casi hanno `substantiveChange: true`**: base-02, 03, 04, 06, 09, 10, 11, 13, 17, 18, 21, 24, advanced-03. Negli altri la soluzione era sostanzialmente corretta e sono state aggiunte precisazioni operative, limiti e tracciabilità.

Non sono state inventate procedure interne del Comune di Cagliari né contenuti di un regolamento di servizio non fornito: le soluzioni rinviano a disposizioni dell'Ente, piano di emergenza, responsabile/Centrale e procedure IT/privacy.

## Modifiche sostanziali ai casi

- **base-02 (furto aggravato)**: confermati artt. 624–625 nn. 2 e 7 c.p. e procedibilità d'ufficio per il n. 7, ma chiarito che l'arresto obbligatorio ex art. 380 c.p.p. riguarda la PG (incluso furto con 625 n. 2, prima ipotesi, salvo attenuante art. 62 n. 4); per GPG/privato l'art. 383 c.p.p. è una **facoltà**, condizionata a flagranza, caso ex art. 380 e delitto perseguibile d'ufficio, da esercitare solo in sicurezza con consegna senza ritardo alla PG.
- **base-03 (videosorveglianza)**: eliminata la negazione assoluta. La GPG non mostra/consegna, ma l'interessato può chiedere al Titolare accesso e conservazione urgente; la PG può acquisire le immagini. Segnalazione immediata per evitare cancellazione e tutela dei terzi.
- **base-04 (art. 139 TULPS)**: l'obbligo testuale riguarda gli agenti degli uffici di vigilanza/investigazione; collaborazione pronta entro compiti e poteri propri, senza acquisire poteri di PG né eseguire atti illegittimi.
- **base-06 (minacce)**: non ogni offesa/minaccia è automaticamente art. 337 c.p. Distinto art. 336 (costringere a fare/omettere) da art. 337 (opporsi a atto di servizio in corso); qualificazione all'autorità.
- **base-09 (coltello)**: art. 4 L. 110/1975 richiede assenza di giustificato motivo per strumenti da punta/taglio; valutazione alla polizia. La GPG non afferra/sequestra coattivamente e non trattiene l'oggetto senza procedura.
- **base-10 (denaro)**: offerta rifiutata per omettere un atto = possibile istigazione alla corruzione ex art. 322 c.p., non corruzione consumata ex artt. 319–320 (che presuppone accettazione). I 150 euro D.P.R. 62/2013 sono soglia orientativa per regali d'uso e non coprono mai un corrispettivo. Aggiunta denuncia scritta ex art. 331 c.p.p.
- **base-11 (persona alterata)**: art. 340 c.p. solo con effettiva interruzione/turbativa della regolarità del servizio; valutare malore e soccorso sanitario.
- **base-13 (smarrimento decreto)**: canale datore/Ente → Prefettura, denuncia di smarrimento e stop al servizio armato finché posizione/titolo non sono chiariti.
- **base-17 (riprese smartphone)**: nessun divieto generale automatico in atrio aperto al pubblico; vietati sequestro telefono e cancellazione coattiva. Proteggere documenti/utenti e applicare eventuali regole dell'Ente.
- **base-18 (portafoglio)**: art. 927 c.c. impone consegna senza ritardo al Sindaco del luogo di ritrovamento se proprietario ignoto, tramite ufficio designato; Polizia Locale solo se canale organizzato dall'Ente.
- **base-21 (cani)**: accesso negli uffici non è diritto generale; se ammesso, guinzaglio e museruola **al seguito** (non sempre indossata). Cane guida ammesso e senza museruola imposta in ufficio ex L. 37/1974.
- **base-24 (relazione)**: distinti relazione interna, verbale ex art. 255 Reg. TULPS (solo sul servizio cui la guardia è destinata, fede fino a prova contraria) e denuncia obbligatoria ex art. 331 c.p.p., che la relazione non sostituisce.
- **advanced-03 (ransomware)**: isolamento dalla rete senza spegnere/cancellare secondo procedure IT; valutazione/notifica data breach ex art. 33 GDPR spetta al Titolare, non alla GPG.

## Rischi giuridici/operativi trasversali

1. **Eccesso di poteri**: la GPG, incaricato di pubblico servizio nella custodia/vigilanza (art. 138 TULPS), non è pubblico ufficiale né PG: niente perquisizioni, identificazioni coattive, sequestri, verbali stradali, protocollazioni o ricezione denunce di iniziativa.
2. **Uso della forza/arma**: solo difesa necessaria e proporzionata da pericolo attuale (art. 52 c.p.); mai per far rispettare registrazione, chiusura, divieto di ripresa o allontanamento in sé. L'arresto ex art. 383 è facoltà rischiosa, non dovere eroico.
3. **Qualificazioni penali premature**: nei casi 06, 09, 11, 19 la soluzione didattica deve insegnare fatti e allarme, lasciando la qualificazione a PG/AG.
4. **Privacy**: due errori opposti da evitare — consegnare immagini/dati a privati e negare in assoluto diritti dell'interessato o collaborazione con PG. Decidono Titolare/responsabile privacy; la GPG traccia e segnala subito, perché la conservazione video è breve.
5. **Tracciabilità**: ora esatta, testimoni, avvisi e consegne con ricevuta/verbale sono il contenuto minimo ricorrente; dati personali solo se necessari.

## Controllo prontuario (`lessons.json`, manual.sections)

Il prontuario è in larga parte corretto, ma contiene **un errore grave (art. 383 c.p.p.)** e diverse semplificazioni da correggere prima della pubblicazione. Sotto: sezione, problema e testo sostitutivo pronto.

### Sezione 1 — TULPS

- **Art. 134**: la frase «Nessuno può esercitare attività di vigilanza o custodia… senza licenza del Prefetto» confonde istituti per conto terzi e guardie destinate dall'ente alle proprie proprietà (art. 133), rilevante per GPG comunali.
  Sostituire con: «Art. 133 TULPS: enti pubblici, altri enti collettivi e privati possono destinare guardie particolari alla vigilanza/custodia delle loro proprietà. Art. 134 TULPS: gli istituti che svolgono vigilanza/custodia per conto terzi necessitano di licenza del Prefetto.»
- **Art. 138 requisiti**: riportare testualmente «ottima condotta politica e morale» senza nota è fuorviante (la Corte costituzionale, sent. 311/1996, ne ha dichiarato l'illegittimità nella parte riferita alla condotta politica) e l'elenco omette nomina approvata dal Prefetto con validità biennale, formazione/requisiti professionali e giuramento secondo disciplina applicabile.
  Sostituire con: «Art. 138 TULPS: requisiti di cittadinanza italiana/UE, maggiore età, obblighi di leva adempiuti, saper leggere e scrivere, nessuna condanna per delitto, ottima condotta morale (il riferimento alla condotta politica è stato dichiarato incostituzionale), carta d'identità e iscrizione alle assicurazioni sociali/infortuni. La nomina è approvata dal Prefetto con validità biennale; requisiti professionali e formazione sono disciplinati da regolamento e decreti ministeriali.»
- **Qualifica**: «art. 138, comma 5» è fragile per numerazione mutevole.
  Sostituire con: «Qualifica (art. 138, ultimo comma, TULPS): salvo diversa previsione, nell'esercizio delle funzioni di custodia e vigilanza dei beni cui sono destinate, le GPG rivestono la qualità di incaricati di pubblico servizio (non pubblici ufficiali, non agenti di PG).»
- **Art. 139**: precisare soggetto testuale.
  Sostituire con: «Art. 139 TULPS: gli uffici di vigilanza e investigazione privata prestano la loro opera a richiesta dell'autorità di pubblica sicurezza e i loro agenti sono obbligati ad aderire alle richieste di ufficiali/agenti di PS o PG, entro i propri compiti e poteri.»
- **D.M. 269/2010**: riguarda istituti/servizi di vigilanza privata; non presentarlo come disciplina diretta e completa delle GPG dipendenti di un ente pubblico.
  Aggiungere: «D.M. 269/2010: requisiti di qualità di istituti e servizi di vigilanza privata e formazione; per le GPG dell'Ente verificare quali disposizioni siano richiamate da bando, regolamento di servizio e decreto di nomina.»

### Sezione 2 — Penale e procedura penale

- **Art. 383 c.p.p. — DA CORREGGERE (errore grave)**: il prontuario lo limita ai delitti con pena minima 5/massima 20 anni, cioè al solo art. 380, comma 1, omettendo il catalogo del comma 2 (es. furto con alcune aggravanti) e presentandolo quasi come regola generale.
  Sostituire integralmente con: «Art. 383 c.p.p.: nei casi di arresto obbligatorio ex art. 380 c.p.p. (comma 1: ergastolo o reclusione non inferiore nel minimo a 5 e nel massimo a 20 anni; comma 2: delitti elencati, tra cui alcune ipotesi di furto aggravato), ogni persona è autorizzata — non obbligata — a procedere all'arresto in flagranza solo se il delitto è perseguibile d'ufficio, consegnando senza ritardo arrestato e cose costituenti corpo del reato alla PG.»
- **Art. 52 c.p.**: aggiungere avvertenza sulle presunzioni domiciliari (commi 2–4), che non si trasferiscono automaticamente all'ufficio comunale.
  Aggiungere: «Le presunzioni di proporzione dei commi 2–4 riguardano domicilio e luoghi equiparati: non applicarle automaticamente a uffici e aree di servizio; resta centrale il comma 1 (necessità, pericolo attuale, proporzione).»
- **Art. 331 c.p.p.**: completare.
  Sostituire con: «Art. 331 c.p.p.: pubblici ufficiali e incaricati di pubblico servizio che, nell'esercizio o a causa del servizio, hanno notizia di reato perseguibile d'ufficio devono farne denuncia per iscritto senza ritardo al PM o a un ufficiale di PG, anche se l'autore non è individuato (salvo art. 347 c.p.p.).»
- **Art. 255 Reg. TULPS**: precisare limite e distinzione dalla relazione interna.
  Sostituire con: «Art. 255 Reg. TULPS: le guardie addette alla custodia possono stendere verbali soltanto riguardo al servizio cui sono destinate; tali verbali fanno fede in giudizio fino a prova contraria. La relazione interna di servizio non coincide automaticamente con tale verbale né sostituisce la denuncia ex art. 331 c.p.p.»

### Sezione 3 — TUEL

- **Sindaco**: la frase unisce ordinanze contingibili e ruolo di Ufficiale del Governo in modo impreciso (art. 50, comma 5: emergenze sanitarie/igiene pubblica come rappresentante della comunità locale; art. 54: Ufficiale del Governo, anche ordinanze contingibili per sicurezza urbana).
  Sostituire con: «Sindaco (artt. 50 e 54 TUEL): responsabile dell'amministrazione e rappresentante dell'Ente; adotta ordinanze contingibili e urgenti nei casi di legge (art. 50) e agisce quale Ufficiale del Governo per le funzioni statali attribuite, incluse sicurezza urbana, stato civile e anagrafe (art. 54).»
- **Consiglio/Giunta**: «regolamenti» tra atti fondamentali del Consiglio va temperato con l'eccezione del regolamento sull'ordinamento degli uffici e servizi, competenza della Giunta ex art. 48, comma 3.
  Aggiungere: «salvo il regolamento sull'ordinamento degli uffici e dei servizi, adottato dalla Giunta nel rispetto dei criteri consiliari (art. 48, comma 3, TUEL).»

### Sezione 4 — Amministrativo e pubblico impiego

- **Principi L. 241/1990**: manca collaborazione e buona fede (art. 1, comma 2-bis).
  Sostituire con: «Principi (art. 1 L. 241/1990): economicità, efficacia, imparzialità, pubblicità, trasparenza; rapporti con i cittadini improntati a collaborazione e buona fede.»
- **Termine procedimento**: «fino a 90 (o 180 in casi particolari)» è vago.
  Sostituire con: «Termine (art. 2 L. 241/1990): di regola 30 giorni se non diversamente stabilito; termini superiori a 30 e fino a 90 giorni possono essere fissati con regolamento nei casi previsti; oltre 90 e fino a 180 solo nei casi espressamente previsti dalla legge.»
- **Accesso documentale**: aggiungere che non è controllo generalizzato e distinguerlo da accesso civico.
  Aggiungere: «L'accesso documentale non è ammesso per un controllo generalizzato dell'operato dell'amministrazione; è distinto dall'accesso civico semplice e generalizzato ex D.Lgs. 33/2013.»
- **Regali D.P.R. 62/2013**: precisare soglia orientativa e divieto di corrispettivo.
  Sostituire con: «D.P.R. 62/2013, art. 4: vietati regali/utilità salvo quelli d'uso di modico valore (orientativamente non oltre 150 euro; l'Ente può fissare limiti inferiori o escluderli), occasionali e di cortesia; mai come corrispettivo di un atto d'ufficio. Quelli ricevuti fuori dai casi consentiti vanno messi subito a disposizione dell'Amministrazione.»

### Sezione 5 — Privacy e videosorveglianza

- **Conservazione immagini**: «24–48 ore, fino a 7 giorni per esigenze specifiche o comuni» è impreciso.
  Sostituire con: «Conservazione (Provv. Garante 8 aprile 2010; Linee guida EDPB 3/2019): in via generale non oltre 24 ore dalla rilevazione, salve speciali esigenze (festività/chiusura, indagini) e, per attività particolarmente rischiose o sicurezza urbana comunale, fino a 7 giorni; oltre, occorre valutazione/verifica secondo disciplina applicabile. Fa fede l'informativa del Titolare.»
- **Data breach**: formula incompleta.
  Sostituire con: «Data breach (artt. 33–34 GDPR): il Titolare notifica al Garante senza ingiustificato ritardo e, ove possibile, entro 72 ore dalla conoscenza, salvo improbabilità di rischio per diritti e libertà; documenta comunque ogni violazione e comunica agli interessati se il rischio è elevato.»
- **Soggetti**: «Titolare (es. Comune)» va condizionato.
  Sostituire con: «Titolare è chi determina finalità e mezzi (per i sistemi comunali di regola il Comune, secondo informativa e atti di designazione); responsabile ex art. 28, autorizzati ex art. 29 GDPR e art. 2-quaterdecies D.Lgs. 196/2003, RPD/DPO. La GPG tratta solo dati e immagini per cui è autorizzata e segnala subito incidenti e richieste al responsabile.»

### Dispense

L'elenco `dispense` contiene solo titoli e percorsi PDF: in questa revisione non ne è stato verificato il contenuto. Non dichiararle «verificate» finché non sono lette e confrontate con le correzioni sopra, in particolare art. 383 c.p.p., conservazione video e regali.

## Fonti ufficiali principali utilizzate

- TULPS art. 138, Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:regio.decreto:1931-06-18;773:1~art138
- Codice penale art. 625, Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:regio.decreto:1930-10-19;1398:1~art625!vig=2026-11-01
- Codice procedura penale art. 380, Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:codice.procedura.penale:1988-09-22;447~art380-com3
- Codice procedura penale art. 383, Gazzetta Ufficiale: https://www.gazzettaufficiale.it/atto/serie_generale/caricaArticolo?art.versione=1&art.idGruppo=55&art.flagTipoArticolo=0&art.codiceRedazionale=088G0492&art.idArticolo=383&art.idSottoArticolo=1&art.idSottoArticolo1=10&art.dataPubblicazioneGazzetta=1988-10-24&art.progressivo=0
- Garante Privacy, Provvedimento videosorveglianza 8 aprile 2010: https://www.garanteprivacy.it/home/docweb/-/docweb-display/docweb/1712680
- D.P.R. 62/2013 art. 4, Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2013;62~art4!vig=
- TUEL art. 43, Normattiva: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2000;267~art43!vig=
- Regolamento TULPS art. 255, Gazzetta Ufficiale: https://www.gazzettaufficiale.it/atto/serie_generale/caricaArticolo?art.versione=1&art.idGruppo=20&art.flagTipoArticolo=1&art.codiceRedazionale=040U0635&art.idArticolo=255&art.idSottoArticolo=1&art.idSottoArticolo1=10&art.dataPubblicazioneGazzetta=1940-06-26&art.progressivo=0

Le fonti complete per ciascun caso sono nel campo `sources` del JSON.

## Limiti

- Verifica giuridico-didattica su fonti ufficiali pubbliche al 2026-12-21; non è parere legale né sostituisce bando, regolamento di servizio, piano di emergenza, informativa privacy e procedure del Comune di Cagliari, non forniti in questa revisione.
- Qualifiche, obblighi e canali (Centrale Operativa, reperibili, ufficio oggetti rinvenuti, referente privacy/IT) sono formulati come principi con rinvio ai responsabili: vanno allineati agli atti reali dell'Ente prima della pubblicazione.
- Difficoltà e materia sono assegnazioni didattiche; nessun caso è classificato inglese perché gli scenari non lo richiedono.
- Le dispense PDF non sono state lette in questa revisione (solo elenco in `lessons.json`).

