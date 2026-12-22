# Checklist collaudo tablet — CagliariGPG P2.3.1 “Semplice”

Da provare sul **tablet Android reale**, verticale e orizzontale, dopo la sovrascrittura in `seadreamsardinia/cagliari-gpg`. Segna solo ciò che hai visto davvero; se qualcosa non torna fai uno screenshot e non cancellare genericamente i dati del browser.

## Parte Piergiorgio: pubblicazione sicura e partenza pulita

- [ ] Pacchetto P2.3.1 verificato: contenuto della cartella/ZIP, **48 file**, nessuna cartella madre; percorsi `assets/`, `data/`, `dispense/`, `tests/`, `tools/` o file root.
- [ ] **Prima** caricato il contenuto per sovrascrittura in **`seadreamsardinia/cagliari-gpg`**; **non** toccato `seadreamsardinia/cagliari-gpg-concorso`; residui **non** ancora eliminati.
- [ ] Deployment GitHub Pages (**pages build and deployment**) completato con successo per il commit P2.3.1.
- [ ] Verifica da **altro browser o dispositivo** (non il tablet del figlio): https://seadreamsardinia.github.io/cagliari-gpg/ mostra titolo **CagliariGPG P2.3.1 — Semplice**, badge **P2.3.1 · semplice · offline**, Home **Inizia** visibile subito con conteggi, durate e pulsante grande.
- [ ] **Solo dopo** quella verifica: eliminati i residui della vecchia root (`data/legacy-map.json` e le 8 fixture `tests/legacy-fixtures/`), poi riverificati root finale, deployment e badge da altro dispositivo.
- [ ] Avvisato il figlio che l’avviso vecchio “i progressi restano salvati” non vale per questa transizione: partenza pulita rimuove vecchi dati CagliariGPG nello stesso browser, inclusa eventuale vecchia app concorso; nessun ritorno con i vecchi progressi.
- [ ] Vecchia icona eliminata dal tablet, qualunque browser l’abbia creata.
- [ ] In **Chrome**, link toccato oppure incollato nella barra superiore (non cercato in “Cerca con Google”).
- [ ] Titolo **CagliariGPG P2.3.1 — Semplice**, badge **P2.3.1 · semplice · offline** e Home visibile subito, senza dover toccare “Inizia” in basso.
- [ ] Se compariva la vecchia schermata/avviso: **Aggiorna ora** oppure chiusura/riapertura online, poi partenza pulita automatica senza conferme.
- [ ] In **Inizia**: **0/43 lezioni fatte · 43 rimaste**, durate 5/10/15/20/30, grande pulsante **INIZIA LA PRIMA LEZIONE · X MINUTI** con nome della lezione sotto. Nessuna schermata di benvenuto, nessuna card dati precedenti, nessuna importazione vecchi progressi.
- [ ] Installazione da Chrome e apertura solo dall’icona; stessa icona/browser usati per tutto il collaudo.
- [ ] **Modalità aereo = installazione riuscita:** riapertura dall’icona, Home visibile, pulsante grande, lettura riassunto, una domanda e una dispensa PDF si aprono senza internet.
- [ ] Chiusura e riapertura dopo qualche risposta: progressi **non** azzerati, pulsante con punto esatto (es. **CONTINUA · ATTIVITÀ X DI Y**), dettaglio coerente con il tipo di attività.
- [ ] **Progressi → Salva una copia dei progressi** scaricata e conservata fuori dal tablet; **Ripristina da una copia** mostra anteprima (unione consigliata) senza applicare, oppure applicata e verificata.
- [ ] Solo dopo queste verifiche sul tablet: eliminazione di `seadreamsardinia/cagliari-gpg-concorso` da parte di Piergiorgio. Prima no.

## Parte figlio: uso senza guida (osservare, non suggerire pulsanti)

- [ ] “Apri l’app e dimmi che cosa faresti adesso”: Home visibile subito, individua conteggi e pulsante grande entro pochi secondi.
- [ ] “Hai 10 minuti: inizia a studiare”: sceglie 10 minuti, preme il pulsante grande, arriva alla lettura del riassunto e capisce **Ho letto: fai gli esercizi**, senza schermate intermedie da interpretare.
- [ ] Risponde a una domanda: risposta → sicurezza → feedback breve → **Continua** (3 tocchi).
- [ ] “Fermati a metà e chiudi. Poi riapri e continua”: in una sessione lunga scorri fino in fondo (lettura lunga o feedback): **Pausa ed esci — è salvato** resta agganciata sotto l’intestazione e toccabile in verticale e orizzontale, anche con testo grande/molto grande; feedback e **Continua** non restano coperti dalla barra; ripresa esatta con etichetta e attività X di Y.
- [ ] “Dimmi quante lezioni hai fatto e quante te ne restano”: legge 0/43 o il valore attuale e le rimaste in Inizia/Progressi.
- [ ] “Trova una lezione di Privacy”: Lezioni → materia → lezione, con una azione principale chiara e riassunto leggibile.
- [ ] “Chiudi una lezione a cui manca solo la conferma” (se presente): pulsante **LEGGI E CONFERMA: CHIUDI LA LEZIONE**, poi **Ho studiato: chiudi la lezione**.
- [ ] “Fai i ripassi, se ce ne sono”: se pronti li trova in Inizia; se non ce ne sono capisce la riga “Nessun ripasso pronto adesso”.
- [ ] “Trova la prova scritta e la prova orale”: Prove → due grandi scelte; capisce che sono allenamenti ipotetici e indicativi, non il formato ufficiale né una misura definitiva.
- [ ] “Trova una dispensa PDF”: Lezioni → Dispense PDF; in modalità aereo la PDF si apre davvero (non torna la schermata dell’app).
- [ ] “Salva una copia dei progressi”: Progressi, pulsante in alto trovato senza lungo scroll.
- [ ] Testo grande/molto grande (Altro): pulsante grande, opzioni, navigazione a 5 voci e **Pausa ed esci — è salvato** leggibili e raggiungibili, niente tagli; orizzontale compreso.
- [ ] Inglese: ascolto con voce inglese del tablet in Prove e in una domanda inglese; se la voce manca, messaggio chiaro.
- [ ] Orale: estrazione, tentativo prima della risposta modello, audio locale facoltativo con stop/scarto corretti.
- [ ] TalkBack: Home all’apertura, navigazione a 5 voci, pulsante grande, opzioni domanda, feedback/**Continua** dopo la risposta, schede materiali con frecce e Pausa raggiungibili e annunciati sensatamente.
- [ ] Schermata vuota o **Contenuti non caricati**: sa controllare la connessione e premere **Riprova**, senza cancellare i dati del browser. Banner **Progressi non leggibili**: screenshot e aiuto, niente reset da solo.

## Da annotare

- riuscito da solo / con esitazione / bloccato; tempo approssimativo; tocchi sbagliati; parole non capite; frase detta quando è confuso.
- Confermato sul tablet reale vs ancora pendente: non trasformare “sembra che funzioni” in collaudo completo.
