# CagliariGPG P2.3.1 — “Semplice”

Versione app **0.5.1-p2.3.1**, badge **P2.3.1 · semplice · offline**, cache `cagliari-gpg-p2-3-1-v1`, pacchetto **non pubblicato** (48 file). Web app statica senza account, backend, notifiche o tracciamento, pensata per l’uso esclusivo su **tablet Android** da parte di uno studente turnista.

Correzioni **Fase 1 + Fase 2** dell’audit completo P2.3. La **Fase 3** (validità delle prove: simulazioni stratificate, cue dei casi, ripassi/filler/retry, completamento/consolidamento, casi “quasi”) **non è inclusa**: finché non è fatta, le prove sono un **allenamento indicativo, non una misura definitiva di preparazione**. Le modalità ufficiali restano non note e i formati di prova sono ipotesi dichiarate.

> **Una Home, una azione, un progresso semplice.** All’apertura la Home **Inizia** si vede subito: lezioni fatte e rimaste, scelta 5/10/15/20/30 minuti e grande pulsante **INIZIA** o **CONTINUA**. Per una lezione nuova la prima attività è leggere il riassunto e premere **Ho letto: fai gli esercizi**; se manca solo la conferma, il pulsante grande dice **LEGGI E CONFERMA: CHIUDI LA LEZIONE**. Puoi fermarti quando vuoi con **Pausa ed esci — è salvato**, sempre visibile in sessione, fare più sessioni lo stesso giorno o saltare giorni senza recuperare niente.

## Destinazione futura (decisa, non ancora pubblicata)

- Repository da sovrascrivere: **`seadreamsardinia/cagliari-gpg`**
- Sito finale: **https://seadreamsardinia.github.io/cagliari-gpg/**
- La cartella/ZIP P2.3.1 locale è solo il pacchetto di revisione: in pubblicazione va caricato **il suo contenuto** (48 file) nella root di `cagliari-gpg`, senza cartella madre.
- Sequenza sicura: **prima** caricare il contenuto in `seadreamsardinia/cagliari-gpg`, **poi** verificare commit/deployment/titolo/badge da un altro browser o dispositivo, **solo dopo** eliminare i residui della vecchia root, infine riverificare. Vedi `GUIDA-AGGIORNAMENTO.md`.
- `seadreamsardinia/cagliari-gpg-concorso` va eliminata da Piergiorgio **solo dopo** la verifica sul tablet della P2.3.1 in `cagliari-gpg`. Non caricare la P2.3.1 in `cagliari-gpg-concorso` e non eliminarla prima.
- Nessuna pubblicazione è stata fatta dall’agente.

## Partenza pulita automatica, una sola volta

Alla prima apertura riuscita della P2.3.1 da P2.2.1 o precedenti, i vecchi dati CagliariGPG noti sullo stesso indirizzo vengono **ignorati e rimossi automaticamente, senza domande e senza conferme**, ma solo **dopo** che i contenuti sono stati caricati e verificati e la Home è stata mostrata: se i contenuti non si caricano, vecchi dati e vecchie copie offline non vengono distrutti. Si parte da **0/43 lezioni fatte, 43 rimaste**. Nessuna schermata di benvenuto, nessuna card sui dati precedenti, nessuna importazione dei vecchi progressi. Attenzione: la partenza pulita rimuove i vecchi dati CagliariGPG sullo stesso indirizzo, inclusi eventuali progressi della vecchia app concorso nello stesso browser, e le vecchie copie offline CagliariGPG sullo stesso dominio: dopo la prima apertura riuscita non si torna alla vecchia app con i suoi progressi. Dati di altri siti o app non CagliariGPG non vengono toccati. L’avviso della vecchia schermata “i progressi restano salvati” **non vale** per questa transizione.

Se esistono già progressi nuovi validi (P2.3 o P2.3.1, schema dati 6), **non vengono mai azzerati** riaprendo o aggiornando l’app: l’aggiornamento da P2.3 a P2.3.1 conserva i progressi.

## Dopo la partenza pulita: i progressi si conservano

- Archivio locale **stabile** nel browser (`cagliari_gpg_state`, schema dati 6): le versioni future non cambiano chiave e non azzerano nulla.
- Migrazioni di schema **automatiche e non distruttive**, passo per passo; prima di migrare, l’app conserva una copia interna dei dati precedenti. Se la copia preventiva non riesce o manca un passo di migrazione, l’archivio **non viene riscritto né normalizzato**: compare un avviso chiaro, i progressi restano intatti e in quell’apertura non vengono salvati nuovi progressi finché non liberi spazio o aggiorni l’app.
- Dati illeggibili o parziali senza copia valida: **nessun azzeramento silenzioso**. Compare “Progressi non leggibili: non ho cancellato niente”, il dato grezzo resta preservato e non vengono salvati nuovi progressi sopra. Puoi **Ripristina da una copia**, **Scarica i dati illeggibili** per chiedere aiuto, oppure — solo con scelta esplicita e doppia conferma — **Ricomincia da zero**.
- Dati salvati da una versione più recente non vengono sovrascritti né declassati da una scheda vecchia rimasta aperta.
- I file dell’app (cache per il funzionamento senza internet) sono separati dai progressi: aggiornare l’app non cancella i dati. Le vecchie cache vengono rimosse solo dopo contenuti verificati e Home mostrata.
- Aggiornamento pronto: non interrompe mai attività in corso o lavoro non salvato (sessione, prova scritta anche fuori vista, orale anche tra una sezione e l’altra, caso, editor con modifiche, anteprima ripristino aperta e casi equivalenti). Quando è sicuro compare “Aggiornamento pronto. I tuoi progressi restano salvati.” con **Aggiorna ora / Più tardi**; alla riapertura senza attività in corso può applicarsi da solo.
- Copia dei progressi: **Progressi → Salva una copia dei progressi** e **Ripristina da una copia** con anteprima, unione o sostituzione protetta e annullamento. Copie di versioni precedenti vengono rifiutate; anche una copia salvata da una versione più recente viene rifiutata finché l’app non è aggiornata. La copia è un file leggibile da chi lo apre (nome, note, cronologia; audio escluso): conservala fuori dal tablet, in un posto sicuro, mai nel repository pubblico.
- Ricominciare da zero è possibile solo da **Altro → Ricomincia da zero** (o dal banner dati illeggibili), con copia preventiva quando leggibile, conferme chiare e procedura atomica: se qualcosa fallisce, lo stato precedente viene ripristinato.

