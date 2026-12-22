import assert from "node:assert/strict";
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
const lessons = Core.normalizeLessons(readJson("data/lessons.json"));
const NOW = "2026-12-22T15:30:00.000Z";
let passed = 0;
function test(name, fn) { fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
function pathLessons(state = Core.createEmptyState(NOW)) {
  return Core.computeLessonProgress(state, lessons, questions, cases);
}
function concept(stateName, correct = 1, wrong = 0) {
  return {
    ...Core.blankConcept("x"), state: stateName, attempts: correct + wrong,
    correct, wrong, lastOutcome: wrong && !correct ? "wrong" : "correct",
    needsReview: stateName === "fragile" || stateName === "da-verificare",
    seenAt: NOW, lastAttemptAt: NOW,
    srs: { intervalDays: 7, dueDate: "2026-12-29", lapses: wrong, streak: correct }
  };
}
function satisfyLesson(state, lesson, { fragile = 0, confirmed = true } = {}) {
  lesson.conceptIds.slice(0, lesson.requiredCoverage).forEach((conceptId, index) => {
    state.concepts[conceptId] = { ...concept(index < fragile ? "fragile" : "consolidato", index < fragile ? 0 : 2, index < fragile ? 1 : 0), conceptId };
  });
  lesson.caseIds.slice(0, lesson.requiredCases).forEach((caseId, index) => {
    state.caseReviews.push({ id: `review-${lesson.lessonId}-${index}`, caseId, rating: "Sicuro, so spiegarlo", reviewedAt: NOW, mode: "mission" });
  });
  if (confirmed) state = Core.markLessonActivity(state, lesson.lessonId, "confirmed", NOW);
  return state;
}

test("P2.2 percorso: 43 lezioni ordinate, 7 materie, stato iniziale onesto", () => {
  const course = Core.computeCourseProgress(Core.createEmptyState(NOW), lessons, questions, cases, 15);
  assert.equal(course.lessonsTotal, 43);
  assert.equal(course.percent, 0);
  assert.equal(course.lessonsRemaining, 43);
  assert.deepEqual(course.bySubject.map((x) => [x.subject, x.lessonsTotal]), [
    ["tulps", 6], ["penale", 7], ["tuel", 6], ["amministrativo", 6],
    ["privacy", 6], ["inglese", 6], ["informatica", 6]
  ]);
  assert.ok(course.lessons.every((lesson) => lesson.status === "da-iniziare"));
  assert.equal(course.nextLesson.order, 1);
});

test("P2.2 criteri: vista e conferma da sole non completano", () => {
  const first = pathLessons()[0];
  let state = Core.markLessonActivity(Core.createEmptyState(NOW), first.lessonId, "viewed", NOW);
  let lesson = pathLessons(state)[0];
  assert.equal(lesson.status, "in-corso");
  assert.equal(lesson.criteria.confirmed, false);
  state = Core.markLessonActivity(state, first.lessonId, "confirmed", NOW);
  lesson = pathLessons(state)[0];
  assert.equal(lesson.criteria.confirmed, true);
  assert.notEqual(lesson.status, "completata");
  assert.ok(lesson.missing.length >= 1);
});

test("P2.2 criteri: copertura 70%, corrette 60%, casi richiesti completano", () => {
  const first = pathLessons()[0];
  assert.equal(first.requiredCoverage, Math.ceil(first.totalConcepts * 0.7));
  let state = satisfyLesson(Core.createEmptyState(NOW), first);
  const lesson = pathLessons(state)[0];
  assert.equal(lesson.status, "completata");
  assert.equal(lesson.progressFraction, 1);
  const synced = Core.syncLessonCompletions(state, lessons, questions, cases, NOW);
  assert.deepEqual(synced.newlyCompleted, [first.lessonId]);
  assert.equal(synced.state.lessonProgress[first.lessonId].completedAt, NOW);
});

test("P2.2 criteri: fragili oltre 25% => da consolidare, conteggio 0,75", () => {
  const first = pathLessons()[0];
  const fragile = Math.floor(first.totalConcepts * 0.25) + 1;
  const state = satisfyLesson(Core.createEmptyState(NOW), first, { fragile });
  const course = Core.computeCourseProgress(state, lessons, questions, cases, 15);
  assert.equal(course.lessons[0].status, "da-consolidare");
  assert.equal(course.lessonsToConsolidate, 1);
  assert.equal(course.lessonsCompleted, 0);
  assert.ok(course.bySubject[0].percent > 0 && course.bySubject[0].percent < 20);
});

test("P2.2 percentuali materia/totale e rimanenti coerenti", () => {
  let state = Core.createEmptyState(NOW);
  const first = pathLessons(state)[0];
  state = satisfyLesson(state, first);
  const course = Core.computeCourseProgress(state, lessons, questions, cases, 15);
  assert.equal(course.lessonsCompleted, 1);
  assert.equal(course.lessonsRemaining, 42);
  assert.equal(course.conceptsTotal, 460);
  assert.equal(course.casesTotal, 48);
  assert.ok(course.percent > 0 && course.percent < 10);
  assert.ok(course.bySubject[0].percent > course.percent);
  assert.equal(course.bySubject.slice(1).every((item) => item.percent === 0), true);
});

test("P2.2 stima sessioni: intervallo e assunzione dichiarata, ritmo reale se disponibile", () => {
  const empty = Core.computeCourseProgress(Core.createEmptyState(NOW), lessons, questions, cases, 15);
  assert.ok(empty.estimate.minSessions > 0);
  assert.ok(empty.estimate.maxSessions >= empty.estimate.minSessions);
  assert.match(empty.estimate.basis, /assunzione esplicita/);
  const state = Core.createEmptyState(NOW);
  for (let i = 0; i < 3; i += 1) {
    state.missions.push({
      id: `done-${i}`, dateKey: "2026-12-22", minutes: 15, status: "completed",
      completedAt: NOW, answered: 20, correct: 15, items: Array.from({ length: 20 }, (_, j) => ({ kind: "question", questionId: `q${j}` }))
    });
  }
  const withPace = Core.computeCourseProgress(state, lessons, questions, cases, 15);
  assert.match(withPace.estimate.basis, /ritmo reale/);
  assert.ok(withPace.estimate.maxSessions < empty.estimate.maxSessions);
});

test("P2.2 nuova lezione e ripresa: prossima, ultima in corso, attività attiva, completo", () => {
  const empty = Core.createEmptyState(NOW);
  let target = Core.resumeTarget(empty, lessons, questions, cases);
  assert.equal(target.kind, "next-lesson");
  assert.match(target.label, /Inizia la prossima lezione/);
  const first = pathLessons(empty)[0];
  const viewed = Core.markLessonActivity(empty, first.lessonId, "viewed", NOW);
  target = Core.resumeTarget(viewed, lessons, questions, cases);
  assert.equal(target.kind, "lesson");
  assert.equal(target.lessonId, first.lessonId);
  const active = Core.createEmptyState(NOW);
  active.activeMission = { id: "s1", dateKey: "2026-12-22", minutes: 10, status: "in-progress", items: [{ kind: "question", questionId: questions[0].id, conceptId: questions[0].conceptId }], index: 0, results: {}, startedAt: NOW, lessonId: first.lessonId, sessionKind: "free-lesson" };
  target = Core.resumeTarget(active, lessons, questions, cases);
  assert.equal(target.kind, "session");
  assert.match(target.label, /Riprendi la sessione interrotta/);
  let complete = Core.createEmptyState(NOW);
  pathLessons(complete).forEach((lesson) => { complete = satisfyLesson(complete, lesson); });
  target = Core.resumeTarget(complete, lessons, questions, cases);
  assert.equal(target.kind, "complete");
});

test("P2.2 sessioni libere 5/10/15/20/30, preset 30, nessun concetto duplicato", () => {
  const state = Core.createEmptyState(NOW);
  const first = pathLessons(state)[0];
  for (const minutes of Core.SESSION_MINUTES) {
    const built = Core.buildFreeSession({ state, lessons, questions, cases, minutes, mode: "lesson", lessonId: first.lessonId, dateKey: "2026-12-22" });
    const questionItems = built.items.filter((item) => item.kind === "question");
    assert.equal(built.minutes, minutes);
    assert.equal(questionItems.length, Core.FREE_SESSION_PRESETS[minutes].questions);
    assert.equal(new Set(questionItems.map((item) => item.conceptId)).size, questionItems.length);
    assert.ok(built.items.filter((item) => item.kind === "case").length <= Core.FREE_SESSION_PRESETS[minutes].cases);
  }
  assert.deepEqual(Core.SESSION_MINUTES, [5, 10, 15, 20, 30]);
  assert.equal(Core.MISSION_PRESETS[30].reviews, 10);
});

test("P2.2 sessioni multiple stesso giorno e nessun blocco calendario", () => {
  let state = Core.createEmptyState(NOW);
  for (let i = 0; i < 3; i += 1) {
    const built = Core.buildFreeSession({ state, lessons, questions, cases, minutes: 5, mode: "mixed", dateKey: "2026-12-22" });
    assert.ok(built.items.length > 0);
    state.missions.push({ id: `free-${i}`, dateKey: "2026-12-22", minutes: 5, status: "completed", completedAt: NOW, sessionKind: "free-mixed", items: [] });
  }
  assert.equal(state.missions.length, 3);
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  assert.doesNotMatch(index, /Missione di oggi|Missione quotidiana|6 giorni a settimana|recupero del giorno|serie da mantenere/i);
});

test("P2.2 ripassi suggeriti con tetto per sessione", () => {
  const state = Core.createEmptyState(NOW);
  questions.slice(0, 30).forEach((q) => {
    state.concepts[q.conceptId] = { ...concept("fragile", 0, 1), conceptId: q.conceptId, srs: { intervalDays: 1, dueDate: "2026-12-20", lapses: 1, streak: 0 } };
  });
  const built = Core.buildFreeSession({ state, lessons, questions, cases, minutes: 5, mode: "review", dateKey: "2026-12-22" });
  assert.ok(built.composition.ripasso <= Core.FREE_SESSION_PRESETS[5].reviews);
  assert.equal(new Set(built.items.filter((i) => i.kind === "question").map((i) => i.conceptId)).size, built.items.filter((i) => i.kind === "question").length);
});

test("P2.2 migrazione P2.1 v4 -> v5 lossless e backup round-trip/merge lezioni", () => {
  const v4 = Core.createEmptyState(NOW);
  v4.schemaVersion = 4; v4.appVersion = "0.3.1-p2.1";
  delete v4.lessonProgress; delete v4.course; delete v4.profile.preferredSessionMinutes;
  v4.profile.dailyGoalMinutes = 20;
  v4.attempts.push({ attemptId: "a1", questionId: questions[0].id, conceptId: questions[0].conceptId, correct: true, answeredAt: NOW });
  const migrated = Core.migrateState(v4, NOW);
  assert.equal(migrated.schemaVersion, 5);
  assert.equal(migrated.appVersion, "0.4.1-p2.2.1");
  assert.equal(migrated.attempts.length, 1);
  assert.equal(migrated.profile.preferredSessionMinutes, 20);
  assert.deepEqual(migrated.lessonProgress, {});
  assert.equal(migrated.course.pathMode, "free");

  const first = pathLessons(migrated)[0];
  const withLesson = Core.markLessonActivity(migrated, first.lessonId, "confirmed", NOW);
  const merged = Core.mergeBackupState(Core.createEmptyState(NOW), withLesson, NOW);
  assert.equal(merged.lessonProgress[first.lessonId].studyConfirmedAt, NOW);
  assert.equal(merged.course.lastLessonId, first.lessonId);
  const preview = Core.previewBackupMerge(Core.createEmptyState(NOW), withLesson, NOW);
  assert.equal(preview.added.lessonRecords, 1);
  const roundTrip = Core.migrateState(JSON.parse(JSON.stringify(merged)), NOW);
  assert.equal(roundTrip.lessonProgress[first.lessonId].studyConfirmedAt, NOW);
});

test("P2.2 import malevolo nuovi campi sanitizzato", () => {
  const hostile = JSON.parse(`{
    "schemaVersion": 5, "appVersion": "<script>alert(1)</script>",
    "profile": {"preferredSessionMinutes": 999, "dailyGoalMinutes": "<b>30</b>"},
    "lessonProgress": {
      "__proto__": {"polluted": true},
      "d1-s1-quadro-autorita": {"viewedAt": "2026-99-99", "startedAt": "<script>", "lastActivityAt": "${NOW}", "studyConfirmedAt": "ieri", "completedAt": null, "sessions": 999999},
      "<img src=x onerror=alert(1)>": {"sessions": 5}
    },
    "course": {"lastLessonId": "<script>alert(1)</script>", "lastActivityAt": "non-data", "pathMode": "daily"}
  }`);
  const clean = Core.migrateState(hostile, NOW);
  assert.equal({}.polluted, undefined);
  assert.equal(clean.profile.preferredSessionMinutes, 15);
  assert.deepEqual(Object.keys(clean.lessonProgress), ["d1-s1-quadro-autorita"]);
  assert.equal(clean.lessonProgress["d1-s1-quadro-autorita"].sessions, 10000);
  assert.equal(clean.lessonProgress["d1-s1-quadro-autorita"].viewedAt, null);
  assert.equal(clean.course.lastLessonId, null);
  assert.equal(clean.course.pathMode, "free");
  assert.doesNotMatch(JSON.stringify(clean.lessonProgress), /<script|onerror/);
});

test("P2.2 XP sessioni extra anti-farming", () => {
  let state = Core.createEmptyState(NOW);
  const first = Core.awardXp(state, { type: "mission", sourceKey: "2026-12-22", reason: "Sessione libera completata" }, NOW);
  state = first.state;
  const second = Core.awardXp(state, { type: "mission", sourceKey: "2026-12-22", reason: "Sessione libera completata" }, NOW);
  assert.ok(first.awarded > 0);
  assert.equal(second.awarded, 0);
  assert.match(second.reason, /sessioni extra restano studio valido/);
});

test("P2.2 PWA/tablet/testi principali", () => {
  const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const app = fs.readFileSync(path.join(root, "assets/app.js"), "utf8");
  const css = fs.readFileSync(path.join(root, "assets/app.css"), "utf8");
  const sw = fs.readFileSync(path.join(root, "service-worker.js"), "utf8");
  const manifest = readJson("manifest.webmanifest");
  assert.match(index, /CagliariGPG — Percorso libero P2\.2\.1/);
  assert.match(index, /P2\.2\.1 · percorso libero · offline/);
  assert.match(index, /Riprendi da dove eri rimasto/);
  assert.match(index, /Nuova lezione/);
  assert.match(index, /value="30"/);
  assert.doesNotMatch(index, /Missione di oggi|Missione quotidiana|obiettivo.*6 giorni|recupero giorno/i);
  assert.match(app, /APP_VERSION = "0\.4\.1-p2\.2\.1"/);
  assert.match(sw, /cagliari-gpg-p2-2-1-v1/);
  assert.equal(manifest.orientation, "any");
  assert.match(manifest.description, /Percorso libero P2\.2\.1/);
  assert.match(css, /@media \(max-width: 420px\)[\s\S]*\.version-badge \{ display: none; \}/);
  assert.match(css, /width: min\(1080px, 100%\)/);
  assert.match(css, /min-height: 64px/);
});

console.log(`\n${passed} regressioni P2.2 superate`);
