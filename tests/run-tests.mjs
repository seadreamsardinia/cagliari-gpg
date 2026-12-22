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

const questions = readJson("data/questions.json").questions;
const cases = readJson("data/cases.json").cases;
const profile = readJson("data/exam-profile.json");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

test("contenuti: 460 domande, 48 casi, concetti distinti; vecchi progressi non importabili", () => {
  assert.equal(questions.length, 460);
  assert.equal(cases.length, 48);
  assert.equal(new Set(questions.map((q) => q.conceptId)).size, questions.length);
  assert.equal(new Set(questions.map((q) => q.id)).size, questions.length);
  assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
  assert.equal(fs.existsSync(path.join(root, "data/legacy-map.json")), false);
  assert.equal(fs.existsSync(path.join(root, "tests/legacy-fixtures")), false);
  assert.equal(Core.validateLegacyPayload, undefined);
  assert.equal(Core.analyzeLegacyImport, undefined);
  assert.equal(Core.applyLegacyImport, undefined);
  assert.equal(Core.detectLegacyStorage, undefined);
});

test("backup: checksum e round-trip merge senza duplicati", () => {
  const state = Core.createEmptyState("2026-12-21T12:00:00.000Z");
  state.attempts.push({ attemptId: "a1", conceptId: questions[0].conceptId, correct: true, confidence: 3 });
  state.bookmarks.push(questions[0].conceptId);
  const envelope = {
    format: "cagliari-gpg-backup",
    schemaVersion: Core.SCHEMA_VERSION,
    appVersion: Core.APP_VERSION,
    exportedAt: "2026-12-21T12:05:00.000Z",
    payload: Core.clone(state),
    checksum: crypto.createHash("sha256").update(Core.canonicalStringify(state)).digest("hex")
  };
  const parsed = JSON.parse(JSON.stringify(envelope));
  assert.equal(crypto.createHash("sha256").update(Core.canonicalStringify(parsed.payload)).digest("hex"), parsed.checksum);
  assert.equal(Core.validateStateShape(parsed.payload).ok, true);
  const mergedOnce = Core.mergeBackupState(Core.createEmptyState(), parsed.payload);
  const mergedTwice = Core.mergeBackupState(mergedOnce, parsed.payload);
  assert.equal(mergedTwice.attempts.length, 1);
  assert.equal(mergedTwice.bookmarks.length, 1);
});

test("stato concetto: errore fragile, corretto sicuro consolida nel tempo", () => {
  const q = questions[0];
  let concept = Core.updateConceptAfterAttempt(null, {
    conceptId: q.conceptId, correct: false, confidence: 3, answeredAt: "2026-12-21T12:00:00.000Z"
  });
  assert.equal(concept.state, "fragile");
  for (let i = 0; i < 4; i += 1) {
    concept = Core.updateConceptAfterAttempt(concept, {
      conceptId: q.conceptId, correct: true, confidence: 4, answeredAt: "2026-12-22T12:00:00.000Z"
    });
  }
  assert.equal(concept.attempts, 5);
  assert.ok(concept.mastery > 0.5);
});

test("simulazioni: 200 selezioni stratificate senza concetti ripetuti", () => {
  let seed = 123456789;
  const rng = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let run = 0; run < 200; run += 1) {
    const selected = Core.selectSimulationQuestions(questions, profile, rng);
    assert.equal(selected.length, 30);
    assert.equal(new Set(selected.map((q) => q.conceptId)).size, 30);
    const counts = {};
    selected.forEach((q) => {
      const key = q.subject;
      counts[key] = (counts[key] || 0) + 1;
    });
    assert.deepEqual(counts, profile.distribution);
  }
});

test("punteggio simulazione e report per materia", () => {
  const selected = Core.selectSimulationQuestions(questions, profile, () => 0.42);
  const answers = {};
  selected.slice(0, 21).forEach((q) => { answers[q.id] = q.correctOptionId; });
  selected.slice(21, 25).forEach((q) => { answers[q.id] = q.options.find((o) => o.id !== q.correctOptionId).id; });
  const result = Core.scoreSimulation({ questionIds: selected.map((q) => q.id), answers }, questions, profile);
  assert.equal(result.score, 21);
  assert.equal(result.correct, 21);
  assert.equal(result.wrong, 4);
  assert.equal(result.blank, 5);
  assert.equal(result.passed, true);
  assert.equal(result.bySubject.reduce((sum, row) => sum + row.total, 0), 30);
});

test("metrica opzione più lunga <=35%", () => {
  let longestCorrect = 0;
  questions.forEach((q) => {
    const lengths = q.options.map((o) => o.text.length);
    const max = Math.max(...lengths);
    const longest = q.options.filter((o) => o.text.length === max);
    if (longest.length === 1 && longest[0].id === q.correctOptionId) longestCorrect += 1;
  });
  const rate = longestCorrect / questions.length;
  console.log(`  longest-option metric: ${longestCorrect}/${questions.length} = ${(rate * 100).toFixed(1)}%`);
  assert.ok(rate <= 0.35, `metrica troppo alta: ${rate}`);
});

