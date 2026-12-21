# Guida aggiornamento GitHub — CagliariGPG P2 → P2.1

Obiettivo: sostituire i file del repository pubblico `seadreamsardinia/cagliari-gpg` (sito https://seadreamsardinia.github.io/cagliari-gpg/) con la P2.1, **senza perdere i progressi** sul telefono e **senza toccare** il repository della vecchia app `cagliari-gpg-concorso`.

## Perché i progressi non si perdono

I progressi non stanno nel repository: sono salvati nel browser del telefono (localStorage, schema v4 invariato) e nei backup JSON esportati. Sostituire i file del sito aggiorna solo codice e contenuti; alla prima apertura la P2.1 legge lo stesso stato v4 della P2. Le chiavi P0/P1 e della vecchia app non vengono cancellate.

## Prima di iniziare

1. Sul telefono con i progressi: apri la P2, esporta un backup (Progressi → Backup) e conservalo fuori dal telefono.
2. Decomprimi `cagliari-gpg-p2-1.zip` sul computer. Dentro trovi la cartella `cagliari-gpg-p2-1` con `index.html` nella sua root.
3. Non caricare mai backup JSON personali nel repository pubblico.

## Aggiornamento via interfaccia web GitHub

1. Apri il repository `cagliari-gpg` (non `cagliari-gpg-concorso`).
2. **Add file → Upload files**.
3. Trascina **il contenuto** della cartella `cagliari-gpg-p2-1` (tutti gli elementi: `assets`, `data`, `dispense`, `tests`, `tools`, `index.html`, `manifest.webmanifest`, `offline.html`, `service-worker.js`, `README.md`, `CHANGELOG.md`, `GUIDA-AGGIORNAMENTO.md`, `CHECKLIST-COLLAUDO.md`), non la cartella esterna e non lo ZIP.
4. GitHub segnalerà i file esistenti che verranno sostituiti: è atteso. Commit con messaggio, ad esempio: `Aggiornamento CagliariGPG P2.1`.
5. Attendi la pubblicazione Pages (di solito 1–3 minuti). Settings → Pages deve restare: Deploy from a branch, `main`, `/ (root)`.

Nota: l'upload web sostituisce i file con lo stesso percorso. La P2.1 usa gli stessi percorsi della P2 più `tests/p21-regressions.mjs`, `tests/p21-corrections-report.md`, `GUIDA-AGGIORNAMENTO.md` e `CHECKLIST-COLLAUDO.md`; nessun file P2 va cancellato manualmente.

## Verifica dopo la pubblicazione

1. Apri https://seadreamsardinia.github.io/cagliari-gpg/ : il badge deve dire **P2.1 · dati locali · offline**. Se vedi ancora P2, ricarica con Ctrl+F5 o finestra in incognito (cache).
2. Se l'app era installata, aprila: deve proporre l'aggiornamento; conferma solo dopo aver verificato che i progressi ci sono. In alternativa chiudi e riapri l'app installata.
3. Controlla progressi, una domanda, un PDF, tema scuro e ascolto inglese.
4. Completa `CHECKLIST-COLLAUDO.md` sul telefono del figlio prima dell'uso stabile.
5. Esporta un nuovo backup P2.1 e conservalo fuori dal telefono.

## Se qualcosa non va

- **Vedi la vecchia schermata:** cache del browser/service worker; ricarica forzata o incognito. Non cancellare i dati del browser senza backup: lì vivono i progressi.
- **Progressi assenti:** verifica di essere sul link `/cagliari-gpg/` e non sulla vecchia app `/cagliari-gpg-concorso/`; se serve, importa il backup esportato prima dell'aggiornamento con **Unisci**.
- **Rollback:** nel repository, History → commit precedente → ripristina i file P2. I progressi restano comunque sul telefono (schema v4 compatibile in entrambe le direzioni per i dati P2; eventuali nuove impostazioni P2.1 vengono ignorate dalla P2).
