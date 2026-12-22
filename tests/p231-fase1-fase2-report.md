# CagliariGPG P2.3.1 — Report Fase 1 + Fase 2

Versione app `0.5.1-p2.3.1` · badge `P2.3.1 · semplice · offline` ·
schema dati 6 (invariato) · cache service worker
`cagliari-gpg-p2-3-1-v1` · pacchetto 48 file.

Questo pacchetto chiude tutti i finding P0, P1-A e P1-B dell'audit
completo P2.3. La **Fase 3 non è inclusa** (simulazioni stratificate,
cue dei casi a bivi, filler/retry ripassi, distinzione
completamento/consolidamento, casi «quasi»): finché non sarà fatta, i
punteggi delle prove sono allenamento indicativo, non misura
definitiva di preparazione, e le modalità ufficiali del concorso
restano non note.

## Fase 1 — Uso reale

- **P0 Home all'avvio**: `init()` mostra la Home dopo il render
  (`showView("home")`): all'apertura si vedono subito
  «0/43 lezioni fatte · 43 rimaste», le durate e il pulsante INIZIA.
  Test DOM/browser-like che avvia pagina e script veri.
- **P1-A1 PDF offline**: navigazione a file con estensione (PDF
  inclusi) servita dalla cache corrente o dalla rete; offline senza
  cache restituisce la pagina offline, mai la shell HTML travestita
  da PDF. Test service worker dedicato.
- **P1-A2 Guida sicura**: `GUIDA-AGGIORNAMENTO.md` impone la sequenza
  carica contenuto in `seadreamsardinia/cagliari-gpg` (residui ancora
  presenti) → verifica deployment/badge da altro browser/dispositivo
  → solo poi elimina i residui → riverifica → tablet;
  `seadreamsardinia/cagliari-gpg-concorso` non si cancella prima
  della verifica sul tablet.
- **P1-A3 Lettura e conferma**: il pulsante INIZIA integra lettura del
  riassunto e conferma («Ho letto: fai gli esercizi» prima degli
  esercizi; «Ho studiato: chiudi la lezione» se manca solo la
  conferma, con sessione di sola lettura/chiusura). Pausa prima della
  conferma riprende esattamente dalla lettura.
- **P1-A4 Pausa sempre visibile**: barra sessione sticky sotto
  l'intestazione in verticale, orizzontale e con testo grande/molto
  grande; «Pausa ed esci — è salvato» resta raggiungibile. Correzione
  dopo verifica indipendente: `#view-session` è `display:block` (non
  grid, dove la barra era un grid item nella prima riga e lo sticky non
  aveva corsa), margine tra figli equivalente al gap, `[hidden]` vince
  con `!important`, sfondo opaco e spazio di scroll per barra impilata,
  così feedback/Continua non restano coperti. Se il salvataggio è
  bloccato o fallisce, etichetta e messaggio di pausa lo dicono invece
  di promettere «è salvato».
- **P1-A5 Documenti**: README, CHANGELOG, AVVIO-RAPIDO,
  ISTRUZIONI-TABLET-TURNISTA, CHECKLIST-COLLAUDO e
  GUIDA-AGGIORNAMENTO coerenti con P2.3.1, incluse prova in modalità
  aereo, schermata «Contenuti non caricati», ambito della partenza
  pulita e rifiuto delle copie di altre versioni. Il manuale PDF
  separato va aggiornato a parte con le etichette finali.

## Fase 2 — Dati e robustezza

- **P1-B1 Dati corrotti**: dati nuovi illeggibili/parziali senza copia
  valida non vengono mai azzerati in silenzio: banner «Progressi non
  leggibili: non ho cancellato niente», grezzo preservato (anche in
  `cagliari_gpg_state_corrupt_backup`), opzioni «Ripristina da una
  copia», «Scarica i dati illeggibili», «Ricomincia da zero»
  esplicito.
- **P1-B2 Schema futuro multi-tab**: una scheda vecchia non declassa
  né sovrascrive dati di schema più recente (merge, anteprima,
  salvataggio ed evento `storage` bloccati con avviso).
