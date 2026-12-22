# Changelog

## P2.3.1 — “Semplice” corretta Fase 1+Fase 2 (0.5.1-p2.3.1) — pacchetto locale non pubblicato

Correzioni P0/P1-A/P1-B dell’audit completo P2.3. Destinazione futura: sovrascrittura di `seadreamsardinia/cagliari-gpg`, sito https://seadreamsardinia.github.io/cagliari-gpg/ ; `seadreamsardinia/cagliari-gpg-concorso` da eliminare solo dopo verifica sul tablet. Nessuna pubblicazione dall’agente; manuale PDF separato fuori da questo pacchetto. **Fase 3 non inclusa:** prove ancora allenamento indicativo, non misura definitiva.

- **Fase 1:** Home visibile subito all’apertura con test DOM che avvia pagina/script; dispense PDF offline aperte come navigazione servite da cache, mai shell al posto del PDF; guida con sequenza sicura carica in `seadreamsardinia/cagliari-gpg` → verifica deployment/badge da altro dispositivo → elimina residui → riverifica; percorso principale con lettura riassunto e conferma **Ho letto: fai gli esercizi**, chiusura **LEGGI E CONFERMA: CHIUDI LA LEZIONE** se manca solo la conferma; **Pausa ed esci — è salvato** sticky sempre visibile in sessione verticale/orizzontale/testo grande (correzione verifica indipendente: vista sessione non più grid, che confinava lo sticky alla prima riga; se il salvataggio è bloccato/fallisce etichetta e messaggio di pausa lo dichiarano).
- **Fase 2:** dati nuovi corrotti/parziali senza copia valida con avviso umano, grezzo preservato, nessuna sovrascrittura silenziosa e opzioni ripristino/download grezzo/reset esplicito; scheda vecchia non declassa schema futuro multi-tab; controllo attività in corso completo (orale tra sezioni, simulazione fuori vista, editor dirty, anteprima ripristino e equivalenti) prima di aggiornare; migrazione rimandata/passo mancante senza riscrittura o normalizzazione contro l’avviso; partenza pulita rimuove vecchi dati/cache solo dopo contenuti caricati/verificati e Home mostrata; reset atomico con rollback; ripresa con minuti veri solo per sessioni nuove, dettaglio per tipo, priorità per recenza e punto esatto; focus dopo risposta/caso e schede materiali complete aria/tastiera.
- Versione/badge **P2.3.1 · semplice · offline**, cache `cagliari-gpg-p2-3-1-v1`, schema dati 6 invariato: aggiornamento da P2.3 conserva i progressi; da P2.2.1 partenza pulita una volta. Contenuti invariati: 460 domande, 48 casi, 43 lezioni, 7 dispense/72 pagine. Documenti pacchetto coerenti; nuova suite `tests/p231-fase1-fase2.mjs` e rapporto `tests/p231-fase1-fase2-report.md` (48 file).

## Storia precedente (versioni superate dalla P2.3.1)

## P2.3 — “Semplice” (0.5.0-p2.3) — pacchetto locale non pubblicato

UX0+UX1 dell’audit ergonomico P2.2.1, insieme. Destinazione futura decisa: sovrascrittura di `seadreamsardinia/cagliari-gpg`, sito https://seadreamsardinia.github.io/cagliari-gpg/ ; `seadreamsardinia/cagliari-gpg-concorso` da eliminare solo dopo verifica sul tablet. Nessuna pubblicazione dall’agente; manuale PDF separato fuori da questo pacchetto.

