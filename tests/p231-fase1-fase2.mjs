/**
 * CagliariGPG P2.3.1 — Fase 1 + Fase 2 audit P2.3.
 * Include test DOM/browser-like che avviano davvero index+app.js con
 * fetch/localStorage simulati (il test Home visibile fallirebbe sulla P2.3),
 * probe service worker e controesempi dati/ripresa/reset.
 * Uso: node tests/p231-fase1-fase2.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const Core = require(path.join(root, "assets/app.js"));
const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
const readText = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const questions = readJson("data/questions.json").questions;
const cases = readJson("data/cases.json").cases;
const lessonsRaw = readJson("data/lessons.json");
const lessons = Core.normalizeLessons(lessonsRaw);
const NOW = "2026-12-22T18:00:00.000Z";
let passed = 0;
const pending = [];
function test(name, fn) { pending.push({ name, fn }); }
function fakeStorage(initial = {}, options = {}) {
  const map = new Map(Object.entries(initial));
  const failSet = new Set(options.failSet || []);
  let failRemoveOnce = new Set(options.failRemoveOnce || []);
  return {
    map,
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (failSet.has(key)) throw new Error("QuotaExceededError");
      map.set(key, String(value));
    },
    removeItem: (key) => {
      if (failRemoveOnce.has(key)) {
        failRemoveOnce.delete(key);
        throw new Error("remove failed once");
      }
      map.delete(key);
    }
  };
}
function stateWithProgress() {
  const state = Core.createEmptyState(NOW);
  state.attempts.push({
    attemptId: "a1", questionId: questions[0].id, conceptId: questions[0].conceptId,
    correct: true, confidence: 4, answeredAt: NOW, durationMs: 5000, mode: "mission"
  });
  return Core.migrateState(state, NOW);
}

/* ================= Core: dati ================= */

test("versione/badge/cache/documenti P2.3.1, sequenza sicura, Fase 3 pendente", () => {
  assert.equal(Core.APP_VERSION, "0.5.1-p2.3.1");
  const index = readText("index.html");
  assert.match(index, /<title>CagliariGPG P2\.3\.1 — Semplice<\/title>/);
  assert.match(index, /P2\.3\.1 · semplice · offline/);
  assert.match(readText("service-worker.js"), /CACHE_VERSION = "cagliari-gpg-p2-3-1-v1"/);
  const guida = readText("GUIDA-AGGIORNAMENTO.md");
  const order = ["## Passo 1", "## Passo 2", "## Passo 3", "## Passo 4", "## Passo 5"]
    .map((label) => guida.indexOf(label));
  assert.ok(order.every((value, i) => value >= 0 && (i === 0 || value > order[i - 1])));
  assert.match(guida, /48 file/);
  assert.match(guida, /data\/legacy-map\.json/);
  assert.match(guida, /altro browser o dispositivo/);
  assert.match(guida, /cagliari-gpg-concorso.*solo dopo/s);
  const docs = ["README.md", "AVVIO-RAPIDO.md", "ISTRUZIONI-TABLET-TURNISTA.md",
    "CHECKLIST-COLLAUDO.md", "GUIDA-AGGIORNAMENTO.md", "CHANGELOG.md"].map(readText).join("\n");
  assert.match(docs, /Fase 3/);
  assert.match(docs, /non una misura definitiva/);
  assert.match(docs, /Ho letto: fai gli esercizi/);
  assert.match(docs, /LEGGI E CONFERMA: CHIUDI LA LEZIONE/);
  assert.match(docs, /modalità aereo/);
});

test("probe B1: dati nuovi corrotti/parziali senza copia valida, nessun azzeramento silenzioso", () => {
  const variants = [
    "{json corrotto",
    "[]",
    JSON.stringify({ schemaVersion: 5, attempts: [] }),
    JSON.stringify({ schemaVersion: 6, concepts: {} }), // manca attempts ecc.
    JSON.stringify({ schemaVersion: 6, concepts: {}, attempts: "no", simulations: [], bookmarks: [], migrations: [] })
  ];
  variants.forEach((raw) => {
    const storage = fakeStorage({
      [Core.STORAGE_KEYS.main]: raw,
      cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 })
    });
    const result = Core.initializeStoredState(storage, NOW);
    assert.equal(result.action, "corrupt-preserved", raw);
    assert.equal(result.blockSave, true);
    assert.equal(result.problem.kind, "corrupt");
    assert.match(result.notice, /non si riescono a leggere/);
    assert.match(result.notice, /screenshot|chiedi aiuto/);
    assert.equal(storage.getItem(Core.STORAGE_KEYS.main), raw, "grezzo intatto");
    assert.equal(storage.getItem(`${Core.STORAGE_KEYS.main}_corrupt_backup`), raw);
    assert.ok(storage.getItem("cagliari_gpg_p221_state_v5"), "vecchie chiavi intatte");
    assert.equal(result.pendingCleanup, null);
  });
  // Solo residui interni illeggibili: non è una partenza pulita silenziosa.
  const onlySnapshot = fakeStorage({ [Core.STORAGE_KEYS.snapshots[0]]: "{rotto" });
  const result = Core.initializeStoredState(onlySnapshot, NOW);
  assert.equal(result.action, "corrupt-preserved");
  assert.equal(onlySnapshot.getItem(Core.STORAGE_KEYS.main), null);
});

test("probe B2: merge/preview con schema futuro rifiutati, niente declassamento", () => {
  const current = stateWithProgress();
  const future = stateWithProgress();
  future.schemaVersion = 7;
  future.campoFuturo = { importante: true };
  assert.throws(() => Core.mergeBackupState(current, future, NOW), /versione più recente/);
  assert.throws(() => Core.mergeBackupState(future, current, NOW), /versione più recente/);
  assert.throws(() => Core.previewBackupMerge(current, future, NOW), /versione più recente/);
  const app = readText("assets/app.js");
  assert.match(app, /function readExternalInfo\(\)/);
  assert.match(app, /blockForExternalProblem/);
  assert.match(app, /allowOverwriteProblem/);
});

test("probe B4: migrazione rimandata, principale byte-identico anche con campo sconosciuto lungo", () => {
  const state = stateWithProgress();
  state.campoSconosciutoLungo = "x".repeat(70000);
  const raw = JSON.stringify(state);
  const storage = fakeStorage(
    { [Core.STORAGE_KEYS.main]: raw },
    { failSet: [Core.STORAGE_KEYS.beforeMigration] }
  );
  const result = Core.initializeStoredState(storage, NOW, {
    targetSchemaVersion: 7,
    migrations: { 6: (draft) => draft }
  });
  assert.equal(result.action, "migration-deferred");
  assert.equal(result.blockSave, true);
  assert.match(result.notice, /non sono stati modificati/);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.main), raw);
});