test("link locali e dispense esistono", () => {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const refs = [...index.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  refs.filter((ref) => !ref.startsWith("#")).forEach((ref) => {
    assert.ok(!ref.startsWith("/") && !ref.startsWith("http"), `riferimento non relativo: ${ref}`);
    assert.ok(fs.existsSync(path.join(root, ref)), `file mancante: ${ref}`);
  });
  const lessons = readJson("data/lessons.json");
  lessons.dispense.forEach((item) => assert.ok(fs.existsSync(path.join(root, item.file)), item.file));
});

/* ---- P1 ---- */
const casesAll = cases;
const seededRng = (seed = 42) => () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
function p0State() {
  return {
    schemaVersion: 2, appVersion: "0.1.0-p0", createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-20T10:00:00.000Z",
    profile: { displayName: "Test", dailyGoalMinutes: 30, targetDate: null },
    settings: { textSize: "large", customNextStep: "Controllare InPA" },
    concepts: {
      [questions[0].conceptId]: { conceptId: questions[0].conceptId, state: "fragile", mastery: 0.15, attempts: 2, correct: 0, wrong: 2, confidenceSum: 6, lastAttemptAt: "2026-12-20T10:00:00.000Z", lastOutcome: "wrong", needsReview: true, legacyCorrect: 0, legacyWrong: 1, legacyStatus: "wrong" },
      [questions[1].conceptId]: { conceptId: questions[1].conceptId, state: "da-verificare", mastery: 0.45, attempts: 0, correct: 0, wrong: 0, confidenceSum: 0, lastAttemptAt: null, lastOutcome: "legacy-correct", needsReview: false, legacyCorrect: 2, legacyWrong: 0, legacyStatus: "correct" },
      [questions[2].conceptId]: { conceptId: questions[2].conceptId, state: "consolidato", mastery: 0.9, attempts: 3, correct: 3, wrong: 0, confidenceSum: 12, lastAttemptAt: "2026-12-19T10:00:00.000Z", lastOutcome: "correct", needsReview: false, legacyCorrect: 0, legacyWrong: 0, legacyStatus: null }
    },
    attempts: [{ attemptId: "p0-a1", questionId: questions[0].id, conceptId: questions[0].conceptId, correct: false, confidence: 3, mode: "all", answeredAt: "2026-12-20T10:00:00.000Z", durationMs: 30000 }],
    simulations: [{ id: "sim-p0", submittedAt: "2026-12-19T10:00:00.000Z", questionIds: ["x"], result: { score: 18 } }],
    bookmarks: [questions[1].conceptId],
    migrations: [{ id: "migration-x", fingerprint: "base:abc:10", type: "legacy-json", rawPayload: { answers: { 1: 0 } } }],
    activeSimulation: null,
    campoExtraP0: { conservare: true }
  };
}

test("dati precedenti rifiutati; stato nuovo round-trip senza perdita", () => {
  const before = p0State();
  assert.equal(Core.validateStateShape(before).ok, false);
  assert.match(Core.validateStateShape(before).errors.join(" "), /versione precedente/);
  assert.throws(() => Core.migrateState(before, "2026-12-22T09:00:00.000Z"), /versione precedente/);
  const current = Core.createEmptyState("2026-12-22T09:00:00.000Z");
  current.profile.displayName = "Test";
  current.profile.preferredSessionMinutes = 30;
  current.attempts.push({ attemptId: "a1", questionId: questions[0].id, conceptId: questions[0].conceptId, correct: true, confidence: 4, answeredAt: "2026-12-22T09:00:00.000Z", durationMs: 1000 });
  current.bookmarks.push(questions[1].conceptId);
  current.campoExtraFuturo = { conservare: true };
  const round = Core.migrateState(JSON.parse(JSON.stringify(current)), "2026-12-22T10:00:00.000Z");
  assert.equal(round.schemaVersion, 6);
  assert.equal(round.appVersion, "0.5.1-p2.3.1");
  assert.equal(round.attempts.length, 1);
  assert.deepEqual(round.bookmarks, current.bookmarks);
  assert.deepEqual(round.campoExtraFuturo, { conservare: true });
  assert.equal(round.profile.preferredSessionMinutes, 30);
  const merged = Core.mergeBackupState(Core.createEmptyState(), round, "2026-12-22T11:00:00.000Z");
  const mergedTwice = Core.mergeBackupState(merged, round, "2026-12-22T12:00:00.000Z");
  assert.equal(mergedTwice.attempts.length, 1);
  assert.equal(mergedTwice.schemaVersion, 6);
});

test("P1 date Europe/Rome robuste (DST, mezzanotte, fine anno)", () => {
  assert.equal(Core.romeDateKey("2026-12-21T22:59:00.000Z"), "2026-12-21"); // 23:59 CET
  assert.equal(Core.romeDateKey("2026-12-21T23:30:00.000Z"), "2026-12-22"); // 00:30 CET giorno dopo
  assert.equal(Core.romeDateKey("2026-07-01T21:59:00.000Z"), "2026-07-01"); // 23:59 CEST
  assert.equal(Core.romeDateKey("2026-07-01T22:30:00.000Z"), "2026-07-02"); // 00:30 CEST
  assert.equal(Core.romeDateKey("2026-03-29T00:30:00.000Z"), "2026-03-29"); // notte cambio ora
  assert.equal(Core.addDaysToDateKey("2026-12-31", 1), "2027-01-01");
  assert.equal(Core.addDaysToDateKey("2026-03-28", 2), "2026-03-30");
  assert.equal(Core.diffDateKeys("2026-12-21", "2026-12-28"), 7);
  assert.equal(Core.isValidDateKey("2026-02-30"), false);
  assert.equal(Core.startOfWeekKey("2026-12-21"), "2026-12-21"); // lunedì
  assert.equal(Core.startOfWeekKey("2026-12-27"), "2026-12-21"); // domenica stessa settimana
});

test("P1 SRS: errore/incerto/abbastanza sicuro/sicuro 7-14-30, lapse, retry immediato", () => {
  const q = questions[0];
  const at = (day, correct, confidence, extra = {}) => ({ conceptId: q.conceptId, correct, confidence, answeredAt: `2026-12-${day}T10:00:00.000Z`, durationMs: 20000, ...extra });
  let c = Core.updateConceptAfterAttempt(null, at("21", false, 3));
  assert.equal(c.state, "fragile");
  assert.equal(c.srs.intervalDays, 1);
  assert.equal(c.srs.dueDate, "2026-12-22");
  assert.equal(c.shortQueue, true);
  // retry immediato corretto: non avanza
  const retry = Core.updateConceptAfterAttempt(c, at("21", true, 4, { immediateRetry: true }));
  assert.equal(retry.srs.dueDate, "2026-12-22");
  assert.equal(retry.attempts, c.attempts);
  c = Core.updateConceptAfterAttempt(c, at("22", true, 2));
  assert.equal(c.srs.intervalDays, 1); // incerto
  c = Core.updateConceptAfterAttempt(c, at("23", true, 3));
  assert.equal(c.srs.intervalDays, 3); // abbastanza sicuro
  assert.equal(c.srs.dueDate, "2026-12-26");
  c = Core.updateConceptAfterAttempt(c, at("26", true, 4));
  assert.equal(c.srs.intervalDays, 7); // sicuro
  c = Core.updateConceptAfterAttempt(c, at("28", true, 4));
  assert.equal(c.srs.intervalDays, 14);
  assert.ok(["consolidato", "padroneggiato"].includes(c.state));
  c = Core.updateConceptAfterAttempt(c, at("29", true, 4));
  assert.equal(c.srs.intervalDays, 30);
  assert.equal(c.state, "padroneggiato");
  const lapsesBefore = c.srs.lapses;
  c = Core.updateConceptAfterAttempt(c, at("30", false, 4));
  assert.equal(c.srs.lapses, lapsesBefore + 1);
  assert.equal(c.srs.intervalDays, 1);
  assert.equal(c.state, "fragile");
});

test("P1 diagnosi: 14 attività, materie+inglese/informatica, seeding prudente", () => {
  const state = Core.createEmptyState("2026-12-21T09:00:00.000Z");
  const selected = Core.selectDiagnosisQuestions(questions, state, seededRng(7));
  assert.equal(selected.length, 14);
  assert.equal(new Set(selected.map((q) => q.conceptId)).size, 14);
  const counts = {};
  selected.forEach((q) => { counts[q.subject] = (counts[q.subject] || 0) + 1; });
  assert.deepEqual(counts, Core.DIAGNOSIS_DISTRIBUTION);
  // esiti: corretto sicuro in diagnosi non è padronanza definitiva
  const attempts = selected.map((q) => ({ questionId: q.id, conceptId: q.conceptId, correct: true, confidence: 4, diagnostic: true, answeredAt: "2026-12-21T10:00:00.000Z", durationMs: 20000 }));
  attempts.forEach((a) => { state.concepts[a.conceptId] = Core.updateConceptAfterAttempt(state.concepts[a.conceptId], a); });
  Object.values(state.concepts).forEach((c) => {
    assert.equal(c.state, "da-verificare");
    assert.ok(c.mastery <= 0.45);
    assert.equal(c.srs.intervalDays, 3);
  });
  const summary = Core.summarizeDiagnosis(attempts, questions);
  assert.equal(summary.total, 14);
  assert.equal(summary.bySubject.length, 7);
  assert.match(summary.note, /non è un esame/);
  // ripetibile: seconda selezione senza duplicati interni
  const again = Core.selectDiagnosisQuestions(questions, state, seededRng(99));
  assert.equal(new Set(again.map((q) => q.conceptId)).size, 14);
});

function assertMissionShape(mission, minutes) {
  const preset = Core.MISSION_PRESETS[minutes];
  const questionItems = mission.items.filter((i) => i.kind === "question");
  const caseItems = mission.items.filter((i) => i.kind === "case");
  assert.equal(new Set(questionItems.map((i) => i.conceptId)).size, questionItems.length, "concetti duplicati in missione");
  assert.equal(caseItems.length, preset.cases);
  assert.equal(mission.items.length, preset.reviews + preset.newFragile + preset.traps + preset.english + preset.cases);
}

test("P1 missione scenari: vuoto, arretrati con tetto/redistribuzione", () => {
  // vuoto, tutti i preset
  const empty = Core.createEmptyState("2026-12-21T09:00:00.000Z");
  [5, 10, 15, 20].forEach((minutes) => {
    const mission = Core.buildMission({ questions, cases: casesAll, state: empty, dateKey: "2026-12-21", minutes, rng: seededRng(minutes) });
    assertMissionShape(mission, minutes);
  });
  const m15 = Core.buildMission({ questions, cases: casesAll, state: empty, dateKey: "2026-12-21", minutes: 15, rng: seededRng(1) });
  assert.equal(m15.composition.inglese, 1);
  assert.equal(m15.composition["mini-caso"], 1);
  assert.equal(m15.composition.trabocchetto, 2);
  // arretrati: 40 concetti scaduti, tetto 6 ripassi in missione 15, resto redistribuito
  const backlog = Core.createEmptyState("2026-12-01T09:00:00.000Z");
  questions.slice(0, 40).forEach((q, i) => {
    backlog.concepts[q.conceptId] = { ...Core.blankConcept(q.conceptId), state: "fragile", attempts: 1, wrong: 1, lastOutcome: "wrong", needsReview: true, srs: { intervalDays: 1, dueDate: Core.addDaysToDateKey("2026-12-21", -(i % 10) - 1), lapses: i % 3, streak: 0 } };
  });
  const queue = Core.planReviewQueue(backlog, questions, "2026-12-21", 6);
  assert.equal(queue.totalDue, 40);
  assert.equal(queue.today.length, 6);
  assert.equal(queue.deferred.length, 34);
  assert.ok(queue.deferred.every((d) => d.suggestedDate > "2026-12-21"));
  const missionBacklog = Core.buildMission({ questions, cases: casesAll, state: backlog, dateKey: "2026-12-21", minutes: 15, rng: seededRng(3) });
  assertMissionShape(missionBacklog, 15);
  assert.equal(missionBacklog.composition.ripasso, 6);
  assert.equal(missionBacklog.deferredReviews, 34);
});

test("P1 statistiche, padronanza, calibrazione, readiness prudente, piano/settimana/serie", () => {
  const state = Core.createEmptyState("2026-12-21T09:00:00.000Z");
  let stats = Core.computeStats(state, questions, casesAll, "2026-12-21");
  assert.equal(stats.stateCounts.nuovo, questions.length);
  assert.equal(stats.readiness.level, "dati-insufficienti");
  assert.equal(stats.accuracyHistorical, null);
  // attività: sicuro ma spesso errato -> calibrazione da correggere
  for (let i = 0; i < 10; i += 1) {
    const q = questions[i];
    const attempt = { attemptId: `a${i}`, questionId: q.id, conceptId: q.conceptId, correct: i < 3, confidence: 4, mode: "mission", answeredAt: "2026-12-21T10:00:00.000Z", durationMs: 60000 };
    state.attempts.push(attempt);
    state.concepts[q.conceptId] = Core.updateConceptAfterAttempt(state.concepts[q.conceptId], attempt);
  }
  stats = Core.computeStats(state, questions, casesAll, "2026-12-21");
  assert.equal(stats.accuracyHistorical, 0.3);
  assert.match(stats.calibrationNote, /più sicuro di quanto sei/);
  assert.ok(stats.weakTopics.length > 0);
  assert.equal(stats.bySubject.length, 7);
  // piano con data obiettivo
  state.profile.dailyGoalMinutes = 15;
  state.profile.weeklyGoalDays = 6;
  state.profile.targetDate = "2027-01-20";
  const plan = Core.buildStudyPlan(state, questions, "2026-12-21");
  assert.equal(plan.minutes, 15);
  assert.equal(plan.weeklyMinutes, 90);
  assert.equal(plan.daysToTarget, 30);
  assert.ok(plan.suggestedNewPerDay >= 1);
  assert.equal(plan.week.length, 7);
  assert.equal(plan.week[0].name, "Lun");
  assert.ok(plan.nextAction.label.length > 0);
  // serie con riposo settimanale non punitivo: 6 giorni studiati, oggi riposo
  const streakState = Core.createEmptyState("2026-12-14T09:00:00.000Z");
  ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19"].forEach((d, i) => {
    streakState.missions.push({ id: `m${i}`, dateKey: d, status: "completed", completedAt: `${d}T10:00:00.000Z` });
  });
  const streak = Core.computeStudyStreak(streakState, "2026-12-20", 6); // domenica, riposo
  assert.equal(streak.weekCount, 6);
  assert.equal(streak.restDayEarned, true);
  assert.ok(streak.streak >= 6);
});

