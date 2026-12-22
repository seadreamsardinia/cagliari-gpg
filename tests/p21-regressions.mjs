/**
 * CagliariGPG P2.1 — regressioni aggiuntive (QA, da integrare in tests/run-tests.mjs)
 * =================================================================================
 * Origine: audit pre-consegna P2 (NO-GO) + roadmap v1.1, residui Fase 0–5.
 * Questo file NON modifica l'app: esercita il Core esportato da assets/app.js
 * (stesso pattern di tests/run-tests.mjs: createRequire + require(app.js), la UI
 * browser resta fuori perché app.js la attiva solo se `document` esiste) e, dove
 * la logica vive solo nella UI (audio, storage, timer, TTS, tema), verifica
 * invarianti statiche sul sorgente, come già fanno i test 22 e 28 della P2.
 *
 * USO STANDALONE (consigliato finché la P2.1 non è verde: non si ferma al
 * primo fallimento e stampa il riepilogo completo):
 *   APP_ROOT=/percorso/cagliari-gpg-p2-1 node tests/p21-regressions.mjs
 *   node tests/p21-regressions.mjs /percorso/cagliari-gpg-p2-1
 *   (senza argomenti: se il file sta in tests/, la root è la cartella superiore)
 * Exit code 0 solo se tutte le regressioni passano.
 *
 * INTEGRAZIONE in tests/run-tests.mjs (pattern esistente):
 *   import { registerP21Regressions } from "./p21-regressions.mjs";
 *   registerP21Regressions({ test, Core, root, questions, cases, legacyMap });
 *   ATTENZIONE: il `test()` attuale rilancia al primo assert fallito e abortisce
 *   la suite, ed è sincrono mentre F1 (audio mock) è async: integrare solo a
 *   P2.1 verde rendendo il runner async/await, oppure tenere questo file come
 *   secondo comando separato (vedi runStandalone qui sotto, che raccoglie
 *   tutti gli esiti senza fermarsi al primo fallimento).
 *
 * API CORE SUGGERITA per la P2.1 (opzionale ma raccomandata: rende testabili
 * in modo comportamentale ciò che oggi è solo UI; i test la usano se presente
 * e altrimenti ricadono sulle invarianti statiche):
 *   Core.sanitizeState(raw)            -> stato normalizzato profondo (o throw)
 *   Core.detectLegacyStorage(storage)  -> {found:[{key,edition,answers,ok}], ...}
 *   Core.pickLoadableState(entries)    -> primo stato valido v4>v3>v2 o null
 *   Core.createAudioController(deps)   -> {start, stop(discard), state} con
 *        deps iniettabili {getUserMedia, MediaRecorder, createObjectURL,
 *        revokeObjectURL, maxDurationMs, onChange}
 *   Core.timerWarningFor(remainingMs)  -> null | "5min" | "1min" | "scaduto"
 * Le soglie di policy (cue, XP orale/giorno, ancore fonti) sono marcate
 * "POLICY:" e vanno confermate dal coordinatore: cambiarle qui, non nei test
 * sparsi.
 */
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));

/* ------------------------------------------------------------------ utils */
const seededRng = (seed = 42) => () => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const EVIL = '<img src=x onerror="alert(1)"><a href="https://example.invalid">clicca</a>';
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function assertNoPrototypePollution() {
  assert.equal({}.polluted, undefined, "Object.prototype inquinato (__proto__)");
  assert.equal(Object.prototype.polluted, undefined, "Object.prototype inquinato (__proto__)");
}