- **Partenza pulita automatica, una sola volta:** alla prima apertura i vecchi dati CagliariGPG noti (P2.2.1 e precedenti) vengono ignorati e rimossi senza interazione; si parte 0/43 lezioni fatte, 43 rimaste. Rimossi benvenuto, card dati precedenti, conferma di ripartenza, import vecchi progressi e diagnosi proposta al primo avvio. Mappa/prove di importazione vecchi progressi rimosse dal pacchetto.
- **Dopo, progressi sempre conservati:** archivio locale stabile (schema dati 6), migrazioni automatiche non distruttive con copia interna prima della migrazione, dati di versioni più recenti mai sovrascritti, cache app separata dai progressi. Aggiornamento alla riapertura se non si sta studiando, oppure “Aggiorna ora / Più tardi”; mai interruzione di una sessione attiva. Copia/ripristino solo per dati della versione attuale, con anteprima e annullamento; copie precedenti o di versione più recente rifiutate con spiegazione (aggiornare prima l’app). Recupero anche con archivio principale assente da copie interne/copia prima aggiornamento/annulla import; copie di versione futura preservate con salvataggio bloccato; scritture critiche verificate (copia preventiva migrazione, partenza pulita e recupero non cancellano nulla se la scrittura fallisce). Partenza pulita rimuove vecchi dati/cache CagliariGPG sullo stesso indirizzo, inclusa vecchia app concorso nello stesso browser: nessun ritorno con progressi; altri siti/app non toccati.
- **Home corta, una azione:** conteggi fatte/rimaste, durate 5/10/15/20/30, un solo pulsante grande INIZIA/CONTINUA che avvia o riprende subito la sessione; secondarie Nuova lezione, Ripassi pronti se presenti, Scegli materia, progressi in dettaglio.
- **Navigazione 5 voci:** Inizia / Lezioni / Prove / Progressi / Altro. Editor prova, punti personali/traguardi, cronologia, prova iniziale facoltativa e dettagli tecnici chiusi; copia progressi visibile in alto in Progressi; ricomincia da zero solo in Altro.
- **Sessione e domanda:** barra con “Pausa ed esci — è salvato” sempre visibile, ripresa esatta; domanda abituale in 3 tocchi (risposta, sicurezza con invio automatico, Continua), feedback prima breve con spiegazione completa chiusa.
- **Linguaggio umano** nel percorso normale secondo tabella audit; badge “P2.3 · semplice · offline” sempre visibile; liste compatte e bersagli tattili grandi.
- **Documenti:** README, istruzioni tablet, checklist separata Piergiorgio/figlio, guida sovrascrittura e nuova scheda `AVVIO-RAPIDO.md`; browser unico/Chrome, link da toccare o incollare nella barra superiore, vecchia icona da eliminare senza promesse su cache/dati, percorsi corretti di copia (Progressi) e ricomincia da zero (Altro).
- Contenuti e criteri invariati: 460 domande, 48 casi, 43 lezioni, 7 dispense; ripassi con tetto; casi solo letti/provati/da rifare/riusciti; prove ipotetiche dichiarate; orale/audio locale, inglese TTS, informatica interattiva, offline dopo prima apertura online. Cache `cagliari-gpg-p2-3-v1`.


## P2.2.1 — Percorso libero corretto, ripartenza da zero (0.4.1-p2.2.1) — 22 dicembre 2026

Correzione completa dei P0/P1 dell’audit P2.2. Destinazione decisa: sovrascrittura del repository esistente `seadreamsardinia/cagliari-gpg` (app più recente, attualmente P2.1), sito https://seadreamsardinia.github.io/cagliari-gpg/ . La vecchia app/repository `seadreamsardinia/cagliari-gpg-concorso` sarà eliminata da Piergiorgio solo dopo verifica P2.2.1 online/funzionante in `cagliari-gpg`. Nessuna pubblicazione dall’agente.