test("probe B4: passo migrazione mancante/parziale, nessuna riscrittura contro avviso", () => {
  const raw = JSON.stringify(stateWithProgress());
  const missing = fakeStorage({ [Core.STORAGE_KEYS.main]: raw });
  const r1 = Core.initializeStoredState(missing, NOW, {
    targetSchemaVersion: 7, migrations: {}
  });
  assert.equal(r1.action, "migration-incomplete");
  assert.equal(r1.blockSave, true);
  assert.match(r1.notice, /non sono stati modificati/);
  assert.equal(missing.getItem(Core.STORAGE_KEYS.main), raw);

  const partial = fakeStorage({ [Core.STORAGE_KEYS.main]: raw });
  const r2 = Core.initializeStoredState(partial, NOW, {
    targetSchemaVersion: 8,
    migrations: { 6: (draft) => { draft.settings.passo = true; return draft; } }
  });
  assert.equal(r2.action, "migration-incomplete");
  assert.equal(partial.getItem(Core.STORAGE_KEYS.main), raw);
});

test("probe B5: clean start rimuove vecchi solo in finalize verificato", () => {
  const storage = fakeStorage({
    cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 }),
    chiave_di_altra_app: "intatta"
  });
  const result = Core.initializeStoredState(storage, NOW);
  assert.equal(result.action, "clean-start");
  assert.ok(storage.getItem("cagliari_gpg_p221_state_v5"), "prima dei contenuti: intatto");
  const cleanup = Core.finalizeStoredCleanup(storage, result.pendingCleanup);
  assert.equal(cleanup.ok, true);
  assert.equal(cleanup.removedOldKeys, 1);
  assert.equal(storage.getItem("cagliari_gpg_p221_state_v5"), null);
  assert.equal(storage.getItem("chiave_di_altra_app"), "intatta");

  // Se il nuovo archivio non è verificabile, finalize non tocca nulla.
  const broken = fakeStorage({
    [Core.STORAGE_KEYS.main]: "{rotto",
    cagliari_gpg_quiz_v1: "{}"
  });
  const refused = Core.finalizeStoredCleanup(broken, { oldKeys: ["cagliari_gpg_quiz_v1"] });
  assert.equal(refused.ok, false);
  assert.ok(broken.getItem("cagliari_gpg_quiz_v1"));
});

test("probe B6: reset atomico successo rimuove tutto e lascia stato vuoto valido", () => {
  const storage = fakeStorage({
    [Core.STORAGE_KEYS.main]: JSON.stringify(stateWithProgress()),
    [Core.STORAGE_KEYS.snapshots[0]]: "{}",
    [Core.STORAGE_KEYS.undo]: "{}",
    [`${Core.STORAGE_KEYS.main}_corrupt_backup`]: "{rotto",
    cagliari_gpg_p221_state_v5: "{}",
    chiave_di_altra_app: "intatta"
  });
  const result = Core.resetStoredState(storage, NOW);
  assert.equal(result.ok, true);
  const saved = JSON.parse(storage.getItem(Core.STORAGE_KEYS.main));
  assert.equal(saved.schemaVersion, 6);
  assert.equal(saved.attempts.length, 0);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.snapshots[0]), null);
  assert.equal(storage.getItem(Core.STORAGE_KEYS.undo), null);
  assert.equal(storage.getItem(`${Core.STORAGE_KEYS.main}_corrupt_backup`), null);
  assert.equal(storage.getItem("cagliari_gpg_p221_state_v5"), null);
  assert.equal(storage.getItem("chiave_di_altra_app"), "intatta");
});

test("probe B6 failure injection: rimozione fallita -> rollback esatto", () => {
  const initial = {
    [Core.STORAGE_KEYS.main]: JSON.stringify(stateWithProgress()),
    [Core.STORAGE_KEYS.snapshots[0]]: "{\"copia\":1}",
    [Core.STORAGE_KEYS.undo]: "{\"undo\":1}",
    cagliari_gpg_p221_state_v5: "{\"vecchio\":1}"
  };
  const storage = fakeStorage(initial, { failRemoveOnce: [Core.STORAGE_KEYS.undo] });
  const result = Core.resetStoredState(storage, NOW);
  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, true);
  Object.entries(initial).forEach(([key, value]) => {
    assert.equal(storage.getItem(key), value, key);
  });
});

test("probe B6 failure injection: scrittura nuovo stato fallita -> nulla rimosso", () => {
  const initial = {
    [Core.STORAGE_KEYS.main]: JSON.stringify(stateWithProgress()),
    [Core.STORAGE_KEYS.snapshots[0]]: "{}",
    cagliari_gpg_quiz_v1: "{}"
  };
  const storage = fakeStorage(initial, { failSet: [Core.STORAGE_KEYS.main] });
  const result = Core.resetStoredState(storage, NOW);
  assert.equal(result.ok, false);
  assert.equal(result.rolledBack, true);
  Object.entries(initial).forEach(([key, value]) => {
    assert.equal(storage.getItem(key), value, key);
  });
});

/* ================= Core: lettura e ripresa ================= */

test("A3: sessione lezione inizia con lettura+conferma; già confermata senza lettura", () => {
  const empty = Core.createEmptyState(NOW);
  const built = Core.buildFreeSession({
    state: empty, lessons: lessonsRaw, questions, cases, minutes: 5, mode: "lesson"
  });
  assert.equal(built.items[0].kind, "reading");
  assert.equal(built.items[0].role, "lettura");
  assert.equal(built.composition.lettura, 1);
  assert.ok(built.items.some((item) => item.kind === "question"));

  const confirmed = Core.markLessonActivity(empty, built.lessonId, "confirmed", NOW);
  const built2 = Core.buildFreeSession({
    state: confirmed, lessons: lessonsRaw, questions, cases,
    minutes: 5, mode: "lesson", lessonId: built.lessonId
  });
  assert.equal(built2.items[0].kind, "question");
  assert.equal(built2.needsReading, false);
});

