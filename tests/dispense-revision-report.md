# CagliariGPG P1 — Rapporto di verifica e riscrittura dispense

Data: 21 dicembre 2026 · Versione dispense: 2.0-P1 · Stato: **non pubblicato**, originali e P0 non modificati.

## Metodo e perimetro della verifica

- Lette integralmente le 5 dispense originali (estrazione testo in `../extracted/`), GOAL P1, roadmap/specifiche,
  README P0, `tests/source-validation-report.md` P0, `data/questions.json` (94 concetti), `data/cases.json`
  (30 casi) e `data/lessons.json` P0.
- Confronto con fonti ufficiali: Normattiva/Gazzetta Ufficiale (TULPS, Reg. TULPS, R.D.L. 1952/1935,
  D.M. 269/2010 consolidato, TUEL, L. 241/1990, L. 182/2025, codici), EUR-Lex (GDPR), Garante Privacy
  (FAQ e provvedimento videosorveglianza), EDPB Linee guida 3/2019, ANAC (accesso civico), AgID (PEC/SPID),
  ACN/CSIRT (phishing, USB, videocamere connesse), Prefetture/Ministero dell'Interno, Comune di Cagliari
  (pagina concorso). URL puntuali in ciascun PDF, sezione «Fonti ufficiali e avvertenze», e in
  `lessons.json` (`sourceRefs` per sezione).
- **Non dichiarato come verificato ciò che non è stato controllato**: regolamento interno di servizio del
  Comune, piano di emergenza delle sedi, ordini di servizio, prassi della Prefettura di Cagliari, criteri
  dettagliati della Commissione e programma ufficiale dettagliato di inglese/informatica **non erano
  disponibili**. Ogni passaggio che ne dipende è formulato come metodo/checklist da confermare, non come
  procedura certa. Le dispense 6 e 7 sono supporti di studio costruiti sulle materie del bando e sui
  concetti P0, non il programma ufficiale dettagliato.
- Riscrittura didattica, non restyling: ogni dispensa ha copertina con versione/data, obiettivi, mappa,
  indice paginato, sezioni progressive con tabelle di distinzione, checklist operative, esempi/casi,
  errori/trabocchetti, recap di 5 minuti, autoverifica (8 domande) con risposte separate, fonti/avvertenze.

## Metriche

| Dispensa | Pagine | Parole (testo PDF) | Dimensione | Segnalibri | Link |
|---|---:|---:|---:|---:|---:|
| 1 TULPS/D.M.269 | 11 | 3.340 | 37.609 B | 13 | 14 |
| 2 Penale | 9 | 2.770 | 32.801 B | 14 | 12 |
| 3 TUEL | 9 | 2.427 | 29.809 B | 13 | 9 |
| 4 Amministrativo | 8 | 2.215 | 28.158 B | 13 | 9 |
| 5 Privacy/video | 9 | 2.475 | 28.572 B | 13 | 7 |
| 6 Inglese operativo | 9 | 2.435 | 27.897 B | 13 | 5 |
| 7 Informatica pratica | 8 | 2.195 | 26.633 B | 13 | 7 |

Originali: 3–4 pagine e circa 1.200–1.450 parole ciascuna. Nuove: A4, testo estraibile/selezionabile,
metadati (titolo/autore/oggetto/parole chiave), numerazione pagine, indice con pagine, segnalibri PDF,
link cliccabili alle fonti. Verifica automatica: `src/verify.py` → **VERIFICA OK** (pagine, testo,
metadati, segnalibri, link, sezioni obbligatorie, lessons/mappe complete, manual P0 invariato).
Controllo visivo a campione su copertina/indice/prima sezione della Dispensa 1.

## Dispensa 1 — TULPS, Regolamento e D.M. 269/2010

Errori/imprecisioni corretti rispetto all'originale:

1. Requisito art. 138: «obblighi scolastici» → **obblighi di leva**; «condanna per delitto (non colposo)» →
   **condanna per delitto** (la norma non aggiunge «non colposo»); «buona condotta accertata sotto il profilo
   armi» → **ottima condotta morale**, con nota sulla sentenza Corte cost. 311/1996 (condotta politica).
2. Qualifica: precisato **ultimo comma art. 138** (non comma 2/5), «salvo diversa previsione», solo nelle
   funzioni di custodia/vigilanza.
3. Nomina: aggiunta verifica del rapporto di lavoro/atto di affidamento; rinnovo prima della scadenza senza
   termini anticipati universali (60/90 giorni variano per Prefettura).
4. Dichiarazione beni: **art. 249 Reg.** (non 252, province diverse); giuramento art. 250 senza formula
   semplificata non verificata.
5. Prefetto/Questore: Questore non «approva il regolamento tecnico-operativo» in assoluto; ricondotto a
   modalità di servizio R.D.L. 1952/1935 e vigilanza tecnico-operativa; tabella operazioni/tariffe al Prefetto.