- **Ripartenza da zero:** nessuna migrazione P2.1 in onboarding/Home/guide; chiave principale P2.2.1 separata, dati precedenti sullo stesso origin rilevati ma non caricati/cancellati automaticamente, conferma esplicita e verifica 0%, 0/43, 43 da iniziare. Azzeramento mirato solo chiavi note CagliariGPG, non altre app sullo stesso origin.
- **P0.1 lezioni:** fragilità separata da ripasso ravvicinato; sicurezza 1/2/3 con risposte corrette non intrappola più le lezioni; dettaglio fragili/soglia 25%/eccesso/azione.
- **Stima e percentuale:** avanzamento ponderato circa 30/55/fino 15 con peso casi proporzionato, un decimale, niente 100% con residui, conteggi grezzi e categorie concetti distinte. Stima sessioni con unità di lavoro, minimo matematico e ritmo reale robusto; da zero 15′ = 66–103 sessioni.
- **Ripassi e ripresa:** tetto ripassi sostanziale anche nel riempimento; nessun ripasso dovuto = azione disabilitata/sessioni vuote motivate. Simulazione consegnata non sequestra la ripresa; alternative multiple mostrate.
- **Casi:** visti/tentati/da ripassare/svolti sufficienti distinti; “Da ripassare”, sola lettura, bivi insufficienti o critici non completano. Filler etichettati completamento materia/caso.
- **Dati futuri:** snapshot rotanti A/B pre-riscrittura, readback, copie danneggiate rotanti, tetti/budget più prudenti, trim solo storico pesante, backup con dimensione/avviso preventivo.
- **Import e multi-tab:** indici sessione/diagnosi clampati, risultati validati contro item, niente auto-completamento/XP da indici importati; rilettura stato esterno, merge o annullamento esplicito per import/reset/undo.
- **Bivi e inglese:** rimossi riempitivi riconoscibili (“senza attendere indicazioni”, “subito, ora”), feedback bivi non ripetitivi; TTS/`lang` coerenti con stem italiano/inglese/misto e opzioni.
- **Pubblicazione:** guida/checklist/istruzioni per sovrascrittura in `cagliari-gpg`, confronto root P2.1 ed eliminazione solo dei residui non più presenti nel pacchetto, verifica root/commit/deployment/titolo/badge/offline/reset 0%, eliminazione di `cagliari-gpg-concorso` solo dopo verifica.
- Cache service worker `cagliari-gpg-p2-2-1-v1`; contenuti mantenuti 460 domande/48 casi/43 lezioni/7 dispense, con pulizia mirata bivi.

## P2.2 — Percorso libero (0.4.0-p2.2)

- Home ripensata per turnista su tablet Android: **Riprendi da dove eri rimasto**, **Nuova lezione**, scelta libera di materia/lezione e sessioni da 5/10/15/20/30 minuti in qualunque momento, anche più volte al giorno.
- Rimossi dalla Home e dai testi principali “Missione di oggi”, obiettivo 6 giorni/settimana, serie/streak e recupero giorno saltato. XP/badge/mappa restano facoltativi in Progressi; dati storici e anti-farming preservati.
- Le 43 sezioni delle 7 dispense diventano lezioni con stato Da iniziare/In corso/Completata/Da consolidare, concetti/casi collegati, ultima attività e criteri trasparenti: studio confermato, copertura concetti ≥70%, risposte corrette su affrontati ≥60%, casi richiesti 20% (minimo 1, massimo 3). Aprire PDF/testo non completa.
- Distanza dal completamento in Home/Progressi: percentuale corso, lezioni/concetti/casi completati e rimanenti, percentuali per le 7 materie e stima prudente in sessioni, non date. Formula 50% lezioni + 35% concetti consolidati + 15% casi (60/40 senza casi).
- Ripassi suggeriti con tetto per sessione, senza debito o recupero giorni. Readiness separata dal completamento; preset simulazione ancora ipotetici finché le modalità ufficiali non sono pubblicate.
- Schema dati v5 con `lessonProgress`, `course` e durata preferita; migrazione lossless da v2/v3/v4, sanitizzazione/import/export/merge/reset sicuri per i nuovi campi.
- Tablet portrait/landscape, badge P2.2 visibile, manifest orientamento libero, service worker `cagliari-gpg-p2-2-v1`.
- Nuovi documenti: istruzioni tablet turnista, checklist collaudo tablet e report P2.2. Contenuti 460 domande/48 casi e protezioni P2.1 preservati.

