# CagliariGPG P2.2.1 — Percorso libero, ripartenza da zero

Versione app **0.4.1-p2.2.1**, schema dati locale **v5**. Web app statica/PWA senza account, backend, notifiche o tracciamento, pensata per l’uso esclusivo su **tablet Android** da parte di uno studente turnista.

> **Niente programma regolare e nessuna migrazione dai vecchi progressi.** La P2.2.1 parte da **0%, 0/43 lezioni completate, 43 lezioni da iniziare**. In qualunque momento puoi riprendere da dove eri rimasto, aprire una nuova lezione, scegliere liberamente una materia o fare ripassi suggeriti. Puoi studiare più volte lo stesso giorno oppure fermarti per più giorni: non si crea alcun “debito”.

## Destinazione di pubblicazione decisa

- Repository esistente da sovrascrivere: **`seadreamsardinia/cagliari-gpg`** (app più recente, attualmente P2.1)
- Sito finale: **https://seadreamsardinia.github.io/cagliari-gpg/**
- La cartella/ZIP P2.2.1 locale è solo il pacchetto di revisione/consegna: in pubblicazione va caricato **il suo contenuto** nella root di `cagliari-gpg`, sovrascrivendo la P2.1.
- La vecchia app/repository `seadreamsardinia/cagliari-gpg-concorso` verrà eliminata da Piergiorgio **solo dopo** aver verificato che la P2.2.1 in `cagliari-gpg` è online e funzionante. Non caricare la P2.2.1 in `cagliari-gpg-concorso`.
- Nessuna pubblicazione è stata fatta dall’agente: Piergiorgio sovrascrive da sé dopo la revisione. Vedi `GUIDA-AGGIORNAMENTO.md`.

## Home: percorso libero

La Home mostra subito:

- **Riprendi da dove eri rimasto** per sessione, diagnosi, simulazione non consegnata, orale o caso a bivi realmente interrotti; se ci sono più attività aperte, le alternative sono elencate. Una simulazione già consegnata non sequestra la ripresa.
- **Nuova lezione** e scelta libera di materia/lezione.
- Durata della sessione libera: **5, 10, 15, 20 o 30 minuti**.
- Avanzamento ponderato, conteggi grezzi e distanza dal completamento.
- **Ripassi suggeriti** con tetto sostanziale per sessione, riempimento incluso. Se nessun ripasso è in scadenza, l’azione di ripasso è disabilitata e viene suggerita una nuova lezione/sessione libera.

Non ci sono in primo piano “Missione di oggi”, obiettivo di 6 giorni a settimana, serie da mantenere o recupero del giorno saltato. XP, badge e mappa restano facoltativi in Progressi.

## Le 43 lezioni e criteri onesti

Il percorso usa le **43 sezioni delle 7 dispense**: TULPS/DM 269 6, penale/procedura 7, TUEL 6, amministrativo 6, privacy 6, inglese 6, informatica 6.

Una lezione è **Completata** solo se:

1. hai premuto **“Ho studiato questa sezione”**;
2. hai affrontato almeno il **70% dei concetti collegati**;
3. almeno il **60% dei concetti affrontati** ha una risposta corretta;
4. i casi richiesti sono svolti con esito sufficiente: **20% arrotondato per eccesso, minimo 1, massimo 3**, se presenti.

Se i criteri sono raggiunti ma oltre il **25% dei concetti** è davvero fragile, la lezione è **Da consolidare** e conta 0,75. Il dettaglio mostra concetti fragili, soglia ammessa, eccesso e azione consigliata. Un ripasso ravvicinato programmato (`needsReview`) **non è fragilità**: risposte corrette con sicurezza 1, 2 o 3 non intrappolano la lezione.

Casi distinti in **solo visti**, **tentati**, **da ripassare** e **svolti con esito sufficiente**. Leggere la soluzione o autovalutarsi “Da ripassare” non conta come caso svolto pieno. Nei bivi, esito insufficiente o errore critico non completa il caso.

## Avanzamento, conteggi e stima sessioni