/** Estrae il corpo di `function nome(...) { ... }` con conteggio graffe. */
function functionRegion(source, name) {
  const start = source.search(new RegExp(`function\\s+${name}\\s*\\(`));
  if (start < 0) return "";
  let i = source.indexOf("{", start);
  let depth = 0;
  for (; i < source.length; i += 1) {
    if (source[i] === "{") depth += 1;
    else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  return source.slice(start);
}

/** Codice sfida artigianale con checksum FNV ricalcolato (come farebbe un terzo). */
function craftChallengeCode(Core, payloadObject) {
  const payload = Core.canonicalStringify(payloadObject);
  const b64 = Buffer.from(payload, "utf8").toString("base64")
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return `GPG2.${b64}.${Core.fnv1a(payload)}`;
}

export function registerP21Regressions(ctx) {
  const { test, Core, root, questions, cases, legacyMap } = ctx;
  const readText = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
  const appJs = readText("assets/app.js");
  const appCss = readText("assets/app.css");
  const indexHtml = readText("index.html");
  const serviceWorker = readText("service-worker.js");
  const validator = readText("tools/validate-content.py");
  const NOW = "2026-12-21T12:00:00.000Z";

  /**
   * Pipeline di import backup come la UI dovrebbe eseguirla in P2.1:
   * validazione profonda -> rifiuto OPPURE sanitizzazione -> migrazione -> merge.
   * Accetta entrambe le strategie dell'audit ("rifiuto o scarto sicuro"),
   * ma lo stato risultante deve sempre essere sicuro e non crashare.
   */
  function importBackupPipeline(current, payload) {
    const validation = Core.validateStateShape(payload);
    if (!validation.ok) return { rejected: true, state: clone(current), errors: validation.errors };
    const sanitized = typeof Core.sanitizeState === "function" ? Core.sanitizeState(clone(payload)) : payload;
    const prepared = sanitized && sanitized.state ? sanitized.state : sanitized;
    const merged = Core.mergeBackupState(clone(current), clone(prepared), NOW);
    return { rejected: false, state: merged };
  }

  /** Lo stato deve sopravvivere a statistiche/badge/missioni senza TypeError. */
  function assertStateUsable(state) {
    assert.doesNotThrow(() => Core.computeStats(state, questions, cases, "2026-12-21"), "computeStats crasha sullo stato importato");
    assert.doesNotThrow(() => Core.evaluateBadges(state, { questions, cases }, NOW), "evaluateBadges crasha sullo stato importato");
    assert.doesNotThrow(() => Core.weeklyMissions(state, "2026-12-21"), "weeklyMissions crasha sullo stato importato");
    assert.doesNotThrow(() => Core.computePersonalRecords(state), "computePersonalRecords crasha sullo stato importato");
    assert.doesNotThrow(() => Core.computeStudyStreak(state, "2026-12-21", 6), "computeStudyStreak crasha sullo stato importato");
    assert.doesNotThrow(() => Core.buildStudyPlan(state, questions, "2026-12-21"), "buildStudyPlan crasha sullo stato importato");
    assert.doesNotThrow(() => JSON.stringify(state), "stato non serializzabile");
  }

  /* ============================================================ A. FUZZ BACKUP
     Audit P0-1: validateStateShape controlla solo i contenitori; uno stato
     artigianale con checksum ricalcolato persiste e crasha a ogni avvio. */
  test("P2.1 A1 fuzz backup: elementi null/stringa, concetti non-oggetto, XP testuali non crashano né persistono", () => {
    const payload = Core.createEmptyState(NOW);
    payload.attempts = [null, "x", 42, { attemptId: "ok-1", conceptId: questions[0].conceptId, correct: true, confidence: 3, answeredAt: NOW }];
    payload.simulations = [null, { id: "sim-x" }, { id: "sim-y", submittedAt: "non-una-data", questionIds: "no", result: null }];
    payload.missions = [null, { id: "m1", dateKey: EVIL, status: "completed", minutes: EVIL, correct: EVIL, answered: EVIL }];
    payload.diagnostics = [{ id: "d1", completedAt: NOW, summary: null }, null];
    payload.oralSessions = [null, { id: "o1", prompt: null, result: null, completedAt: NOW }];
    payload.branchingCaseRuns = [{ id: "b1", title: EVIL, result: null, criticalErrors: "no" }];
    payload.concepts = { [questions[0].conceptId]: null, "concetto-finto": "stringa", "altro": 7 };
    payload.bookmarks = [null, 42, questions[0].conceptId];
    payload.gamification = { xp: EVIL, xpEvents: [null, { id: "e1", amount: EVIL, dateKey: "2026-12-21", at: NOW }], badges: [], challenges: [null], importedChallenges: [{ id: "c1", title: EVIL, target: EVIL }] };
    let state;
    try {
      state = importBackupPipeline(Core.createEmptyState(NOW), payload).state;
    } catch (error) {
      assert.fail(`pipeline import backup crasha su stato artigianale (crash persistente P0-1): ${error.message}`);
    }
    assertStateUsable(state);
    assert.ok(Number.isFinite(state.gamification.xp), `XP non numerico dopo import: ${state.gamification.xp}`);
    state.attempts.forEach((a) => assert.ok(isPlainObject(a) && typeof a.attemptId === "string", "tentativo malformato persistito"));
    Object.values(state.concepts).forEach((c) => assert.ok(isPlainObject(c), "concetto non-oggetto persistito"));
    assertNoPrototypePollution();
  });

  test("P2.1 A2 fuzz backup: HTML nei campi numerici/testuali viene normalizzato o scartato", () => {
    const payload = Core.createEmptyState(NOW);
    payload.profile.displayName = EVIL.repeat(50);
    payload.settings.customNextStep = EVIL.repeat(50);
    payload.simulations = [{ id: "sim-evil", submittedAt: NOW, questionIds: [], profile: { label: EVIL, status: "ufficiale" }, result: { score: EVIL, maxScore: EVIL, percent: EVIL } }];
    payload.oralSessions = [{ id: "oral-evil", kind: "materia", prompt: { title: EVIL }, result: { percent: EVIL, average: EVIL }, completedAt: NOW, selfNotes: EVIL.repeat(200) }];
    payload.errorNotes = [{ id: "n1", subject: "tulps", topic: EVIL, stem: EVIL, note: "x".repeat(100000), questionId: "q.x", createdAt: NOW }];
    const { state } = importBackupPipeline(Core.createEmptyState(NOW), payload);
    assertStateUsable(state);
    assert.ok(String(state.profile.displayName).length <= 120, "displayName importato senza limite di lunghezza");
    assert.ok(String(state.settings.customNextStep || "").length <= 300, "customNextStep importato senza limite");
    state.simulations.forEach((s) => {
      if (s.result) assert.ok(typeof s.result.score === "number" || s.result.score == null, `score HTML persistito: ${s.result.score}`);
    });
    state.oralSessions.forEach((o) => {
      if (o.result) assert.ok(typeof o.result.percent === "number" || o.result.percent == null, "percent orale HTML persistito");
      assert.ok(String(o.selfNotes || "").length <= 2000, "selfNotes senza limite");
    });
    state.errorNotes.forEach((n) => assert.ok(String(n.note || "").length <= 2000, "nota errore da 100k caratteri persistita (quota)"));
  });

  test("P2.1 A3 fuzz backup: chiavi __proto__/constructor non inquinano né rompono il round-trip", () => {
    const payload = JSON.parse(`{
      "schemaVersion": ${Core.SCHEMA_VERSION}, "appVersion": "x",
      "profile": {}, "settings": {},
      "concepts": {"__proto__": {"polluted": true, "conceptId": "__proto__"}, "constructor": {"conceptId": "constructor"}},
      "attempts": [], "simulations": [], "bookmarks": ["__proto__"], "migrations": [],
      "gamification": {"xp": 10, "xpEvents": [], "badges": {"__proto__": {"polluted": true}},
        "weeklyMissionClaims": {"__proto__": {"polluted": true}},
        "streakRecovery": {"recoveredDates": ["__proto__", "2026-12-20"], "usedWeeks": {"__proto__": {}}},
        "challenges": [], "importedChallenges": [], "mapUnlocks": ["__proto__"]}
    }`);
    const { state } = importBackupPipeline(Core.createEmptyState(NOW), payload);
    assertStateUsable(state);
    assertNoPrototypePollution();
    const reparsed = JSON.parse(JSON.stringify(state));
    assertNoPrototypePollution();
    assert.ok(!Object.prototype.hasOwnProperty.call(reparsed.concepts, "__proto__") || isPlainObject(reparsed.concepts["__proto__"]),
      "concetto __proto__ deve essere scartato o trattato come dato innocuo");
  });

  test("P2.1 A4 fuzz backup: elementi senza ID non si deduplicano a vicenda (merge undefined)", () => {
    const payload = Core.createEmptyState(NOW);
    payload.attempts = [
      { conceptId: questions[0].conceptId, correct: true, answeredAt: NOW },
      { conceptId: questions[1].conceptId, correct: false, answeredAt: NOW }
    ];
    payload.oralSessions = [
      { kind: "materia", prompt: { title: "A" }, result: { percent: 0.5 }, completedAt: NOW },
      { kind: "materia", prompt: { title: "B" }, result: { percent: 0.6 }, completedAt: NOW }
    ];
    const { state, rejected } = importBackupPipeline(Core.createEmptyState(NOW), payload);
    if (!rejected) {
      assert.equal(state.attempts.length, 2, "due tentativi senza ID collassati in uno dal merge");
      assert.equal(state.oralSessions.length, 2, "due sessioni orali senza ID collassate in una dal merge");
      const ids = state.attempts.map((a) => a.attemptId);
      assert.equal(new Set(ids).size, 2, "agli elementi senza ID vanno assegnati ID distinti o vanno scartati entrambi");
    }
  });

  test("P2.1 A5 merge backup: un concetto incoming peggiore non declassa quello consolidato; attive malformate scartate", () => {
    const current = Core.createEmptyState(NOW);
    const conceptId = questions[0].conceptId;
    current.concepts[conceptId] = {
      ...Core.blankConcept(conceptId), state: "consolidato", mastery: 0.9, attempts: 6, correct: 6, wrong: 0,
      confidenceSum: 24, lastOutcome: "correct", srs: { intervalDays: 14, dueDate: "2027-01-04", lapses: 0, streak: 3 }
    };
    const payload = Core.createEmptyState(NOW);
    // Più tentativi dichiarati ma esiti pessimi: oggi vince per "score" grezzo.
    payload.concepts[conceptId] = {
      ...Core.blankConcept(conceptId), state: "fragile", mastery: 0.05, attempts: 50, correct: 1, wrong: 49,
      confidenceSum: 50, lastOutcome: "wrong", needsReview: true, srs: { intervalDays: 1, dueDate: "2026-12-22", lapses: 9, streak: 0 }
    };
    payload.activeSimulation = { status: "in-progress", questionIds: "non-array", answers: null, deadlineAt: EVIL };
    payload.activeMission = "stringa";
    payload.activeOral = { prompt: null, phase: EVIL };
    const { state } = importBackupPipeline(current, payload);
    assertStateUsable(state);
    const merged = state.concepts[conceptId];
    assert.ok(merged.mastery >= 0.5 || merged.state === "consolidato" || merged.state === "padroneggiato",
      `merge ha declassato un concetto consolidato (mastery ${merged.mastery}, stato ${merged.state})`);
    ["activeSimulation", "activeMission", "activeOral"].forEach((key) => {
      assert.ok(state[key] === null || isPlainObject(state[key]), `${key} malformata importata tale e quale`);
    });
    if (isPlainObject(state.activeSimulation)) {
      assert.ok(Array.isArray(state.activeSimulation.questionIds), "activeSimulation senza questionIds array");
    }
  });

  test("P2.1 A6 fuzz backup: date impossibili/future e numeri estremi normalizzati", () => {
    const payload = Core.createEmptyState(NOW);
    payload.profile.targetDate = "2026-02-30";
    payload.profile.dailyGoalMinutes = 99999;
    payload.profile.weeklyGoalDays = -5;
    payload.attempts = [{ attemptId: "a-futuro", conceptId: questions[0].conceptId, correct: true, confidence: 99, durationMs: -1000, answeredAt: "2999-01-01T00:00:00.000Z" }];
    payload.concepts[questions[0].conceptId] = {
      ...Core.blankConcept(questions[0].conceptId), attempts: 1e9, correct: 1e9, mastery: 42,
      srs: { intervalDays: 1e9, dueDate: "2026-13-40", lapses: -3, streak: 1e9 }
    };
    const { state } = importBackupPipeline(Core.createEmptyState(NOW), payload);
    assertStateUsable(state);
    assert.ok([5, 10, 15, 20].includes(state.profile.dailyGoalMinutes), "dailyGoalMinutes fuori preset");
    assert.ok(state.profile.weeklyGoalDays >= 1 && state.profile.weeklyGoalDays <= 7, "weeklyGoalDays fuori intervallo");
    assert.ok(state.profile.targetDate === null || Core.isValidDateKey(state.profile.targetDate), "targetDate impossibile conservata");
    const concept = state.concepts[questions[0].conceptId];
    if (concept) {
      assert.ok(concept.mastery >= 0 && concept.mastery <= 1, `mastery fuori [0,1]: ${concept.mastery}`);
      assert.ok(!concept.srs || concept.srs.dueDate === null || Core.isValidDateKey(concept.srs.dueDate), "dueDate SRS impossibile conservata");
    }
  });

  /* ============================================================ B. FUZZ LEGACY */
  test("P2.1 B1 fuzz legacy: campi extra enormi/annidati e __proto__ non rompono analisi né gonfiano rawPayload", () => {
    let deep = { foglia: true };
    for (let i = 0; i < 500; i += 1) deep = { livello: deep };
    const payload = JSON.parse('{"answers":{"1":0,"__proto__":1},"extra":"' + "x".repeat(200000) + '"}');
    payload.annidato = deep;
    let analysis;
    assert.doesNotThrow(() => {
      analysis = Core.analyzeLegacyImport(
        [{ fileName: "base.json", edition: "base", payload }], legacyMap, questions, Core.createEmptyState(NOW));
    }, "analyzeLegacyImport lancia su payload legacy con extra annidati (RangeError fingerprint?)");
    assertNoPrototypePollution();
    if (analysis.ok) {
      const result = Core.applyLegacyImport(Core.createEmptyState(NOW), analysis, "merge", NOW);
      const stored = JSON.stringify(result.state.migrations);
      assert.ok(stored.length < 20000, `rawPayload legacy conserva campi extra arbitrari (${stored.length} byte in stato)`);
      assertNoPrototypePollution();
    }
  });

  test("P2.1 B2 legacy: file duplicato + file nuovo insieme -> il nuovo si applica, il duplicato si salta", () => {
    const base = { answers: { 1: 0, 2: 2, 3: 0 } };
    const advanced = { answers: { 1: 0, 2: 3, 3: 2 } };
    const first = Core.applyLegacyImport(
      Core.createEmptyState(NOW),
      Core.analyzeLegacyImport([{ fileName: "base.json", edition: "base", payload: base }], legacyMap, questions, Core.createEmptyState(NOW)),
      "merge", NOW).state;
    const analysis = Core.analyzeLegacyImport([
      { fileName: "base.json", edition: "base", payload: base },
      { fileName: "avanzato.json", edition: "advanced", payload: advanced }
    ], legacyMap, questions, first);
    assert.equal(analysis.totals.duplicateFiles, 1);
    const result = Core.applyLegacyImport(first, analysis, "merge", NOW);
    assert.equal(result.applied, true, "un duplicato blocca anche l'altro file nuovo");
    assert.equal(result.state.migrations.length, first.migrations.length + 1, "deve registrarsi solo la migrazione nuova");
    assert.ok(Object.keys(result.state.concepts).length > Object.keys(first.concepts).length, "concetti del file nuovo non importati");
  });

  test("P2.1 B3 fuzz legacy: valori bool/float/stringa e ID ambigui scartati e conteggiati", () => {
    const payload = { answers: { 1: 0, 2: true, 3: 1.5, 4: "2", 5: null, 6: -1, 7: 4, "01": 1, "+8": 1, " 9": 1, "1e2": 1, 0: 0, 251: 0 } };
    const validation = Core.validateLegacyPayload(payload);
    assert.equal(validation.ok, true);
    assert.deepEqual(validation.validEntries.map((e) => e.legacyId), [1], "solo la voce pulita deve risultare valida");
    assert.ok(validation.invalidEntries.length >= 10, "le voci invalide vanno elencate in anteprima");
    assert.equal(Core.validateLegacyPayload(null).ok, false);
    assert.equal(Core.validateLegacyPayload([]).ok, false);
    assert.equal(Core.validateLegacyPayload({ answers: [] }).ok, false);
    assert.equal(Core.validateLegacyPayload({}).ok, false);
  });

  test("P2.1 B4 legacy: fingerprint distingue edizione e contenuto (guardia)", () => {
    const payload = { answers: { 1: 0 } };
    assert.notEqual(Core.legacyFingerprint("base", payload), Core.legacyFingerprint("advanced", payload));
    assert.notEqual(Core.legacyFingerprint("base", payload), Core.legacyFingerprint("base", { answers: { 1: 1 } }));
    assert.equal(Core.legacyFingerprint("base", payload), Core.legacyFingerprint("base", clone(payload)));
  });

  /* ============================================================ C. FUZZ PROFILI */
  test("P2.1 C1 fuzz profilo esame: HTML, numeri estremi, distribuzione ostile normalizzati", () => {
    const hostile = {
      format: "cagliari-gpg-exam-profile", version: 1,
      profile: {
        profileId: EVIL, label: EVIL.repeat(30), status: "ufficiale",
        source: EVIL.repeat(30), sourceDate: "2026-02-30", instructions: EVIL.repeat(30),
        questionCount: 1e9, durationMinutes: -10, passingScore: Infinity,
        pointsCorrect: Infinity, pointsWrong: 999, pointsBlank: NaN,
        distribution: JSON.parse('{"tulps":2.7,"penale":-3,"tuel":"5","__proto__":{"polluted":true}}')
      }
    };
    let profile = null;
    try { profile = Core.parseExamProfileImport(hostile); } catch (_) { profile = null; }
    assertNoPrototypePollution();
    if (profile) {
      assert.ok(profile.label.length <= 90, "label profilo senza limite");
      assert.ok(profile.source.length <= 400, "source profilo senza limite");
      assert.ok(profile.instructions.length <= 1200, "instructions profilo senza limite");
      assert.ok(Number.isFinite(profile.passingScore) && Number.isFinite(profile.pointsCorrect), "punti/soglia non finiti nel profilo importato");
      Object.values(profile.distribution).forEach((n) => assert.ok(Number.isInteger(n) && n >= 0, "distribuzione con valori non interi/negativi"));
      const validation = Core.validateExamProfile(profile, questions);
      assert.equal(validation.ok, false, "profilo ostile/ufficiale senza data valida non deve risultare utilizzabile");
    }
  });

  test("P2.1 C2 profilo esame: round-trip export/import e penalità incoerenti rifiutate (guardia)", () => {
    const original = Core.normalizeExamProfile({
      profileId: "mio-profilo", label: "Mio", questionCount: 20, durationMinutes: 25, passingScore: 14,
      pointsCorrect: 1, pointsWrong: -0.25, pointsBlank: 0,
      distribution: { tulps: 5, penale: 5, tuel: 4, amministrativo: 3, privacy: 3, inglese: 0, informatica: 0 }
    });
    const imported = Core.parseExamProfileImport(JSON.parse(JSON.stringify(Core.makeExamProfileExport(original, NOW))));
    assert.equal(imported.pointsWrong, -0.25);
    assert.deepEqual(imported.distribution, original.distribution);
    assert.throws(() => Core.parseExamProfileImport({ format: "altro", profile: {} }));
    assert.throws(() => Core.parseExamProfileImport(null));
    const incoherent = Core.validateExamProfile({ ...original, pointsWrong: 2 }, questions);
    assert.equal(incoherent.ok, false, "errata che vale più della corretta deve essere rifiutata");
  });

  test("P2.1 C3 profilo 'ufficiale' importato: UI avvisa che l'etichetta è dichiarata, non verificata", () => {
    assert.match(appJs + indexHtml, /ufficiale[^<]{0,160}(dichiarat|non verificat|da verificare|verifica la fonte)|(dichiarat|non verificat)[^<]{0,160}ufficiale/i,
      "manca l'avviso che un profilo importato può dichiararsi ufficiale con fonte inventata");
  });

  /* ============================================================ D. FUZZ CHALLENGE */
  test("P2.1 D1 fuzz challenge: codice artigianale con checksum valido viene normalizzato o rifiutato", () => {
    const code = craftChallengeCode(Core, {
      id: EVIL, format: "cagliari-gpg-challenge", version: 999,
      title: "x".repeat(1000000), type: "evil", subject: "__proto__",
      target: EVIL, targetLabel: EVIL.repeat(100), creator: EVIL.repeat(100),
      createdAt: "non-una-data", expiresAt: { evil: true }, extra: EVIL
    });
    let challenge = null;
    try { challenge = Core.decodeChallenge(code); } catch (_) { challenge = null; }
    assertNoPrototypePollution();
    if (challenge) {
      assert.ok(String(challenge.title).length <= 120, `titolo sfida da 1M caratteri accettato (${String(challenge.title).length})`);
      assert.ok(Number.isFinite(challenge.target), `target sfida non numerico accettato: ${challenge.target}`);
      assert.ok(challenge.subject === null || Core.SUBJECTS.includes(challenge.subject), `subject sfida ostile accettato: ${challenge.subject}`);
      assert.ok(["simulation", "quiz", "oral", "branching"].includes(challenge.type), `type sfida sconosciuto accettato: ${challenge.type}`);
      assert.ok(challenge.expiresAt === null || typeof challenge.expiresAt === "string", "expiresAt oggetto accettato");
      assert.ok(String(challenge.creator || "").length <= 120, "creator sfida senza limite");
      const imported = Core.importChallenge(Core.createEmptyState(NOW), code, NOW);
      assert.doesNotThrow(() => Core.evaluateChallenge(imported.state, imported.challenge, questions));
      const evaluation = Core.evaluateChallenge(imported.state, imported.challenge, questions);
      assert.ok(Number.isFinite(evaluation.progress) && Number.isFinite(evaluation.target), "valutazione sfida con valori non numerici");
    }
  });

  test("P2.1 D2 challenge: checksum manomesso, formato errato e payload non-JSON rifiutati (guardia)", () => {
    const { code } = Core.createChallenge({ title: "Sfida", type: "quiz", target: 2, subject: "tulps" }, NOW);
    assert.throws(() => Core.decodeChallenge(code.slice(0, -1) + (code.endsWith("0") ? "1" : "0")));
    assert.throws(() => Core.decodeChallenge("GPG2.nonvalido.00000000"));
    assert.throws(() => Core.decodeChallenge(""));
    assert.throws(() => Core.decodeChallenge(null));
    const notJson = "questo non è json";
    const b64 = Buffer.from(notJson, "utf8").toString("base64").replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    assert.throws(() => Core.decodeChallenge(`GPG2.${b64}.${Core.fnv1a(notJson)}`), "payload non-JSON con checksum valido deve essere rifiutato");
    const wrongFormat = craftChallengeCode(Core, { format: "altro", title: "x" });
    assert.throws(() => Core.decodeChallenge(wrongFormat));
  });

  test("P2.1 D3 challenge: scadenza e progresso numerici coerenti", () => {
    const { code } = Core.createChallenge(
      { title: "Scaduta", type: "quiz", target: 5, subject: null, expiresAt: "2020-01-01T00:00:00.000Z" }, NOW);
    const imported = Core.importChallenge(Core.createEmptyState(NOW), code, NOW);
    const evaluation = Core.evaluateChallenge(imported.state, imported.challenge, questions);
    assert.equal(evaluation.expired, true);
    assert.equal(evaluation.complete, false);
    assert.ok(Number.isFinite(evaluation.progress));
  });

  /* ============================================================ E. ESCAPING */
  test("P2.1 E1 escaping: nessun campo testuale importabile interpolato in HTML senza escapeHtml", () => {
    // I campi numerici sono coperti dalla sanitizzazione (A2/D1); qui si
    // presidiano i campi stringa da backup/challenge/profili/note nella sola
    // sezione UI, in righe che costruiscono HTML (innerHTML o tag letterali).
    // Toast/textContent/clipboard/ricerca sono contesti testo, non HTML.
    const uiSource = appJs.slice(appJs.indexOf("Browser UI"));
    const riskyPath = /\b(challenge|profile|prompt|note|errorNote|session|sim|item|section|lesson|caseItem|state\.profile|imported|file)\.(title|label|creator|targetLabel|source|instructions|displayName|fileName|stem|topic|note|customNextStep|selfNotes)\b/;
    const scan = (source) => {
      const offenders = [];
      source.split("\n").forEach((line, index) => {
        if (!line.includes("${")) return;
        if (!/innerHTML|<[a-z][^>]*>|class=/.test(line)) return;
        if (/textContent|showToast|clipboard|toLowerCase|\.includes\(/.test(line)) return;
        (line.match(/\$\{[^}]*\}/g) || []).forEach((expr) => {
          if (expr.includes("escapeHtml(")) return;
          if (riskyPath.test(expr)) offenders.push(`riga UI ${index + 1}: ${expr.slice(0, 90)}`);
        });
      });
      return offenders;
    };
    // Auto-verifica: il rilevatore deve accorgersi di un offender sintetico
    // e ignorare la versione escapata (evita scanner ciechi che passano sempre).
    assert.equal(scan('area.innerHTML = `<h3>${challenge.title}</h3>`;').length, 1, "scanner E1 cieco sul caso sintetico");
    assert.equal(scan('area.innerHTML = `<h3>${escapeHtml(challenge.title)}</h3>`;').length, 0, "scanner E1 segnala codice escapato");
    const offenders = scan(uiSource);
    assert.equal(offenders.length, 0, `interpolazioni testuali importabili non escapate:\n${offenders.join("\n")}`);
  });

  test("P2.1 E2 fonti renderizzate: fallback label||title e solo URL https cliccabili", () => {
    const region = functionRegion(appJs, "sourceList");
    assert.ok(region, "sourceList non trovata");
    assert.match(region, /label\s*\|\||title\s*\|\|/, "sourceList deve usare label con fallback a title (44+ domande amministrativo invisibili in P2)");
    assert.match(region, /safeUrl|https:/, "sourceList deve rifiutare href non-https (javascript:, data:) provenienti dai dati");
  });

  test("P2.1 E3 sicurezza statica: niente eval/Function/document.write/handler inline/risorse esterne (guardia)", () => {
    assert.doesNotMatch(appJs, /\beval\s*\(|new Function|document\.write/);
    assert.doesNotMatch(indexHtml, /\son(click|load|error|submit)=/i);
    assert.doesNotMatch(appJs, /fetch\(["']https?:|analytics|gtag|sendBeacon|new WebSocket/);
    assert.doesNotMatch(indexHtml, /(src|href)="https?:\/\//);
  });

  /* ============================================================ F. AUDIO
     Audit P0-2: scarto che ricompare (dataavailable finale dopo stop),
     microfono non fermato, doppio avvio durante getUserMedia, nessun limite. */
  test("P2.1 F1 audio: scarto reale con mock MediaRecorder (o invarianti statiche equivalenti)", async () => {
    if (typeof Core.createAudioController === "function") {
      // --- percorso comportamentale con mock (interfaccia suggerita in testa) ---
      const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
      const stream = { getTracks: () => tracks };
      let recorder = null;
      class FakeMediaRecorder {
        constructor() { this.state = "inactive"; this.mimeType = "audio/webm"; this.listeners = {}; recorder = this; }
        addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
        emit(name, event = {}) { (this.listeners[name] || []).forEach((fn) => fn(event)); }
        start() { this.state = "recording"; }
        stop() {
          this.state = "inactive";
          // Ordine reale dei browser: chunk finale DOPO la richiesta di stop.
          this.emit("dataavailable", { data: { size: 10 } });
          this.emit("stop");
        }
      }
      let urlCounter = 0;
      const controller = Core.createAudioController({
        getUserMedia: async () => stream,
        MediaRecorder: FakeMediaRecorder,
        createObjectURL: () => `blob:mock-${++urlCounter}`,
        revokeObjectURL: () => {},
        maxDurationMs: 60000
      });
      await controller.start();
      recorder.emit("dataavailable", { data: { size: 5 } });
      controller.stop(true); // scarta
      assert.equal(controller.state.url, null, "audio scartato ricompare dopo dataavailable finale");
      assert.ok(tracks.every((t) => t.stopped), "tracce microfono non fermate dopo scarto");
      // Registrazione normale: l'URL deve esistere.
      await controller.start();
      controller.stop(false);
      assert.ok(controller.state.url, "registrazione normale senza URL");
      controller.stop(true);
      assert.equal(controller.state.url, null, "cancellazione registrazione non rimuove l'URL");
      return;
    }
    // --- percorso statico: la logica audio è ancora solo nella UI ---
    const startRegion = functionRegion(appJs, "startAudioRecording");
    const stopRegion = functionRegion(appJs, "stopAudioRecording");
    assert.match(startRegion + stopRegion, /discard/i, "manca un flag discard per ignorare il chunk finale");
    assert.match(startRegion, /discard|scart/i, "l'handler dataavailable/stop deve ignorare i chunk dopo uno scarto");
    assert.doesNotMatch(stopRegion, /if \(discard\) audioState\.chunks = \[\];\s*\n?\s*try \{ audioState\.recorder\.stop/,
      "pattern P2 difettoso: svuotare i chunk prima di stop() non impedisce il chunk finale");
  });

  test("P2.1 F2 audio: anti-doppio-avvio, limite durata, stop a ogni uscita (vista/fase/reset/invio)", () => {
    const startRegion = functionRegion(appJs, "startAudioRecording");
    assert.match(startRegion, /starting|pending|inFlight|avvioInCorso|richiestaInCorso/i,
      "nessun guard anti-doppio-avvio impostato prima di await getUserMedia");
    assert.match(appJs, /maxDuration|MAX_AUDIO|AUDIO_MAX|durataMassima|setTimeout\([^)]*stopAudio/i,
      "nessun limite di durata/dimensione della registrazione");
    const showView = functionRegion(appJs, "showView");
    assert.match(showView, /stopAudio|clearAudio/, "cambio vista non ferma il microfono");
    const reset = functionRegion(appJs, "resetProgress");
    assert.match(reset, /stopAudio|clearAudio|clearTransientSessions/, "reset non cancella/ferma l'audio in memoria");
    const attempted = functionRegion(appJs, "markOralAttempted");
    assert.match(attempted, /stopAudio/, "fine esposizione non ferma il microfono");
    assert.match(appJs, /NotAllowedError/, "permesso microfono negato deve avere messaggio dedicato (guardia)");
  });

  /* ============================================================ G. CUE / BIVI
     Audit C-P1-1/C-P1-2: bivi nativi 36/36 prima+più lunga; fallback 0/90
     più lunga; domande: inclusa pari merito 32%, privacy più corta 56,7%. */
  function branchingCueMetrics() {
    const stats = {
      native: { nodes: 0, bestFirst: 0, bestLongest: 0 },
      fallback: { nodes: 0, bestFirst: 0, bestLongest: 0 }
    };
    cases.forEach((caseItem) => {
      const normalized = Core.normalizeBranchingCase(caseItem);
      if (!normalized || !normalized.valid) return;
      const bucket = normalized.synthesized ? stats.fallback : stats.native;
      normalized.nodes.forEach((node) => {
        const totals = node.choices.map((c) => Object.values(c.scores).reduce((a, b) => a + b, 0));
        const best = Math.max(...totals);
        const bestIndex = totals.indexOf(best);
        const lengths = node.choices.map((c) => c.label.length);
        bucket.nodes += 1;
        if (bestIndex === 0) bucket.bestFirst += 1;
        if (lengths[bestIndex] === Math.max(...lengths)) bucket.bestLongest += 1;
      });
    });
    return stats;
  }

  test("P2.1 G1 bivi nativi: scelta migliore non prevedibile per posizione/lunghezza", () => {
    const { native } = branchingCueMetrics();
    assert.ok(native.nodes >= 36, `nodi bivi nativi attesi >=36, trovati ${native.nodes}`);
    // POLICY: soglie 60% (caso: ~25-33% a seconda delle scelte per nodo).
    assert.ok(native.bestFirst / native.nodes <= 0.6,
      `migliore sempre prima: ${native.bestFirst}/${native.nodes} (P2: 36/36)`);
    assert.ok(native.bestLongest / native.nodes <= 0.6,
      `migliore sempre più lunga: ${native.bestLongest}/${native.nodes} (P2: 36/36)`);
  });

  test("P2.1 G2 bivi fallback: niente cue inverso (migliore mai la più lunga)", () => {
    // P2.1: tutti i 48 casi reali hanno bivi nativi; il fallback si prova su copie senza branching.
    const fallback = { nodes: 0, bestFirst: 0, bestLongest: 0 };
    cases.forEach((caseItem) => {
      const stripped = { ...caseItem }; delete stripped.branching;
      const normalized = Core.normalizeBranchingCase(stripped);
      if (!normalized || !normalized.valid) return;
      normalized.nodes.forEach((node) => {
        const totals = node.choices.map((c) => Object.values(c.scores).reduce((a, b) => a + b, 0));
        const bestIndex = totals.indexOf(Math.max(...totals));
        const lengths = node.choices.map((c) => c.label.length);
        fallback.nodes += 1;
        if (bestIndex === 0) fallback.bestFirst += 1;
        if (lengths[bestIndex] === Math.max(...lengths)) fallback.bestLongest += 1;
      });
    });
    assert.ok(fallback.nodes >= 30, `nodi fallback attesi >=30, trovati ${fallback.nodes}`);
    const longestRate = fallback.bestLongest / fallback.nodes;
    // POLICY: banda 5%–60%; in P2 è 0/90, strategia inversa apprendibile.
    assert.ok(longestRate >= 0.05 && longestRate <= 0.6,
      `fallback: migliore più lunga ${fallback.bestLongest}/${fallback.nodes} fuori banda anti-cue`);
    assert.ok(fallback.bestFirst / fallback.nodes <= 0.6,
      `fallback: migliore prima ${fallback.bestFirst}/${fallback.nodes} troppo prevedibile`);
  });

  test("P2.1 G3 bivi: ordine scelte mescolato a ogni tentativo (core rng o UI)", () => {
    const nativeCase = cases.find((c) => c.branching && c.branching.nodes);
    assert.ok(nativeCase, "nessun caso a bivi nativo");
    const orders = new Set();
    for (let seed = 1; seed <= 24; seed += 1) {
      try {
        const run = Core.startBranchingRun(nativeCase, NOW, seededRng(seed));
        const normalized = Core.normalizeBranchingCase(nativeCase, seededRng(seed));
        const node = (normalized.nodes || []).find((n) => n.id === run.currentNodeId) || normalized.nodes[0];
        orders.add(node.choices.map((c) => c.id).join(","));
      } catch (_) { /* firma senza rng: si valuta la UI qui sotto */ }
    }
    const uiShuffles = /shuffle\([^)]*choices|choices[^;]*shuffle/.test(functionRegion(appJs, "renderBranching") + functionRegion(appJs, "normalizeBranchingCase"));
    assert.ok(orders.size > 1 || uiShuffles,
      "le scelte dei bivi non vengono mescolate a ogni tentativo (ordine deterministico apprendibile)");
  });

  test("P2.1 G4 bivi: grafi con cicli/ID duplicati/self-loop rifiutati dal core", () => {
    const base = {
      id: "case-grafo", title: "Grafo", scenario: "S", solution: "Sol", subject: "operativo",
      keyPoints: ["A", "B"], criticalErrors: ["X"], sources: []
    };
    const cyclic = { ...base, branching: { startNodeId: "n1", nodes: [
      { id: "n1", prompt: "?", choices: [{ id: "a", label: "vai", nextNodeId: "n2", scores: {} }] },
      { id: "n2", prompt: "?", choices: [{ id: "b", label: "torna", nextNodeId: "n1", scores: {} }] }
    ] } };
    const cyclicNorm = Core.normalizeBranchingCase(cyclic);
    assert.ok(!cyclicNorm || cyclicNorm.valid === false, "grafo ciclico accettato come valido (loop infinito possibile)");
    const duplicateNodes = { ...base, branching: { startNodeId: "n1", nodes: [
      { id: "n1", prompt: "?", choices: [{ id: "a", label: "fine", nextNodeId: null, scores: {} }] },
      { id: "n1", prompt: "?", choices: [{ id: "b", label: "fine", nextNodeId: null, scores: {} }] }
    ] } };
    const dupNorm = Core.normalizeBranchingCase(duplicateNodes);
    assert.ok(!dupNorm || dupNorm.valid === false, "nodi con ID duplicato accettati");
    const duplicateChoices = { ...base, branching: { startNodeId: "n1", nodes: [
      { id: "n1", prompt: "?", choices: [
        { id: "a", label: "uno", nextNodeId: null, scores: {} },
        { id: "a", label: "due", nextNodeId: null, scores: {} }
      ] }
    ] } };
    const dupChoiceNorm = Core.normalizeBranchingCase(duplicateChoices);
    assert.ok(!dupChoiceNorm || dupChoiceNorm.valid === false, "scelte con ID duplicato accettate");
  });

  test("P2.1 G5 cue lunghezza domande: ranghi e pari merito per materia entro soglia", () => {
    const metricsFor = (list) => {
      let inclLong = 0; let strictShort = 0;
      list.forEach((q) => {
        const lengths = q.options.map((o) => o.text.length);
        const correctLength = q.options.find((o) => o.id === q.correctOptionId).text.length;
        if (correctLength === Math.max(...lengths)) inclLong += 1;
        if (correctLength === Math.min(...lengths) && lengths.filter((l) => l === correctLength).length === 1) strictShort += 1;
      });
      return { n: list.length, inclLong, strictShort };
    };
    // POLICY: roadmap <=35% opzione più lunga; P2.1 estende a pari merito e
    // al cue inverso "più corta", per materia (audit C-P1-2).
    const all = metricsFor(questions);
    const violations = [];
    if (all.inclLong / all.n > 0.35) violations.push(`totale più lunga incl. pari merito ${all.inclLong}/${all.n} > 35%`);
    if (all.strictShort / all.n > 0.35) violations.push(`totale strettamente più corta ${all.strictShort}/${all.n} > 35%`);
    [...new Set(questions.map((q) => q.subject))].forEach((subject) => {
      const m = metricsFor(questions.filter((q) => q.subject === subject));
      if (m.inclLong / m.n > 0.35) violations.push(`${subject}: più lunga incl. pari merito ${m.inclLong}/${m.n} > 35%`);
      if (m.strictShort / m.n > 0.35) violations.push(`${subject}: strettamente più corta ${m.strictShort}/${m.n} > 35% (cue inverso)`);
    });
    assert.equal(violations.length, 0, `cue lunghezza fuori soglia:\n${violations.join("\n")}`);
    // Distribuzione del rango di lunghezza della corretta (0=più corta).
    const ranks = [0, 0, 0, 0];
    questions.forEach((q) => {
      const correctLength = q.options.find((o) => o.id === q.correctOptionId).text.length;
      ranks[q.options.filter((o) => o.text.length < correctLength).length] += 1;
    });
    ranks.forEach((count, rank) => {
      const rate = count / questions.length;
      assert.ok(rate >= 0.12 && rate <= 0.35, `rango lunghezza ${rank}: ${(rate * 100).toFixed(1)}% fuori banda 12–35%`);
    });
    console.log(`  cue P2.1: inclLong ${all.inclLong}/${all.n}, strictShort ${all.strictShort}/${all.n}, ranghi ${ranks.join("/")}`);
  });

  test("P2.1 G6 item q.penale.p2-040: distingue relazione interna e verbale art. 255 Reg. TULPS (o ritirato)", () => {
    const item = questions.find((q) => q.id === "q.penale.p2-040");
    if (!item) return; // ritirato: accettabile secondo audit
    const text = `${item.stem} ${item.explanation} ${Object.values(item.distractorExplanations || {}).join(" ")}`;
    assert.match(text, /255/, "l'item non cita l'art. 255 Reg. TULPS");
    assert.match(text, /verbale/i, "l'item non distingue relazione interna e verbale ex art. 255");
    assert.ok((item.sources || []).some((s) => /255|635/.test(`${s.label || s.title || ""} ${s.url || ""}`)),
      "nessuna fonte copre il punto art. 255");
  });

  /* ============================================================ H. FONTI */
  test("P2.1 H1 fonti: ogni source ha label/type/url https renderizzabili (domande e casi)", () => {
    const offenders = [];
    [...questions, ...cases].forEach((item) => {
      (item.sources || []).forEach((source, index) => {
        if (!source.label || !String(source.label).trim()) offenders.push(`${item.id}[${index}] senza label`);
        if (!source.type || !String(source.type).trim()) offenders.push(`${item.id}[${index}] senza type`);
        if (!source.url || !String(source.url).startsWith("https://")) offenders.push(`${item.id}[${index}] url non https`);
      });
    });
    assert.equal(offenders.length, 0, `fonti non renderizzabili (${offenders.length}):\n${offenders.slice(0, 12).join("\n")}`);
  });

  test("P2.1 H2 validatore contenuti: controlla label/type fonti e cue inclusivi, non solo più-lunga stretta", () => {
    assert.match(validator, /label/, "tools/validate-content.py non controlla source.label");
    assert.match(validator, /pari merito|inclus|strict_short|più corta|shortest/i,
      "il validatore non monitora pari merito / cue più-corta");
  });

  test("P2.1 H3 fonti amministrativo ancorate all'articolo (non solo legge intera)", () => {
    const admin = questions.filter((q) => q.subject === "amministrativo");
    let total = 0; let anchored = 0;
    admin.forEach((q) => (q.sources || []).forEach((s) => {
      total += 1;
      if (/~art|#art|articolo/i.test(s.url || "")) anchored += 1;
    }));
    // POLICY: almeno metà ancorate (P2: 16/71). Alzare quando le ancore sono complete.
    assert.ok(total > 0 && anchored / total >= 0.5, `fonti amministrativo ancorate: ${anchored}/${total} < 50%`);
  });

  test("P2.1 H4 dispense allineate ai contenuti P2 o copertura parziale dichiarata in app", () => {
    const lessons = JSON.parse(readText("data/lessons.json"));
    const updated = Number(lessons.version) >= 4 || /p2\.1|2\.1/i.test(JSON.stringify(lessons).slice(0, 2000));
    const declaredPartial = /copertura parziale|dispensa (?:in aggiornamento|non ancora aggiornata)|non (?:tratta|copre) (?:ancora|tutti) gli argomenti/i.test(appJs + indexHtml);
    assert.ok(updated || declaredPartial,
      "dispense ferme alla P1 collegate a 366 concetti P2 senza allineamento né dichiarazione di copertura parziale (audit C-P1-5)");
  });

  /* ============================================================ I. STORAGE */
  test("P2.1 I1 storage corrotto: v4 corrotta non nasconde P1/P0 valide; copia diagnostica conservata", () => {
    if (typeof Core.pickLoadableState === "function") {
      const v3 = { schemaVersion: 3, concepts: {}, attempts: [{ attemptId: "a1" }], simulations: [], bookmarks: [], migrations: [] };
      const picked = Core.pickLoadableState([
        { key: "v4", raw: "{corrotto" },
        { key: "v3", raw: JSON.stringify(v3) },
        { key: "v2", raw: null }
      ]);
      assert.ok(picked && picked.attempts.length === 1, "con v4 corrotta deve recuperarsi lo stato P1 valido");
      assert.equal(Core.pickLoadableState([{ key: "v4", raw: "{x" }, { key: "v3", raw: "{y" }]), null);
      return;
    }
    const region = functionRegion(appJs, "loadState");
    assert.ok(region, "loadState non trovata");
    const independentAttempts = /\[STORAGE_KEY,\s*P1_STORAGE_KEY/.test(region)
      || /for\s*\([^)]*(KEY|keys)[^)]*\)/.test(region)
      || /tryLoad|loadFromKey|pickLoadableState/.test(region);
    assert.ok(independentAttempts,
      "loadState: un unico try fa partire vuoti se v4 è corrotta anche con P1/P0 valide (audit P1 storage)");
    assert.match(region, /corrupt/, "la copia diagnostica dello stato corrotto va conservata (guardia)");
  });

  test("P2.1 I2 storage quota: nessun falso successo se saveState fallisce", () => {
    const checks = (appJs.match(/if \(!saveState\(/g) || []).length
      + (appJs.match(/saveState\(\) === false|const saved = saveState|if \(saveState\(\)\)/g) || []).length;
    // POLICY: almeno i flussi critici (import legacy, import backup, reset,
    // impostazioni/update) devono controllare l'esito prima del toast di successo.
    assert.ok(checks >= 3, `solo ${checks} controlli sull'esito di saveState: falsi successi possibili a quota piena`);
    const applyBackup = functionRegion(appJs, "applyBackupPreview");
    assert.match(applyBackup, /!saveState|saveState\(\) === false|const saved|!commitState/,
      "applyBackupPreview mostra successo anche se il salvataggio fallisce");
  });

  test("P2.1 I3 undo import: snapshot fallito blocca/avvisa; duplicato non sovrascrive lo snapshot", () => {
    const saveUndo = functionRegion(appJs, "saveUndoSnapshot");
    assert.match(saveUndo, /return (true|false)/, "saveUndoSnapshot deve restituire l'esito (quota) al chiamante");
    const applyLegacy = functionRegion(appJs, "applyLegacyPreview");
    const snapshotAt = applyLegacy.indexOf("saveUndoSnapshot");
    const duplicateCheckAt = applyLegacy.search(/duplicate|applied/);
    assert.ok(snapshotAt >= 0 && duplicateCheckAt >= 0 && duplicateCheckAt < snapshotAt || /if \(!saveUndoSnapshot/.test(applyLegacy),
      "lo snapshot undo va salvato solo se l'import si applicherà davvero e il suo fallimento va gestito");
  });

  test("P2.1 I4 multi-tab: listener storage con merge/ricarica, niente sovrascrittura silenziosa", () => {
    assert.match(appJs, /addEventListener\(["']storage["']|window\.onstorage/,
      "nessun listener storage: due tab si sovrascrivono a vicenda");
    assert.match(appJs, /mergeBackupState|ricaric|altra scheda|altra finestra/i,
      "l'evento storage deve tradursi in merge o avviso all'utente");
  });

  test("P2.1 I5 reset/cancella-tutto: chiavi precedenti, undo, copia corrotta, audio e timer rimossi", () => {
    const reset = functionRegion(appJs, "resetProgress");
    const removesOldKeys = /OLD_STATE_KEYS|P1_STORAGE_KEY|P0_STORAGE_KEY|ALL.*KEYS|removeItem\([^)]*corrupt/.test(reset)
      || /startsWith\("cagliari_gpg_"\)/.test(reset);
    assert.ok(removesOldKeys,
      "reset conserva chiavi P0/P1/undo/copia corrotta: non è un 'cancella tutti i dati locali' (roadmap §17)");
    assert.match(reset, /stopAudio|clearAudio|clearTransientSessions/, "reset non cancella l'audio in memoria");
    assert.match(reset + functionRegion(appJs, "clearTransientSessions"), /clearInterval|stopAudio/, "reset deve fermare i timer (guardia)");
  });

  /* ============================================================ J. LEGACY DETECTION */
  test("P2.1 J1 rilevamento chiavi legacy stesso dominio: proposte guidate, mai import automatico, chiavi intatte", () => {
    ["cagliari_gpg_quiz_v1", "cagliari_gpg_quiz_avanzato_v1", "cagliari_gpg_hub_links_v1"].forEach((key) => {
      assert.ok(appJs.includes(key), `chiave legacy ${key} mai letta: progressi sullo stesso dominio non proposti`);
    });
    assert.doesNotMatch(appJs, /removeItem\(["']cagliari_gpg_quiz/, "le chiavi legacy non vanno cancellate senza conferma separata");
    assert.match(appJs, /vecchia app|progressi.*trovat|trovati.*progressi/i,
      "manca la proposta guidata di importazione dei progressi legacy rilevati");
  });

  test("P2.1 J2 detectLegacyStorage comportamentale (se esposto dal core)", () => {
    if (typeof Core.detectLegacyStorage !== "function") {
      // Coperto staticamente da J1; qui si documenta il contratto atteso.
      assert.ok(appJs.includes("cagliari_gpg_quiz_v1"), "vedi J1");
      return;
    }
    const store = new Map([
      ["cagliari_gpg_quiz_v1", JSON.stringify({ answers: { 1: 0, 2: 2 } })],
      ["cagliari_gpg_quiz_avanzato_v1", "{corrotto"],
      ["cagliari_gpg_hub_links_v1", JSON.stringify({})]
    ]);
    const fakeStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null) };
    const detected = Core.detectLegacyStorage(fakeStorage);
    const found = detected.found || detected.entries || detected;
    assert.ok(Array.isArray(found) && found.length >= 1, "edizione Base presente non rilevata");
    assert.ok(found.some((f) => f.edition === "base"), "edizione Base non identificata dalla chiave");
    assert.equal(store.size, 3, "il rilevamento non deve modificare/cancellare le chiavi legacy");
  });

  /* ============================================================ K. TTS / INFORMATICA / TEMA */
  test("P2.1 K1 inglese TTS: speechSynthesis con lang inglese, stop ai cambi, fallback dichiarato", () => {
    assert.match(appJs, /speechSynthesis/, "nessun ascolto inglese TTS (roadmap §13.3)");
    assert.match(appJs, /SpeechSynthesisUtterance/, "TTS senza utterance dedicata");
    assert.match(appJs, /lang\s*=\s*["']en|["']en-GB["']|["']en-US["']/, "utterance senza lang inglese");
    assert.match(appJs, /speechSynthesis\.cancel/, "TTS non fermato a cambio domanda/vista");
    assert.match(appJs + indexHtml, /Ascolta|ascolto/i, "nessun controllo di ascolto esposto in UI");
    assert.match(appJs, /englishStemInfo|englishTextInfo/,
      "contenuti inglesi senza classificazione lang per screen reader");
    assert.match(appJs, /lang="\$\{[^}]*stemLang/,
      "stem inglese senza lang dinamico coerente");
  });

  test("P2.1 K2 informatica interattiva: attività di ordinamento/sequenza oltre le single-choice", () => {
    const interactive = questions.filter((q) => q.subject === "informatica" && q.type && q.type !== "single-choice");
    const uiOrdering = /ordina le azioni|metti in ordine|sequenza corretta|sposta (su|giù)|data-ordering/i.test(appJs + indexHtml);
    // POLICY: almeno 8 attività interattive o componente UI di ordinamento funzionante.
    assert.ok(interactive.length >= 8 || uiOrdering,
      `informatica solo single-choice (${interactive.length} interattive): roadmap §13.4 non coperta`);
    if (interactive.length) {
      interactive.forEach((q) => assert.ok(q.explanation && (q.sources || []).length, `${q.id}: attività interattiva senza spiegazione/fonte`));
    }
  });

  test("P2.1 K3 tema scuro: prefers-color-scheme + toggle persistito + variabili dark complete", () => {
    assert.match(appCss, /prefers-color-scheme:\s*dark/, "nessun tema scuro da preferenza di sistema");
    assert.match(appCss, /data-theme=["']dark["']|\[data-theme=dark\]/, "nessun selettore tema scuro manuale");
    assert.match(indexHtml + appJs, /tema|theme/i, "nessun controllo tema in impostazioni");
    assert.match(appJs, /settings\.theme|dataset\.theme/, "tema non persistito nelle impostazioni");
    const darkBlock = appCss.slice(appCss.search(/prefers-color-scheme:\s*dark|data-theme=.dark./));
    ["--bg", "--surface", "--text", "--muted", "--border"].forEach((variable) => {
      assert.ok(darkBlock.includes(variable), `variabile ${variable} non ridefinita nel tema scuro`);
    });
  });

  test("P2.1 K4 accessibilità residui: tab pattern, link esterni segnalati, sicurezza non preselezionata", () => {
    const hasTabs = /role="tab"/.test(indexHtml);
    if (hasTabs) {
      assert.match(indexHtml + appJs, /role="tabpanel"|aria-controls/,
        "role=tab senza tabpanel/aria-controls (pattern incompleto)");
    }
    assert.match(appJs + indexHtml + appCss, /nuova scheda|si apre in/i,
      "link esterni in nuova scheda non segnalati");
    assert.doesNotMatch(appJs, /value === 2 && !feedback \? "checked"/,
      "sicurezza preselezionata su 'Incerto': alimenta SRS con dato non dichiarato");
  });

  /* ============================================================ L. PWA / CSP */
  test("P2.1 L1 CSP e barre progresso: style-src 'self' senza stili inline generati", () => {
    assert.match(indexHtml, /Content-Security-Policy[^>]*style-src 'self'/, "CSP style-src deve restare 'self' (guardia)");
    assert.doesNotMatch(indexHtml, /unsafe-inline|unsafe-eval/, "CSP indebolita con unsafe-*");
    const inlineWidths = appJs.match(/style="width:/g) || [];
    assert.equal(inlineWidths.length, 0,
      `${inlineWidths.length} barre con style="width:…" inline: bloccate dalla CSP, usare classi/CSSOM`);
  });

  test("P2.1 L2 service worker: versione bumpata, installazione non atomica, navigazione controllata, update periodico", () => {
    const versionMatch = serviceWorker.match(/CACHE_VERSION\s*=\s*"([^"]+)"/);
    assert.ok(versionMatch, "CACHE_VERSION assente");
    assert.notEqual(versionMatch[1], "cagliari-gpg-p2-v2", "CACHE_VERSION non incrementata per la P2.1: gli utenti restano sulla cache P2");
    assert.doesNotMatch(serviceWorker, /cache\.addAll\(CORE_ASSETS\)/,
      "cache.addAll atomico: un 404 futuro impedisce tutta l'installazione offline");
    assert.match(serviceWorker, /allSettled/, "precache con fallimenti singoli tollerati atteso");
    assert.match(serviceWorker, /response\.ok/, "service worker deve controllare response.ok prima di mettere in cache");
    assert.match(appJs, /registration\.update\(\)|\.update\(\)/, "nessun controllo periodico aggiornamenti service worker");
    const applyUpdate = functionRegion(appJs, "applyPwaUpdate");
    assert.match(applyUpdate, /!saveState|saveState\(\) === false|const saved|saveState\(\)/,
      "update PWA ricarica ignorando un eventuale fallimento di salvataggio");
  });

  test("P2.1 L3 PWA statica: manifest relativo, icone, offline, nessun tracking (guardia)", () => {
    const manifest = JSON.parse(readText("manifest.webmanifest"));
    assert.equal(manifest.display, "standalone");
    assert.ok(!String(manifest.start_url).startsWith("/") && !String(manifest.scope).startsWith("/"), "manifest con percorsi assoluti");
    assert.ok(manifest.icons.some((i) => i.purpose === "maskable"), "icona maskable assente");
    manifest.icons.forEach((icon) => assert.ok(fs.existsSync(path.join(root, icon.src)), `icona mancante ${icon.src}`));
    assert.match(readText("offline.html"), /offline/i);
    assert.doesNotMatch(serviceWorker, /push|Notification|skipWaiting\(\)\s*;\s*\}\)\(\)\)/);
  });

  /* ============================================================ M. MIGRAZIONE P2 -> P2.1 */
  function realisticP2State() {
    const state = Core.createEmptyState(NOW);
    state.schemaVersion = 4;
    state.appVersion = "0.3.0-p2";
    state.profile = { displayName: "Figlio", dailyGoalMinutes: 15, weeklyGoalDays: 6, targetDate: null };
    const q0 = questions[0]; const q1 = questions[1];
    state.concepts[q0.conceptId] = { ...Core.blankConcept(q0.conceptId), state: "consolidato", mastery: 0.9, attempts: 4, correct: 4, confidenceSum: 16, srs: { intervalDays: 14, dueDate: "2027-01-04", lapses: 0, streak: 3 } };
    state.attempts = [{ attemptId: "a1", questionId: q0.id, conceptId: q0.conceptId, correct: true, confidence: 4, answeredAt: NOW, durationMs: 20000 }];
    state.bookmarks = [q1.conceptId];
    state.missions = [{ id: "m1", dateKey: "2026-12-21", status: "completed", completedAt: NOW, minutes: 15, correct: 10, answered: 12 }];
    state.simulations = [{ id: "sim1", submittedAt: NOW, questionIds: [q0.id], profile: { profileId: "preset-standard", label: "Standard", status: "ipotesi" }, result: { score: 21, maxScore: 30, passed: true } }];
    state.oralSessions = [{ id: "o1", kind: "materia", prompt: { title: "T", conceptId: q0.conceptId }, result: { percent: 0.8, average: 4, criticalCount: 0, weak: false }, completedAt: NOW, nextReviewDate: "2026-12-28" }];
    state.branchingCaseRuns = [{ id: "b1", caseId: cases[0].id, title: cases[0].title, status: "completed", result: { percent: 0.9, criticalCount: 0 }, criticalErrors: [], completedAt: NOW }];
    state.customExamProfiles = [Core.normalizeExamProfile({ profileId: "mio", label: "Mio", questionCount: 15, durationMinutes: 18, passingScore: 10.5, distribution: { tulps: 4, penale: 3, tuel: 2, amministrativo: 2, privacy: 2, inglese: 1, informatica: 1 }, updatedAt: NOW })];
    state.selectedExamProfileId = "mio";
    state.migrations = [{ id: "mig1", fingerprint: "base:abc:10", type: "legacy-json", rawPayload: { answers: { 1: 0 } } }];
    state.errorNotes = [{ id: "n1", subject: "tulps", topic: "T", stem: "S", note: "nota", questionId: q0.id, createdAt: NOW }];
    state.gamification = {
      ...Core.blankGamification(), xp: 320, migratedXp: 47, migratedXpAt: NOW,
      xpEvents: [
        { id: "xp-migration-v4", type: "migration", amount: 47, dateKey: "2026-12-21", at: NOW },
        { id: "xp-1", type: "mission", amount: 20, dateKey: "2026-12-21", at: NOW, sourceKey: "2026-12-21" }
      ],
      badges: { "prima-missione": { id: "prima-missione", label: "Prima missione", unlockedAt: NOW } }
    };
    state.campoExtraP2 = { conservare: [1, 2, 3] };
    return state;
  }

  test("P2.1 M1 migrazione P2 v4 -> P2.1: lossless, XP invariati, idempotente", () => {
    const before = realisticP2State();
    assert.ok(Core.SUPPORTED_SCHEMA_VERSIONS.includes(4), "schema v4 P2 non più supportato: gli utenti attuali perderebbero i dati");
    const migrated = Core.migrateState(clone(before), "2026-12-22T09:00:00.000Z");
    assertStateUsable(migrated);
    assert.equal(migrated.attempts.length, 1);
    assert.equal(migrated.missions.length, 1);
    assert.equal(migrated.simulations.length, 1);
    assert.equal(migrated.oralSessions.length, 1);
    assert.equal(migrated.branchingCaseRuns.length, 1);
    assert.equal(migrated.customExamProfiles.length, 1);
    assert.equal(migrated.selectedExamProfileId, "mio");
    assert.deepEqual(migrated.bookmarks, before.bookmarks);
    assert.deepEqual(migrated.migrations[0].rawPayload, { answers: { 1: 0 } });
    assert.deepEqual(migrated.campoExtraP2, { conservare: [1, 2, 3] }, "campo sconosciuto P2 perso in migrazione");
    assert.equal(migrated.gamification.xp, 320, "XP cambiati dalla migrazione P2.1");
    assert.equal(migrated.gamification.xpEvents.filter((e) => e.id === "xp-migration-v4").length, 1, "XP di migrazione duplicati");
    assert.ok(migrated.gamification.badges["prima-missione"], "badge perso in migrazione");
    const again = Core.migrateState(clone(migrated), "2026-12-23T09:00:00.000Z");
    assert.equal(again.gamification.xp, 320, "seconda migrazione non idempotente sugli XP");
    assert.equal(again.attempts.length, 1);
    assert.equal(again.schemaVersion, migrated.schemaVersion);
  });

  test("P2.1 M2 backup v2/v3/v4 accettati, schema futuro rifiutato senza toccare lo stato", () => {
    [2, 3, 4].forEach((version) => {
      const payload = realisticP2State();
      payload.schemaVersion = version;
      const { state, rejected } = importBackupPipeline(Core.createEmptyState(NOW), payload);
      assert.equal(rejected, false, `backup schema v${version} rifiutato`);
      assert.equal(state.attempts.length, 1, `backup v${version}: tentativi persi`);
    });
    const future = realisticP2State();
    future.schemaVersion = 99;
    assert.equal(Core.validateStateShape(future).ok, false, "schema futuro deve essere rifiutato esplicitamente");
    assert.throws(() => Core.migrateState(future, NOW), /schema|versione/i);
  });

  test("P2.1 M3 checksum e nome backup: fallback dichiarato, data Europe/Rome, avviso backup in chiaro", () => {
    const downloadAt = appJs.indexOf("async function downloadBackup");
    const downloadRegion = downloadAt >= 0 ? appJs.slice(downloadAt, downloadAt + 900) : "";
    assert.match(downloadRegion, /todayKey\(\)|romeDateKey/, "nome file backup con data UTC invece di Europe/Rome");
    assert.doesNotMatch(downloadRegion, /toISOString\(\)\.slice\(0, 10\)/, "nome file backup ancora in UTC");
    assert.match(appJs, /fnv1a-/, "fallback checksum senza SHA-256 deve restare etichettato (guardia)");
    assert.match(appJs + indexHtml, /non cifrat|in chiaro|custodisc|conservalo/i,
      "UI export non avvisa che il backup è in chiaro e va custodito");
  });

  test("P2.1 M4 readiness: soglie derivate dal profilo, non 21/17 hardcoded", () => {
    const region = functionRegion(appJs, "computeStats");
    assert.doesNotMatch(region, />=\s*21\b|>=\s*17\b/,
      "readiness con soglie 21/17 hardcoded indipendenti dal profilo esame futuro");
  });

  /* ============================================================ N. BACKUP ROUND-TRIP */
  test("P2.1 N1 backup round-trip completo: envelope -> merge -> idempotenza -> replace esatto", () => {
    const original = realisticP2State();
    const envelope = {
      format: "cagliari-gpg-backup",
      schemaVersion: original.schemaVersion,
      appVersion: original.appVersion,
      exportedAt: NOW,
      payload: clone(original),
      checksum: crypto.createHash("sha256").update(Core.canonicalStringify(original)).digest("hex")
    };
    const parsed = JSON.parse(JSON.stringify(envelope));
    assert.equal(crypto.createHash("sha256").update(Core.canonicalStringify(parsed.payload)).digest("hex"), parsed.checksum);
    const merged = Core.mergeBackupState(Core.createEmptyState(NOW), clone(parsed.payload), NOW);
    assertStateUsable(merged);
    assert.equal(merged.attempts.length, 1);
    assert.equal(merged.gamification.xp, 320);
    assert.deepEqual(merged.bookmarks, original.bookmarks);
    assert.equal(merged.customExamProfiles.length, 1);
    const mergedTwice = Core.mergeBackupState(merged, clone(parsed.payload), NOW);
    assert.equal(mergedTwice.attempts.length, 1, "reimport dello stesso backup duplica i tentativi");
    assert.equal(mergedTwice.simulations.length, 1);
    assert.equal(mergedTwice.gamification.xp, 320, "reimport duplica gli XP");
    // Manomissione: checksum non corrisponde più.
    const tampered = clone(parsed);
    tampered.payload.gamification.xp = 99999;
    assert.notEqual(crypto.createHash("sha256").update(Core.canonicalStringify(tampered.payload)).digest("hex"), tampered.checksum);
  });

  test("P2.1 N2 audio mai nel backup: solo marcatore di sessione, nessun blob URL persistito", () => {
    const state = Core.createEmptyState(NOW);
    const prompt = Core.drawOralPrompt({ questions, cases, state, kind: "materia", subject: "tulps", rng: seededRng(3) });
    const applied = Core.applyOralSession(state, {
      prompt, rubric: { contenuto: 4, struttura: 4, terminologia: 4, sicurezzaLegalita: 4, comunicazione: 4 },
      criticalErrorsChecked: [], attemptedAt: NOW, audio: { recorded: true, durationSeconds: 90, url: "blob:https://example.invalid/abc" }
    }, NOW);
    const serialized = JSON.stringify(applied.state);
    assert.ok(!serialized.includes("blob:"), "blob URL audio persistito nello stato/backup");
    assert.equal(applied.session.audio.stored, "solo-sessione-locale-non-nel-backup");
    const merged = Core.mergeBackupState(Core.createEmptyState(NOW), clone(applied.state), NOW);
    assert.ok(!JSON.stringify(merged).includes("blob:"), "blob URL sopravvive al merge backup");
  });

  test("P2.1 N3 backup grande: round-trip sotto il limite di import o avviso esplicito", () => {
    const state = realisticP2State();
    state.attempts = Array.from({ length: 3000 }, (_, i) => ({
      attemptId: `a-${i}`, questionId: questions[i % questions.length].id,
      conceptId: questions[i % questions.length].conceptId, correct: i % 2 === 0,
      confidence: 3, answeredAt: NOW, durationMs: 20000
    }));
    const serialized = JSON.stringify(state);
    const merged = Core.mergeBackupState(Core.createEmptyState(NOW), clone(state), NOW);
    assert.equal(merged.attempts.length, 3000);
    // Il limite UI di import è 5 MB: un backup esportato dall'app deve
    // poter essere reimportato dalla stessa app (audit P1 storage).
    const importLimit = 5 * 1024 * 1024;
    assert.ok(serialized.length < importLimit || /superiore a|troppo grande|dimensione/i.test(functionRegion(appJs, "downloadBackup")),
      `backup da ${(serialized.length / 1048576).toFixed(1)} MB non reimportabile e nessun avviso in export`);
  });

  /* ============================================================ O. TIMER / ORALE / XP */
  test("P2.1 O1 timer simulazione: avvisi 5/1 minuto, controllo scadenza al ritorno in foreground", () => {
    assert.match(appJs, /5 \* 60|300000|300_000|cinque minuti|5 minuti/i, "manca avviso timer a 5 minuti (roadmap §12.3)");
    assert.match(appJs, /60 \* 1000|60000|60_000|un minuto|1 minuto/i, "manca avviso timer a 1 minuto");
    const visibility = appJs.slice(appJs.indexOf("visibilitychange"), appJs.indexOf("visibilitychange") + 600);
    assert.match(visibility, /checkSimulationDeadline|deadline/i,
      "al ritorno in foreground la scadenza simulazione non viene ricontrollata subito");
    assert.match(appJs, /deadlineAt/, "deadline wall-clock assente (guardia)");
  });

  test("P2.1 O2 orale: reveal solo dopo tentativo, ripresa conserva fase e tempi", () => {
    assert.match(appJs, /oral-reveal[^>]*disabled|attemptedAt \? "" : "disabled"/,
      "scaletta/modello devono restare nascosti prima del tentativo (guardia)");
    const persist = functionRegion(appJs, "persistActiveOral");
    assert.match(persist, /phaseStartedAt|phaseDeadline|remaining/i,
      "la ripresa orale non conserva fase/tempi: la sezione corrente si ripete da capo");
    const resume = functionRegion(appJs, "resumeOral");
    assert.doesNotMatch(resume, /phase: saved\.attemptedAt \? "done" : "prep"/,
      "resume orale forza la fase a prep invece di ripristinare quella salvata");
    const attempted = functionRegion(appJs, "markOralAttempted");
    assert.match(attempted, /exposure|confirm/i,
      "autovalutazione possibile già in preparazione senza passare dall'esposizione");
  });

  test("P2.1 O3 XP farming: diagnosi ripetuta lo stesso giorno non accumula oltre il primo premio", () => {
    let state = Core.createEmptyState(NOW);
    let total = 0;
    for (let i = 0; i < 8; i += 1) {
      const result = Core.awardXp(state,
        { type: "diagnosis", sourceKey: `diagnosi-${i}`, reason: "Diagnosi" },
        `2026-12-21T${String(9 + i).padStart(2, "0")}:00:00.000Z`);
      total += result.awarded;
      state = result.state;
    }
    // POLICY: diagnosi premiata una volta al giorno (15 XP in P2, ripetibile).
    assert.ok(total <= 15, `diagnosi ripetuta ha generato ${total} XP in un giorno (farming)`);
  });

  test("P2.1 O4 XP farming orale autovalutato: sottotetto giornaliero oltre il diminishing per prompt", () => {
    let state = Core.createEmptyState(NOW);
    let total = 0;
    for (let i = 0; i < 10; i += 1) {
      const result = Core.awardXp(state,
        { type: "oral", sourceKey: `prompt-${i}`, scorePercent: 1, reason: "Orale" },
        `2026-12-21T${String(8 + i).padStart(2, "0")}:30:00.000Z`);
      total += result.awarded;
      state = result.state;
    }
    // POLICY: orale autovalutato max metà tetto giornaliero (60/120).
    assert.ok(total <= 60, `orale autovalutato ha generato ${total} XP in un giorno fino al tetto generale`);
  });

  test("P2.1 O5 claim settimanale parziale a tetto quasi pieno: resto non perso", () => {
    let state = Core.createEmptyState("2026-12-21T08:00:00.000Z");
    ["2026-12-21", "2026-12-22", "2026-12-23"].forEach((day, i) => {
      state.missions.push({ id: `wm${i}`, dateKey: day, status: "completed", completedAt: `${day}T10:00:00.000Z` });
    });
    const mission = Core.weeklyMissions(state, "2026-12-23").find((m) => m.id.endsWith(":missioni"));
    assert.ok(mission.complete);
    // Riempi il tetto giornaliero fino a 110/120 il giorno del claim.
    for (let i = 0; i < 11; i += 1) {
      state = Core.awardXp(state,
        { type: "question", sourceKey: `cap-${i}`, correct: true, durationMs: 20000 },
        "2026-12-23T11:00:00.000Z").state;
    }
    const firstClaim = Core.claimWeeklyMission(state, mission.id, "2026-12-23T12:00:00.000Z");
    let totalClaimed = firstClaim.awarded;
    if (totalClaimed < mission.rewardXp) {
      const secondClaim = Core.claimWeeklyMission(firstClaim.state, mission.id, "2026-12-24T09:00:00.000Z");
      totalClaimed += secondClaim.awarded;
    }
    assert.equal(totalClaimed, mission.rewardXp,
      `claim parziale: riscossi ${totalClaimed}/${mission.rewardXp} XP, il resto è perso`);
  });

  test("P2.1 O6 XP importati non verificabili: merge non accetta XP gonfiati senza eventi", () => {
    const payload = Core.createEmptyState(NOW);
    payload.gamification = { ...Core.blankGamification(), xp: 999999, xpEvents: [] };
    const { state } = importBackupPipeline(Core.createEmptyState(NOW), payload);
    const eventSum = (state.gamification.xpEvents || []).reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    assert.ok(state.gamification.xp <= Math.max(eventSum, 400),
      `XP importati accettati come veri: ${state.gamification.xp} senza eventi a supporto`);
    assert.notEqual(Core.rankForXp(state.gamification.xp).current.id, Core.RANKS[Core.RANKS.length - 1].id,
      "grado massimo ottenuto solo importando un backup artigianale");
  });

  test("P2.1 O7 XP: date future/manipolate non aggirano tetto e diminishing", () => {
    let state = Core.createEmptyState(NOW);
    for (let i = 0; i < 20; i += 1) {
      state = Core.awardXp(state,
        { type: "question", sourceKey: `oggi-${i}`, correct: true, durationMs: 20000 }, NOW).state;
    }
    assert.equal(state.gamification.xp, Core.XP_DAILY_CAP);
    const future = Core.awardXp(state,
      { type: "question", sourceKey: "futuro", correct: true, durationMs: 20000, dateKey: "2999-01-01" }, NOW);
    assert.equal(future.awarded, 0, "dateKey futura fornita dal chiamante aggira il tetto giornaliero");
    const backdated = Core.awardXp(state,
      { type: "question", sourceKey: "ieri", correct: true, durationMs: 20000, dateKey: "2020-01-01" }, NOW);
    assert.equal(backdated.awarded, 0, "dateKey retrodatata aggira il tetto giornaliero");
  });
}

/* ---------------------------------------------------------- runner standalone */
function loadContext(root) {
  const Core = require(path.join(root, "assets/app.js"));
  const readJson = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), "utf8"));
  return {
    Core,
    root,
    questions: readJson("data/questions.json").questions,
    cases: readJson("data/cases.json").cases,
    legacyMap: readJson("data/legacy-map.json").entries
  };
}

async function runStandalone() {
  const rootArg = process.argv[2] || process.env.APP_ROOT;
  const root = rootArg ? path.resolve(rootArg) : path.resolve(HERE, "..");
  if (!fs.existsSync(path.join(root, "assets/app.js"))) {
    console.error(`Root app non trovata: ${root}\nUso: APP_ROOT=/percorso/app node p21-regressions.mjs`);
    process.exitCode = 2;
    return;
  }
  const ctx = loadContext(root);
  const results = [];
  const test = (name, fn) => results.push({ name, fn });
  registerP21Regressions({ ...ctx, test });
  let passed = 0;
  const failures = [];
  for (const { name, fn } of results) {
    try {
      await fn();
      passed += 1;
      console.log(`ok - ${name}`);
    } catch (error) {
      failures.push({ name, error });
      console.log(`NOT OK - ${name}\n       ${String(error.message || error).split("\n").join("\n       ")}`);
    }
  }
  console.log(`\n${passed}/${results.length} regressioni P2.1 superate su ${root}`);
  if (failures.length) {
    console.log(`Fallite (${failures.length}):`);
    failures.forEach((f) => console.log(`- ${f.name}`));
    process.exitCode = 1;
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) runStandalone();