6. Documenti in servizio: elenco assoluto (decreto/tesserino/licenza/libretto) degradato a promemoria da
   verificare con decreto/regolamento/ordini.
7. Sospensione/revoca: eliminato «risoluzione di diritto del rapporto»; previo procedimento e conseguenze
   secondo pubblico impiego/contratto/atti Ente. Importi art. 140 non più citati a memoria.
8. Servizi: classi ricondotte a **classificazione D.M. 269/2010** (non testo art. 256-bis); aggiunte
   antitaccheggio/telesorveglianza/intervento con nota di applicabilità comunale.
9. **Ambito D.M. 269/2010 chiarito**: istituti/servizi autorizzati (artt. 256-bis/257-bis Reg.); prescrizioni
   non automaticamente applicabili alla GPG dipendente diretta ex art. 133 senza richiamo in
   bando/decreto/regolamento.
10. Armi: porto a tassa ridotta ex art. 138 distinto da art. 42 generale; capacità tecnica art. 8 L. 110/1975
    con **presunzione servizio armato nei 10 anni** (non TSN assoluto); custodia diligente art. 20 senza
    trasformare cassaforte/armeria in obbligo normativo unico; aggiornamento All. D corretto
    (documento annuale, esercitazioni almeno quadrimestrali, corso annuale di tiro per dipendenti di
    istituto; non «annuale/triennale» né quadrimestrale universale); verifiche psico-fisiche senza cadenza
    universale inventata.
11. Requisiti professionali/formazione art. 138 co. 2 e volontario di truppa: aggiunti con rinvio a
    bando/atti, senza equivalenze inventate.

Aggiunte: tabella tre piani (legge/D.M./atti Ente), tabella può/non può, checklist turno/accessi/ronde/
emergenza/relazione, casi (visitatore senza documento, effrazione, smarrimento titoli).

Fonti: Normattiva art. 138 TULPS e D.M. 269/2010 consolidato, Gazzetta artt. 133/134/138/139 e art. 255
Reg., R.D.L. 1952/1935, L. 110/1975 art. 8, Comune di Cagliari.

Limiti: applicabilità concreta D.M. 269, giuramento/prassi Prefettura, documenti in servizio, custodia
arma e formazione dipendono da bando, decreto, regolamento e ordini non forniti.

## Dispensa 2 — Diritto penale e procedura penale

Errori/imprecisioni corretti:

1. «Art. 138, comma 2» → **ultimo comma**; qualifica solo in custodia/vigilanza.
2. Insulto grave: aggiunta abrogazione ingiuria (D.Lgs. 7/2016) e non automaticità di oltraggio
   art. 341-bis/resistenza art. 337 senza violenza/minaccia.
