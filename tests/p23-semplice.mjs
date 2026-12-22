import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Core = require(path.join(root, "assets/app.js"));
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
const readText = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const questions = readJson("data/questions.json").questions;
const cases = readJson("data/cases.json").cases;
const lessons = Core.normalizeLessons(readJson("data/lessons.json"));
const NOW = "2026-12-22T18:00:00.000Z";
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
function fakeStorage(initial = {}, failSetKeys = []) {
  const map = new Map(Object.entries(initial));
  const failSet = new Set(failSetKeys);
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (failSet.has(key)) throw new Error("QuotaExceededError");
      map.set(key, String(value));
    },
    removeItem: (key) => { map.delete(key); }
  };
}
function stateWithProgress() {
  const state = Core.createEmptyState(NOW);
  const first = Core.computeLessonProgress(state, lessons, questions, cases)[0];
  state.attempts.push({
    attemptId: "a1", questionId: questions[0].id, conceptId: questions[0].conceptId,
    correct: true, confidence: 4, answeredAt: NOW, durationMs: 5000, mode: "mission"
  });
  state.concepts[questions[0].conceptId] = {
    ...Core.blankConcept(questions[0].conceptId), state: "consolidato", attempts: 1, correct: 1,
    confidenceSum: 4, lastAttemptAt: NOW, lastOutcome: "correct",
    srs: { intervalDays: 7, dueDate: "2026-12-29", lapses: 0, streak: 1 }
  };
  state.lessonProgress[first.lessonId] = {
    viewedAt: NOW, startedAt: NOW, lastActivityAt: NOW, studyConfirmedAt: NOW,
    completedAt: null, sessions: 1
  };
  state.activeMission = {
    id: "sessione-1", dateKey: "2026-12-22", minutes: 15, status: "in-progress",
    sessionKind: "lesson", lessonId: first.lessonId, lessonTitle: first.title,
    items: questions.slice(0, 3).map((q) => ({ kind: "question", questionId: q.id, conceptId: q.conceptId })),
    index: 1,
    results: { 0: { questionId: questions[0].id, conceptId: questions[0].conceptId, correct: true, confidence: 4, answeredAt: NOW } },
    answered: 1, correct: 1, startedAt: NOW, updatedAt: NOW
  };
  return Core.migrateState(state, NOW);
}

test("contenuti e versione: 460/48/43/7, app 0.5.1-p2.3.1, schema 6", () => {
  assert.equal(Core.APP_VERSION, "0.5.1-p2.3.1");
  assert.equal(Core.SCHEMA_VERSION, 6);
  assert.equal(Core.MIN_SUPPORTED_SCHEMA_VERSION, 6);
  assert.deepEqual(Core.SUPPORTED_SCHEMA_VERSIONS, [6]);
  assert.equal(questions.length, 460);
  assert.equal(cases.length, 48);
  assert.equal(Core.computeLessonProgress(Core.createEmptyState(NOW), lessons, questions, cases).length, 43);
  assert.equal(lessons.dispense.length, 7);
  assert.equal(Core.STORAGE_KEYS.main, "cagliari_gpg_state");
});