test("P1 lessons 7 dispense aggiornate, link sezione e mappe complete", () => {
  const lessonsP0 = readJson("data/lessons.json");
  const normP0 = Core.normalizeLessons(lessonsP0);
  assert.equal(normP0.dispense.length, 7);
  assert.ok(normP0.manualSections.length >= 5);
  const tulpsQ = questions.find((q) => q.subject === "tulps");
  const fallback = Core.findLessonForQuestion(tulpsQ, lessonsP0);
  assert.ok(fallback && fallback.href && fallback.href.includes(".pdf#page="));
  assert.equal(fallback.exact, true); assert.match(fallback.href, /#page=\d+$/);
  // schema arricchito con 7 dispense e riferimenti espliciti
  const enriched = {
    version: 2,
    manual: { title: "Prontuario", sections: [{ id: "man-tulps", anchor: "man-tulps", title: "TULPS", subject: "tulps", items: ["Art. 138"], conceptIds: [tulpsQ.conceptId] }] },
    dispense: [
      { id: "d1", title: "TULPS e D.M. 269/2010", file: "dispense/dispensa-1-tulps-dm269.pdf", subject: "tulps", sections: [{ id: "qualifica", anchor: "qualifica", title: "Qualifica GPG", page: 4, conceptIds: [tulpsQ.conceptId], questionIds: [tulpsQ.id], caseIds: [casesAll[0].id] }] },
      { id: "d2", title: "Diritto penale", file: "dispense/dispensa-2-diritto-penale.pdf", subject: "penale", sections: [] },
      { id: "d3", title: "TUEL", file: "dispense/dispensa-3-tuel-enti-locali.pdf", subject: "tuel" },
      { id: "d4", title: "Amministrativo", file: "dispense/dispensa-4-diritto-amministrativo.pdf", subject: "amministrativo" },
      { id: "d5", title: "Privacy", file: "dispense/dispensa-5-privacy-videosorveglianza.pdf", subject: "privacy" },
      { id: "d6", title: "Inglese operativo", file: "dispense/dispensa-6-inglese.pdf", subject: "inglese", sections: [{ id: "accessi", title: "Controllo accessi", page: 2, conceptIds: [] }] },
      { id: "d7", title: "Informatica", file: "dispense/dispensa-7-informatica.pdf", subject: "informatica" }
    ]
  };
  const norm = Core.normalizeLessons(enriched);
  assert.equal(norm.dispense.length, 7);
  const exact = Core.findLessonForQuestion(tulpsQ, enriched);
  assert.equal(exact.exact, true);
  assert.equal(exact.sectionTitle, "Qualifica GPG");
  assert.equal(exact.href, "dispense/dispensa-1-tulps-dm269.pdf#page=4");
  const englishQ = questions.find((q) => q.subject === "inglese");
  const englishLesson = Core.findLessonForQuestion(englishQ, enriched);
  assert.equal(englishLesson.title, "Inglese operativo");
  const qmap = readJson("data/question-lesson-map.json");
  const cmap = readJson("data/case-lesson-map.json");
  assert.equal(qmap.count, questions.length); assert.equal(cmap.count, casesAll.length);
  assert.ok(questions.every((q) => q.lessonRef === qmap.map[q.id].lessonRef));
  assert.ok(casesAll.every((c) => c.lessonRef === cmap.map[c.id].lessonRef));
  assert.ok(normP0.dispense.reduce((n,d)=>n+d.sections.length,0) >= 7);
  // campi assenti: nessun crash
  assert.equal(Core.findLessonForQuestion(tulpsQ, {}), null);
  assert.deepEqual(Core.normalizeLessons(null).dispense, []);
});

test("smoke UI P2.3: semplice, 5 voci, nessun benvenuto/tracking", () => {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "assets/app.js"), "utf8");
  assert.match(index, /CagliariGPG P2\.3\.1 — Semplice/);
  assert.match(index, /P2\.3\.1 · semplice · offline/);
  assert.match(index, /0\/43 lezioni fatte · 43 rimaste/);
  assert.match(index, /Nuova lezione/);
  assert.match(index, /Pausa ed esci — è salvato/);
  assert.match(index, /Salva una copia dei progressi/);
  assert.match(index, /Prova iniziale facoltativa/);
  assert.match(index, /Prova orale: estrai una domanda/);
  assert.doesNotMatch(index, /Missione di oggi|Missione quotidiana|6 giorni a settimana|onboarding|Conferma ripartenza|vecchi progressi|Importazione facoltativa/i);
  assert.match(index, /manifest\.webmanifest/);
  assert.match(index, /Installa/);
  assert.doesNotMatch(app, /analytics|gtag|fetch\(["']https?:/);
  assert.doesNotMatch(app, /Notification\.requestPermission|serviceWorker.*push/);
  assert.match(app, /cagliari_gpg_state/);
  assert.match(app, /initializeStoredState/);
  assert.doesNotMatch(app, /preexistingStateDetected|freshStartConfirmedAt|renderOnboarding|legacy-map/);
  assert.match(app, /Segnala possibile errore/);
  assert.match(app, /MediaRecorder/);
  assert.match(app, /mai upload|mai caricata/);
});


/* ================= P2 ================= */
test("P2.3 schemi precedenti rifiutati; merge copia nuova orale/casi/impostazioni prova/punti", () => {
  for (const schemaVersion of [2, 3, 4, 5]) {
    const old = Core.createEmptyState("2026-12-22T09:00:00.000Z");
    old.schemaVersion = schemaVersion;
    assert.throws(() => Core.migrateState(old, "2026-12-22T09:00:00.000Z"), /versione precedente/);
  }
  const incoming = Core.createEmptyState("2026-12-22T09:00:00.000Z");
  incoming.attempts.push({ attemptId: "a1", questionId: questions[0].id, conceptId: questions[0].conceptId, correct: true, confidence: 4, answeredAt: "2026-12-22T09:00:00.000Z", durationMs: 1000 });
  incoming.oralSessions.push({ id: "oral-1", kind: "materia", prompt: { title: "T" }, result: { percent: 0.8 }, completedAt: "2026-12-22T10:00:00.000Z", nextReviewDate: "2026-12-28" });
  incoming.branchingCaseRuns.push({ id: "br-1", caseId: cases[0].id, title: cases[0].title, status: "completed", result: { percent: 1, criticalCount: 0 }, criticalErrors: [], completedAt: "2026-12-22T11:00:00.000Z" });
  incoming.customExamProfiles.push(Core.normalizeExamProfile({ profileId: "mio", label: "Mio", questionCount: 15, durationMinutes: 18, passingScore: 10.5, distribution: { tulps: 4, penale: 3, tuel: 2, amministrativo: 2, privacy: 2, inglese: 1, informatica: 1 }, updatedAt: "2026-12-22T10:00:00.000Z" }));
  incoming.selectedExamProfileId = "mio";
  const awarded = Core.awardXp(incoming, { type: "mission", sourceKey: "2026-12-22", reason: "Sessione completata" }, "2026-12-22T12:00:00.000Z");
  const merged = Core.mergeBackupState(Core.createEmptyState(), awarded.state, "2026-12-22T13:00:00.000Z");
  const mergedTwice = Core.mergeBackupState(merged, awarded.state, "2026-12-22T14:00:00.000Z");
  assert.equal(mergedTwice.oralSessions.length, 1);
  assert.equal(mergedTwice.branchingCaseRuns.length, 1);
  assert.equal(mergedTwice.customExamProfiles.length, 1);
  assert.equal(mergedTwice.selectedExamProfileId, "mio");
  assert.equal(mergedTwice.gamification.xp, awarded.state.gamification.xp);
  assert.equal(mergedTwice.attempts.length, 1);
  assert.equal(mergedTwice.schemaVersion, 6);
});

test("P2 profili esame: preset, inglese/informatica separabili/escludibili, penalità, validazione banca", () => {
  const presetsDoc = readJson("data/exam-profiles.json");
  assert.equal(presetsDoc.presets.length, 3);
  presetsDoc.presets.forEach((preset) => {
    const validation = Core.validateExamProfile(preset, questions);
    assert.equal(validation.ok, true, `${preset.presetId}: ${validation.errors.join(" ")}`);
    assert.equal(Object.values(preset.distribution).reduce((a, b) => a + b, 0), preset.questionCount);
  });
  assert.deepEqual(Core.EXAM_PROFILE_PRESETS.map((p) => p.presetId), ["breve", "standard", "intensivo"]);
  // Esclusione inglese/informatica
  const noLang = Core.normalizeExamProfile({ label: "Senza inglese/informatica", questionCount: 20, durationMinutes: 25, passingScore: 14, distribution: { tulps: 5, penale: 5, tuel: 4, amministrativo: 3, privacy: 3, inglese: 0, informatica: 0 } });
  assert.equal(Core.validateExamProfile(noLang, questions).ok, true);
  const selected = Core.selectSimulationQuestions(questions, noLang, seededRng(5));
  assert.equal(selected.length, 20);
  assert.ok(selected.every((q) => !["inglese", "informatica"].includes(q.subject)));
  // Penalità funzionanti: corretta +1, errata -0.25, vuota 0
  const penaltyProfile = { ...noLang, pointsCorrect: 1, pointsWrong: -0.25, pointsBlank: 0, passingScore: 14 };
  const answers = {};
  selected.slice(0, 14).forEach((q) => { answers[q.id] = q.correctOptionId; });
  selected.slice(14, 18).forEach((q) => { answers[q.id] = q.options.find((o) => o.id !== q.correctOptionId).id; });
  const scored = Core.scoreSimulation({ questionIds: selected.map((q) => q.id), answers }, questions, penaltyProfile);
  assert.equal(scored.score, 13); // 14 - 4*0.25
  assert.equal(scored.passed, false);
  assert.equal(scored.penaltyTotal, -1);
  assert.equal(scored.maxScore, 20);
  assert.ok(scored.bySubject.every((row) => typeof row.score === "number"));
  // Validazioni
  const badSum = Core.validateExamProfile({ ...noLang, questionCount: 21 }, questions);
  assert.equal(badSum.ok, false);
  const tooMany = Core.validateExamProfile({ label: "Troppo", questionCount: 100, durationMinutes: 60, passingScore: 70, distribution: { tulps: 100, penale: 0, tuel: 0, amministrativo: 0, privacy: 0, inglese: 0, informatica: 0 } }, questions);
  assert.equal(tooMany.ok, false);
  assert.match(tooMany.errors.join(" "), /insufficiente/);
  const officialNoSource = Core.validateExamProfile({ ...noLang, status: "ufficiale", source: "", sourceDate: null }, questions);
  assert.equal(officialNoSource.ok, false);
  const official = Core.validateExamProfile({ ...noLang, status: "ufficiale", source: "Avviso ufficiale di prova (fixture)", sourceDate: "2026-12-21", instructions: "Fixture" }, questions);
  assert.equal(official.ok, true);
  // Import/export profilo + snapshot storico
  const exported = Core.makeExamProfileExport(penaltyProfile, "2026-12-21T10:00:00.000Z");
  const imported = Core.parseExamProfileImport(JSON.parse(JSON.stringify(exported)));
  assert.equal(imported.pointsWrong, -0.25);
  assert.equal(imported.distribution.inglese, 0);
  assert.throws(() => Core.parseExamProfileImport({ format: "altro" }));
  const snapshot = Core.examProfileSnapshot(imported, "2026-12-21T11:00:00.000Z");
  assert.equal(snapshot.snapshotAt, "2026-12-21T11:00:00.000Z");
  // Profilo legacy combinato P1 resta selezionabile
  const legacySelected = Core.selectSimulationQuestions(questions, profile, seededRng(11));
  assert.equal(legacySelected.length, profile.questionCount);
  // Risoluzione profilo scelto
  const state = Core.createEmptyState();
  state.customExamProfiles.push(imported);
  state.selectedExamProfileId = imported.profileId;
  assert.equal(Core.resolveExamProfile(state, presetsDoc.presets, profile).profile.profileId, imported.profileId);
});

test("P2 urna orale: estrazioni, timer, rubrica, errori critici, riprogramma deboli, simulazione completa", () => {
  const state = Core.createEmptyState("2026-12-21T09:00:00.000Z");
  ["materia", "domanda", "caso", "inglese", "informatica"].forEach((kind) => {
    const prompt = Core.drawOralPrompt({ questions, cases, state, kind, subject: kind === "materia" ? "tulps" : null, rng: seededRng(kind.length) });
    assert.ok(prompt.prompt.length > 10, kind);
    assert.ok(prompt.outline.length >= 4);
    assert.ok(prompt.modelAnswer.length > 5);
    if (kind === "inglese") assert.equal(prompt.subject, "inglese");
    if (kind === "informatica") assert.equal(prompt.subject, "informatica");
    if (kind === "caso") assert.ok(prompt.caseId);
    if (kind === "materia") assert.equal(prompt.subject, "tulps");
  });
  assert.deepEqual(Core.normalizeOralTimers({ oralPrepMinutes: 99, oralExposureMinutes: 1 }), { prepMinutes: 5, exposureMinutes: 3 });
  assert.deepEqual(Core.normalizeOralTimers({}), { prepMinutes: 2, exposureMinutes: 4 });
  const weakScore = Core.scoreOralRubric({ contenuto: 2, struttura: 2, terminologia: 2, sicurezzaLegalita: 2, comunicazione: 2 }, [true]);
  assert.equal(weakScore.weak, true);
  assert.equal(weakScore.nextReviewDays, 1);
  const prompt = Core.drawOralPrompt({ questions, cases, state, kind: "materia", subject: "penale", rng: seededRng(3) });
  const applied = Core.applyOralSession(state, {
    prompt, rubric: { contenuto: 2, struttura: 3, terminologia: 2, sicurezzaLegalita: 1, comunicazione: 3 },
    criticalErrorsChecked: [true], attemptedAt: "2026-12-21T10:00:00.000Z", revealedAt: "2026-12-21T10:05:00.000Z",
    selfNotes: "Da ripassare", audio: { recorded: true, durationSeconds: 120 }
  }, "2026-12-21T10:10:00.000Z");
  assert.equal(applied.state.oralSessions.length, 1);
  assert.equal(applied.session.nextReviewDate, "2026-12-22");
  assert.equal(applied.session.audio.stored, "solo-sessione-locale-non-nel-backup");
  const concept = applied.state.concepts[prompt.conceptId];
  assert.equal(concept.oralWeak, true);
  assert.equal(concept.needsReview, true);
  assert.equal(concept.srs.dueDate, "2026-12-22");
  // Simulazione completa: 5 materie + caso + inglese + informatica
  const built = Core.buildOralSimulation({ questions, cases, state, rng: seededRng(21) });
  assert.equal(built.sections.length, 8);
  assert.deepEqual(built.sections.map((s) => s.sectionId), ["materia-tulps", "materia-penale", "materia-tuel", "materia-amministrativo", "materia-privacy", "caso", "inglese", "informatica"]);
  const fullRubric = { contenuto: 5, struttura: 5, terminologia: 5, sicurezzaLegalita: 5, comunicazione: 5 };
  const halfRubric = { contenuto: 2.5, struttura: 2.5, terminologia: 2.5, sicurezzaLegalita: 2.5, comunicazione: 2.5 };
  const scored = Core.scoreOralSimulation(built.sections.map((section) => ({
    sectionId: section.sectionId, label: section.label,
    rubric: section.sectionId === "inglese" ? fullRubric : section.sectionId === "informatica" ? halfRubric : fullRubric,
    criticalErrorsChecked: []
  })));
  assert.equal(scored.mainReferenceScore30, 30);
  assert.equal(scored.increments.inglese, 1.5); // max riferimento
  assert.equal(scored.increments.informatica, 0.75);
  assert.equal(scored.increments.maxEach, 1.5);
  assert.match(scored.note, /Non è una previsione/);
});

test("P2 casi a bivi: schema nativo, fallback rubrica, dimensioni, debrief, errori critici", () => {
  const nativeCase = {
    id: "case-native-fixture", title: "Fixture bivi", scenario: "Scenario", solution: "Soluzione", subject: "operativo",
    keyPoints: ["Punto A"], criticalErrors: ["Errore X"], sources: [],
    branching: { startNodeId: "n1", nodes: [
      { id: "n1", title: "Bivio 1", prompt: "Che fai?", choices: [
        { id: "ok", label: "Azione corretta", nextNodeId: "n2", feedback: "Bene", scores: { sicurezza: 2, legalita: 2, comunicazione: 2, documentazione: 2 } },
        { id: "ko", label: "Azione critica", nextNodeId: "n2", feedback: "Male", criticalError: "Errore X", scores: { sicurezza: 0, legalita: 0, comunicazione: 0, documentazione: 0 } }
      ] },
      { id: "n2", title: "Bivio 2", prompt: "E poi?", choices: [
        { id: "fine", label: "Annoti e allerti", nextNodeId: null, feedback: "Ottimo", scores: { sicurezza: 2, legalita: 2, comunicazione: 1, documentazione: 2 } }
      ] }
    ] }
  };
  const normalized = Core.normalizeBranchingCase(nativeCase);
  assert.equal(normalized.valid, true);
  assert.equal(normalized.synthesized, false);
  let run = Core.startBranchingRun(nativeCase, "2026-12-21T10:00:00.000Z");
  run = Core.chooseBranch(run, nativeCase, "ko", "2026-12-21T10:01:00.000Z").run;
  assert.equal(run.currentNodeId, "n2");
  run = Core.chooseBranch(run, nativeCase, "fine", "2026-12-21T10:02:00.000Z").run;
  assert.equal(run.status, "completed");
  assert.equal(run.result.criticalCount, 1);
  assert.equal(run.result.dimensions.length, 4);
  assert.deepEqual(run.result.dimensions.map((d) => d.id), ["sicurezza", "legalita", "comunicazione", "documentazione"]);
  assert.match(run.debrief.note, /errore critico/);
  assert.throws(() => Core.chooseBranch(run, nativeCase, "fine"));
  // Fallback dalla rubrica su caso reale senza branching nativo
  const realCase = { ...cases.find((c) => (c.keyPoints || []).length >= 2 && (c.criticalErrors || []).length >= 1) }; delete realCase.branching; // P2.1: tutti i casi reali hanno bivi nativi; fallback provato su copia senza branching
  const synth = Core.normalizeBranchingCase(realCase);
  assert.equal(synth.valid, true);
  assert.equal(synth.synthesized, true);
  let synthRun = Core.startBranchingRun(realCase, "2026-12-21T10:00:00.000Z");
  while (synthRun.status === "in-progress") {
    synthRun = Core.chooseBranch(synthRun, realCase, "corretta").run;
  }
  assert.equal(synthRun.result.percent, 0.875); // focus 2 + altre dimensioni 1 su max 2
  assert.equal(synthRun.result.criticalCount, 0);
  // Caso senza rubrica sufficiente: resta consultabile, niente bivi inventati
  assert.equal(Core.normalizeBranchingCase({ id: "x", title: "X", keyPoints: [], criticalErrors: [] }), null);
  assert.throws(() => Core.startBranchingRun({ id: "x", title: "X", keyPoints: [], criticalErrors: [] }));
});

test("P2 gamification: XP anti-abuso/tetti/diminishing, gradi, badge, mappa, missioni settimanali, recupero, sfide", () => {
  let state = Core.createEmptyState("2026-12-21T08:00:00.000Z");
  const at = (time) => `2026-12-21T${time}:00.000Z`;
  // No reveal / retry / troppo rapido
  assert.equal(Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, revealedBeforeAnswer: true, durationMs: 5000 }, at("09:00")).awarded, 0);
  assert.equal(Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, immediateRetry: true, durationMs: 5000 }, at("09:00")).awarded, 0);
  assert.equal(Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, durationMs: 500 }, at("09:00")).awarded, 0);
  let result = Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, trap: true, wasDue: true, durationMs: 20000 }, at("09:00"));
  assert.equal(result.awarded, 15); // 10 + trabocchetto 2 + ripasso dovuto 3
  state = result.state;
  // Ripetizione immediata entro 10 minuti
  assert.equal(Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, durationMs: 20000 }, at("09:05")).awarded, 0);
  // Diminishing: 50%, 25%, poi 0
  result = Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, durationMs: 20000 }, at("09:20"));
  assert.equal(result.awarded, 5); state = result.state;
  result = Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, durationMs: 20000 }, at("09:40"));
  assert.equal(result.awarded, 2); state = result.state;
  assert.equal(Core.awardXp(state, { type: "question", sourceKey: "c1", correct: true, durationMs: 20000 }, at("10:00")).awarded, 0);
  // Tetto giornaliero
  let capState = Core.createEmptyState("2026-12-21T08:00:00.000Z");
  for (let i = 0; i < 20; i += 1) {
    capState = Core.awardXp(capState, { type: "question", sourceKey: `cap-${i}`, correct: true, durationMs: 20000 }, at("11:00")).state;
  }
  assert.equal(capState.gamification.xp, Core.XP_DAILY_CAP);
  // Gradi
  assert.equal(Core.rankForXp(0).current.id, "recluta");
  assert.equal(Core.rankForXp(100).current.id, "aspirante");
  assert.equal(Core.rankForXp(2500).next, null);
  // Badge + mappa
  const badgeState = Core.createEmptyState("2026-12-21T08:00:00.000Z");
  badgeState.missions.push({ id: "m1", dateKey: "2026-12-21", status: "completed", completedAt: "2026-12-21T10:00:00.000Z" });
  badgeState.oralSessions.push({ id: "o1", prompt: { title: "T" }, result: { percent: 0.8 }, completedAt: "2026-12-21T11:00:00.000Z" });
  questions.filter((q) => ["tulps", "penale", "tuel", "amministrativo"].includes(q.subject)).forEach((q) => {
    badgeState.concepts[q.conceptId] = { conceptId: q.conceptId, state: "consolidato", attempts: 4, correct: 4, wrong: 0, confidenceSum: 16, srs: { intervalDays: 14, dueDate: "2027-01-04", lapses: 0, streak: 3 } };
  });
  const badgeResult = Core.evaluateBadges(badgeState, { questions, cases }, "2026-12-21T12:00:00.000Z");
  assert.ok(badgeResult.badges.find((b) => b.id === "prima-missione").unlocked);
  assert.ok(badgeResult.badges.find((b) => b.id === "prima-orale").unlocked);
  assert.ok(badgeResult.badges.find((b) => b.id === "mappa-cagliari").unlocked);
  const places = Core.evaluateMap(badgeResult.state, questions);
  assert.equal(places.length, 8);
  assert.ok(places.filter((place) => place.unlocked).length >= 4);
  assert.ok(places.every((place) => place.label && place.module));
  // Missioni settimanali + riscossione idempotente
  const weeklyState = Core.createEmptyState("2026-12-21T08:00:00.000Z");
  ["2026-12-21", "2026-12-22", "2026-12-23"].forEach((day, i) => {
    weeklyState.missions.push({ id: `wm${i}`, dateKey: day, status: "completed", completedAt: `${day}T10:00:00.000Z` });
  });
  const weekly = Core.weeklyMissions(weeklyState, "2026-12-21");
  const missioni = weekly.find((m) => m.id.endsWith(":missioni"));
  assert.equal(missioni.complete, true);
  const claimed = Core.claimWeeklyMission(weeklyState, missioni.id, "2026-12-23T12:00:00.000Z");
  assert.equal(claimed.awarded, 30);
  assert.equal(Core.claimWeeklyMission(claimed.state, missioni.id, "2026-12-23T13:00:00.000Z").awarded, 0);
  // Recupero serie: 1/settimana, niente futuro, niente senza studio precedente
  const streakState = Core.createEmptyState("2026-12-14T08:00:00.000Z");
  streakState.missions.push({ id: "s1", dateKey: "2026-12-19", status: "completed", completedAt: "2026-12-19T10:00:00.000Z" });
  streakState.missions.push({ id: "s2", dateKey: "2026-12-21", status: "completed", completedAt: "2026-12-21T10:00:00.000Z" });
  const recovered = Core.useStreakRecovery(streakState, "2026-12-20", "2026-12-21T12:00:00.000Z");
  assert.equal(recovered.applied, true);
  assert.equal(Core.useStreakRecovery(recovered.state, "2026-12-20", "2026-12-21T12:00:00.000Z").applied, false);
  assert.equal(Core.useStreakRecovery(streakState, "2026-12-25", "2026-12-21T12:00:00.000Z").applied, false);
  assert.equal(Core.useStreakRecovery(Core.createEmptyState(), "2026-12-20", "2026-12-21T12:00:00.000Z").applied, false);
  const streak = Core.computeStudyStreak(recovered.state, "2026-12-21", 6);
  assert.ok(streak.streak >= 2);
  assert.equal(streak.weekCount, 1); // il recupero non conta come giorno studiato (settimana dal 21/12)
  // Sfide locali asincrone
  const created = Core.createChallenge({ title: "Sfida test", type: "quiz", target: 2, subject: "tulps", creator: "Test" }, "2026-12-21T10:00:00.000Z");
  assert.match(created.code, /^GPG2\./);
  const decoded = Core.decodeChallenge(created.code);
  assert.equal(decoded.title, "Sfida test");
  assert.throws(() => Core.decodeChallenge(created.code.slice(0, -1) + (created.code.endsWith("0") ? "1" : "0")));
  const imported = Core.importChallenge(Core.createEmptyState(), created.code, "2026-12-21T11:00:00.000Z");
  assert.equal(imported.applied, true);
  assert.equal(Core.importChallenge(imported.state, created.code, "2026-12-21T12:00:00.000Z").applied, false);
  const tulpsQuestions = questions.filter((q) => q.subject === "tulps").slice(0, 2);
  tulpsQuestions.forEach((q, i) => imported.state.attempts.push({ attemptId: `ch${i}`, questionId: q.id, conceptId: q.conceptId, correct: true, answeredAt: "2026-12-21T12:30:00.000Z" }));
  const evaluation = Core.evaluateChallenge(imported.state, imported.challenge, questions);
  assert.equal(evaluation.progress, 2);
  assert.equal(evaluation.complete, true);
});