3. Querela: regola 3 mesi con **eccezioni/termini speciali**, non assoluta.
4. Procedibilità post D.Lgs. 150/2022: cose esposte a pubblica fede **a querela**, distinte da cose
   destinate a pubblico servizio/in ufficio pubblico (d'ufficio nei casi indicati); lesioni art. 582 a
   querela salvo aggravanti (non soglia 40 giorni); danneggiamento edificio pubblico distinto da pubblica fede.
5. Legittima difesa: aggiunte presunzioni domiciliari commi 2–4 art. 52 con avvertenza di non applicarle
   automaticamente a uffici/aree di servizio.
6. Art. 53: precisati presupposti e inapplicabilità alla GPG; art. 51 ordine manifestamente criminoso.
7. Arresto: art. 383 **facoltà** nei casi ex art. 380 per delitti d'ufficio, consegna senza ritardo, verbale
   PG; trattenimento indebito possibile art. 605, non art. 606 (reato proprio del pubblico ufficiale).
8. Denuncia art. 331 c.p.p. scritta senza ritardo e art. 362; relazione interna ≠ denuncia; verbale
   art. 255 distinto.
9. Reati PA: concussione art. 317 ricondotta al pubblico ufficiale; corruzione incaricato art. 320; offerta
   rifiutata possibile istigazione art. 322; aggiunto art. 314-bis (2024); art. 328 con soggetto/atto dovuto.
10. Falsità: **art. 496** davanti a GPG/incaricato interrogante, non 495.

Aggiunte: metodo orale per reato, checklist flagranza/documentazione, casi (ladro in fuga, denuncia
consegnata alla GPG, rissa, persona alterata, regalo).

Fonti: Normattiva artt. 52, 314, 337, 625, 635 c.p., D.Lgs. 150/2022, Gazzetta artt. 331/383 c.p.p.

Limiti: elenco completo art. 380 e cornici edittali non riprodotti integralmente (scelta didattica);
valutazioni concrete restano a PG/AG e procedure Ente.

## Dispensa 3 — TUEL ed enti locali

Errori/imprecisioni corretti:

1. TUEL non presentato solo come attuazione art. 118 Cost.; quadro artt. 5/114/117/118.
2. Giunta: tetto assessori **12** ex art. 47 (eliminato «16 oltre 250.000 abitanti» come regola vigente);
   arrotondamento e rinvio a statuto/norme successive per numero concreto.
3. Direttore generale: spiegate **due soglie** — testo art. 108 (>15.000) e soppressione sotto 100.000
   abitanti (L. 191/2009, eccezioni regionali) — invece di soglia unica.
4. Revisori: distinzione **art. 234 composizione** (collegio 3, unico sotto 15.000 nei casi previsti) e
   **art. 239 funzioni**.
5. Ordinanze: artt. 50 co. 5 e 54 con veste, presupposto e comunicazione al Prefetto; contingibilità non
   libera (motivazione/proporzione/temporaneità).
6. Sfiducia: 2/5 senza computare Sindaco, appello nominale, maggioranza assoluta componenti; dimissioni
   efficaci dopo 20 giorni; scioglimento ex art. 141.
7. PEG art. 169 e PIAO attribuiti correttamente; funzioni dirigenziali piccoli Comuni art. 109 co. 2.
8. Pubblicità atti art. 10 distinta da consegna documenti al varco/accesso.

Aggiunte: tabelle Consiglio/Giunta/Sindaco/dirigenti, casi (consigliere fuori orario, manifestazione,
conflitto disposizioni/regolamento).

Fonti: Gazzetta art. 36 TUEL, Normattiva artt. 42, 47, 107, 239 e testo TUEL, Comune di Cagliari.

Limiti: statuto/regolamenti del Comune di Cagliari e composizione concreta organi non verificati in questa
sede; numeri concreti da atti dell'Ente.

## Dispensa 4 — Diritto amministrativo e pubblico impiego

Errori/imprecisioni corretti:

1. **Annullamento d'ufficio: 12 → 6 mesi** per autorizzazioni/vantaggi economici (L. 182/2025, in vigore
   18 dicembre 2025), inclusi casi ex art. 20; eccezione false dichiarazioni con reato accertato con
   giudicato; tetto non universale per ogni atto.
2. Termini art. 2: gradazione 30/90 (regolamento)/180 (solo legge), sospensione una volta max 30 giorni.
3. Fasi procedimento presentate come schema didattico, non elenco tassativo di legge.
4. Preavviso di rigetto: 10 giorni, sospensione termini, eccezioni concorsuali/previdenziali.
5. SCIA: controlli 60/30 giorni e successivo intervento in autotutela alle condizioni art. 21-nonies
   (non «poi nulla»).
6. Accesso civico generalizzato: limiti art. 5-bis con **pregiudizio concreto e accesso parziale**, non
   limite assoluto; controinteressati 10 giorni.
7. Disciplina: procedimento art. 55-bis, falsa presenza art. 55-quater; distinzione responsabilità
   disciplinare/penale/civile/contabile.
8. Regali: valore orientativo 150 euro con possibile limite inferiore Ente; denaro per favore sempre
   rifiuto/segnalazione.

Aggiunte: tabella tre accessi, casi (plico urgente, oggetto rinvenuto art. 927 c.c., cane guida
L. 37/1974, regalo in denaro), checklist codice comportamento.

Fonti: Normattiva L. 241/1990 artt. 2/3/22, L. 182/2025, ANAC accesso civico, D.P.R. 62/2013 art. 4,
D.P.R. 81/2023.

Limiti: codice di comportamento e regolamento disciplinare dell'Ente, canali whistleblowing e protocollo
concreti non forniti.

## Dispensa 5 — Privacy e videosorveglianza

Errori/imprecisioni corretti (soprattutto assoluti):

1. Conservazione video **24–48 ore / 7 giorni universali eliminati**: Titolare fissa tempo necessario con
   accountability; pochi giorni riferimento ordinario Garante/EDPB; provvedimento 2010 pre-GDPR come
   riferimento storico/pratico.
2. Telecamere finte non «sempre illecite» in astratto: problemi correttezza/trasparenza/falsa sicurezza,
   decisione Titolare.
3. Divieto divulgazione riformulato: GPG non consegna al varco/USB personale; estrazione/consegna solo
   autorizzati a PG/AG o su valutazione Titolare con oscuramenti.
4. Registro accessi: trattenere/fotocopiare documento e impronte/motivo medico non assoluti astratti, ma
   senza base/necessità/procedura trattamenti eccedenti; regola pratica: se non è in procedura, non raccoglierlo.