test("partenza pulita automatica da vecchi dati, senza interazione né avviso", () => {
  const old = {};
  Core.OLD_STORAGE_KEYS.forEach((key) => { old[key] = JSON.stringify({ schemaVersion: 5, attempts: [{ attemptId: "vecchio" }] }); });
  old.chiave_di_altra_app = "non toccare";
  const storage = fakeStorage(old);
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "clean-start");
  assert.equal(result.notice, null);
  assert.equal(result.blockSave, false);
  // Rimozione vecchie chiavi solo dopo contenuti verificati e Home mostrata.
  Core.OLD_STORAGE_KEYS.forEach((key) => assert.ok(storage.getItem(key), key));
  const cleanup = Core.finalizeStoredCleanup(storage, result.pendingCleanup);
  assert.equal(cleanup.ok, true);
  Core.OLD_STORAGE_KEYS.forEach((key) => assert.equal(storage.getItem(key), null, key));
  assert.equal(storage.getItem("chiave_di_altra_app"), "non toccare");
  const saved = JSON.parse(storage.getItem(Core.STORAGE_KEYS.main));
  assert.equal(saved.schemaVersion, 6);
  assert.equal(saved.attempts.length, 0);
  assert.equal(saved.settings.cleanStartVersion, "p2.3.1");
  const course = Core.computeCourseProgress(result.state, lessons, questions, cases, 15);
  assert.equal(course.lessonsCompleted, 0);
  assert.equal(course.lessonsRemaining, 43);
  assert.equal(course.percent, 0);
  const target = Core.resumeTarget(result.state, lessons, questions, cases);
  assert.equal(target.kind, "next-lesson");
  assert.equal(target.label, "INIZIA");
});

test("dati nuovi esistenti mai azzerati: progressi e sessione attiva conservati", () => {
  const state = stateWithProgress();
  const storage = fakeStorage({
    [Core.STORAGE_KEYS.main]: JSON.stringify(state),
    cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 })
  });
  const result = Core.initializeStoredState(storage, "2026-12-23T09:00:00.000Z");
  assert.equal(result.action, "loaded");
  assert.equal(result.notice, null);
  assert.ok(storage.getItem("cagliari_gpg_p221_state_v5"));
  assert.equal(Core.finalizeStoredCleanup(storage, result.pendingCleanup).ok, true);
  assert.equal(storage.getItem("cagliari_gpg_p221_state_v5"), null);
  assert.equal(result.state.attempts.length, 1);
  assert.equal(Object.keys(result.state.lessonProgress).length, 1);
  assert.equal(result.state.activeMission.id, "sessione-1");
  assert.equal(result.state.activeMission.index, 1);
  assert.deepEqual(Object.keys(result.state.activeMission.results), ["0"]);
  const target = Core.resumeTarget(result.state, lessons, questions, cases);
  assert.equal(target.kind, "session");
  assert.equal(target.label, "CONTINUA");
});

test("nuova build stessa schema: frase aggiornamento e progressi identici", () => {
  const state = stateWithProgress();
  state.appVersion = "0.5.0-p2.3";
  state.settings.lastSeenAppVersion = "0.5.0-p2.3";
  const storage = fakeStorage({ [Core.STORAGE_KEYS.main]: JSON.stringify(state) });
  const result = Core.initializeStoredState(storage, NOW, { appVersion: "0.5.1-p2.3.1" });
  assert.equal(result.action, "loaded");
  assert.equal(result.notice, "App aggiornata. I tuoi progressi sono stati conservati.");
  assert.equal(result.state.settings.lastSeenAppVersion, "0.5.1-p2.3.1");
  assert.deepEqual(result.state.attempts, state.attempts);
  assert.deepEqual(result.state.activeMission, state.activeMission);
});

test("migrazione simulata schema 6->7: copia prima, progressi identici", () => {
  const state = stateWithProgress();
  const raw = JSON.stringify(state);
  const storage = fakeStorage({ [Core.STORAGE_KEYS.main]: raw });
  const result = Core.initializeStoredState(storage, NOW, {
    targetSchemaVersion: 7,
    appVersion: "0.6.0-p2.4",
    migrations: { 6: (draft) => { draft.settings.campoNuovo = true; return draft; } }
  });
  assert.equal(result.action, "migrated");
  assert.equal(result.state.schemaVersion, 7);
  assert.equal(result.state.settings.campoNuovo, true);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.beforeMigration), raw);
  assert.deepEqual(result.state.attempts, state.attempts);
  assert.deepEqual(result.state.concepts, state.concepts);
  assert.deepEqual(result.state.lessonProgress, state.lessonProgress);
  assert.deepEqual(result.state.activeMission, state.activeMission);
  assert.equal(result.notice, "App aggiornata. I tuoi progressi sono stati conservati.");
  assert.ok(result.state.schemaMigrations.some((entry) => entry.from === 6 && entry.to === 7));
});