test("A3: manca solo conferma -> sessione solo lettura/chiusura", () => {
  const rows = Core.computeLessonProgress(Core.createEmptyState(NOW), lessons, questions, cases);
  const lesson = rows.find((row) => row.requiredCases > 0 && row.totalConcepts >= 5);
  const state = Core.createEmptyState(NOW);
  lesson.conceptIds.forEach((conceptId) => {
    state.concepts[conceptId] = {
      ...Core.blankConcept(conceptId), state: "consolidato",
      attempts: 1, correct: 1, confidenceSum: 4, lastOutcome: "correct"
    };
  });
  lesson.caseIds.slice(0, lesson.requiredCases).forEach((caseId, index) => {
    state.caseReviews.push({
      id: `case-${index}`, caseId, rating: "Sicuro, so spiegarlo",
      reviewedAt: NOW, mode: "mission", outcome: "completed", attempted: true
    });
  });
  const target = Core.resumeTarget(state, lessons, questions, cases);
  // La lezione potrebbe non essere la prima alternativa se altre attività
  // più recenti esistono: qui non ce ne sono, ma la lezione in corso deve
  // risultare con etichetta di chiusura.
  const alternative = Core.resumeAlternatives(state, lessons, questions, cases)
    .find((item) => item.lessonId === lesson.lessonId);
  assert.ok(alternative, "alternativa lezione presente");
  assert.equal(alternative.missingOnlyConfirmation, true);
  assert.equal(alternative.label, "LEGGI E CONFERMA: CHIUDI LA LEZIONE");
  const built = Core.buildFreeSession({
    state, lessons: lessonsRaw, questions, cases,
    minutes: 15, mode: "lesson", lessonId: lesson.lessonId
  });
  assert.equal(built.items.length, 1);
  assert.equal(built.items[0].kind, "reading");
  assert.equal(built.missingOnlyConfirmation, true);
  assert.ok(target);
});

test("B7: ripresa priorità recenza, dettaglio tipo, niente doppione sessione/lezione", () => {
  const state = Core.createEmptyState(NOW);
  const rows = Core.computeLessonProgress(state, lessons, questions, cases);
  const lesson = rows[2];
  state.lessonProgress[lesson.lessonId] = {
    viewedAt: "2026-12-22T17:00:00.000Z", startedAt: "2026-12-22T17:00:00.000Z",
    lastActivityAt: "2026-12-22T17:00:00.000Z", studyConfirmedAt: null,
    completedAt: null, sessions: 1
  };
  state.course = { lastLessonId: lesson.lessonId, lastActivityAt: "2026-12-22T17:00:00.000Z", pathMode: "free" };
  state.activeSimulation = {
    id: "sim-vecchia", status: "in-progress", questionIds: questions.slice(0, 30).map((q) => q.id),
    optionOrders: {}, answers: { [questions[0].id]: questions[0].options[0].id },
    flags: [], durationsMs: {}, currentIndex: 3,
    startedAt: "2026-12-20T10:00:00.000Z", deadlineAt: "2026-12-20T10:35:00.000Z",
    profile: Core.EXAM_PROFILE_PRESETS[1]
  };
  const alternatives = Core.resumeAlternatives(state, lessons, questions, cases);
  assert.equal(alternatives[0].kind, "lesson", "lezione recente batte prova vecchia");
  const sim = alternatives.find((item) => item.kind === "simulation");
  assert.equal(sim.progressText, "domanda 4 di 30");
  assert.equal(sim.answered, 1);

  state.activeMission = {
    id: "sessione-1", status: "in-progress", sessionKind: "free-lesson",
    lessonId: lesson.lessonId, minutes: 10, index: 2,
    items: questions.slice(0, 5).map((q) => ({ kind: "question", questionId: q.id, conceptId: q.conceptId })),
    results: {}, startedAt: "2026-12-22T17:30:00.000Z"
  };
  const alternatives2 = Core.resumeAlternatives(state, lessons, questions, cases);
  assert.equal(alternatives2[0].kind, "session");
  assert.equal(alternatives2[0].progressText, "attività 3 di 5");
  assert.equal(alternatives2.filter((item) => item.lessonId === lesson.lessonId).length, 1);
});

test("B7: etichette/dettaglio orale completa, caso, diagnosi", () => {
  const state = Core.createEmptyState(NOW);
  state.activeOralSimulation = {
    id: "oral-sim-1", index: 1, results: [], timers: { prepMinutes: 2, exposureMinutes: 4 },
    startedAt: "2026-12-22T16:00:00.000Z",
    sections: [0, 1, 2].map((index) => ({
      sectionId: `s${index}`, label: `Sezione ${index + 1}`,
      prompt: { id: `p${index}`, kind: "materia", title: "Titolo", prompt: "Domanda?" }
    }))
  };
  state.activeBranchingCase = {
    id: "branch-1", caseId: cases[0].id, title: cases[0].title, status: "in-progress",
    currentNodeId: "nodo-2", steps: [{ nodeId: "nodo-1" }], startedAt: "2026-12-22T15:00:00.000Z"
  };
  state.activeDiagnosis = {
    id: "diag-1", status: "in-progress", index: 4, results: {},
    items: questions.slice(0, 14).map((q) => ({ kind: "question", questionId: q.id, conceptId: q.conceptId })),
    startedAt: "2026-12-22T14:00:00.000Z"
  };
  const alternatives = Core.resumeAlternatives(state, lessons, questions, cases);
  const byKind = Object.fromEntries(alternatives.map((item) => [item.kind, item]));
  assert.equal(byKind["oral-simulation"].progressText, "sezione 2 di 3");
  assert.equal(byKind.branching.progressText, "scelte fatte: 1");
  assert.equal(byKind.branching.caseTitle, cases[0].title);
  assert.equal(byKind.diagnosis.progressText, "attività 5 di 14");
});

test("lettura in sessione salvata: sanitize round-trip esatto", () => {
  const state = Core.createEmptyState(NOW);
  const rows = Core.computeLessonProgress(state, lessons, questions, cases);
  state.activeMission = {
    id: "sessione-lettura", status: "in-progress", sessionKind: "free-lesson",
    lessonId: rows[0].lessonId, minutes: 15, index: 0,
    items: [
      { kind: "reading", lessonId: rows[0].lessonId, subject: rows[0].subject, role: "lettura" },
      { kind: "question", questionId: questions[0].id, conceptId: questions[0].conceptId, role: "lezione" }
    ],
    results: {}, startedAt: NOW
  };
  const round = Core.migrateState(state, NOW);
  assert.equal(round.activeMission.items[0].kind, "reading");
  assert.equal(round.activeMission.items[0].lessonId, rows[0].lessonId);
  round.activeMission.index = 1;
  round.activeMission.results = {
    0: { kind: "reading", lessonId: rows[0].lessonId, confirmed: true }
  };
  const round2 = Core.migrateState(round, NOW);
  assert.equal(round2.activeMission.results[0].confirmed, true);
  assert.equal(round2.activeMission.results[0].lessonId, rows[0].lessonId);
});