test("P2.3 installazione statica: manifest, icone PNG 192/512/maskable, service worker, offline, percorsi relativi", () => {
  const manifest = readJson("manifest.webmanifest");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./index.html");
  assert.equal(manifest.scope, "./");
  const pngSize = (relative) => {
    const buffer = fs.readFileSync(path.join(root, relative));
    assert.equal(buffer.toString("ascii", 1, 4), "PNG");
    return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
  };
  assert.deepEqual(pngSize("assets/icons/icon-192.png"), [192, 192]);
  assert.deepEqual(pngSize("assets/icons/icon-512.png"), [512, 512]);
  assert.deepEqual(pngSize("assets/icons/icon-maskable-512.png"), [512, 512]);
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
  assert.ok(manifest.icons.some((icon) => icon.type === "image/svg+xml"));
  manifest.icons.forEach((icon) => {
    assert.ok(!icon.src.startsWith("/") && !icon.src.startsWith("http"), icon.src);
    assert.ok(fs.existsSync(path.join(root, icon.src)), icon.src);
  });
  const sw = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  assert.match(sw, /CACHE_VERSION = "cagliari-gpg-p2-3-1-v\d+"/);
  ["index.html", "offline.html", "manifest.webmanifest", "assets/app.css", "assets/app.js",
   "data/questions.json", "data/cases.json", "data/lessons.json", "data/exam-profiles.json",
   "assets/icons/icon-192.png", "assets/icons/icon-maskable-512.png"].forEach((asset) => {
    assert.ok(sw.includes(asset), `service worker senza ${asset}`);
    assert.ok(fs.existsSync(path.join(root, asset)), asset);
  });
  assert.match(sw, /lessons\.json/); // PDF dispense data-driven
  assert.match(sw, /SKIP_WAITING/); // update solo dopo conferma
  assert.doesNotMatch(sw, /skipWaiting\(\)\s*;\s*\}\)\(\)\)|push|Notification/);
  const offline = fs.readFileSync(path.join(root, "offline.html"), "utf8");
  assert.match(offline, /offline/i);
  assert.match(offline, /\.\/index\.html/);
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.match(index, /rel="manifest" href="manifest\.webmanifest"/);
  assert.match(index, /worker-src 'self'/);
  assert.match(index, /media-src 'self' blob:/);
  const app = fs.readFileSync(path.join(root, "assets/app.js"), "utf8");
  assert.match(app, /beforeinstallprompt/);
  assert.match(app, /serviceWorker\.register\("service-worker\.js"/);
  assert.match(app, /Aggiorna ora/);
  assert.doesNotMatch(sw, /legacy-map/);
});