test("dati di versione più recente preservati e salvataggio bloccato", () => {
  const state = stateWithProgress();
  state.schemaVersion = 99;
  const raw = JSON.stringify(state);
  const storage = fakeStorage({ [Core.STORAGE_KEYS.main]: raw });
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "newer-preserved");
  assert.equal(result.blockSave, true);
  assert.match(result.notice, /versione più recente/);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.main), raw);
});

test("archivio principale illeggibile: recupero da copia interna valida", () => {
  const state = stateWithProgress();
  const storage = fakeStorage({
    [Core.STORAGE_KEYS.main]: "{corrotto",
    [Core.STORAGE_KEYS.snapshots[0]]: JSON.stringify(state)
  });
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "recovered");
  assert.equal(result.state.attempts.length, 1);
  assert.match(result.notice, /copia dei progressi/);
  assert.ok(storage.getItem(`${Core.STORAGE_KEYS.main}_corrupt_backup`));
});

test("copia progressi: round-trip, unione/sostituzione logiche, precedenti rifiutate", () => {
  const state = stateWithProgress();
  const envelope = {
    format: "cagliari-gpg-backup", schemaVersion: Core.SCHEMA_VERSION,
    appVersion: Core.APP_VERSION, exportedAt: NOW, payload: Core.clone(state),
    checksum: crypto.createHash("sha256").update(Core.canonicalStringify(state)).digest("hex")
  };
  const parsed = JSON.parse(JSON.stringify(envelope));
  assert.equal(crypto.createHash("sha256").update(Core.canonicalStringify(parsed.payload)).digest("hex"), parsed.checksum);
  const restored = Core.migrateState(parsed.payload, NOW);
  assert.deepEqual(restored.attempts, state.attempts);
  assert.deepEqual(restored.activeMission, state.activeMission);
  const merged = Core.mergeBackupState(Core.createEmptyState(NOW), restored, NOW);
  const mergedTwice = Core.mergeBackupState(merged, restored, NOW);
  assert.equal(mergedTwice.attempts.length, 1);
  assert.equal(mergedTwice.activeMission.id, "sessione-1");
  for (const schemaVersion of [2, 3, 4, 5]) {
    const old = Core.clone(state); old.schemaVersion = schemaVersion;
    assert.equal(Core.validateStateShape(old).ok, false);
    assert.throws(() => Core.migrateState(old, NOW), /versione precedente/);
  }
  const app = readText("assets/app.js");
  assert.match(app, /Questa copia è di una versione precedente/);
  assert.match(app, /cagliari-gpg-progressi-/);
});

test("sessione interrotta e ripresa esatta dopo riapertura simulata", () => {
  const state = stateWithProgress();
  const storage = fakeStorage({ [Core.STORAGE_KEYS.main]: JSON.stringify(state) });
  const first = Core.initializeStoredState(storage, NOW);
  const second = Core.initializeStoredState(storage, "2026-12-24T07:00:00.000Z");
  assert.equal(first.state.activeMission.index, 1);
  assert.deepEqual(second.state.activeMission, state.activeMission);
  const index = readText("index.html");
  const app = readText("assets/app.js");
  assert.match(index, /Pausa ed esci — è salvato/);
  assert.match(app, /CONTINUA/);
  assert.match(app, /Puoi fermarti: è salvato/);
  assert.match(app, /free-quiz/);
});

