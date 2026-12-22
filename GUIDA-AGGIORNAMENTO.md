# Guida aggiornamento GitHub — CagliariGPG P2.2.1 in `cagliari-gpg`

Questa guida è per Piergiorgio. La P2.2.1 è un pacchetto locale da revisionare: **nulla è stato pubblicato dall’agente**. Pubblichi tu, sovrascrivendo l’app esistente.

## Destinazione corretta

- Repository da sovrascrivere: **`seadreamsardinia/cagliari-gpg`** (app più recente, attualmente P2.1)
- Sito finale: **https://seadreamsardinia.github.io/cagliari-gpg/**
- La P2.2.1 **non** va pubblicata come nuova app/repository separata e **non** va caricata in `seadreamsardinia/cagliari-gpg-concorso`.
- La vecchia app/repository `seadreamsardinia/cagliari-gpg-concorso` verrà eliminata da te **solo dopo** verifica completa della P2.2.1 online in `cagliari-gpg`. Non eliminarla prima: se upload/deployment fallisce, resta disponibile come riferimento finché la nuova versione non è verificata.

## Prima di caricare: confronto con la root P2.1 e residui

1. Decomprimi `cagliari-gpg-p2-2-1.zip` e apri la cartella `cagliari-gpg-p2-2-1`.
2. In GitHub apri **`seadreamsardinia/cagliari-gpg`** e guarda la root attuale della P2.1.
3. Confronta root repository e contenuto locale P2.2.1. Nella root finale devono esserci solo gli elementi P2.2.1 elencati sotto.
4. Elimina dal repository **solo** gli eventuali file/cartelle residui della root P2.1 che non sono più presenti nel pacchetto P2.2.1, dopo averli confrontati con l’elenco locale. Non eliminare elementi che hanno lo stesso nome/percorso nel pacchetto: saranno sovrascritti dal caricamento.
5. Non caricare mai backup JSON personali, esportazioni progressi o registrazioni audio nel repository pubblico.

## Caricamento per sovrascrittura

1. Seleziona **il contenuto** della cartella locale `cagliari-gpg-p2-2-1`, non lo ZIP e non la cartella esterna.
2. In `seadreamsardinia/cagliari-gpg` scegli **Add file → Upload files**.
3. Trascina tutti gli elementi selezionati.
4. Controlla i percorsi: devono iniziare con `assets/`, `data/`, `dispense/`, `tests/`, `tools/` oppure essere file root. Non deve comparire una cartella madre `cagliari-gpg-p2-2-1/`.
5. Messaggio commit consigliato: `Sovrascrittura CagliariGPG P2.2.1 percorso libero`.
6. Scegli **Commit directly to the main branch** e conferma **Commit changes**. Se hai eliminato residui in commit separati, va bene purché alla fine root e sito siano quelli sotto.

Root finale attesa:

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

## Verifica deployment e sito

1. In GitHub controlla che l’ultimo commit sia quello P2.2.1 e che **GitHub Pages / pages build and deployment** sia completato con successo.
2. Apri https://seadreamsardinia.github.io/cagliari-gpg/ .
3. Verifica titolo **CagliariGPG — Percorso libero P2.2.1** e badge **P2.2.1 · percorso libero · offline**.
4. Verifica Home percorso libero, **Nuova lezione**, durate 5/10/15/20/30 e nessun recupero vecchi progressi in primo piano.
5. Se vedi ancora la P2.1, attendi il deployment, ricarica online o usa una finestra privata per distinguere cache da pubblicazione. Non cancellare genericamente i dati del sito.

## Tablet: ripartenza da zero obbligatoria

Sovrascrivere i file non cancella automaticamente `localStorage`. Sullo stesso origin GitHub Pages possono esistere chiavi legacy/P0/P1/P2/P2.1. Il figlio riparte da zero, senza migrazione.

1. Sul tablet Android apri https://seadreamsardinia.github.io/cagliari-gpg/ in Chrome e lascia caricare online.
2. Se compare la card “dati di una versione precedente trovati”, conferma la ripartenza da zero: quei dati non sono stati caricati.
3. Verifica in Home: **0%**, **0/43 lezioni completate**, **43 lezioni da iniziare**, 0/460 concetti consolidati, 0/48 casi svolti.
4. Se non vedi questi valori, vai in **Progressi → Azzeramento mirato**, segui backup preventivo e conferme, poi riverifica **0%, 0/43, 43 da iniziare**.
5. **Non cancellare genericamente “dati del sito”**: lo stesso origin GitHub Pages può ospitare altre app. Usa solo l’azzeramento mirato CagliariGPG.
6. Installa/aggiorna l’app dalla schermata Home, aprila online una volta, poi prova modalità aereo: Home, lezione, domanda e PDF offline.

## Solo dopo verifica: elimina la vecchia app

Quando titolo/badge, ripartenza 0%, installazione e offline in `cagliari-gpg` sono verificati, puoi eliminare tu la vecchia app/repository `seadreamsardinia/cagliari-gpg-concorso`. Prima di allora lasciala dov’è.