test("A4/B3/B8 statici: pausa sticky, busy completo, tab/focus", () => {
  const css = readText("assets/app.css");
  assert.match(css, /\.session-bar \{[^}]*position: sticky/s);
  assert.match(css, /orientation: landscape/);
  assert.match(css, /scroll-margin-top/);
  const app = readText("assets/app.js");
  const busy = app.slice(app.indexOf("function isSessionBusy"), app.indexOf("function pauseSession"));
  ["oralSimSession", "activeOralSimulation", "activeSimulation", "activeMission",
    "activeDiagnosis", "activeBranchingCase", "editorDirty", "pendingBackup",
    "settingsDirty", "informaticaDirty", "report-note", "audioState"]
    .forEach((token) => assert.ok(busy.includes(token), token));
  assert.doesNotMatch(busy, /currentView === "prove"/);
  assert.match(app, /ArrowRight/);
  assert.match(app, /ArrowLeft/);
  assert.match(app, /aria-labelledby", `tab-\$\{materialTab\}`/);
  assert.match(app, /focusFeedback: true/);
  assert.match(app, /sr-announcer/);
});

/* Regressione verifica indipendente: con #view-session display:grid la
   .session-bar era un grid item nella prima riga: containing block alto
   quanto la barra, corsa sticky zero, barra che scorre via nonostante
   position:sticky. Qui non basta cercare "sticky": si risolve la cascata
   CSS (specificità/!important/ordine) per gli elementi reali e si modella
   la geometria sticky sul containing block che ne risulta. */
function parseCssRules(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules = [];
  let order = 0;
  const walk = (text, media) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf("{", i);
      if (open < 0) break;
      const prelude = text.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < text.length && depth > 0) {
        if (text[j] === "{") depth += 1;
        else if (text[j] === "}") depth -= 1;
        j += 1;
      }
      const body = text.slice(open + 1, j - 1);
      if (prelude.startsWith("@media")) walk(body, prelude);
      else if (prelude && !prelude.startsWith("@")) {
        const decls = {};
        body.split(";").forEach((part) => {
          const colon = part.indexOf(":");
          if (colon > 0) decls[part.slice(0, colon).trim()] = part.slice(colon + 1).trim();
        });
        prelude.split(",").map((s) => s.trim()).filter(Boolean)
          .forEach((selector) => rules.push({ selector, decls, media, order: order++ }));
      }
      i = j;
    }
  };
  walk(clean, null);
  return rules;
}
function matchesSimpleSelector(selector, el) {
  if (/[\s>+~:]/.test(selector)) return false; // solo selettori composti semplici
  const id = selector.match(/#([\w-]+)/);
  if (id && id[1] !== el.id) return false;
  const classes = [...selector.matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
  if (!classes.every((c) => el.classes.includes(c))) return false;
  for (const attr of selector.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g)) {
    if (!(attr[1] in el.attrs)) return false;
    if (attr[2] !== undefined && el.attrs[attr[1]] !== attr[2]) return false;
  }
  const tag = selector.match(/^[a-z][\w-]*/i);
  if (tag && tag[0].toLowerCase() !== el.tag) return false;
  return true;
}
function effectiveDecl(rules, el, prop) {
  let best = null;
  for (const rule of rules) {
    if (rule.media || !(prop in rule.decls)) continue;
    if (!matchesSimpleSelector(rule.selector, el)) continue;
    const raw = rule.decls[prop];
    const important = /!important\s*$/.test(raw);
    const specificity = [
      (rule.selector.match(/#/g) || []).length,
      (rule.selector.match(/\./g) || []).length + (rule.selector.match(/\[/g) || []).length,
      /^[a-z]/i.test(rule.selector) ? 1 : 0
    ];
    const key = [important ? 1 : 0, ...specificity, rule.order];
    const wins = !best || key.some((value, i) => value !== best.key[i]
      && value > best.key[i] && key.slice(0, i).every((w, j) => w === best.key[j]));
    if (wins) {
      best = { value: raw.replace(/!important\s*$/, "").trim(), important, selector: rule.selector, key };
    }
  }
  return best;
}

test("A4 regressione sticky: cascata #view-session block, hidden vince, geometria containing block lungo", () => {
  const rules = parseCssRules(readText("assets/app.css"));
  const index = readText("index.html");
  // Struttura reale: barra e #quiz-area figli diretti e fratelli nella sezione.
  assert.match(index, /<section id="view-session" class="view"[^>]*hidden>\s*<div class="session-bar card">/);
  assert.match(index, /<\/div>\s*<div id="quiz-area"><\/div>\s*<\/section>/);
  // Cascata: visibile = block (non grid: niente riga-griglia corta),
  // hidden = none !important anche con la regola #id più specifica.
  const sessionVisible = { tag: "section", id: "view-session", classes: ["view"], attrs: {} };
  const sessionHidden = { ...sessionVisible, attrs: { hidden: "" } };
  assert.equal(effectiveDecl(rules, sessionVisible, "display").value, "block",
    "#view-session deve essere block: grid confinerebbe lo sticky alla prima riga");
  const hiddenDisplay = effectiveDecl(rules, sessionHidden, "display");
  assert.equal(hiddenDisplay.value, "none");
  assert.equal(hiddenDisplay.important, true, "[hidden] deve vincere con !important");
  // Le altre viste restano grid: la correzione è mirata alla sessione.
  const home = { tag: "section", id: "view-home", classes: ["view"], attrs: {} };
  assert.equal(effectiveDecl(rules, home, "display").value, "grid");
  // Gap equivalente: margine tra figli = gap 1rem delle altre viste.
  const siblingMargin = rules.find((r) => r.selector === "#view-session > * + *" && !r.media);
  assert.ok(siblingMargin, "margine tra barra e quiz-area presente");
  assert.equal(siblingMargin.decls["margin-top"], effectiveDecl(rules, home, "gap").value);
  // Antenati senza trappole sticky: niente overflow/transform/filter/contain
  // che creino uno scroll container o confinino la barra.
  const ancestors = [
    { tag: "html", id: "", classes: [], attrs: {} },
    { tag: "body", id: "", classes: [], attrs: {} },
    { tag: "main", id: "main", classes: ["app-main"], attrs: {} }
  ];
  for (const ancestor of ancestors) {
    for (const prop of ["overflow", "overflow-x", "overflow-y", "transform", "filter", "contain"]) {
      const decl = effectiveDecl(rules, ancestor, prop);
      assert.ok(!decl || decl.value === "visible" || decl.value === "none",
        `${ancestor.tag}#${ancestor.id} ${prop}=${decl && decl.value} romperebbe lo sticky`);
    }
  }
  // Barra: sticky sotto header, z-index sotto header ma sopra il contenuto,
  // sfondo opaco (il contenuto che scorre sotto non si intravede).
  const bar = { tag: "div", id: "", classes: ["session-bar", "card"], attrs: {} };
  assert.equal(effectiveDecl(rules, bar, "position").value, "sticky");
  assert.equal(effectiveDecl(rules, bar, "top").value, "calc(var(--header-offset) + .4rem)");
  assert.equal(effectiveDecl(rules, bar, "background").value, "var(--surface)");
  const header = { tag: "header", id: "", classes: ["app-header"], attrs: {} };
  assert.equal(effectiveDecl(rules, header, "position").value, "sticky");
  assert.equal(effectiveDecl(rules, header, "top").value, "0");
  assert.ok(Number(effectiveDecl(rules, bar, "z-index").value)
    < Number(effectiveDecl(rules, header, "z-index").value), "barra sotto header");
  // Testo grande/molto grande: offset header crescente; spazio barra per
  // scroll-margin sufficiente a non coprire feedback/Continua in verticale
  // (barra ~5.1rem), impilata stretta (~9.5rem) e orizzontale compatta (~4.6rem).
  const varOf = (selector, name, mediaPattern) => {
    const rule = rules.find((r) => r.selector === selector && name in r.decls
      && (mediaPattern ? mediaPattern.test(r.media || "") : !r.media));
    assert.ok(rule, `${selector} ${name} ${mediaPattern || ""}`);
    return parseFloat(rule.decls[name]);
  };
  assert.ok(varOf('html[data-text-size="large"]', "--header-offset") > varOf(":root", "--header-offset"));
  assert.ok(varOf('html[data-text-size="xlarge"]', "--header-offset")
    > varOf('html[data-text-size="large"]', "--header-offset"));
  assert.ok(varOf(":root", "--session-bar-space") >= 5.5, "spazio barra verticale");
  assert.ok(varOf(":root", "--session-bar-space", /max-width: 560px/) >= 10, "spazio barra impilata");
  assert.ok(varOf(":root", "--session-bar-space", /orientation: landscape/) >= 5, "spazio barra orizzontale");
  const feedbackMargin = rules.find((r) => r.selector === "#quiz-area .feedback" && !r.media);
  assert.match(feedbackMargin.decls["scroll-margin-top"], /var\(--header-offset\) \+ var\(--session-bar-space\)/);
  // Geometria: con display:block il containing block è barra+gap+contenuto,
  // quindi la corsa sticky copre tutto lo scroll della sessione; con la
  // vecchia riga di griglia la corsa era zero (controesempio).
  const barH = 112; const gapPx = 16; const contentH = 3000;
  const topOffset = 4.75 * 16 + 0.4 * 16; // --header-offset + .4rem a testo normale
  const viewportTop = (scrollY, containerBottom) => {
    const docY = Math.min(Math.max(scrollY + topOffset, 0), containerBottom - barH);
    return docY - scrollY;
  };
  const blockBottom = barH + gapPx + contentH;
  assert.ok(Math.abs(viewportTop(1500, blockBottom) - topOffset) < 0.001, "a metà sessione la barra è ancora agganciata");
  assert.ok(Math.abs(viewportTop(2900, blockBottom) - topOffset) < 0.001, "quasi a fine sessione è ancora agganciata");
  assert.ok(blockBottom - barH >= contentH, "corsa sticky lunga quanto il contenuto");
  assert.ok(viewportTop(1500, barH) < 0, "controesempio grid: barra già uscita dallo schermo");
});

/* ================= Service worker ================= */

function swHarness({ offline = true } = {}) {
  const scope = "https://example.test/cagliari-gpg/";
  const cachesMap = new Map();
  const normalize = (request) => {
    const raw = typeof request === "string" ? request : request.url;
    const url = new URL(raw, scope);
    url.hash = "";
    return url.href;
  };
  class FakeResponse {
    constructor(body = "", init = {}) {
      this.body = body;
      this.status = init.status || 200;
      this.ok = this.status >= 200 && this.status < 300;
    }
    clone() { return new FakeResponse(this.body, { status: this.status }); }
    static error() { return new FakeResponse("", { status: 0 }); }
  }
  const makeCache = () => {
    const store = new Map();
    return {
      store,
      match: async (request) => store.get(normalize(request)) || undefined,
      put: async (request, response) => { store.set(normalize(request), response); }
    };
  };
  const caches = {
    open: async (name) => {
      if (!cachesMap.has(name)) cachesMap.set(name, makeCache());
      return cachesMap.get(name);
    },
    keys: async () => [...cachesMap.keys()],
    delete: async (name) => cachesMap.delete(name),
    match: async () => undefined
  };
  const listeners = {};
  const self = {
    addEventListener: (type, handler) => { listeners[type] = handler; },
    registration: { scope, update: async () => {} },
    location: { origin: "https://example.test" },
    clients: { claim: async () => {} },
    skipWaiting: () => {}
  };
  const context = {
    self, caches, console, URL, Promise, Date, setTimeout, clearTimeout,
    Response: FakeResponse,
    fetch: async () => {
      if (offline) throw new Error("offline");
      return new FakeResponse("rete");
    }
  };
  context.globalThis = context;
  vm.runInNewContext(readText("service-worker.js"), context);
  const dispatchFetch = async (request) => {
    let responsePromise = null;
    listeners.fetch({
      request,
      respondWith: (promise) => { responsePromise = promise; },
      waitUntil: () => {}
    });
    return responsePromise;
  };
  const navigate = (url) => dispatchFetch({
    method: "GET", mode: "navigate", url,
    headers: { has: () => false }, destination: "document"
  });
  return { caches, cachesMap, listeners, navigate, dispatchFetch, FakeResponse, scope };
}

test("A1 SW: PDF offline come navigazione servito da cache, mai shell", async () => {
  const harness = swHarness();
  const shell = await harness.caches.open("cagliari-gpg-p2-3-1-v1-shell");
  await shell.put("./index.html", new harness.FakeResponse("SHELL"));
  await shell.put("./offline.html", new harness.FakeResponse("OFFLINE"));
  await shell.put("./dispense/dispensa-1-tulps-dm269.pdf", new harness.FakeResponse("%PDF-vero"));
  const pdf = await harness.navigate(
    "https://example.test/cagliari-gpg/dispense/dispensa-1-tulps-dm269.pdf");
  assert.equal(pdf.body, "%PDF-vero");
  const missingPdf = await harness.navigate(
    "https://example.test/cagliari-gpg/dispense/non-in-cache.pdf");
  assert.equal(missingPdf.body, "OFFLINE");
  const spa = await harness.navigate("https://example.test/cagliari-gpg/percorso-senza-estensione");
  assert.equal(spa.body, "SHELL");
  const home = await harness.navigate("https://example.test/cagliari-gpg/");
  assert.equal(home.body, "SHELL");
});

test("B5 SW: activate non cancella vecchie cache; CLEAN_OLD_CACHES solo vecchie", async () => {
  const harness = swHarness();
  await harness.caches.open("cagliari-gpg-p2-3-v1-shell");
  await harness.caches.open("cagliari-gpg-p2-3-1-v1-shell");
  await harness.caches.open("altra-app-cache");
  let waited = null;
  harness.listeners.activate({ waitUntil: (promise) => { waited = promise; } });
  await waited;
  assert.ok(harness.cachesMap.has("cagliari-gpg-p2-3-v1-shell"), "vecchia cache preservata");
  harness.listeners.message({
    data: { type: "CLEAN_OLD_CACHES" },
    waitUntil: (promise) => { waited = promise; }
  });
  await waited;
  assert.equal(harness.cachesMap.has("cagliari-gpg-p2-3-v1-shell"), false);
  assert.ok(harness.cachesMap.has("cagliari-gpg-p2-3-1-v1-shell"));
  assert.ok(harness.cachesMap.has("altra-app-cache"));
});

/* ================= DOM/browser-like ================= */

class FakeElement {
  constructor(tagName, id, documentRef) {
    this.tagName = String(tagName || "div").toUpperCase();
    this.id = id || "";
    this.documentRef = documentRef;
    this.childrenBySelector = new Map();
    this.listeners = new Map();
    this.attributes = new Map();
    this.dataset = {};
    this.style = { setProperty: () => {} };
    this.classList = {
      values: new Set(),
      add: (name) => this.classList.values.add(name),
      remove: (name) => this.classList.values.delete(name),
      toggle: (name, force) => {
        if (force) this.classList.values.add(name); else this.classList.values.delete(name);
      },
      contains: (name) => this.classList.values.has(name)
    };
    this.hidden = false;
    this.textContent = "";
    this._innerHTML = "";
    Object.defineProperty(this, "innerHTML", {
      get() { return this._innerHTML; },
      set(value) {
        this._innerHTML = String(value);
        // Come nel browser vero: nuovo markup = nodi nuovi, niente
        // listener accumulati sui vecchi pulsanti/form.
        this.childrenBySelector.clear();
        if (this.documentRef && this.documentRef._registry) {
          for (const match of this._innerHTML.matchAll(/\bid="([^"]+)"/g)) {
            const el = this.documentRef._registry.get(match[1]);
            if (el) el.listeners.clear();
          }
        }
      }
    });
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.tabIndex = 0;
    this.options = [];
    this.files = [];
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === "id") this.id = String(value);
  }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) { this.attributes.delete(name); }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }
  dispatch(type, event = {}) {
    const full = {
      preventDefault: () => {}, stopPropagation: () => {},
      target: this, currentTarget: this, ...event
    };
    (this.listeners.get(type) || []).forEach((handler) => handler(full));
    return full;
  }
  click() { this.dispatch("click"); }
  focus() { if (this.documentRef) this.documentRef.activeElement = this; }
  scrollIntoView() {}
  append() {}
  remove() {}
  querySelector(selector) {
    if (selector.includes(":checked")) {
      if (selector.includes('name="answer"')) return this._checkedAnswer || null;
      if (selector.includes('name="confidence"')) return this._checkedConfidence || null;
      if (selector.includes('name="backup-mode"')) return this._checkedBackupMode || null;
      return null;
    }
    const exactId = selector.match(/^#([A-Za-z0-9_-]+)$/);
    if (exactId && this.documentRef) return this.documentRef.getElementById(exactId[1]);
    if (!this.childrenBySelector.has(selector)) {
      const idMatch = selector.match(/#([A-Za-z0-9_-]+)/);
      const child = new FakeElement("div", idMatch ? idMatch[1] : "", this.documentRef);
      this.childrenBySelector.set(selector, child);
    }
    return this.childrenBySelector.get(selector);
  }
  querySelectorAll() { return []; }
}

function domHarness(options = {}) {
  const index = readText("index.html");
  const registry = new Map();
  const documentRef = {
    _registry: registry,
    activeElement: null,
    listeners: new Map(),
    body: null,
    documentElement: null,
    getElementById(id) {
      if (!registry.has(id)) registry.set(id, new FakeElement("div", id, documentRef));
      return registry.get(id);
    },
    createElement(tag) { return new FakeElement(tag, "", documentRef); },
    addEventListener(type, handler) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(handler);
    },
    querySelector(selector) {
      const idMatch = selector.match(/^#([A-Za-z0-9_-]+)$/);
      if (idMatch) return this.getElementById(idMatch[1]);
      if (selector.includes('name="backup-mode"')) return { value: "merge" };
      return new FakeElement("div", "", documentRef);
    },
    querySelectorAll(selector) {
      if (selector === "[data-nav]") return this._navButtons;
      if (selector === "[data-go]") return this._goButtons;
      if (selector === "[data-action]") return [];
      if (selector === "[data-material-tab]") return this._tabButtons;
      if (selector === "[data-scroll-to]") return this._scrollButtons;
      if (selector === 'input[name="session-minutes"]') return this._radios;
      if (selector.startsWith("#settings-form")) return this._settingsInputs;
      return [];
    }
  };
  documentRef.body = new FakeElement("body", "", documentRef);
  documentRef.documentElement = new FakeElement("html", "", documentRef);
  // Stato iniziale reale da index.html: id e attributo hidden.
  for (const match of index.matchAll(/<([a-z0-9]+)[^>]*\bid="([^"]+)"([^>]*)>/gi)) {
    const element = documentRef.getElementById(match[2]);
    element.tagName = match[1].toUpperCase();
    if (/\bhidden\b/.test(match[3]) || /\bhidden\b/.test(match[0])) element.hidden = true;
  }
  const defaults = {
    "study-mode": "all", "study-subject": "tulps", "study-count": "10",
    "oral-kind": "materia", "oral-subject": "", "oral-prep": "2", "oral-exposure": "4",
    "lesson-subject-filter": "", "materials-search": "",
    "setting-name": "", "setting-goal": "15", "setting-theme": "auto",
    "setting-text-size": "normal", "setting-next-step": "",
    "tts-voice": "", "tts-rate": "0.9"
  };
  Object.entries(defaults).forEach(([id, value]) => {
    documentRef.getElementById(id).value = value;
  });
  documentRef.getElementById("lesson-subject-filter").options = [{}];
  documentRef._navButtons = ["home", "lessons", "prove", "progress", "settings"].map((nav) => {
    const button = new FakeElement("button", "", documentRef);
    button.dataset.nav = nav;
    return button;
  });
  documentRef._goButtons = ["lessons", "progress"].map((go) => {
    const button = new FakeElement("button", "", documentRef);
    button.dataset.go = go;
    return button;
  });
  documentRef._tabButtons = ["cases", "manual", "dispense"].map((tab, index) => {
    const button = new FakeElement("button", `tab-${tab}`, documentRef);
    button.dataset.materialTab = tab;
    button.tabIndex = index === 0 ? 0 : -1;
    button.setAttribute("aria-selected", String(index === 0));
    registry.set(`tab-${tab}`, button);
    return button;
  });
  documentRef._scrollButtons = ["simulation-card", "oral-card", "english-tts-lab", "informatica-lab"]
    .map((target) => {
      const button = new FakeElement("button", "", documentRef);
      button.dataset.scrollTo = target;
      return button;
    });
  documentRef._radios = [5, 10, 15, 20, 30].map((minutes) => {
    const radio = new FakeElement("input", "", documentRef);
    radio.value = String(minutes);
    radio.checked = minutes === 15;
    return radio;
  });
  documentRef._settingsInputs = ["setting-name", "setting-goal", "setting-theme",
    "setting-text-size", "setting-next-step"].map((id) => documentRef.getElementById(id));

  const storage = fakeStorage(options.storage || {});
  const windowListeners = new Map();
  const waitingWorker = options.waitingWorker
    ? { messages: [], postMessage(message) { this.messages.push(message); } }
    : null;
  const navigatorRef = { onLine: true, standalone: false };
  if (options.serviceWorker || waitingWorker) {
    navigatorRef.serviceWorker = {
      controller: { postMessage: () => {} },
      addEventListener: () => {},
      register: async () => ({
        waiting: waitingWorker,
        installing: null,
        addEventListener: () => {},
        update: async () => {}
      })
    };
  }
  const dataByPath = {
    "data/questions.json": readJson("data/questions.json"),
    "data/cases.json": readJson("data/cases.json"),
    "data/lessons.json": lessonsRaw,
    "data/exam-profile.json": readJson("data/exam-profile.json"),
    "data/exam-profiles.json": readJson("data/exam-profiles.json")
  };
  class FakeFormData {
    constructor(form) { this.form = form; }
    get(name) { return this.form && this.form._formData ? this.form._formData[name] : null; }
  }
  const context = {
    console: options.fetchFail
      ? { ...console, error: () => {} }
      : console,
    document: documentRef, navigator: navigatorRef,
    localStorage: storage,
    fetch: async (fetchPath) => {
      if (options.fetchFail) throw new Error("rete assente");
      const payload = dataByPath[fetchPath];
      if (!payload) return { ok: false, status: 404, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(payload)) };
    },
    setTimeout: () => 1, clearTimeout: () => {},
    setInterval: () => 1, clearInterval: () => {},
    confirm: () => true,
    Blob: class Blob { constructor(parts) { this.parts = parts; } },
    URL: { createObjectURL: () => "blob:fake", revokeObjectURL: () => {} },
    FormData: FakeFormData,
    crypto: globalThis.crypto,
    TextEncoder, CSS: { escape: (value) => String(value) },
    location: { reload: () => {} }
  };
  context.window = context;
  context.globalThis = context;
  context.addEventListener = (type, handler) => {
    if (!windowListeners.has(type)) windowListeners.set(type, []);
    windowListeners.get(type).push(handler);
  };
  context.scrollTo = () => {};
  context.matchMedia = () => ({ matches: false });
  context.location = { reload: () => {} };
  vm.runInNewContext(readText("assets/app.js"), context);
  const start = async () => {
    (documentRef.listeners.get("DOMContentLoaded") || []).forEach((handler) => handler());
    for (let i = 0; i < 8; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { document: documentRef, storage, start, windowListeners, waitingWorker, context };
}

test("P0 DOM: avvio reale pagina/script, Home visibile subito con 0/43 e INIZIA", async () => {
  const harness = domHarness({
    storage: { cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 }) }
  });
  assert.equal(harness.document.getElementById("view-home").hidden, true, "prima dell'avvio nascosta da HTML");
  await harness.start();
  assert.equal(harness.document.getElementById("view-home").hidden, false);
  assert.equal(harness.document.getElementById("home-summary").textContent,
    "0/43 lezioni fatte · 43 rimaste");
  assert.match(harness.document.getElementById("hero-resume").textContent,
    /INIZIA LA PRIMA LEZIONE · 15 MINUTI/);
  assert.match(harness.document.getElementById("home-primary-detail").textContent,
    /Ho letto: fai gli esercizi/);
  assert.equal(harness.storage.getItem("cagliari_gpg_p221_state_v5"), null,
    "vecchie chiavi rimosse solo dopo contenuti verificati e Home");
});