test("Home: conteggi, durate, una primaria, secondarie", () => {
  const index = readText("index.html");
  const app = readText("assets/app.js");
  assert.match(index, /0\/43 lezioni fatte · 43 rimaste/);
  [5, 10, 15, 20, 30].forEach((minutes) => assert.match(index, new RegExp(`value="${minutes}"`)));
  assert.equal((index.match(/id="hero-resume"/g) || []).length, 1);
  assert.match(index, /Nuova lezione/);
  assert.match(index, /Scegli materia/);
  assert.match(index, /Vedi progressi in dettaglio/);
  assert.match(app, /INIZIA LA .*LEZIONE/);
  assert.match(app, /Nessun ripasso pronto adesso/);
  const home = index.slice(index.indexOf('id="view-home"'), index.indexOf('id="view-session"'));
  assert.doesNotMatch(home, /Distanza dal completamento|Prontezza|dashboard/i);
});

test("navigazione 5 voci esatta e badge sempre presente", () => {
  const index = readText("index.html");
  const labels = [...index.matchAll(/<button[^>]*data-nav="([^"]+)"[^>]*><span[^>]*>[^<]*<\/span>([^<]+)<\/button>/g)]
    .map((match) => [match[1], match[2].trim()]);
  assert.deepEqual(labels, [
    ["home", "Inizia"], ["lessons", "Lezioni"], ["prove", "Prove"],
    ["progress", "Progressi"], ["settings", "Altro"]
  ]);
  assert.match(index, /<title>CagliariGPG P2\.3\.1 — Semplice<\/title>/);
  assert.match(index, /P2\.3\.1 · semplice · offline/);
  const css = readText("assets/app.css");
  assert.doesNotMatch(css, /\.version-badge \{ display: none; \}/);
});

test("assenza benvenuto/import vecchi e gergo principale nel percorso normale", () => {
  const index = readText("index.html");
  assert.doesNotMatch(index, /onboarding|benvenuto|Conferma ripartenza|vecchi progressi|Importazione facoltativa|Diagnosi breve/i);
  const visibleIndex = index.replace(/\s(?:id|class|for|name|value|data-[a-z-]+)="[^"]*"/g, "");
  assert.doesNotMatch(visibleIndex, /\b(PWA|schema|preset|profilo|legacy|checksum|snapshot|readiness|ponderato|consolidati|fragili|urna|prontuario)\b/i);
  assert.match(index, /Prova iniziale facoltativa/);
  assert.match(index, /Salva una copia dei progressi/);
  assert.match(index, /Ricomincia da zero/);
  assert.match(index, /Impostazioni avanzate della prova/);
  const app = readText("assets/app.js");
  assert.doesNotMatch(app, /renderOnboarding|renderFreshStart|applyLegacyPreview|legacy-map/);
  assert.equal(fs.existsSync(path.join(root, "data/legacy-map.json")), false);
  assert.equal(fs.existsSync(path.join(root, "tests/legacy-fixtures")), false);
});

test("aggiornamento senza reset e senza interrompere sessione attiva (statico)", () => {
  const app = readText("assets/app.js");
  const sw = readText("service-worker.js");
  assert.match(sw, /CACHE_VERSION = "cagliari-gpg-p2-3-1-v1"/);
  assert.doesNotMatch(sw, /legacy-map/);
  assert.match(sw, /SKIP_WAITING/);
  assert.doesNotMatch(sw, /self\.skipWaiting\(\)\s*;\s*\}\)\(\)\)/);
  assert.match(app, /function isSessionBusy\(\)/);
  assert.match(app, /updateDeferred = true/);
  assert.match(app, /maybeShowDeferredUpdate/);
  assert.match(app, /Aggiornamento pronto\. I tuoi progressi restano salvati\./);
  assert.match(app, /App aggiornata\. I tuoi progressi sono stati conservati\./);
  assert.doesNotMatch(sw, /cagliari_gpg_state|localStorage/);
});

