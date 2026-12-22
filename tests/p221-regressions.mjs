import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const Core = require(path.join(root, "assets/app.js"));
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), "utf8"));
const readText = (p) => fs.readFileSync(path.join(root, p), "utf8");
const lessons = readJson("data/lessons.json");
const questions = readJson("data/questions.json").questions;
const cases = readJson("data/cases.json").cases;
const NOW = "2026-12-22T15:30:00.000Z";
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
function allCorrectState(confidence) {
  const state = Core.createEmptyState(NOW);
  for (const q of questions) {
    let concept = Core.blankConcept(q.conceptId);
    for (let i = 0; i < 3; i += 1) {
      concept = Core.updateConceptAfterAttempt(concept, {
        correct: true, confidence,
        answeredAt: `2026-12-${22 + i}T15:30:00.000Z`, durationMs: 5000
      });
    }
    state.concepts[q.conceptId] = concept;
  }
  cases.forEach((c, i) => state.caseReviews.push({
    id: `case-${i}`, caseId: c.id, rating: "Sicuro, so spiegarlo",
    outcome: "completed", attempted: true, reviewedAt: NOW, mode: "materials"
  }));
  let next = state;
  for (const lesson of Core.computeLessonProgress(next, lessons, questions, cases)) {
    next = Core.markLessonActivity(next, lesson.lessonId, "confirmed", NOW);
  }
  return next;
}

test("P0.1 sicurezza 1/2/3/4: needsReview non intrappola lezioni", () => {
  for (const confidence of [1, 2, 3, 4]) {
    const course = Core.computeCourseProgress(allCorrectState(confidence), lessons, questions, cases, 15);
    assert.equal(course.lessonsCompleted, 43, `confidence ${confidence}`);
    assert.equal(course.lessonsToConsolidate, 0);
    assert.equal(course.conceptsConsolidated, 460);
    assert.equal(course.casesDone, 48);
    assert.equal(course.percent, 100);
    assert.equal(course.estimate.minSessions, 0);
  }
  const concept = Core.updateConceptAfterAttempt(Core.blankConcept(questions[0].conceptId), {
    correct: true, confidence: 3, answeredAt: NOW, durationMs: 5000
  });
  assert.equal(Core.conceptFragile(concept), false);
  assert.equal(Core.conceptShortReview(concept), true);
});

test("P0.1 fragilità vera oltre 25% resta Da consolidare con soglia/eccesso", () => {
  let state = allCorrectState(4);
  const lesson = Core.computeLessonProgress(state, lessons, questions, cases)
    .find((l) => l.totalConcepts >= 8);
  const linked = questions.filter((q) => lesson.conceptIds.includes(q.conceptId));
  linked.slice(0, Math.floor(linked.length / 2)).forEach((q) => {
    state.concepts[q.conceptId] = Core.updateConceptAfterAttempt(state.concepts[q.conceptId], {
      correct: false, confidence: 2, answeredAt: "2026-12-26T15:30:00.000Z", durationMs: 5000
    });
  });
  const after = Core.computeLessonProgress(state, lessons, questions, cases)
    .find((l) => l.lessonId === lesson.lessonId);
  assert.equal(after.status, "da-consolidare");
  assert.ok(after.fragileConcepts > after.fragileAllowed);
  assert.ok(after.fragileExcess > 0);
  assert.ok(after.missing.some((m) => /fragili/i.test(m)));
});