test("P2 scala sintetica 460 domande/48 casi: selezione, missione, diagnosi, orale, statistiche", () => {
  const distribution = { tulps: 90, penale: 90, tuel: 80, amministrativo: 80, privacy: 60, inglese: 30, informatica: 30 };
  const synthetic = [];
  Object.entries(distribution).forEach(([subject, count]) => {
    for (let i = 0; i < count; i += 1) {
      synthetic.push({
        id: `q.${subject}-${i}`, conceptId: `${subject}-${i}`, subject, subjectLabel: subject,
        topic: `Argomento ${subject} ${i}`, difficulty: (i % 3) + 1, stem: `Domanda sintetica ${subject} ${i}?`,
        options: [{ id: "a", text: "Corretta" }, { id: "b", text: "Errata 1" }, { id: "c", text: "Errata 2" }, { id: "d", text: "Errata 3" }],
        correctOptionId: "a", explanation: "Spiegazione sintetica.", distractorExplanations: {}, trap: i % 7 === 0,
        sources: [], reviewStatus: "verificato"
      });
    }
  });
  assert.equal(synthetic.length, 460);
  const syntheticCases = Array.from({ length: 48 }, (_, i) => ({
    id: `case-synth-${i}`, title: `Caso sintetico ${i}`, scenario: "Scenario", solution: "Soluzione",
    subject: "operativo", difficulty: 1, keyPoints: ["Punto 1", "Punto 2"], criticalErrors: ["Errore critico"], sources: []
  }));
  const state = Core.createEmptyState("2026-12-21T09:00:00.000Z");
  Core.EXAM_PROFILE_PRESETS.forEach((preset) => {
    assert.equal(Core.validateExamProfile(preset, synthetic).ok, true, preset.presetId);
    const selected = Core.selectSimulationQuestions(synthetic, preset, seededRng(preset.questionCount));
    assert.equal(selected.length, preset.questionCount);
    assert.equal(new Set(selected.map((q) => q.conceptId)).size, preset.questionCount);
  });
  const mission = Core.buildMission({ questions: synthetic, cases: syntheticCases, state, dateKey: "2026-12-21", minutes: 15, rng: seededRng(9) });
  assert.equal(new Set(mission.items.filter((i) => i.kind === "question").map((i) => i.conceptId)).size, mission.items.filter((i) => i.kind === "question").length);
  assert.equal(Core.selectDiagnosisQuestions(synthetic, state, seededRng(4)).length, 14);
  assert.equal(Core.buildOralSimulation({ questions: synthetic, cases: syntheticCases, state, rng: seededRng(6) }).sections.length, 8);
  const stats = Core.computeStats(state, synthetic, syntheticCases, "2026-12-21");
  assert.equal(stats.total, 460);
  assert.equal(stats.casesTotal, 48);
  assert.equal(Core.availableBySubject(synthetic).total, 460);
  syntheticCases.forEach((caseItem) => assert.equal(Core.normalizeBranchingCase(caseItem).valid, true));
});

console.log(`\n${passed} test superati`);