## 0.3.1-p2.1 — 21 dicembre 2026

P2.1 completa sopra la P2 pubblicata, preparata per revisione prima dell'aggiornamento GitHub. Schema utente v4 invariato: progressi legacy/P0/P1/P2 e backup preservati, migrazione senza perdita verificata da regressioni dedicate.

### Sicurezza e dati (audit P0/P1)
- Validazione profonda e normalizzazione di backup, legacy, profili esame, challenge e stato locale: whitelist campo-per-campo, limiti, clamp, chiavi `__proto__` rifiutate, escaping sistematico, URL solo https. Niente HTML injection o crash persistenti da file artigianali; checksum presentato come integrità, non autenticità.
- Merge backup sicuro con anteprima e perdite di sostituzione elencate; XP dichiarati senza eventi limitati (+400), tetto giornaliero anche sugli import; duplicato legacy saltato senza bloccare il file nuovo; `rawPayload` minimizzato.
- Audio orale: scarto reale (chunk finale ignorato), microfono fermato a fine esposizione/reveal/cambio vista/reset/abbandono, anti-doppio-avvio, limiti 360 s/10 MB.
- Rilevamento chiavi legacy stesso dominio con proposta guidata e conferma edizione, mai import automatico; recupero v4 corrotta da P1/P0; quota/undo senza falsi successi; multi-tab; reset completo con backup preventivo; avviso backup in chiaro; data Europe/Rome.

### Contenuti
- Bivi nativi per tutti i 48 casi (96 nodi), scelte mescolate a ogni tentativo; cue lunghezza ribilanciati e validatore con ranghi/pari merito per materia (≤35% entrambe le direzioni).
- Corretta `q.penale.p2-040` (relazione interna vs verbale art. 255 Reg. TULPS, fonte primaria); 49 fonti amministrativo con label/type/ancore; fonti generiche migliorate.
- Dispense rigenerate v2.1: 72 pagine, integrazioni per i nuovi argomenti P2, sezioni/pagine/link allineati.

### Roadmap residui e UX
- Ascolto inglese TTS (voce/velocità/fallback, `lang="en"`), informatica interattiva (ordinamenti e scenari), tema scuro vero, onboarding primo avvio, nav leggibile, tab pattern corretto, link esterni segnalati, sicurezza non preselezionata.
- Avvisi timer 5/1 minuto e controllo scadenza in primo piano; orale senza reveal prematuro con ripresa fase/tempi; readiness dal profilo; XP anti-farming; profilo "ufficiale" importato etichettato come dichiarato.
- PWA: service worker resiliente per singolo asset, `response.ok`, cache `cagliari-gpg-p2-1-v1`, update controllato; barre progresso compatibili CSP.
- Test: validatore, 29 test esistenti adattati e 59 regressioni P2.1 verdi.

## 0.3.0-p2 — 21 dicembre 2026

P2 cumulativa sopra P0/P1, senza pubblicazione. Schema utente v3 → v4 con migrazione senza perdita da legacy/P0/P1.

### Novità
- Banca dati ampliata a 460 domande/concetti distinti: 60 per ciascuna materia core, 80 inglese operativo, 80 informatica pratica; 48 casi, 18 nuovi a bivi nativi.
- Profili esame breve/standard/intensivo/personalizzato con editor, penalità, distribuzione separabile, import/export e snapshot storico; preset ancora ipotetici in assenza di criteri ufficiali pubblicati.
- PWA installabile/offline con manifest, icone maskable, service worker versionato, cache JSON/PDF, update prompt e fallback.
- Urna orale, audio locale facoltativo, simulazione orale completa e casi a bivi con rubrica/debrief.
- Gamification personale: XP anti-abuso, gradi, badge, mappa Cagliari, missioni settimanali, serie con recupero, record e sfide asincrone locali.
- Test estesi a contenuti 460/48, migrazioni, profili, orale, bivi, gamification e PWA statica.