- **P1-B3 Aggiornamento solo sicuro**: `isSessionBusy` copre
  simulazione fuori vista, orale completa tra sezioni, editor/
  impostazioni/informatica non salvati, import backup pendente, nota
  report, registrazione audio e sintesi vocale.
- **P1-B4 Migrazione onesta**: migrazione rimandata o passo mancante/
  parziale lasciano l'archivio principale byte-identico, senza
  riscrittura/normalizzazione contro l'avviso.
- **P1-B5 Partenza pulita prudente**: vecchie chiavi e vecchie cache
  rimosse solo dopo contenuti caricati, verificati e Home mostrata;
  se i contenuti non si caricano, niente viene distrutto e compare
  «Contenuti non caricati» con «Riprova». Aggiornamento da
  P2.2.1/P2.3: partenza pulita una volta, poi i progressi nuovi sono
  conservati.
- **P1-B6 Reset atomico**: nuovo stato vuoto scritto e verificato
  prima di rimuovere copie/residui; a fallimento, rollback completo
  dei valori precedenti (test con failure injection).
- **P1-B7 Ripresa onesta**: minuti veri solo per la sessione nuova;
  in ripresa etichetta e dettaglio dicono il punto esatto (attività/
  domanda/sezione X di Y), priorità per recenza vera, niente doppione
  sessione/lezione.
- **P1-B8 Focus e schede**: dopo la risposta il focus va su Continua
  con annuncio per screen reader; schede materiali complete
  (frecce/Home/End, `aria-selected`, roving tabindex, pannello
  etichettato) e pulsanti Prove con scroll e focus sul titolo.

## Contenuti invariati

460 domande, 48 casi, 43 lezioni, 7 dispense PDF: file contenuti
byte-identici alla P2.3. Navigazione a 5 voci invariata
(Inizia / Lezioni / Prove / Progressi / Altro).

## Test

- Validatore contenuti: superato (unico warning preesistente: flag
  trap penale 38/60).
- Suite esistenti adattate: 22 + 55 + 14 + 13 + 22 = 126/126.
- Nuova suite `tests/p231-fase1-fase2.mjs`: 27/27 (totale 153/153),
  incluse regressione sticky con cascata CSS risolta (specificità,
  `!important`, antenati senza trappole) e modello geometrico del
  containing block lungo, e test DOM di pausa con salvataggio bloccato;
  con probe sui
  controesempi dell'audit (corrotti/parziali, schema futuro,
  migrazione rimandata/mancante, cleanup differito, reset con
  failure injection), test service worker e test DOM/browser-like
  di avvio reale, lettura, banner, contenuti falliti, update busy,
  schede materiali ed evento storage.

## Residui onesti

- Nessun browser headless disponibile nell'ambiente di correzione:
  lo scroll sticky reale non è stato provato in un motore di rendering;
  la regressione è strutturale/geometrica sul CSS e la verifica visiva
  resta in `CHECKLIST-COLLAUDO.md` (sessione lunga scorsa fino in fondo
  in verticale/orizzontale, testo grande/molto grande, feedback e
  Continua non coperti dalla barra).
- Tablet Android reale non ancora provato: installazione WebAPK,
  modalità aereo vera, visualizzatore PDF di Chrome Android, TTS,
  microfono e TalkBack reali, aggiornamento reale P2.2.1 → P2.3.1 e
  P2.3 → P2.3.1 sul dispositivo, quota/eviction reali restano da
  collaudare seguendo `CHECKLIST-COLLAUDO.md`.
- Fase 3 pendente: punteggi delle prove indicativi.
- Manuale PDF separato da aggiornare con le etichette P2.3.1.
- Pubblicazione non effettuata: destinazione futura
  `seadreamsardinia/cagliari-gpg`
  (https://seadreamsardinia.github.io/cagliari-gpg/), da caricare
  solo seguendo `GUIDA-AGGIORNAMENTO.md`.