5. Responsabile ex art. 28 non ogni fornitore esterno; DPO consiglia/sorveglia, Titolare decide.
6. Base giuridica PA art. 6 lett. c/e con fondamento normativo; consenso non scorciatoia al varco.
7. Diritti: risposta un mese prorogabile due, gratuità con eccezioni richieste eccessive.
8. DPIA art. 35 par. 3 lett. c solo sorveglianza sistematica larga scala zone pubbliche, non ogni telecamera.
9. Lavoratori art. 4 L. 300/1970: accordo/autorizzazione Ispettorato territorialmente competente,
   informazione, strumenti lavoro/accessi distinti.
10. Breach: notifica Titolare 72 ore salvo rischio improbabile, registro anche non notificati, art. 34
    rischio elevato; Responsabile avvisa Titolare senza ingiustificato ritardo.

Aggiunte: pseudonimizzazione vs anonimizzazione, checklist portineria/video/sicurezza accessi, casi
(furto parcheggio, riprese smartphone, ransomware, richiesta dati dipendenti).

Fonti: EUR-Lex GDPR, Garante FAQ e provvedimento 2010, EDPB 3/2019, Normattiva art. 2-ter Codice, ANAC.

Limiti: informative, registro trattamenti, DPIA, tempi conservazione, designazioni e procedure video del
Comune non forniti; valori concreti da atti del Titolare/DPO.

## Dispensa 6 — Inglese operativo base (nuova)

Contenuto: presentarsi/documenti/appuntamenti, indicazioni luoghi/piani/orari, regole/segnaletica
(restricted area, unattended bag, keep clear–fire exit, CCTV), emergenze/salute, 4 mini-dialoghi con
comprensione, pronuncia semplice per italofoni (trascrizione non IPA, dichiarata), frasi ponte e strategia
orale. Collegata ai 5 concetti inglese P0. Supporto di studio: livello e programma ufficiale dettagliato
non noti; frasi operative sicure, non corso completo di lingua.

Fonti: Comune di Cagliari pagina concorso, Cambridge/Oxford Learner's Dictionaries per termini P0.

## Dispensa 7 — Informatica pratica intermedia (nuova)

Contenuto: account/password/MFA/postazione (Windows+L, minimo privilegio), phishing/malware/USB/
ransomware, file/PDF/versioni/backup, email/PEC/firma/protocollo a concetti, browser/servizi/privacy
postazione, videosorveglianza digitale/log/incidenti. Scenari operativi in ogni sezione. Collegata ai
4 concetti informatica P0. Supporto di studio: sistemi, policy IT e procedure dell'Ente non forniti;
nessuna istruzione a modificare sistemi fuori competenza.

Fonti: ACN/CSIRT phishing e USB, ACN videocamere connesse, AgID PEC e manuale SPID, Microsoft Support,
Garante FAQ videosorveglianza. PEC: D.P.R. 68/2005 e art. 48 CAD richiamati nel testo.

## lessons.json e mappe

- `output/lessons.json` (versione 2): `manual` P0 **invariato byte-per-byte nel contenuto** (verifica
  automatica di uguaglianza), `dispense[7]` con id, title, subject, file (`dispense/…`), version
  `2.0-P1`, updatedAt `2026-12-21`, subtitle, objectives, sections[43 totali] con id, title, summary,
  body/text/html, conceptIds, questionIds, caseIds, sourceRefs, più `searchText` per dispensa.
- Ogni domanda P0 (94/94) e ogni caso P0 (30/30) collegati alla sezione più pertinente in
  `output/question-lesson-map.json` e `output/case-lesson-map.json` (con `lessonRef`
  `dispensa-N#section-id`); P0 non modificata. Sezioni senza domande P0 (procedure operative,
  portineria, indicazioni/dialoghi/pronuncia inglese, file/PEC/browser informatica) restano collegate a
  casi o sono ampliamenti didattici dichiarati: è una lacuna di copertura della banca P0, non un errore
  di mappatura.

## Riproduzione

Sorgenti in `../src/` (`content_a.py`, `content_b.py`, `content_c.py`, `build.py`, `verify.py`).
Da `dispense-work/`: `.venv/bin/python src/build.py && .venv/bin/python src/verify.py`
(dipendenze in `.venv`: reportlab, pypdf). Output rigenerato in `output/`; metriche in `../metrics.json`.

## Limiti residui e raccomandazioni al coordinatore

1. Revisione legale esterna non svolta: verifica documentale su fonti ufficiali e P0, come per la P0.
2. Prima dell'uso operativo integrare regolamento di servizio, piano emergenza, procedure accessi/video/
   IT e prassi Prefettura; aggiornare checklist con canali e numeri interni reali.
3. Quando Commissione/Comune pubblicano modalità e programma dettagliato (specie inglese/informatica),
   riallineare dispense 6–7 e preset simulazione senza modificare progressi.
4. Valutare espansione banca domande per sezioni oggi senza concetti P0 e test di lettura su smartphone
   Android con lo studente.