## Un solo browser: Chrome

I progressi stanno nel browser in cui apri l’app. Usa **sempre lo stesso browser, preferibilmente Chrome** sul tablet Android, installa l’app e usa **solo la sua icona**. Cambiando browser i progressi sembrano sparire perché stanno nell’altro browser: per spostarli serve la copia salvata da Progressi.

Per aprire il link la prima volta: **tocca il link** oppure **incollalo nella barra superiore di Chrome** e premi Invio. Non cercare il nome dell’app in “Cerca con Google”. Prima elimina la vecchia icona, qualunque browser l’abbia creata. Installazione riuscita se: apri dall’icona, vedi badge **P2.3.1 · semplice · offline** e **0/43 lezioni fatte · 43 rimaste**, poi in **modalità aereo** riapri dall’icona, inizi una sessione, rispondi a una domanda e apri una dispensa PDF senza internet.

## Come è organizzata

Cinque voci: **Inizia / Lezioni / Prove / Progressi / Altro**. In sessione le cinque voci spariscono apposta: resta **Pausa ed esci — è salvato**, sempre visibile anche scorrendo, in verticale e orizzontale.

- **Inizia:** Home visibile subito, conteggi fatte/rimaste, durata, una sola azione grande. I minuti sono veri solo per una sessione nuova; una ripresa mostra il punto esatto, per esempio **CONTINUA · ATTIVITÀ 3 DI 11**, **CONTINUA LA PROVA SCRITTA · DOMANDA 4 DI 30**, **CONTINUA LA PROVA ORALE COMPLETA · SEZIONE 2 DI 7**. Le alternative sono ordinate per attività più recente e dicono tipo e punto di ripresa; se scegli un’altra attività mentre una sessione è interrotta, l’app chiede conferma prima di metterla da parte.
- **Lezioni:** materie, 43 lezioni, riassunti, dispense PDF, casi pratici, ripassi e allenamento libero. “Ho letto: fai gli esercizi” conferma lo studio e poi avvia gli esercizi.
- **Prove:** prova scritta e prova orale di allenamento, inglese ascolta-e-ripeti, informatica pratica. Punteggi indicativi finché la Fase 3 non è fatta.
- **Progressi:** prima i conteggi semplici (fatte/rimaste), subito sotto la copia dei progressi; dettagli, materie, stima e punti personali chiusi.
- **Altro:** impostazioni e accessibilità, installazione, avvio rapido, prova iniziale facoltativa e limiti chiusi, ricomincia da zero in fondo.

Sessione: lettura riassunto con conferma quando serve, poi domande/caso; ripresa esatta dopo chiusura, interruzione o cambio sezione. Domanda abituale in 3 tocchi: risposta, sicurezza (l’invio parte da solo), **Continua**. Dopo la risposta il focus va su **Continua** e il risultato viene annunciato; schede Casi pratici/Riassunti rapidi/Dispense PDF usano frecce, Home ed End da tastiera/TalkBack.

## Contenuti e criteri (invariati)

- **460 domande**, **48 casi pratici** con scelte, **43 lezioni** dalle **7 dispense** (72 pagine).
- Lezione completata solo con: studio confermato, almeno 70% delle domande collegate affrontate, almeno 60% con risposta corretta, casi richiesti riusciti (20% arrotondato per eccesso, minimo 1, massimo 3). Oltre il 25% di argomenti da rivedere: “Quasi completata”.
- Casi distinti: solo letti, provati, da rifare, riusciti. Leggere la soluzione non conta come caso riuscito.
- Progressi onesti: prima **X/43 e rimaste**; percentuale del corso e stima sessioni solo nei dettagli. Nessuna promessa di prontezza.
- Inglese con voce del tablet, informatica interattiva, audio orale solo locale e cancellabile, tema/testo grande/contrasto, funzionamento senza internet dopo la prima apertura online, dispense PDF comprese.

## Struttura e verifiche

`index.html`, `offline.html`, `manifest.webmanifest`, `service-worker.js`, `assets/`, `data/`, `dispense/`, `tests/`, `tools/`, documenti e `AVVIO-RAPIDO.md` (48 file).

Verifiche locali (dalla root del pacchetto):

```bash
python3 tools/validate-content.py .
node tests/run-tests.mjs
node tests/p21-regressions.mjs
node tests/p22-regressions.mjs
node tests/p221-regressions.mjs
node tests/p23-semplice.mjs
node tests/p231-fase1-fase2.mjs
```

Installazione, funzionamento senza internet, voce inglese, microfono e TalkBack vanno confermati sul tablet reale: vedi `CHECKLIST-COLLAUDO.md`. Nulla è pubblicato.