test("documenti P2.3.1: destinazione, Chrome, partenza pulita, percorsi corretti", () => {
  const docs = ["README.md", "ISTRUZIONI-TABLET-TURNISTA.md",
    "CHECKLIST-COLLAUDO.md", "GUIDA-AGGIORNAMENTO.md", "AVVIO-RAPIDO.md"].map(readText).join("\n");
  assert.match(docs, /seadreamsardinia\/cagliari-gpg(?!-concorso)/);
  assert.match(docs, /https:\/\/seadreamsardinia\.github\.io\/cagliari-gpg\//);
  assert.match(docs, /0\/43/);
  assert.match(docs, /43 rimaste/);
  assert.match(docs, /Chrome/);
  assert.match(docs, /barra superiore/);
  assert.match(docs, /Cerca con Google/);
  assert.match(docs, /Progressi → Salva una copia dei progressi|Progressi.*Salva una copia/);
  assert.match(docs, /Altro → Ricomincia da zero/);
  assert.match(docs, /solo dopo/);
  assert.doesNotMatch(docs, /Conferma ripartenza da zero|Progressi → Azzeramento|Azzeramento mirato/);
});


test("recupero con principale assente: copia interna valida non viene cancellata", () => {
  const state = stateWithProgress();
  const storage = fakeStorage({
    [Core.STORAGE_KEYS.snapshots[1]]: JSON.stringify(state),
    cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 })
  });
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "recovered");
  assert.equal(result.state.attempts.length, 1);
  assert.equal(JSON.parse(storage.getItem(Core.STORAGE_KEYS.main)).attempts.length, 1);
  assert.ok(storage.getItem(Core.STORAGE_KEYS.snapshots[1]));
  assert.ok(storage.getItem("cagliari_gpg_p221_state_v5"));
  assert.equal(Core.finalizeStoredCleanup(storage, result.pendingCleanup).ok, true);
  assert.equal(storage.getItem("cagliari_gpg_p221_state_v5"), null);
});

test("principale corrotto + copia schema futuro: preservata, blocco, nulla cancellato", () => {
  const future = stateWithProgress();
  future.schemaVersion = 7;
  const futureRaw = JSON.stringify(future);
  const storage = fakeStorage({
    [Core.STORAGE_KEYS.main]: "{corrotto",
    [Core.STORAGE_KEYS.snapshots[0]]: futureRaw,
    cagliari_gpg_quiz_v1: JSON.stringify({ answers: { 1: 0 } })
  });
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "newer-preserved");
  assert.equal(result.blockSave, true);
  assert.equal(result.state.schemaVersion, 7);
  assert.equal(result.state.attempts.length, 1);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.main), "{corrotto");
  assert.equal(storage.getItem(Core.STORAGE_KEYS.snapshots[0]), futureRaw);
  assert.ok(storage.getItem("cagliari_gpg_quiz_v1"));
});

test("principale assente: recupero da copia prima aggiornamento e da annulla import", () => {
  const state = stateWithProgress();
  const fromBefore = fakeStorage({
    [Core.STORAGE_KEYS.beforeMigration]: JSON.stringify(state)
  });
  const r1 = Core.initializeStoredState(fromBefore, NOW);
  assert.equal(r1.action, "recovered");
  assert.equal(r1.state.attempts.length, 1);
  assert.ok(fromBefore.getItem(Core.STORAGE_KEYS.beforeMigration));

  const fromUndo = fakeStorage({
    [Core.STORAGE_KEYS.undo]: JSON.stringify({
      state, attemptCount: 1, simulationCount: 0, createdAt: NOW, afterHash: null
    })
  });
  const r2 = Core.initializeStoredState(fromUndo, NOW);
  assert.equal(r2.action, "recovered");
  assert.equal(r2.state.attempts.length, 1);
  assert.equal(r2.state.activeMission.id, "sessione-1");
  assert.ok(fromUndo.getItem(Core.STORAGE_KEYS.undo));
});