test("A3/B8 DOM: INIZIA -> lettura -> esercizi -> feedback con focus Continua", async () => {
  const harness = domHarness();
  await harness.start();
  harness.document.getElementById("hero-resume").click();
  assert.equal(harness.document.getElementById("view-session").hidden, false);
  const quizArea = harness.document.getElementById("quiz-area");
  assert.match(quizArea.innerHTML, /Leggi il riassunto/);
  assert.match(quizArea.innerHTML, /Ho letto: fai gli esercizi/);
  // Pausa sticky è nel markup sessione e torna in Home salvando la ripresa.
  harness.document.getElementById("session-pause").click();
  assert.equal(harness.document.getElementById("view-home").hidden, false);
  assert.match(harness.document.getElementById("hero-resume").textContent,
    /CONTINUA · ATTIVITÀ 1 DI \d+/);
  harness.document.getElementById("hero-resume").click();
  assert.match(quizArea.innerHTML, /Ho letto: fai gli esercizi/);
  quizArea.querySelector("#reading-confirm").click();
  assert.match(quizArea.innerHTML, /Scegli una risposta/);
  const optionMatch = quizArea.innerHTML.match(/name="answer" value="([^"]+)"/);
  assert.ok(optionMatch);
  const form = quizArea.querySelector("#quiz-answer-form");
  form._formData = { answer: optionMatch[1], confidence: "3" };
  form.dispatch("submit");
  assert.match(quizArea.innerHTML, /Giusto|Non è questa/);
  assert.equal(harness.document.activeElement,
    harness.document.getElementById("quiz-next"));
  assert.match(harness.document.getElementById("sr-announcer").textContent,
    /Giusto|Non è questa/);
});

