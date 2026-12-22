# Guida aggiornamento GitHub — CagliariGPG P2.3.1 “Semplice” in `cagliari-gpg`

Questa guida è per Piergiorgio. La P2.3.1 è un pacchetto locale da revisionare: **nulla è stato pubblicato dall’agente**. Pubblichi tu, sovrascrivendo l’app esistente, dopo revisione e collaudo. Segui la sequenza nell’ordine: **carica → verifica da altro dispositivo → elimina residui → riverifica → tablet**. Non invertire i passi.

## Destinazione corretta

- Repository da sovrascrivere: **`seadreamsardinia/cagliari-gpg`**
- Sito finale: **https://seadreamsardinia.github.io/cagliari-gpg/**
- La P2.3.1 **non** va pubblicata come nuova app/repository separata e **non** va caricata in `seadreamsardinia/cagliari-gpg-concorso`.
- `seadreamsardinia/cagliari-gpg-concorso` va eliminata da te **solo dopo** la verifica completa sul tablet della P2.3.1 in `cagliari-gpg` (titolo/badge, Home visibile, 0/43 e 43 rimaste, installazione, modalità aereo con domanda e PDF, ripresa, copia progressi). Non eliminarla prima.

## Passo 1 — Carica il contenuto in `seadreamsardinia/cagliari-gpg` (residui ancora presenti)

1. Decomprimi `cagliari-gpg-p2-3-1.zip` e apri la cartella `cagliari-gpg-p2-3-1`. Controlla che contenga **48 file** in totale (root + sottocartelle).
2. Seleziona **il contenuto** della cartella locale, non lo ZIP e non la cartella esterna.
3. In GitHub apri **`seadreamsardinia/cagliari-gpg`** e scegli **Add file → Upload files**.
4. Trascina tutti gli elementi selezionati.
5. Controlla i percorsi: devono iniziare con `assets/`, `data/`, `dispense/`, `tests/`, `tools/` oppure essere file root. Non deve comparire una cartella madre `cagliari-gpg-p2-3-1/`.
6. Messaggio commit consigliato: `Sovrascrittura CagliariGPG P2.3.1 semplice`.
7. Scegli **Commit directly to the main branch** e conferma **Commit changes**.
8. **Non eliminare ancora** `data/legacy-map.json` né `tests/legacy-fixtures/`: la vecchia P2.2.1 li carica ancora finché la nuova versione non è verificata online. Eliminarli prima può rompere il sito attuale.

Root finale attesa dopo il Passo 3:

- `AVVIO-RAPIDO.md`
- `CHANGELOG.md`
- `CHECKLIST-COLLAUDO.md`
- `GUIDA-AGGIORNAMENTO.md`
- `ISTRUZIONI-TABLET-TURNISTA.md`
- `README.md`
- `assets`
- `data`
- `dispense`
- `index.html`
- `manifest.webmanifest`
- `offline.html`
- `service-worker.js`
- `tests`
- `tools`

Non caricare mai copie dei progressi, esportazioni o registrazioni audio nel repository pubblico.

## Passo 2 — Verifica deployment e badge da altro browser/dispositivo

1. In GitHub controlla che l’ultimo commit sia quello P2.3.1 e che **GitHub Pages / pages build and deployment** sia completato con successo.
2. Da un **altro browser o dispositivo** (non il tablet del figlio), apri https://seadreamsardinia.github.io/cagliari-gpg/ toccando il link o incollandolo nella barra superiore di Chrome (non cercarlo in “Cerca con Google”).
3. Verifica titolo **CagliariGPG P2.3.1 — Semplice** e badge **P2.3.1 · semplice · offline**.
4. Verifica Home **Inizia** visibile subito: **0/43 lezioni fatte · 43 rimaste** (o i progressi di quel dispositivo), durate 5/10/15/20/30, un solo pulsante grande, navigazione **Inizia / Lezioni / Prove / Progressi / Altro**.
5. Se vedi ancora la vecchia versione, attendi il deployment, poi **Aggiorna ora** se compare l’avviso, oppure chiudi e riapri online. Non cancellare genericamente i dati del browser e non passare ancora al tablet del figlio.

## Passo 3 — Solo ora elimina i residui della vecchia root

Residui rispetto alla P2.2.1: **9 file** che non esistono più nel pacchetto P2.3.1:

- `data/legacy-map.json`
- `tests/legacy-fixtures/advanced-valid.json`
- `tests/legacy-fixtures/answers-array.json`
- `tests/legacy-fixtures/answers-null.json`
- `tests/legacy-fixtures/base-conflict.json`
- `tests/legacy-fixtures/base-invalid-entries.json`
- `tests/legacy-fixtures/base-valid.json`
- `tests/legacy-fixtures/corrupt.json`
- `tests/legacy-fixtures/empty.json`

Da interfaccia web GitHub non si elimina una cartella in un gesto solo: apri ogni file, usa il menu **… → Delete file**, conferma con **Commit changes** (puoi fare un commit per file). Elimina **solo** questi residui: non eliminare elementi con lo stesso nome/percorso nel pacchetto P2.3.1.

## Passo 4 — Riverifica root finale e sito

1. Controlla che la root contenga solo gli elementi elencati sopra e che `data/legacy-map.json` e `tests/legacy-fixtures/` non ci siano più.
2. Controlla che **pages build and deployment** dell’ultimo commit sia completato con successo.
3. Da altro browser/dispositivo riapri il sito e riverifica titolo, badge **P2.3.1 · semplice · offline** e Home visibile subito.

## Passo 5 — Tablet: partenza pulita automatica e browser unico

Sovrascrivere i file non cancella da solo i dati nel browser: è la P2.3.1, alla prima apertura riuscita, a ignorare e rimuovere automaticamente i vecchi dati CagliariGPG noti e partire da zero, **senza conferme**, dopo contenuti verificati e Home mostrata. I progressi nuovi, una volta creati, non vengono più azzerati dagli aggiornamenti. Attenzione: la partenza pulita rimuove i vecchi dati CagliariGPG sullo stesso indirizzo, inclusi eventuali progressi della vecchia app concorso nello stesso browser, e le vecchie copie offline CagliariGPG sullo stesso dominio: dopo la prima apertura riuscita non si torna alla vecchia app con i suoi progressi. Dati di altri siti o app non CagliariGPG non vengono toccati. Avvisa il figlio che l’avviso vecchio “i progressi restano salvati” non vale per questa transizione.

1. Sul tablet elimina la vecchia icona, qualunque browser l’abbia creata. Cancellare solo l’icona non garantisce di rimuovere cache/dati: se compare la vecchia schermata o un avviso, un tocco su **Aggiorna ora** o chiusura/riapertura online può servire; dopo, la partenza pulita è automatica.
2. Apri il link in **Chrome** (tocco o incolla nella barra superiore), lascia caricare online. Home **Inizia** visibile subito.
3. Verifica **0/43 lezioni fatte · 43 rimaste** e pulsante **INIZIA LA PRIMA LEZIONE · X MINUTI**. Nessuna schermata di benvenuto e nessuna conferma.
4. Installa da Chrome (menu ⋮ → **Installa app** / **Aggiungi a schermata Home**) e usa **solo l’icona**, sempre lo stesso browser. Cambiando browser i progressi sembrano sparire perché stanno nell’altro browser: per spostarli serve la copia da **Progressi → Salva una copia dei progressi**.
5. **Prova modalità aereo:** riapri dall’icona, premi il pulsante grande, leggi il riassunto, premi **Ho letto: fai gli esercizi**, rispondi a una domanda, apri una dispensa PDF. Poi fai qualche risposta, chiudi e riapri: il pulsante deve riprendere dal punto esatto senza azzerare.
6. Se i valori non sono 0/43 e 43 rimaste, o compare **Progressi non leggibili**, fai uno screenshot e non cancellare genericamente i dati del browser. Ricominciare da zero, se serve, è in **Altro → Ricomincia da zero**.

## Aggiornamenti futuri

Da questa versione in poi gli aggiornamenti **conservano i progressi**: archivio stabile, migrazioni automatiche non distruttive con copia interna prima della migrazione, cache dell’app separata dai dati. Un aggiornamento pronto non interrompe attività in corso o lavoro non salvato; quando è sicuro compare **Aggiorna ora / Più tardi**, oppure alla riapertura senza attività in corso si applica da solo. A ogni rilascio futuro va cambiata la versione della cache nel service worker e va provata la migrazione con progressi esistenti. Finché la Fase 3 non è fatta, le prove restano allenamento indicativo, non misura definitiva.

## Solo dopo verifica sul tablet: elimina la vecchia app

Quando titolo/badge, Home visibile, partenza pulita 0/43 e 43 rimaste, installazione, modalità aereo con domanda e PDF, ripresa e copia progressi in `cagliari-gpg` sono verificati sul tablet, puoi eliminare tu `seadreamsardinia/cagliari-gpg-concorso`. Prima di allora lasciala dov’è.