test("copia preventiva migrazione fallita: migrazione rimandata, dati intatti", () => {
  const state = stateWithProgress();
  const raw = JSON.stringify(state);
  const storage = fakeStorage(
    { [Core.STORAGE_KEYS.main]: raw },
    [Core.STORAGE_KEYS.beforeMigration]
  );
  const result = Core.initializeStoredState(storage, NOW, {
    targetSchemaVersion: 7,
    appVersion: "0.6.0-p2.4",
    migrations: { 6: (draft) => { draft.settings.campoNuovo = true; return draft; } }
  });
  assert.equal(result.action, "migration-deferred");
  assert.equal(result.state.schemaVersion, 6);
  assert.equal(result.state.attempts.length, 1);
  assert.match(result.notice, /rimandato/);
  assert.match(result.notice, /non sono stati modificati/);
  assert.equal(result.blockSave, true);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.beforeMigration), null);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.main), raw);
});

test("scrittura partenza pulita fallita: vecchie chiavi non rimosse, nessun falso successo", () => {
  const storage = fakeStorage(
    { cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 }) },
    [Core.STORAGE_KEYS.main]
  );
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "clean-start-failed");
  assert.equal(result.removedOldKeys, 0);
  assert.match(result.notice, /Non riesco a salvare/);
  assert.ok(storage.getItem("cagliari_gpg_p221_state_v5"));
  assert.equal(storage.getItem(Core.STORAGE_KEYS.main), null);
});

test("scrittura recupero fallita: copie e vecchie chiavi conservate", () => {
  const state = stateWithProgress();
  const storage = fakeStorage(
    {
      [Core.STORAGE_KEYS.snapshots[0]]: JSON.stringify(state),
      cagliari_gpg_quiz_v1: JSON.stringify({ answers: { 1: 0 } })
    },
    [Core.STORAGE_KEYS.main]
  );
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "recovered-unsaved");
  assert.equal(result.state.attempts.length, 1);
  assert.match(result.notice, /Non riesco a salvare/);
  assert.ok(storage.getItem(Core.STORAGE_KEYS.snapshots[0]));
  assert.ok(storage.getItem("cagliari_gpg_quiz_v1"));
});

test("domanda 3 tocchi in entrambi gli ordini; import futuro rifiutato; punti in italiano", () => {
  const app = readText("assets/app.js");
  assert.match(app, /input\[name="answer"\][\s\S]{0,200}maybeAutoSubmit/);
  assert.match(app, /input\[name="confidence"\][\s\S]{0,200}maybeAutoSubmit/);
  assert.match(app, /Puoi correggere finché non hai toccato entrambi/);
  assert.match(app, /versione più recente dell’app e qui non viene importata/);
  assert.doesNotMatch(app, /XP per \$\{type\}|Tetto giornaliero XP/);
  const awarded = Core.awardXp(Core.createEmptyState(NOW),
    { type: "question", sourceKey: "c1", correct: true, durationMs: 5000 }, NOW);
  assert.equal(awarded.reason, "Punti per la risposta");
});

test("banner fine sessione, nav nascosta in sessione, frase vecchia app onesta", () => {
  const app = readText("assets/app.js");
  const css = readText("assets/app.css");
  const index = readText("index.html");
  assert.match(app, /quizSession\.index < quizSession\.items\.length/);
  assert.match(app, /applyProgressBars\(\);\s*maybeShowDeferredUpdate\(\);/);
  assert.match(app, /document\.body\.dataset\.view = view/);
  assert.match(css, /body\[data-view="session"\] \.bottom-nav \{ display: none; \}/);
  assert.match(index, /vecchia app concorso nello stesso browser/);
  assert.doesNotMatch(index, /Non vengono toccate altre app/);
  const docs = ["README.md", "GUIDA-AGGIORNAMENTO.md", "CHECKLIST-COLLAUDO.md"].map(readText).join("\n");
  assert.match(docs, /vecchia app concorso/);
  assert.match(docs, /nessun ritorno|Nessun ritorno|non si torna/);
});

console.log(`\n${passed} test P2.3/P2.3.1 Semplice superati`);