test("A4 DOM: pausa onesta se salvataggio bloccato; «è salvato» solo se salva davvero", async () => {
  // Caso normale: etichetta e toast promettono il salvataggio, e avviene.
  const ok = domHarness();
  await ok.start();
  ok.document.getElementById("hero-resume").click();
  assert.equal(ok.document.getElementById("session-pause").textContent,
    "Pausa ed esci — è salvato");
  ok.document.getElementById("session-pause").click();
  assert.match(ok.document.getElementById("toast").textContent, /è tutto salvato/);
  assert.ok(ok.storage.getItem(Core.STORAGE_KEYS.main), "progressi scritti davvero");
  // Salvataggio bloccato (dati corrotti da proteggere): etichetta e toast
  // non devono dire «è salvato», e il grezzo resta intatto.
  const blocked = domHarness({
    storage: { [Core.STORAGE_KEYS.main]: "{corrotto" }
  });
  await blocked.start();
  blocked.document.getElementById("hero-resume").click();
  assert.equal(blocked.document.getElementById("view-session").hidden, false);
  assert.equal(blocked.document.getElementById("session-pause").textContent,
    "Pausa ed esci — salvataggio bloccato");
  blocked.document.getElementById("session-pause").click();
  assert.equal(blocked.document.getElementById("view-home").hidden, false);
  const toast = blocked.document.getElementById("toast").textContent;
  assert.match(toast, /salvataggio non riuscito o bloccato/);
  assert.doesNotMatch(toast, /è tutto salvato/);
  assert.equal(blocked.storage.getItem(Core.STORAGE_KEYS.main), "{corrotto",
    "nessuna sovrascrittura dei dati da proteggere");
});