## 0.2.0-p1 — 21 dicembre 2026

Motore didattico sopra la P0, senza pubblicazione. Schema utente v2 → v3 con migrazione senza perdita (stato locale P0 e backup P0 accettati; import legacy invariato).

### Novità
- Diagnosi facoltativa/saltabile/ripetibile: 14 attività, risultati per materia, seeding prudente.
- Missione quotidiana adattiva 5/10/15/20 minuti (default 15), obiettivo 6 giorni/settimana modificabile, composizione senza duplicati (ripassi, nuovi/fragili, trabocchetti, mini-caso, micro-inglese), ripresa, storico, riposo settimanale non punitivo.
- Ripasso programmato trasparente: errore coda breve+1g, incerto 1g, abbastanza sicuro 3g, sicuro 7→14→30g; lapse, tetto giornaliero/redistribuzione arretrati, date Europe/Rome.
- Padronanza concetto/materia/argomento (7 stati), accuratezza recente/storica, calibrazione sicurezza, argomenti deboli, readiness qualitativa prudente.
- Piano di studio (minuti/giorni/data obiettivo facoltativa), prossima azione, vista settimana.
- Feedback con fonte e sezione dispensa/prontuario; segnalazione possibile errore con nota locale copiabile/esportabile; cronologia tentativi/missioni/diagnosi/simulazioni.
- Accessibilità: testo, contrasto elevato, riduzione animazioni. Nessun account/backend/notifiche/tracciamento; niente mappa/badge/XP P2.
- Materiali: 5 dispense riscritte e verificate sulle fonti ufficiali + nuove Dispensa 6 Inglese operativo e Dispensa 7 Informatica pratica; 43 sezioni HTML/PDF collegate a 94 domande e 30 casi, prontuario unico.
- Test estesi: regressioni P0, migrazione P0→P1, diagnosi, missioni vuoto/importato/arretrati, SRS/date, statistiche/piano, link lezione, smoke.

## 0.1.0-p0 — 21 dicembre 2026

Prima versione unificata CagliariGPG pronta per revisione e pubblicazione su GitHub Pages.

### Contenuti

- Deduplicati 500 record legacy in 94 concetti distinti: 68 dalla Base e 26 dall’Avanzata.
- Separati inglese operativo e informatica.
- Verificate le domande sulle fonti normative o didattiche dichiarate in ciascun record.
- Riscritti distrattori e spiegazioni per ridurre l’indizio dell’opzione più lunga.
- Deduplicati i casi: 24 Base + 6 Avanzata realmente nuovi.
- Prontuario unico e ricercabile; collegate le cinque dispense PDF.
- Rimossi conteggi gonfiati e scadenza domanda già superata.

### Dati e compatibilità

- Mappa completa dei 500 ID legacy verso concetti e opzioni stabili.
- Importazione JSON legacy con conferma edizione, anteprima, unione, sostituzione protetta, annullamento e idempotenza.
- Schema utente locale versione 2 con tentativi, sicurezza, tempi e stato per concetto.
- Backup nuovo formato con metadati e checksum SHA-256.

### Studio e simulazione

- Quiz per materia, nuovi, errori/fragili, trabocchetti e segnalibri.
- Opzioni mescolate a ogni tentativo e domande riprovabili in nuove sessioni.
- Simulazione ipotetica 30 domande/35 minuti, stratificata e senza concetti ripetuti.
- Timer, navigazione, contrassegni, autosave, ripresa, consegna bloccata e report per materia.
- Profilo prova configurabile per l’aggiornamento alle modalità ufficiali.

### Limiti

- Banca dati iniziale di 94 concetti.
- Niente account, backend, notifiche, tracciamento, PWA offline completa o gamification evoluta.
- Pubblicazione subordinata a revisione finale.