Home e Progressi mostrano sempre conteggi grezzi: lezioni completate/in corso/da consolidare/da iniziare, concetti consolidati/in consolidamento/fragili/mai incontrati, casi svolti/tentati/da ripassare e percentuali per materia.

L’**avanzamento ponderato** è circa **30% lezioni + 55% concetti consolidati + fino a 15% casi**, con peso dei casi proporzionato al loro numero reale in materia: un unico caso non vale 15 punti. La percentuale ha un decimale e **non mostra 100% se resta lavoro**.

La stima restante è in **sessioni**, non date. Conta unità di lavoro per concetti, lettura/conferma lezioni e casi, rispetta il minimo matematico e usa, se disponibile, il ritmo reale robusto delle ultime sessioni completate. Da zero, una sessione da 15 minuti è stimata in **66–103 sessioni**, non sotto il minimo matematico di 66.

Completare il corso non equivale a essere pronti per l’esame: readiness, simulazioni e orale restano separati. I preset di simulazione restano **ipotesi** finché Comune/InPA/Commissione non pubblicano numero quesiti, durata, distribuzione, punteggi e penalità.

## Contenuti

- **460 domande/concetti distinti**: 60 per ciascuna materia giuridica/privacy, 80 inglese, 80 informatica.
- **48 casi pratici** con bivi nativi, rubrica e collegamenti alle dispense. Nella P2.2.1 sono stati rimossi riempitivi riconoscibili nei bivi e i feedback non ripetono la soluzione.
- 7 dispense PDF, 43 sezioni ricercabili, fonti e spiegazioni dei distrattori.
- Inglese: TTS e `lang` coerenti con stem italiano/inglese/misto; l’ascolto legge la parte inglese, non istruzioni italiane. Informatica interattiva, urna orale, tema chiaro/scuro/automatico e accessibilità preservati.

## Dati nuovi, ripartenza e backup

- Chiave principale P2.2.1: `cagliari_gpg_p221_state_v5`, con snapshot rotanti A/B pre-riscrittura, verifica di rilettura e copie danneggiate rotanti.
- Se sullo stesso origin GitHub Pages esistono dati legacy/P0/P1/P2/P2.1, **non vengono caricati né cancellati automaticamente**: la P2.2.1 parte da zero e chiede conferma esplicita della ripartenza. L’azzeramento mirato in Progressi rimuove solo chiavi note CagliariGPG, non dati di altre app sullo stesso origin.
- L’importazione vecchi JSON resta solo facoltativa in Progressi, non promossa in onboarding/Home: la decisione è ripartire da zero.
- Backup/export/import dei **nuovi** dati P2.2.1 con validazione profonda, anteprima, merge/sostituzione protetti, dimensione stimata e avviso preventivo. Il backup **non è cifrato**: conservalo fuori dal tablet e non caricarlo mai nel repository pubblico.
- Multi-tab: salvataggi/import/reset/undo rileggono lo stato esterno; merge quando possibile, annullamento esplicito quando una sostituzione scarterebbe lavoro di un’altra scheda.
- Audio orale solo locale, cancellabile, non nel backup.

## Tablet e PWA

- Layout tablet Android verticale/orizzontale, badge **“P2.2.1 · percorso libero · offline”**, pulsanti grandi.
- Manifest orientamento libero; service worker cache `cagliari-gpg-p2-2-1-v1`.
- Dopo primo caricamento online/installazione, shell, dati, dispense e icone sono disponibili offline. L’aggiornamento PWA richiede conferma.

## Struttura e verifiche

`index.html`, `offline.html`, `manifest.webmanifest`, `service-worker.js`, `assets/`, `data/`, `dispense/`, `tests/`, `tools/`, più guida, checklist e istruzioni tablet. `tests/` e `tools/` sono inclusi consapevolmente per trasparenza/manutenibilità, senza dati personali, backup o audio.

Vedi `tests/p221-corrections-report.md` per audit→fix→test, residui onesti e collaudo richiesto sul tablet reale. Installazione, offline, microfono, voci TTS e TalkBack devono essere confermati sul dispositivo.