test("B1 DOM: corrotti -> banner umano, Home visibile, grezzo e vecchi intatti", async () => {
  const harness = domHarness({
    storage: {
      [Core.STORAGE_KEYS.main]: "{corrotto",
      cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 })
    }
  });
  await harness.start();
  assert.equal(harness.document.getElementById("view-home").hidden, false);
  const banner = harness.document.getElementById("data-problem");
  assert.equal(banner.hidden, false);
  assert.match(banner.innerHTML, /Progressi non leggibili: non ho cancellato niente/);
  assert.match(banner.innerHTML, /Ripristina da una copia/);
  assert.match(banner.innerHTML, /Scarica i dati illeggibili/);
  assert.match(banner.innerHTML, /Ricomincia da zero/);
  assert.equal(harness.storage.getItem(Core.STORAGE_KEYS.main), "{corrotto");
  assert.ok(harness.storage.getItem("cagliari_gpg_p221_state_v5"));
});

test("B5 DOM: contenuti falliti -> errore con Riprova, vecchi dati non distrutti", async () => {
  const harness = domHarness({
    fetchFail: true,
    storage: { cagliari_gpg_p221_state_v5: JSON.stringify({ schemaVersion: 5 }) }
  });
  await harness.start();
  const fatal = harness.document.getElementById("fatal-error");
  assert.equal(fatal.hidden, false);
  assert.match(fatal.innerHTML, /Contenuti non caricati/);
  assert.match(fatal.innerHTML, /Riprova/);
  assert.match(fatal.innerHTML, /non sono stati cancellati/);
  assert.equal(harness.document.getElementById("view-home").hidden, true);
  assert.ok(harness.storage.getItem("cagliari_gpg_p221_state_v5"));
});