test("P1.1 primo avvio pulito e testi ripartenza/sovrascritta corretti", () => {
  const course = Core.computeCourseProgress(Core.createEmptyState(NOW), lessons, questions, cases, 15);
  assert.equal(course.percent, 0);
  assert.equal(course.lessonsCompleted, 0);
  assert.equal(course.lessonsNotStarted, 43);
  const index = readText("index.html");
  const app = readText("assets/app.js");
  assert.match(index, /Inizia da zero/);
  assert.match(index, /0%, 0\/43 lezioni completate e 43 lezioni da iniziare/);
  assert.doesNotMatch(index, /Hai progressi nella vecchia app|Recupera i progressi/i);
  assert.match(app, /cagliari_gpg_p221_state_v5/);
  assert.match(app, /preexistingStateDetected/);
  assert.match(app, /non sono stati caricati né cancellati/);
  const docs = ["README.md", "GUIDA-AGGIORNAMENTO.md", "CHECKLIST-COLLAUDO.md", "ISTRUZIONI-TABLET-TURNISTA.md"]
    .map(readText).join("\n");
  assert.match(docs, /seadreamsardinia\/cagliari-gpg(?!-concorso)/);
  assert.match(docs, /https:\/\/seadreamsardinia\.github\.io\/cagliari-gpg\//);
  assert.match(docs, /cagliari-gpg-concorso[\s\S]{0,160}eliminat/i);
  assert.match(docs, /solo dopo/i);
  assert.doesNotMatch(docs, /da sovrascrivere: \*\*`seadreamsardinia\/cagliari-gpg-concorso`|sovrascrittura in `seadreamsardinia\/cagliari-gpg-concorso`|non toccare.*cagliari-gpg-concorso|vecchia app.*intatta/i);
});

test("P1.2 stima realistica, sopra floor matematico e monotona", () => {
  const empty = Core.createEmptyState(NOW);
  const estimates = Object.fromEntries(Core.SESSION_MINUTES.map((m) => [
    m, Core.computeCourseProgress(empty, lessons, questions, cases, m).estimate
  ]));
  assert.equal(estimates[15].mathematicalFloor, 66);
  assert.ok(estimates[15].minSessions >= 66 && estimates[15].maxSessions >= estimates[15].minSessions);
  for (const m of Core.SESSION_MINUTES) assert.ok(estimates[m].minSessions >= estimates[m].mathematicalFloor);
  let progressed = Core.createEmptyState(NOW);
  const first = Core.computeLessonProgress(progressed, lessons, questions, cases)[0];
  questions.filter((q) => first.conceptIds.includes(q.conceptId)).forEach((q) => {
    progressed.concepts[q.conceptId] = Core.updateConceptAfterAttempt(Core.blankConcept(q.conceptId), {
      correct: true, confidence: 4, answeredAt: NOW, durationMs: 5000
    });
  });
  progressed = Core.markLessonActivity(progressed, first.lessonId, "confirmed", NOW);
  const after = Core.computeCourseProgress(progressed, lessons, questions, cases, 15).estimate;
  assert.ok(after.maxSessions <= estimates[15].maxSessions);
  assert.ok(after.workUnits < estimates[15].workUnits);
});

test("P1.3 tetto ripassi sostanziale e nessun ripasso dovuto coerente", () => {
  const due = Core.createEmptyState(NOW);
  questions.slice(0, 40).forEach((q) => {
    due.concepts[q.conceptId] = Core.updateConceptAfterAttempt(Core.blankConcept(q.conceptId), {
      correct: false, confidence: 2, answeredAt: "2026-12-20T15:30:00.000Z", durationMs: 5000
    });
  });
  for (const minutes of [5, 15, 30]) {
    const built = Core.buildFreeSession({
      state: due, lessons, questions, cases, minutes, mode: "review",
      dateKey: "2026-12-22", rng: () => 0.5
    });
    assert.ok(built.reviewLikeCount <= built.reviewCap, `${minutes} minuti`);
    const dueItems = built.items.filter((item) => item.conceptId
      && due.concepts[item.conceptId]?.srs?.dueDate <= "2026-12-22");
    assert.ok(dueItems.length <= built.reviewCap);
  }
  const none = Core.buildFreeSession({
    state: Core.createEmptyState(NOW), lessons, questions, cases,
    minutes: 15, mode: "review", dateKey: "2026-12-22"
  });
  assert.deepEqual(none.items, []);
  assert.equal(none.hasDueReviews, false);
  assert.match(none.emptyReason, /Nessun ripasso in scadenza/);
  assert.match(readText("assets/app.js"), /review-start.*disabled|disabled.*review-start/s);
});

test("P1.4 simulazione consegnata non sequestra ripresa; alternative multiple", () => {
  let state = Core.createEmptyState(NOW);
  state.activeSimulation = {
    id: "sim-submitted", status: "submitted", startedAt: NOW,
    questionIds: [questions[0].id], answers: {}, optionOrders: {}
  };
  state = Core.markLessonActivity(state, "d2-s1-qualifiche", "viewed", NOW);
  let target = Core.resumeTarget(state, lessons, questions, cases);
  assert.equal(target.kind, "lesson");
  assert.equal(target.lessonId, "d2-s1-qualifiche");

  state.activeMission = {
    id: "s1", dateKey: "2026-12-22", minutes: 10, status: "in-progress",
    items: [{ kind: "question", questionId: questions[0].id, conceptId: questions[0].conceptId }],
    index: 0, results: {}, startedAt: "2026-12-22T16:00:00.000Z", sessionKind: "free-mixed"
  };
  state.activeDiagnosis = {
    id: "d1", index: 0, startedAt: "2026-12-22T15:00:00.000Z",
    items: [{ questionId: questions[1].id, conceptId: questions[1].conceptId }], results: {}
  };
  target = Core.resumeTarget(state, lessons, questions, cases);
  assert.equal(target.kind, "session");
  assert.ok(target.alternatives.some((a) => a.kind === "diagnosis"));
  assert.ok(target.alternatives.some((a) => a.kind === "lesson"));
  assert.ok(!target.alternatives.some((a) => a.kind === "simulation"));
});

test("P1.5 casi visti/tentati/da ripassare/svolti e peso singolo caso", () => {
  const state = Core.createEmptyState(NOW);
  state.caseReviews.push(
    { id: "seen", caseId: cases[0].id, outcome: "seen", attempted: false, revealedBeforeAttempt: true, reviewedAt: NOW },
    { id: "review", caseId: cases[1].id, outcome: "review", rating: "Da ripassare", attempted: true, reviewedAt: NOW },
    { id: "done", caseId: cases[2].id, outcome: "completed", rating: "Sicuro, so spiegarlo", attempted: true, reviewedAt: NOW }
  );
  state.branchingCaseRuns.push(
    { id: "br-bad", caseId: cases[3].id, status: "completed", result: { percent: 0.4, criticalCount: 1 }, completedAt: NOW },
    { id: "br-good", caseId: cases[4].id, status: "completed", result: { percent: 0.8, criticalCount: 0 }, completedAt: NOW }
  );
  const status = Core.caseStatusById(state);
  assert.equal(status.get(cases[0].id), "seen");
  assert.equal(status.get(cases[1].id), "review");
  assert.equal(status.get(cases[2].id), "completed");
  assert.equal(status.get(cases[3].id), "review");
  assert.equal(status.get(cases[4].id), "completed");
  assert.equal(Core.completedCaseIds(state).size, 2);

  const englishLesson = Core.computeLessonProgress(Core.createEmptyState(NOW), lessons, questions, cases).find((l) => l.subject === "inglese" && l.caseIds.length); const englishCase = cases.find((c) => c.id === englishLesson.caseIds[0]);
  const onlyCase = Core.createEmptyState(NOW);
  onlyCase.caseReviews.push({
    id: "en", caseId: englishCase.id, outcome: "completed",
    rating: "Sicuro, so spiegarlo", attempted: true, reviewedAt: NOW
  });
  const english = Core.computeCourseProgress(onlyCase, lessons, questions, cases, 15)
    .bySubject.find((s) => s.subject === "inglese");
  assert.ok(english.percent <= 2, `singolo caso inglese pesa ${english.percent}%`);
});

test("P1.6 percentuale prudente, conteggi grezzi, niente 100% con residui", () => {
  const empty = Core.computeCourseProgress(Core.createEmptyState(NOW), lessons, questions, cases, 15);
  assert.equal(empty.conceptsNeverSeen, 460);
  assert.equal(empty.conceptsInConsolidation, 0);
  assert.equal(empty.conceptsFragile, 0);
  assert.equal(empty.lessonsNotCompleted, 43);

  const almost = allCorrectState(4);
  delete almost.concepts[questions[0].conceptId];
  almost.caseReviews = almost.caseReviews.slice(0, 47);
  const course = Core.computeCourseProgress(almost, lessons, questions, cases, 15);
  assert.ok(course.percent < 100);
  assert.ok(course.percent <= 99.9);
  assert.equal(course.casesDone, 47);
  assert.ok(course.conceptsNeverSeen >= 1);
});

test("P1.7 snapshot/budget/tetti e backup dimensione", () => {
  const app = readText("assets/app.js");
  assert.match(app, /SNAPSHOT_KEYS/);
  assert.match(app, /corrupt_backup_prev/);
  assert.match(app, /readback|verifica.*rilettura|lastPersistedRawHash/i);
  assert.ok(Core.LIMITS.attempts <= 12000);
  assert.ok(Core.LIMITS.backupWarnBytes <= 8 * 1024 * 1024);
  const state = allCorrectState(4);
  state.attempts = Array.from({ length: 2000 }, (_, i) => ({
    attemptId: `a${i}`, conceptId: questions[i % questions.length].conceptId,
    correct: true, confidence: 4, answeredAt: NOW, durationMs: 1000,
    note: "x".repeat(2000)
  }));
  const trimmed = Core.trimStateToBudget(state, 500000);
  assert.ok(Core.estimateStateBytes(trimmed.state) <= 550000);
  assert.equal(Object.keys(trimmed.state.concepts).length, 460);
  assert.equal(trimmed.state.caseReviews.length, 48);
  assert.match(readText("index.html"), /backup-size/);
});

test("P1.8 sanitizzazione sessione/diagnosi importata", () => {
  const hostile = Core.createEmptyState(NOW);
  hostile.activeMission = {
    id: "bad-session", dateKey: "2026-12-22", minutes: 15, status: "in-progress",
    items: [{ kind: "question", questionId: questions[0].id, conceptId: questions[0].conceptId }],
    index: 60,
    results: {
      0: { questionId: questions[1].id, conceptId: questions[1].conceptId, correct: true },
      1: { questionId: questions[0].id, conceptId: questions[0].conceptId, correct: true },
      99: { questionId: questions[0].id, conceptId: questions[0].conceptId, correct: true }
    },
    answered: 99, correct: 99, startedAt: NOW, sessionKind: "free-mixed"
  };
  hostile.activeDiagnosis = {
    id: "bad-diagnosis", index: 60, startedAt: NOW,
    items: [{ questionId: questions[0].id, conceptId: questions[0].conceptId }],
    results: { 0: { questionId: "inesistente", correct: true }, 5: { questionId: questions[0].id, correct: true } }
  };
  const clean = Core.migrateState(hostile, NOW);
  assert.ok(clean.activeMission.index < clean.activeMission.items.length);
  assert.deepEqual(Object.keys(clean.activeMission.results), []);
  assert.equal(clean.activeMission.answered, 0);
  assert.equal(clean.activeMission.correct, 0);
  assert.ok(clean.activeDiagnosis.index < clean.activeDiagnosis.items.length);
  assert.deepEqual(Object.keys(clean.activeDiagnosis.results), []);
  assert.equal(clean.gamification.xp, 0);
});

test("P1.9 multi-tab: rilettura, merge e annullamento sostituzioni", () => {
  const app = readText("assets/app.js");
  assert.match(app, /function readExternalState/);
  assert.match(app, /mergeBackupState\(state, external\)/);
  assert.match(app, /function commitState/);
  assert.match(app, /Dati aggiornati in un'altra scheda/);
  assert.match(app, /addEventListener\("storage"/);
  assert.match(app, /activeMission.*activeDiagnosis.*activeBranchingCase/s);
  assert.match(app, /isFreshResetState/);
});

test("P1.10 bivi senza riempitivi e inglese TTS/lang coerenti", () => {
  const casesText = readText("data/cases.json");
  assert.equal((casesText.match(/senza attendere indicazioni/g) || []).length, 0);
  assert.equal((casesText.match(/subito, ora/g) || []).length, 0);
  const labels = cases.flatMap((c) => (c.branching?.nodes || []).flatMap((n) => n.choices.map((x) => x.label)));
  const counts = new Map();
  labels.forEach((label) => counts.set(label, (counts.get(label) || 0) + 1));
  assert.ok(Math.max(...counts.values()) <= 3);
  const english = questions.filter((q) => q.subject === "inglese");
  const infos = english.map((q) => Core.englishStemInfo(q));
  assert.ok(infos.some((i) => i.stemLang === "it"));
  assert.ok(infos.some((i) => i.stemLang === "en"));
  assert.ok(infos.filter((i) => !i.hasEnglishAudio).length >= 1);
  infos.filter((i) => i.hasEnglishAudio).forEach((i) => assert.ok(i.ttsText.length > 0));
  assert.equal(Core.englishTextInfo("Please wait here").lang, "en");
  assert.equal(Core.englishTextInfo("Attenda qui per favore").lang, "it");
  assert.match(readText("assets/app.js"), /englishStemInfo\(question\)\.ttsText/);
});

test("P1.11 guida pubblicazione root/residui/deployment/offline/reset", () => {
  const guide = readText("GUIDA-AGGIORNAMENTO.md");
  for (const needle of [
    "seadreamsardinia/cagliari-gpg",
    "https://seadreamsardinia.github.io/cagliari-gpg/",
    "root attuale della P2.1",
    "solo** gli eventuali file/cartelle residui",
    "seadreamsardinia/cagliari-gpg-concorso",
    "index.html",
    "Commit directly to the main branch",
    "pages build and deployment",
    "CagliariGPG — Percorso libero P2.2.1",
    "P2.2.1 · percorso libero · offline",
    "modalità aereo",
    "0%, 0/43",
    "43 da iniziare",
    "solo dopo"
  ]) assert.ok(guide.includes(needle), `guida senza ${needle}`);
  assert.doesNotMatch(guide, /Repository da sovrascrivere: \*\*`seadreamsardinia\/cagliari-gpg-concorso`|cagliari_gpg_quiz|dispensa_1_tulps_dm269/);
  assert.match(guide, /non\*\* va caricata in `seadreamsardinia\/cagliari-gpg-concorso`/);
});

console.log(`\n${passed} regressioni P2.2.1 superate`);
