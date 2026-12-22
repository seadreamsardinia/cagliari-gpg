# Rapporto P2.3 “Semplice” — implementazione e test

Versione **0.5.0-p2.3**, schema dati **6**, cache `cagliari-gpg-p2-3-v1`. Pacchetto locale di revisione: **nulla pubblicato dall’agente**. Destinazione futura: sovrascrittura di `seadreamsardinia/cagliari-gpg` (https://seadreamsardinia.github.io/cagliari-gpg/); `seadreamsardinia/cagliari-gpg-concorso` da eliminare solo dopo verifica sul tablet. Manuale PDF separato fuori da questo pacchetto.

## Scelte dati/aggiornamento

- Partenza pulita automatica una sola volta: vecchie chiavi note fino a P2.2.1 rimosse senza interazione, stato nuovo 0/43 e 43 rimaste, nessun avviso/conferma. Dati nuovi validi mai azzerati.
- Archivio stabile `cagliari_gpg_state` (+ copie interne, annulla import, copia prima aggiornamento). Migrazioni future passo-passo non distruttive con copia interna prima della scrittura; se la copia preventiva fallisce la migrazione è rimandata con avviso e dati intatti. Dati/copie di versione più recente preservati con salvataggio bloccato, senza cancellare nulla. Recupero da copie interne, copia prima aggiornamento e annulla import anche con archivio principale assente o illeggibile; partenza pulita e recupero scrivono e verificano prima di rimuovere alcunché.
- Copia/ripristino solo versione attuale; copie precedenti o di versione più recente rifiutate con spiegazione (aggiornare prima l’app). Validazione forma, controllo integrità, anteprima, unione/sostituzione protetta e annullamento invariati.
- Aggiornamento app: cache separata dai progressi; alla riapertura si applica da solo se non si sta studiando sullo schermo, durante sessione attiva viene rimandato; frase “App aggiornata. I tuoi progressi sono stati conservati.”
- Rimossi `data/legacy-map.json` e `tests/legacy-fixtures/`: import vecchi progressi non più presente. Restano solo campi interni di provenienza nei concetti/domande, non esposti in interfaccia.

## UX realizzata

Home corta con conteggi, durate 5/10/15/20/30 e una sola azione grande INIZIA/CONTINUA che avvia/riprende subito; navigazione Inizia/Lezioni/Prove/Progressi/Altro; sessione con “Pausa ed esci — è salvato”, domanda abituale in 3 tocchi e feedback breve con dettagli chiusi; copia progressi in alto in Progressi; editor prova, punti/traguardi, cronologia, prova iniziale facoltativa e ricomincia da zero chiusi/secondari; linguaggio umano nel percorso normale; badge “P2.3 · semplice · offline” sempre visibile.

## Test eseguiti (locale, prima dello ZIP)

- `python3 tools/validate-content.py .` — **VALIDAZIONE SUPERATA**: 460 domande, 48 casi, 7 dispense (43 lezioni derivate), opzione più lunga corretta stretta 108/460 = 23,5%. Avviso preesistente: flag “trap” su 38/60 domande di penale.
- `node tests/run-tests.mjs` — **22/22**.
- `node tests/p21-regressions.mjs` — **55/55**.
- `node tests/p22-regressions.mjs` — **14/14**.
- `node tests/p221-regressions.mjs` — **13/13**.
- `node tests/p23-semplice.mjs` — **22/22** (partenza pulita, non azzeramento, migrazione simulata 6→7 con copia preventiva, versione futura preservata, recupero copia interna anche con principale assente, copia futura preservata senza cancellare nulla, recupero da copia prima aggiornamento/annulla import, copia preventiva fallita con migrazione rimandata, scritture partenza/recupero fallite senza cancellazioni, copia/ripristino e rifiuto precedenti/future, ripresa sessione, Home, navigazione 5 voci e nascosta in sessione, domanda 3 tocchi in entrambi gli ordini, punti in italiano, banner fine sessione, frase vecchia app onesta, documenti).
- Totale suite Node: **126 test**.
- Smoke HTTP locale: tutti i file del pacchetto serviti con 200 e byte identici.
- ZIP estratto in cartella temporanea e validatore + 126 test rieseguiti sui file estratti (vedi report di consegna per conteggi finali).

## Limiti / collaudo pendente

Nessun browser headless disponibile nell’ambiente: screenshot responsive non eseguiti. Installazione reale, funzionamento senza internet, voce inglese, microfono, TalkBack, orientamento e testo grande sul **tablet Android reale** restano da verificare con `CHECKLIST-COLLAUDO.md`. Aggiornamento senza interruzione sessione verificato staticamente e a livello dati, non con service worker reale sul tablet.