test("B3 DOM: aggiornamento non applicato con simulazione in corso fuori vista", async () => {
  const state = Core.createEmptyState(NOW);
  const selected = questions.slice(0, 30);
  state.activeSimulation = {
    id: "sim-1", status: "in-progress", profile: Core.EXAM_PROFILE_PRESETS[1],
    questionIds: selected.map((q) => q.id),
    optionOrders: Object.fromEntries(selected.map((q) => [q.id, q.options.map((o) => o.id)])),
    answers: {}, flags: [], durationsMs: {}, currentIndex: 0,
    startedAt: NOW, deadlineAt: "2099-01-01T00:00:00.000Z", enteredAt: Date.now()
  };
  const harness = domHarness({
    waitingWorker: true,
    storage: { [Core.STORAGE_KEYS.main]: JSON.stringify(Core.migrateState(state, NOW)) }
  });
  await harness.start();
  assert.deepEqual(harness.waitingWorker.messages, []);
  assert.equal(harness.document.getElementById("update-banner").hidden, true);
});

test("B3 DOM: aggiornamento non applicato con orale completa tra sezioni", async () => {
  const state = Core.createEmptyState(NOW);
  state.activeOralSimulation = {
    id: "oral-sim-1", index: 0, results: [],
    timers: { prepMinutes: 2, exposureMinutes: 4 }, startedAt: NOW,
    currentPhase: null,
    sections: [{
      sectionId: "tulps", label: "TULPS",
      prompt: { id: "p1", kind: "materia", title: "TULPS", prompt: "Spiega." }
    }]
  };
  const harness = domHarness({
    waitingWorker: true,
    storage: { [Core.STORAGE_KEYS.main]: JSON.stringify(Core.migrateState(state, NOW)) }
  });
  await harness.start();
  assert.deepEqual(harness.waitingWorker.messages, []);
});

test("B8 DOM: schede materiali frecce/aria/tabindex e scroll-to con focus titolo", async () => {
  const harness = domHarness();
  await harness.start();
  const tabs = harness.document.querySelectorAll("[data-material-tab]");
  tabs[0].dispatch("keydown", { key: "ArrowRight" });
  assert.equal(tabs[1].getAttribute("aria-selected"), "true");
  assert.equal(tabs[1].tabIndex, 0);
  assert.equal(tabs[0].tabIndex, -1);
  assert.equal(harness.document.getElementById("materials-area")
    .getAttribute("aria-labelledby"), "tab-manual");
  assert.equal(harness.document.activeElement, tabs[1]);
  tabs[1].dispatch("keydown", { key: "End" });
  assert.equal(tabs[2].getAttribute("aria-selected"), "true");
  assert.equal(harness.document.getElementById("materials-area")
    .getAttribute("aria-labelledby"), "tab-dispense");

  const scrollButton = harness.document.querySelectorAll("[data-scroll-to]")[0];
  scrollButton.click();
  const target = harness.document.getElementById("simulation-card");
  assert.equal(harness.document.activeElement, target.querySelector("h3, h2"));
});

test("B2 DOM: evento storage schema futuro blocca salvataggi della scheda vecchia", async () => {
  const harness = domHarness();
  await harness.start();
  const future = stateWithProgress();
  future.schemaVersion = 7;
  const futureRaw = JSON.stringify(future);
  (harness.windowListeners.get("storage") || []).forEach((handler) => handler({
    key: Core.STORAGE_KEYS.main, newValue: futureRaw
  }));
  // Simula l'altra scheda che ha già scritto i dati futuri.
  harness.storage.map.set(Core.STORAGE_KEYS.main, futureRaw);
  const banner = harness.document.getElementById("data-problem");
  assert.equal(banner.hidden, false);
  assert.match(banner.innerHTML, /versione più recente/);
  const radio = harness.document.querySelectorAll('input[name="session-minutes"]')[0];
  radio.checked = true;
  radio.dispatch("change");
  assert.equal(harness.storage.getItem(Core.STORAGE_KEYS.main), futureRaw,
    "nessun declassamento/sovrascrittura");
});

for (const { name, fn } of pending) {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}
console.log(`\n${passed} test P2.3.1 Fase 1+Fase 2 superati`);
