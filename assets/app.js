"use strict";

/* CagliariGPG P2 — core logic + UI. No external dependencies, no tracking, no notifications. */
const CagliariGPGCore = (() => {
  const APP_VERSION = "0.3.0-p2";
  const SCHEMA_VERSION = 4;
  const SUPPORTED_SCHEMA_VERSIONS = [2, 3, 4];

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function canonicalStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalStringify).join(",")}]`;
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(",")}}`;
  }

  function fnv1a(text) {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193);
    }
    return (`0000000${(hash >>> 0).toString(16)}`).slice(-8);
  }

  function shuffle(items, rng = Math.random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function createEmptyState(nowIso = new Date().toISOString()) {
    return {
      schemaVersion: SCHEMA_VERSION,
      appVersion: APP_VERSION,
      createdAt: nowIso,
      updatedAt: nowIso,
      profile: { displayName: "", dailyGoalMinutes: 15, weeklyGoalDays: 6, targetDate: null },
      settings: { textSize: "normal", customNextStep: "", highContrast: false, reduceMotion: false, soundEnabled: false, oralPrepMinutes: 2, oralExposureMinutes: 4 },
      concepts: {},
      attempts: [],
      simulations: [],
      bookmarks: [],
      migrations: [],
      diagnostics: [],
      missions: [],
      activeMission: null,
      activeDiagnosis: null,
      errorNotes: [],
      caseReviews: [],
      activeSimulation: null,
      /* P2 */
      customExamProfiles: [],
      selectedExamProfileId: null,
      oralSessions: [],
      activeOral: null,
      oralSimulations: [],
      activeOralSimulation: null,
      branchingCaseRuns: [],
      activeBranchingCase: null,
      gamification: blankGamification(),
      schemaMigrations: [],
      pwa: { installDismissedAt: null, installedAt: null }
    };
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function validateLegacyPayload(payload) {
    const errors = [];
    const validEntries = [];
    const invalidEntries = [];
    if (!isPlainObject(payload)) {
      return { ok: false, errors: ["Il file non contiene un oggetto JSON valido."], validEntries, invalidEntries };
    }
    if (!Object.prototype.hasOwnProperty.call(payload, "answers")) {
      return { ok: false, errors: ["Manca la proprietà answers."], validEntries, invalidEntries };
    }
    if (!isPlainObject(payload.answers)) {
      return { ok: false, errors: ["answers deve essere un oggetto, non null, array o valore semplice."], validEntries, invalidEntries };
    }
    Object.entries(payload.answers).forEach(([rawId, rawValue]) => {
      const id = Number(rawId);
      const validId = /^(0|[1-9]\d*)$/.test(rawId) && Number.isInteger(id) && id >= 1 && id <= 250;
      const validValue = Number.isInteger(rawValue) && rawValue >= 0 && rawValue <= 3;
      if (validId && validValue) {
        validEntries.push({ legacyId: id, selectedIndex: rawValue });
      } else {
        invalidEntries.push({ legacyId: rawId, value: rawValue, reason: !validId ? "ID fuori intervallo 1–250" : "Risposta fuori intervallo 0–3" });
      }
    });
    validEntries.sort((a, b) => a.legacyId - b.legacyId);
    return { ok: true, errors, validEntries, invalidEntries };
  }

  function legacyFingerprint(edition, payload) {
    return `${edition}:${fnv1a(canonicalStringify(payload))}:${canonicalStringify(payload).length}`;
  }

  function analyzeLegacyImport(inputs, legacyMap, questions, state) {
    const mapByKey = new Map(legacyMap.map((entry) => [`${entry.edition}:${entry.legacyId}`, entry]));
    const questionById = new Map(questions.map((q) => [q.id, q]));
    const files = [];
    const conceptOutcomes = new Map();
    let totalValid = 0;
    let totalInvalid = 0;
    let fatal = false;

    inputs.forEach((input) => {
      const validation = validateLegacyPayload(input.payload);
      const fingerprint = legacyFingerprint(input.edition, input.payload);
      const duplicate = (state.migrations || []).some((migration) => migration.fingerprint === fingerprint);
      const fileConcepts = new Map();
      if (!validation.ok) fatal = true;
      validation.validEntries.forEach((entry) => {
        const mapped = mapByKey.get(`${input.edition}:${entry.legacyId}`);
        if (!mapped) {
          validation.invalidEntries.push({ legacyId: String(entry.legacyId), value: entry.selectedIndex, reason: "ID non presente nella mappa legacy" });
          return;
        }
        const selectedOptionId = mapped.optionMap[String(entry.selectedIndex)];
        const correct = selectedOptionId === mapped.correctOptionId;
        const record = {
          edition: input.edition,
          legacyId: entry.legacyId,
          selectedIndex: entry.selectedIndex,
          selectedOptionId,
          correct,
          conceptId: mapped.conceptId,
          questionId: mapped.questionId
        };
        if (!conceptOutcomes.has(mapped.conceptId)) {
          conceptOutcomes.set(mapped.conceptId, { conceptId: mapped.conceptId, questionId: mapped.questionId, records: [], correct: 0, wrong: 0 });
        }
        const outcome = conceptOutcomes.get(mapped.conceptId);
        outcome.records.push(record);
        if (correct) outcome.correct += 1; else outcome.wrong += 1;
        fileConcepts.set(mapped.conceptId, true);
      });
      totalValid += validation.validEntries.length;
      totalInvalid += validation.invalidEntries.length;
      files.push({
        fileName: input.fileName,
        edition: input.edition,
        payload: clone(input.payload),
        fingerprint,
        duplicate,
        ok: validation.ok,
        errors: validation.errors,
        validCount: validation.validEntries.length,
        invalidEntries: validation.invalidEntries,
        conceptCount: fileConcepts.size
      });
    });

    const concepts = [...conceptOutcomes.values()].map((outcome) => {
      const question = questionById.get(outcome.questionId);
      let status = "correct";
      if (outcome.correct > 0 && outcome.wrong > 0) status = "unstable";
      else if (outcome.wrong > 0) status = "wrong";
      return { ...outcome, status, subject: question ? question.subject : "sconosciuta" };
    }).sort((a, b) => a.conceptId.localeCompare(b.conceptId));

    return {
      ok: !fatal && files.length > 0,
      fatal,
      files,
      concepts,
      totals: {
        files: files.length,
        validAnswers: totalValid,
        invalidAnswers: totalInvalid,
        concepts: concepts.length,
        correctConcepts: concepts.filter((c) => c.status === "correct").length,
        wrongConcepts: concepts.filter((c) => c.status === "wrong").length,
        unstableConcepts: concepts.filter((c) => c.status === "unstable").length,
        duplicateFiles: files.filter((f) => f.duplicate).length
      }
    };
  }

  function blankConcept(conceptId) {
    return {
      conceptId,
      state: "nuovo",
      mastery: 0,
      attempts: 0,
      correct: 0,
      wrong: 0,
      confidenceSum: 0,
      lastAttemptAt: null,
      lastOutcome: null,
      needsReview: false,
      legacyCorrect: 0,
      legacyWrong: 0,
      legacyStatus: null,
      seenAt: null,
      diagnosticOnly: false,
      srs: blankSrs()
    };
  }

  function applyLegacyImport(state, analysis, mode = "merge", nowIso = new Date().toISOString()) {
    if (!analysis || !analysis.ok) throw new Error("Anteprima legacy non valida.");
    if (analysis.totals.duplicateFiles > 0) {
      return { state: clone(state), applied: false, duplicate: true };
    }
    let next;
    if (mode === "replace") {
      next = createEmptyState(state.createdAt || nowIso);
      next.profile = clone(state.profile || next.profile);
      next.settings = clone(state.settings || next.settings);
      next.migrations = clone(state.migrations || []);
      next.customExamProfiles = clone(state.customExamProfiles || []);
      next.selectedExamProfileId = state.selectedExamProfileId || null;
      next.gamification.migratedXpAt = nowIso; // nessun XP dal solo import legacy
      next.gamification.migratedXp = 0;
    } else {
      next = clone(state);
    }
    next.concepts = next.concepts || {};
    analysis.concepts.forEach((outcome) => {
      const existing = next.concepts[outcome.conceptId] || blankConcept(outcome.conceptId);
      existing.legacyCorrect = (existing.legacyCorrect || 0) + outcome.correct;
      existing.legacyWrong = (existing.legacyWrong || 0) + outcome.wrong;
      existing.legacyStatus = outcome.status;
      existing.needsReview = outcome.status !== "correct" || existing.needsReview;
      if (!existing.attempts) {
        if (outcome.status === "correct") {
          existing.state = "da-verificare";
          existing.mastery = Math.max(existing.mastery || 0, 0.45);
          existing.lastOutcome = "legacy-correct";
        } else if (outcome.status === "wrong") {
          existing.state = "fragile";
          existing.mastery = Math.min(existing.mastery || 0.15, 0.15);
          existing.lastOutcome = "legacy-wrong";
        } else {
          existing.state = "fragile";
          existing.mastery = Math.min(Math.max(existing.mastery || 0, 0.25), 0.35);
          existing.lastOutcome = "legacy-unstable";
        }
      } else if (outcome.status !== "correct" && existing.state === "consolidato") {
        existing.state = "in-consolidamento";
        existing.needsReview = true;
      }
      next.concepts[outcome.conceptId] = existing;
    });
    const importToday = romeDateKey(nowIso);
    Object.values(next.concepts).forEach((concept) => {
      ensureSrs(concept);
      if (concept.legacyStatus === "wrong" || concept.legacyStatus === "unstable") {
        concept.srs.intervalDays = 1; concept.srs.dueDate = importToday;
        concept.srs.seededFrom = "import legacy"; concept.srs.reason = "Import legacy: concetto fragile, ripasso da oggi.";
      } else if (concept.legacyStatus === "correct" && !(concept.attempts > 0)) {
        concept.srs.intervalDays = 2; concept.srs.dueDate = addDaysToDateKey(importToday, 2);
        concept.srs.seededFrom = "import legacy"; concept.srs.reason = "Import legacy: corretto da verificare tra 2 giorni, nessuna padronanza definitiva.";
      }
      concept.mastery = computeMasteryScore(concept);
    });
    analysis.files.forEach((file) => {
      next.migrations.push({
        id: `migration-${file.fingerprint}`,
        fingerprint: file.fingerprint,
        type: "legacy-json",
        edition: file.edition,
        fileName: file.fileName,
        importedAt: nowIso,
        mode,
        validAnswers: file.validCount,
        invalidAnswers: file.invalidEntries.length,
        rawPayload: clone(file.payload)
      });
    });
    next.updatedAt = nowIso;
    next.appVersion = APP_VERSION;
    next.schemaVersion = SCHEMA_VERSION;
    return { state: next, applied: true, duplicate: false };
  }

  function validateStateShape(value) {
    const errors = [];
    if (!isPlainObject(value)) return { ok: false, errors: ["Stato non valido."] };
    if (!SUPPORTED_SCHEMA_VERSIONS.includes(value.schemaVersion)) errors.push(`schemaVersion non supportata: ${value.schemaVersion}`);
    ["concepts", "attempts", "simulations", "bookmarks", "migrations"].forEach((key) => {
      if (key === "concepts" && !isPlainObject(value[key])) errors.push("concepts deve essere un oggetto.");
      if (key !== "concepts" && !Array.isArray(value[key])) errors.push(`${key} deve essere un array.`);
    });
    ["diagnostics", "missions", "errorNotes", "caseReviews", "customExamProfiles", "oralSessions", "oralSimulations", "branchingCaseRuns", "schemaMigrations"].forEach((key) => {
      if (key in value && !Array.isArray(value[key])) errors.push(`${key} deve essere un array.`);
    });
    if ("gamification" in value && !isPlainObject(value.gamification)) errors.push("gamification deve essere un oggetto.");
    if (isPlainObject(value.gamification) && "xpEvents" in value.gamification && !Array.isArray(value.gamification.xpEvents)) errors.push("gamification.xpEvents deve essere un array.");
    return { ok: errors.length === 0, errors };
  }

  function mergeBackupState(current, incoming, nowIso = new Date().toISOString()) {
    const next = migrateState(current, nowIso);
    incoming = migrateState(incoming, nowIso);
    const mergeById = (key, idOf) => {
      if (!Array.isArray(next[key])) next[key] = [];
      const ids = new Set(next[key].map(idOf));
      (incoming[key] || []).forEach((item) => { if (!ids.has(idOf(item))) { next[key].push(clone(item)); ids.add(idOf(item)); } });
    };
    mergeById("diagnostics", (d) => d.id);
    mergeById("missions", (m) => m.id);
    mergeById("errorNotes", (n) => n.id);
    mergeById("caseReviews", (r) => r.id);
    mergeById("attempts", (a) => a.attemptId);
    mergeById("simulations", (s2) => s2.id);
    mergeById("oralSessions", (o) => o.id);
    mergeById("oralSimulations", (o) => o.id);
    mergeById("branchingCaseRuns", (r) => r.id);
    mergeById("schemaMigrations", (m) => `${m.from}->${m.to}@${m.at}`);
    const migrationKeys = new Set((next.migrations || []).map((m) => m.fingerprint || m.id));
    (incoming.migrations || []).forEach((migration) => {
      const key = migration.fingerprint || migration.id;
      if (!migrationKeys.has(key)) next.migrations.push(clone(migration));
    });
    next.bookmarks = [...new Set([...(next.bookmarks || []), ...(incoming.bookmarks || [])])];
    // Profili esame personalizzati: unione per ID, vince updatedAt più recente.
    const profileById = new Map((next.customExamProfiles || []).map((pr) => [pr.profileId, pr]));
    (incoming.customExamProfiles || []).forEach((pr) => {
      const existing = profileById.get(pr.profileId);
      if (!existing || String(pr.updatedAt || "") > String(existing.updatedAt || "")) profileById.set(pr.profileId, clone(pr));
    });
    next.customExamProfiles = [...profileById.values()];
    if (!next.selectedExamProfileId && incoming.selectedExamProfileId) next.selectedExamProfileId = incoming.selectedExamProfileId;
    Object.entries(incoming.concepts || {}).forEach(([conceptId, incomingConcept]) => {
      const existing = next.concepts[conceptId];
      if (!existing) { next.concepts[conceptId] = clone(incomingConcept); return; }
      const incomingScore = (incomingConcept.attempts || 0) + (incomingConcept.legacyCorrect || 0) + (incomingConcept.legacyWrong || 0);
      const existingScore = (existing.attempts || 0) + (existing.legacyCorrect || 0) + (existing.legacyWrong || 0);
      if (incomingScore > existingScore) {
        const keepOral = { oralDueDate: existing.oralDueDate || null, oralWeak: Boolean(existing.oralWeak) };
        next.concepts[conceptId] = { ...clone(incomingConcept), ...keepOral };
        if (incomingConcept.oralDueDate && (!keepOral.oralDueDate || incomingConcept.oralDueDate < keepOral.oralDueDate)) next.concepts[conceptId].oralDueDate = incomingConcept.oralDueDate;
        next.concepts[conceptId].oralWeak = Boolean(keepOral.oralWeak || incomingConcept.oralWeak);
      } else {
        existing.needsReview = Boolean(existing.needsReview || incomingConcept.needsReview || incomingConcept.oralWeak);
        existing.legacyCorrect = Math.max(existing.legacyCorrect || 0, incomingConcept.legacyCorrect || 0);
        existing.legacyWrong = Math.max(existing.legacyWrong || 0, incomingConcept.legacyWrong || 0);
        if (incomingConcept.oralDueDate && (!existing.oralDueDate || incomingConcept.oralDueDate < existing.oralDueDate)) existing.oralDueDate = incomingConcept.oralDueDate;
        existing.oralWeak = Boolean(existing.oralWeak || incomingConcept.oralWeak);
      }
    });
    ["activeSimulation", "activeMission", "activeDiagnosis", "activeOral", "activeOralSimulation", "activeBranchingCase"].forEach((key) => {
      if (!next[key] && incoming[key]) next[key] = clone(incoming[key]);
    });
    next.gamification = mergeGamification(next.gamification, incoming.gamification);
    next.updatedAt = nowIso;
    next.appVersion = APP_VERSION;
    next.schemaVersion = SCHEMA_VERSION;
    return next;
  }

  function updateConceptAfterAttempt(existing, attempt) {
    const concept = existing ? clone(existing) : blankConcept(attempt.conceptId);
    ensureSrs(concept);
    const schedule = scheduleAfterAttempt(concept, attempt);
    if (!attempt.immediateRetry) {
      concept.attempts = (concept.attempts || 0) + 1;
      if (attempt.correct) concept.correct = (concept.correct || 0) + 1;
      else concept.wrong = (concept.wrong || 0) + 1;
      concept.confidenceSum = (concept.confidenceSum || 0) + (attempt.confidence || 0);
    }
    concept.lastAttemptAt = attempt.answeredAt;
    concept.seenAt = concept.seenAt || attempt.answeredAt;
    if (!attempt.immediateRetry) concept.lastOutcome = attempt.correct ? "correct" : "wrong";
    if (attempt.diagnostic && (concept.attempts || 0) <= 1 && !concept.legacyStatus) concept.diagnosticOnly = true;
    if (!attempt.diagnostic) concept.diagnosticOnly = false;
    concept.srs = {
      ...concept.srs,
      intervalDays: schedule.intervalDays,
      dueDate: schedule.dueDate,
      lapses: schedule.lapses,
      streak: schedule.streak,
      lastIntervalDays: schedule.intervalDays,
      reason: schedule.reason
    };
    concept.needsReview = !attempt.correct || schedule.intervalDays <= 3;
    concept.state = deriveConceptState(concept);
    if (!attempt.correct) concept.state = "fragile";
    concept.mastery = computeMasteryScore(concept);
    concept.nextReviewReason = schedule.reason;
    concept.shortQueue = Boolean(schedule.shortQueue);
    return concept;
  }

  function selectSimulationQuestions(questions, profile, rng = Math.random) {
    const normalized = normalizeExamProfile(profile);
    const published = questions.filter((q) => q.reviewStatus === "verificato");
    const selected = [];
    const usedConcepts = new Set();
    Object.entries(normalized.distribution).forEach(([subject, count]) => {
      if (!count) return;
      let pool;
      if (subject === "inglese-informatica") pool = published.filter((q) => ["inglese", "informatica"].includes(q.subject));
      else pool = published.filter((q) => q.subject === subject);
      pool = shuffle(pool.filter((q) => !usedConcepts.has(q.conceptId)), rng)
        .sort((a, b) => Math.abs((a.difficulty || 2) - 2) - Math.abs((b.difficulty || 2) - 2));
      const chosen = pool.slice(0, count);
      if (chosen.length < count) throw new Error(`Domande insufficienti per ${subject}: ${chosen.length}/${count}. Riduci la distribuzione o attendi l'ampliamento della banca dati.`);
      chosen.forEach((q) => { selected.push(q); usedConcepts.add(q.conceptId); });
    });
    if (selected.length !== normalized.questionCount) {
      throw new Error(`Distribuzione non coerente: ${selected.length}/${normalized.questionCount}. Controlla il profilo esame.`);
    }
    return shuffle(selected, rng);
  }

  function scoreSimulation(simulation, questions, profile) {
    const normalized = normalizeExamProfile(profile || simulation.profile || {});
    const byId = new Map(questions.map((q) => [q.id, q]));
    let score = 0; let correct = 0; let wrong = 0; let blank = 0;
    const bySubject = {};
    (simulation.questionIds || []).forEach((questionId) => {
      const question = byId.get(questionId);
      if (!question) return;
      const selected = (simulation.answers || {})[questionId] || null;
      const isCorrect = selected === question.correctOptionId;
      const points = !selected ? normalized.pointsBlank : isCorrect ? normalized.pointsCorrect : normalized.pointsWrong;
      if (!selected) blank += 1; else if (isCorrect) correct += 1; else wrong += 1;
      score += points;
      if (!bySubject[question.subject]) bySubject[question.subject] = { subject: question.subject, total: 0, correct: 0, wrong: 0, blank: 0, score: 0, maxScore: 0 };
      const row = bySubject[question.subject];
      row.total += 1; row.score = round2(row.score + points); row.maxScore = round2(row.maxScore + normalized.pointsCorrect);
      if (!selected) row.blank += 1; else if (isCorrect) row.correct += 1; else row.wrong += 1;
    });
    score = round2(score);
    const maxScore = round2(normalized.questionCount * normalized.pointsCorrect);
    const minScore = round2(normalized.questionCount * Math.min(normalized.pointsWrong, normalized.pointsBlank));
    return {
      score, correct, wrong, blank, passed: score >= normalized.passingScore,
      passingScore: normalized.passingScore, maxScore, minScore,
      pointsCorrect: normalized.pointsCorrect, pointsWrong: normalized.pointsWrong, pointsBlank: normalized.pointsBlank,
      penaltyTotal: round2(wrong * normalized.pointsWrong + blank * normalized.pointsBlank),
      percentOfMax: maxScore > 0 ? Math.round((score / maxScore) * 1000) / 1000 : 0,
      bySubject: Object.values(bySubject)
    };
  }

  /* ---- P1: date Europe/Rome, SRS, diagnosi, missione, statistiche, piano, lezioni ---- */
  const TIME_ZONE = "Europe/Rome";
  const MASTERY_STATES = ["nuovo", "visto", "fragile", "in-consolidamento", "consolidato", "padroneggiato", "da-verificare"];
  const MISSION_PRESETS = {
    5: { minutes: 5, reviews: 3, newFragile: 2, traps: 0, cases: 1, english: 0 },
    10: { minutes: 10, reviews: 5, newFragile: 3, traps: 1, cases: 1, english: 1 },
    15: { minutes: 15, reviews: 6, newFragile: 5, traps: 2, cases: 1, english: 1 },
    20: { minutes: 20, reviews: 8, newFragile: 7, traps: 2, cases: 1, english: 1 }
  };
  const DIAGNOSIS_DISTRIBUTION = { tulps: 3, penale: 3, tuel: 2, amministrativo: 2, privacy: 2, inglese: 1, informatica: 1 };

  function isValidDateKey(key) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(key || ""))) return false;
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }
  function romeDateKey(input = new Date()) {
    const date = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(date.getTime())) return null;
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const get = (t) => parts.find((p) => p.type === t).value;
    return `${get("year")}-${get("month")}-${get("day")}`;
  }
  function addDaysToDateKey(key, days) {
    if (!isValidDateKey(key)) return null;
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + Number(days || 0)));
    return dt.toISOString().slice(0, 10);
  }
  function diffDateKeys(a, b) { // b - a in giorni
    if (!isValidDateKey(a) || !isValidDateKey(b)) return null;
    const pa = a.split("-").map(Number); const pb = b.split("-").map(Number);
    return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
  }
  function weekdayOfDateKey(key) { // 0=domenica .. 6=sabato, calcolato a mezzogiorno UTC
    if (!isValidDateKey(key)) return null;
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay();
  }
  function startOfWeekKey(key) { // lunedì
    const wd = weekdayOfDateKey(key);
    if (wd === null) return null;
    return addDaysToDateKey(key, -((wd + 6) % 7));
  }

  function blankSrs() {
    return { intervalDays: 0, dueDate: null, lapses: 0, streak: 0, lastIntervalDays: 0, reason: null, seededFrom: null };
  }
  function ensureSrs(concept) {
    if (!isPlainObject(concept.srs)) concept.srs = blankSrs();
    const s = concept.srs;
    s.intervalDays = Number(s.intervalDays) || 0;
    s.dueDate = isValidDateKey(s.dueDate) ? s.dueDate : null;
    s.lapses = Number(s.lapses) || 0;
    s.streak = Number(s.streak) || 0;
    s.lastIntervalDays = Number(s.lastIntervalDays) || 0;
    return s;
  }

  // Programmazione trasparente: errore->coda breve+1g; incerto->1g; abbastanza sicuro->3g; sicuro->7 poi 14/30.
  function scheduleAfterAttempt(previousConcept, attempt) {
    const prev = previousConcept ? clone(previousConcept) : blankConcept(attempt.conceptId);
    const prevSrs = ensureSrs(prev);
    const todayKey = romeDateKey(attempt.answeredAt || new Date().toISOString());
    const confidence = Math.min(4, Math.max(1, Number(attempt.confidence) || 2));
    let intervalDays; let lapses = prevSrs.lapses; let streak = prevSrs.streak; let reason; let shortQueue = false;
    if (attempt.immediateRetry) {
      // Ripasso immediato dopo la soluzione: non fa avanzare intervallo né padronanza.
      intervalDays = prevSrs.intervalDays || 1;
      reason = "Ripasso immediato in coda breve: la scadenza resta quella già programmata.";
      return { intervalDays, dueDate: prevSrs.dueDate || addDaysToDateKey(todayKey, intervalDays), lapses, streak, reason, shortQueue: false, todayKey };
    }
    if (!attempt.correct) {
      if ((prev.attempts || 0) > 0 || prev.legacyStatus) lapses += 1;
      streak = 0; intervalDays = 1; shortQueue = true;
      reason = "Errore: ripasso breve in questa sessione (se in missione) e di nuovo domani.";
    } else {
      streak += 1;
      if (attempt.diagnostic) {
        intervalDays = confidence <= 2 ? 1 : 3;
        reason = "Diagnosi: verifica prudente ravvicinata, nessuna padronanza definitiva.";
      } else if (confidence <= 2) {
        intervalDays = 1;
        reason = "Corretto ma incerto: ripasso domani.";
      } else if (confidence === 3) {
        intervalDays = prevSrs.intervalDays >= 7 && streak >= 2 ? 7 : 3;
        reason = "Corretto abbastanza sicuro: ripasso tra 3 giorni" + (intervalDays === 7 ? " (intervallo lungo mantenuto in parte)." : ".");
      } else {
        if (prevSrs.intervalDays >= 14 && streak >= 3) intervalDays = 30;
        else if (prevSrs.intervalDays >= 7 && streak >= 2) intervalDays = 14;
        else intervalDays = 7;
        reason = `Corretto e sicuro: ripasso tra ${intervalDays} giorni.`;
      }
      if (attempt.mode === "simulation" && intervalDays < 3) {
        intervalDays = 3;
        reason = "Corretto in simulazione: ripasso tra 3 giorni.";
      }
      // Risposta troppo rapida su concetto già visto: non saltare troppo avanti.
      if ((prev.attempts || 0) > 0 && attempt.durationMs != null && attempt.durationMs < 1500 && intervalDays > 3) {
        intervalDays = 3;
        reason = "Risposta molto rapida su concetto già visto: ripasso tra 3 giorni per conferma.";
      }
    }
    return { intervalDays, dueDate: addDaysToDateKey(todayKey, intervalDays), lapses, streak, reason, shortQueue, todayKey };
  }

  function computeMasteryScore(concept) {
    if (!concept) return 0;
    const attempts = concept.attempts || 0;
    const legacy = (concept.legacyCorrect || 0) + (concept.legacyWrong || 0);
    if (!attempts && !legacy) return 0;
    if (!attempts) { // solo legacy: stima prudente, mai definitiva
      if (concept.legacyStatus === "correct") return 0.45;
      if (concept.legacyStatus === "unstable") return 0.3;
      return 0.15;
    }
    const accuracy = (concept.correct || 0) / attempts;
    const srs = concept.srs || {};
    const intervalPart = Math.min(1, (srs.intervalDays || 0) / 14);
    const streakPart = Math.min(1, (srs.streak || 0) / 3);
    const confidencePart = Math.min(1, ((concept.confidenceSum || 0) / attempts) / 4);
    let score = 0.45 * accuracy + 0.2 * intervalPart + 0.2 * streakPart + 0.15 * confidencePart;
    score -= Math.min(0.15, (srs.lapses || 0) * 0.03);
    if (attempts === 1) score = Math.min(score, 0.55);
    if (attempts === 2) score = Math.min(score, 0.72);
    if (concept.diagnosticOnly) score = Math.min(score, 0.45);
    return Math.max(0.02, Math.min(0.98, Math.round(score * 100) / 100));
  }

  function deriveConceptState(concept) {
    if (!concept) return "nuovo";
    const attempts = concept.attempts || 0;
    const srs = concept.srs || {};
    if (!attempts && !concept.legacyStatus && !concept.seenAt) return "nuovo";
    if (concept.lastOutcome === "wrong" || concept.lastOutcome === "legacy-wrong" || concept.lastOutcome === "legacy-unstable") return "fragile";
    if (!attempts && concept.legacyStatus === "correct") return "da-verificare";
    if (concept.diagnosticOnly) return concept.lastOutcome === "correct" ? "da-verificare" : "fragile";
    if (!attempts && concept.seenAt) return "visto";
    const avgConf = attempts ? (concept.confidenceSum || 0) / attempts : 0;
    if ((concept.correct || 0) >= 4 && (srs.streak || 0) >= 3 && (srs.intervalDays || 0) >= 14 && avgConf >= 3.1) return "padroneggiato";
    if ((srs.streak || 0) >= 2 && (srs.intervalDays || 0) >= 7) return "consolidato";
    if ((concept.correct || 0) >= 3 && (srs.streak || 0) >= 2) return "consolidato";
    if (attempts === 1 && concept.lastOutcome === "correct" && avgConf <= 2) return "visto";
    return "in-consolidamento";
  }

  function seedConceptSrs(concept, todayKey, source) {
    const srs = ensureSrs(concept);
    if (srs.dueDate) return concept;
    const st = concept.state || deriveConceptState(concept);
    if (st === "fragile" || concept.needsReview) { srs.intervalDays = 1; srs.dueDate = todayKey; }
    else if (st === "da-verificare") { srs.intervalDays = 2; srs.dueDate = addDaysToDateKey(todayKey, 2); }
    else if (st === "consolidato" || st === "padroneggiato") { srs.intervalDays = 7; srs.dueDate = addDaysToDateKey(todayKey, 7); srs.streak = Math.max(srs.streak, 2); }
    else if (st === "in-consolidamento" || st === "visto") { srs.intervalDays = 3; srs.dueDate = addDaysToDateKey(todayKey, 3); }
    else return concept;
    srs.seededFrom = source || "migrazione";
    srs.reason = "Scadenza iniziale prudente impostata da " + (source || "migrazione") + ".";
    return concept;
  }

  function migrateState(value, nowIso = new Date().toISOString()) {
    if (!isPlainObject(value)) throw new Error("Stato non valido.");
    if (!SUPPORTED_SCHEMA_VERSIONS.includes(value.schemaVersion)) throw new Error(`schemaVersion non supportata: ${value.schemaVersion}`);
    const fromVersion = value.schemaVersion;
    const next = clone(value); // lossless: campi sconosciuti conservati
    const empty = createEmptyState(next.createdAt || nowIso);
    next.profile = { ...empty.profile, ...(isPlainObject(next.profile) ? next.profile : {}) };
    if (![5, 10, 15, 20].includes(Number(next.profile.dailyGoalMinutes))) {
      next.profile.dailyGoalMinutes = Number(next.profile.dailyGoalMinutes) > 20 ? 20 : 15;
    } else next.profile.dailyGoalMinutes = Number(next.profile.dailyGoalMinutes);
    next.profile.weeklyGoalDays = Math.min(7, Math.max(1, Number(next.profile.weeklyGoalDays) || 6));
    next.profile.targetDate = isValidDateKey(next.profile.targetDate) ? next.profile.targetDate : null;
    next.settings = { ...empty.settings, ...(isPlainObject(next.settings) ? next.settings : {}) };
    next.settings.soundEnabled = Boolean(next.settings.soundEnabled); // default off
    next.settings.oralPrepMinutes = clampNumber(next.settings.oralPrepMinutes, 0, 5, 2);
    next.settings.oralExposureMinutes = clampNumber(next.settings.oralExposureMinutes, 3, 5, 4);
    ["attempts", "simulations", "bookmarks", "migrations", "diagnostics", "missions", "errorNotes", "caseReviews",
     "customExamProfiles", "oralSessions", "oralSimulations", "branchingCaseRuns", "schemaMigrations"].forEach((key) => {
      if (!Array.isArray(next[key])) next[key] = [];
    });
    if (!isPlainObject(next.concepts)) next.concepts = {};
    ["activeSimulation", "activeMission", "activeDiagnosis", "activeOral", "activeOralSimulation", "activeBranchingCase"].forEach((key) => {
      if (!(key in next)) next[key] = null;
    });
    if (!("selectedExamProfileId" in next)) next.selectedExamProfileId = null;
    next.pwa = { ...empty.pwa, ...(isPlainObject(next.pwa) ? next.pwa : {}) };
    next.customExamProfiles = next.customExamProfiles.map((pr) => normalizeExamProfile(pr));
    const todayKey = romeDateKey(nowIso);
    Object.values(next.concepts).forEach((concept) => {
      if (!isPlainObject(concept)) return;
      ensureSrs(concept);
      if (fromVersion === 2) seedConceptSrs(concept, todayKey, "migrazione P0→P2");
      concept.mastery = computeMasteryScore(concept);
      if (!MASTERY_STATES.includes(concept.state)) concept.state = deriveConceptState(concept);
    });
    // Gamification: default + XP migrato prudente una tantum (mai serie inventate).
    next.gamification = normalizeGamification(next.gamification);
    if (fromVersion < 4 && !next.gamification.migratedXpAt) {
      const migratedXp = computeMigratedXp(next);
      next.gamification.migratedXp = migratedXp;
      next.gamification.migratedXpAt = nowIso;
      if (migratedXp > 0 && !next.gamification.xpEvents.some((e) => e.id === "xp-migration-v4")) {
        next.gamification.xpEvents.push({ id: "xp-migration-v4", type: "migration", amount: migratedXp, dateKey: todayKey, at: nowIso, reason: "XP di partenza prudente dai progressi P0/P1 (tetto applicato, nessuna serie inventata)." });
      }
      next.gamification.xp = Math.max(next.gamification.xp || 0, next.gamification.xpEvents.reduce((sum, e) => sum + (e.amount || 0), 0));
    }
    if (fromVersion < SCHEMA_VERSION) {
      next.schemaMigrations.push({ from: fromVersion, to: SCHEMA_VERSION, at: nowIso, appVersion: APP_VERSION });
    }
    next.schemaVersion = SCHEMA_VERSION;
    next.appVersion = APP_VERSION;
    next.updatedAt = nowIso;
    return next;
  }

  function dueConcepts(state, questions, todayKey) {
    const byConcept = new Map(questions.map((q) => [q.conceptId, q]));
    return Object.values(state.concepts || {})
      .filter((c) => c && c.srs && isValidDateKey(c.srs.dueDate) && diffDateKeys(c.srs.dueDate, todayKey) >= 0 && byConcept.has(c.conceptId))
      .map((c) => ({ concept: c, question: byConcept.get(c.conceptId), overdueDays: diffDateKeys(c.srs.dueDate, todayKey) }))
      .sort((a, b) => (b.overdueDays - a.overdueDays)
        || ((b.concept.srs.lapses || 0) - (a.concept.srs.lapses || 0))
        || (computeMasteryScore(a.concept) - computeMasteryScore(b.concept))
        || a.concept.conceptId.localeCompare(b.concept.conceptId));
  }

  // Tetto giornaliero: gli arretrati oltre il tetto vengono redistribuiti nei giorni seguenti, senza "debito".
  function planReviewQueue(state, questions, todayKey, dailyCap = 8) {
    const cap = Math.max(1, Number(dailyCap) || 8);
    const due = dueConcepts(state, questions, todayKey);
    const today = due.slice(0, cap);
    const deferred = due.slice(cap).map((item, index) => ({
      conceptId: item.concept.conceptId,
      overdueDays: item.overdueDays,
      suggestedDate: addDaysToDateKey(todayKey, 1 + Math.floor(index / cap))
    }));
    return { today, deferred, totalDue: due.length, dailyCap: cap };
  }

  function conceptPriority(state, question, todayKey) {
    const c = (state.concepts || {})[question.conceptId];
    if (!c) return 40; // nuovo
    let score = 0;
    if (c.state === "fragile") score += 60;
    if (c.state === "da-verificare") score += 35;
    if (c.needsReview) score += 25;
    if (c.srs && isValidDateKey(c.srs.dueDate)) score += Math.min(40, Math.max(0, diffDateKeys(c.srs.dueDate, todayKey)) * 4 + (diffDateKeys(c.srs.dueDate, todayKey) >= 0 ? 30 : 0));
    score += (1 - computeMasteryScore(c)) * 20;
    return score;
  }

  function pickQuestions(pool, count, used, rng, scoreFn) {
    const candidates = pool.filter((q) => !used.has(q.conceptId));
    // ordinamento per priorità con jitter controllato da rng (testabile con rng deterministico)
    const scored = candidates.map((q) => ({ q, s: (scoreFn ? scoreFn(q) : 0) + rng() * 6 }));
    scored.sort((a, b) => b.s - a.s || a.q.conceptId.localeCompare(b.q.conceptId));
    const chosen = scored.slice(0, Math.max(0, count)).map((x) => x.q);
    chosen.forEach((q) => used.add(q.conceptId));
    return chosen;
  }

  function selectDiagnosisQuestions(questions, state, rng = Math.random) {
    const published = questions.filter((q) => q.reviewStatus === "verificato");
    const used = new Set();
    const selected = [];
    Object.entries(DIAGNOSIS_DISTRIBUTION).forEach(([subject, count]) => {
      const pool = published.filter((q) => q.subject === subject);
      // Preferisci concetti da verificare/fragili importati o nuovi, difficoltà 1-2, qualche trabocchetto.
      const chosen = pickQuestions(pool, count, used, rng, (q) => {
        const c = (state.concepts || {})[q.conceptId];
        let s = 0;
        if (!c) s += 20;
        else if (c.state === "da-verificare") s += 30;
        else if (c.state === "fragile") s += 25;
        else if ((c.attempts || 0) === 0) s += 15;
        else s -= Math.min(15, c.attempts * 3);
        if (q.difficulty === 1) s += 6; else if (q.difficulty === 2) s += 4;
        if (q.trap) s += 3;
        return s;
      });
      selected.push(...chosen);
    });
    return shuffle(selected, rng);
  }

  function summarizeDiagnosis(attempts, questions) {
    const byId = new Map(questions.map((q) => [q.id, q]));
    const bySubject = {};
    attempts.forEach((a) => {
      const q = byId.get(a.questionId);
      if (!q) return;
      if (!bySubject[q.subject]) bySubject[q.subject] = { subject: q.subject, total: 0, correct: 0 };
      bySubject[q.subject].total += 1;
      if (a.correct) bySubject[q.subject].correct += 1;
    });
    const rows = Object.values(bySubject).map((row) => {
      const rate = row.total ? row.correct / row.total : 0;
      const label = row.total === 0 ? "non esplorata"
        : rate >= 0.99 && row.total >= 2 ? "base presente, da verificare nel tempo"
        : rate >= 0.5 ? "in verifica: alcuni punti da consolidare"
        : "da rafforzare con ripassi ravvicinati";
      return { ...row, rate, label };
    });
    const total = attempts.length;
    const correct = attempts.filter((a) => a.correct).length;
    return { total, correct, bySubject: rows, note: "Diagnosi orientativa: non è un esame e non assegna padronanza definitiva." };
  }

  function buildMission(input) {
    const { questions, cases = [], state, dateKey, minutes = 15, rng = Math.random } = input;
    const preset = MISSION_PRESETS[minutes] || MISSION_PRESETS[15];
    const published = questions.filter((q) => q.reviewStatus === "verificato");
    const used = new Set();
    const items = [];
    const addQuestions = (chosen, role) => chosen.forEach((q) => items.push({ kind: "question", questionId: q.id, conceptId: q.conceptId, subject: q.subject, role }));
    const score = (q) => conceptPriority(state, q, dateKey);

    const reviewCap = preset.reviews;
    const queue = planReviewQueue(state, published, dateKey, Math.max(reviewCap, 1));
    const dueQuestions = queue.today.slice(0, reviewCap).map((x) => x.question).filter((q) => !used.has(q.conceptId));
    dueQuestions.forEach((q) => used.add(q.conceptId));
    addQuestions(dueQuestions, "ripasso");

    const isNewOrFragile = (q) => {
      const c = (state.concepts || {})[q.conceptId];
      return !c || c.state === "nuovo" || c.state === "fragile" || c.state === "da-verificare" || c.state === "visto" || c.needsReview;
    };
    // Bilancia materie deboli: priorità + bonus se materia con bassa padronanza media
    const subjectWeakness = {};
    published.forEach((q) => {
      if (!subjectWeakness[q.subject]) subjectWeakness[q.subject] = [];
      subjectWeakness[q.subject].push(computeMasteryScore((state.concepts || {})[q.conceptId]));
    });
    const weakBonus = (q) => {
      const arr = subjectWeakness[q.subject] || [0];
      return (1 - arr.reduce((a, b) => a + b, 0) / arr.length) * 12;
    };
    addQuestions(pickQuestions(published.filter((q) => isNewOrFragile(q) && q.subject !== "inglese"), preset.newFragile, used, rng, (q) => score(q) + weakBonus(q)), "nuovo-fragile");
    addQuestions(pickQuestions(published.filter((q) => q.trap), preset.traps, used, rng, (q) => score(q) + weakBonus(q)), "trabocchetto");
    if (preset.english > 0) {
      addQuestions(pickQuestions(published.filter((q) => q.subject === "inglese"), preset.english, used, rng, score), "inglese");
    }
    // Riempimento senza duplicati se qualche categoria è esaurita
    const targetQuestions = preset.reviews + preset.newFragile + preset.traps + preset.english;
    if (items.length < targetQuestions) {
      addQuestions(pickQuestions(published, targetQuestions - items.length, used, rng, (q) => score(q) + weakBonus(q)), "completamento");
    }
    // Mini-caso: meno recente / mai svolto, materia debole preferita
    const caseReviews = state.caseReviews || [];
    const lastCaseAt = {};
    caseReviews.forEach((r) => { lastCaseAt[r.caseId] = r.reviewedAt; });
    const casePool = [...cases].sort((a, b) => String(lastCaseAt[a.id] || "").localeCompare(String(lastCaseAt[b.id] || "")) || (rng() - 0.5));
    const chosenCases = casePool.slice(0, preset.cases);
    // Interleave: ripassi e nuovi alternati, trabocchetti/inglese verso fine, caso ultimo
    const ordered = [];
    const byRole = (role) => items.filter((i) => i.role === role);
    const reviews = byRole("ripasso"); const fresh = [...byRole("nuovo-fragile"), ...byRole("completamento")];
    while (reviews.length || fresh.length) {
      if (reviews.length) ordered.push(reviews.shift());
      if (fresh.length) ordered.push(fresh.shift());
      if (fresh.length && ordered.length % 3 === 0) ordered.push(fresh.shift());
    }
    ordered.push(...byRole("trabocchetto"), ...byRole("inglese"));
    chosenCases.forEach((c) => ordered.push({ kind: "case", caseId: c.id, subject: c.subject || "operativo", role: "mini-caso" }));
    return {
      preset: { ...preset },
      dateKey,
      items: ordered,
      estimatedMinutes: preset.minutes,
      dueTotal: queue.totalDue,
      deferredReviews: queue.deferred.length,
      composition: ordered.reduce((acc, i) => { acc[i.role] = (acc[i.role] || 0) + 1; return acc; }, {})
    };
  }

  function studyDateKeys(state) {
    const keys = new Set();
    (state.attempts || []).forEach((a) => { const k = romeDateKey(a.answeredAt); if (k) keys.add(k); });
    (state.missions || []).forEach((m) => { if (m.dateKey) keys.add(m.dateKey); if (m.completedAt) { const k = romeDateKey(m.completedAt); if (k) keys.add(k); } });
    (state.caseReviews || []).forEach((r) => { const k = romeDateKey(r.reviewedAt); if (k) keys.add(k); });
    (state.oralSessions || []).forEach((o) => { const k = romeDateKey(o.completedAt || o.startedAt); if (k) keys.add(k); });
    (state.oralSimulations || []).forEach((o) => { const k = romeDateKey(o.completedAt || o.startedAt); if (k) keys.add(k); });
    (state.branchingCaseRuns || []).forEach((r) => { const k = romeDateKey(r.completedAt || r.startedAt); if (k) keys.add(k); });
    (state.simulations || []).forEach((sim) => { const k = romeDateKey(sim.submittedAt); if (k) keys.add(k); });
    return [...keys].sort();
  }

  function computeStudyStreak(state, todayKey, weeklyGoalDays = 6) {
    const days = new Set(studyDateKeys(state));
    const recovered = new Set((((state.gamification || {}).streakRecovery || {}).recoveredDates) || []);
    const weekStart = startOfWeekKey(todayKey);
    let weekCount = 0;
    for (let i = 0; i < 7; i += 1) if (days.has(addDaysToDateKey(weekStart, i))) weekCount += 1;
    const restAllowance = Math.max(0, 7 - (Number(weeklyGoalDays) || 6));
    let streak = 0; let restsUsed = 0; let recoveredUsed = 0; let cursor = todayKey;
    if (!days.has(cursor) && !recovered.has(cursor)) cursor = addDaysToDateKey(cursor, -1); // oggi non ancora studiato: serie non azzerata
    for (let i = 0; i < 370; i += 1) {
      if (days.has(cursor)) { streak += 1; cursor = addDaysToDateKey(cursor, -1); }
      else if (recovered.has(cursor) && streak > 0) { recoveredUsed += 1; cursor = addDaysToDateKey(cursor, -1); } // ponte di recupero: non conta come giorno studiato
      else if (restsUsed < restAllowance && streak > 0) { restsUsed += 1; cursor = addDaysToDateKey(cursor, -1); }
      else break;
      if (i > 0 && i % 7 === 0) restsUsed = 0;
    }
    return { streak, weekCount, weeklyGoalDays: Number(weeklyGoalDays) || 6, restDayEarned: weekCount >= (Number(weeklyGoalDays) || 6), studiedToday: days.has(todayKey), recoveredUsed };
  }

  function computeStats(state, questions, cases, todayKey) {
    const published = questions.filter((q) => q.reviewStatus === "verificato");
    const stateCounts = Object.fromEntries(MASTERY_STATES.map((s) => [s, 0]));
    const bySubject = {}; const byTopic = {};
    published.forEach((q) => {
      const c = (state.concepts || {})[q.conceptId];
      const st = c ? (MASTERY_STATES.includes(c.state) ? c.state : deriveConceptState(c)) : "nuovo";
      stateCounts[st] += 1;
      const mastery = computeMasteryScore(c);
      if (!bySubject[q.subject]) bySubject[q.subject] = { subject: q.subject, total: 0, masterySum: 0, seen: 0, fragile: 0, consolidated: 0 };
      const bs = bySubject[q.subject];
      bs.total += 1; bs.masterySum += mastery;
      if (st !== "nuovo") bs.seen += 1;
      if (st === "fragile" || st === "da-verificare") bs.fragile += 1;
      if (st === "consolidato" || st === "padroneggiato") bs.consolidated += 1;
      const topicKey = `${q.subject}::${q.topic || "Generale"}`;
      if (!byTopic[topicKey]) byTopic[topicKey] = { subject: q.subject, topic: q.topic || "Generale", total: 0, masterySum: 0, fragile: 0 };
      byTopic[topicKey].total += 1; byTopic[topicKey].masterySum += mastery;
      if (st === "fragile" || st === "da-verificare") byTopic[topicKey].fragile += 1;
    });
    Object.values(bySubject).forEach((r) => { r.mastery = r.total ? Math.round((r.masterySum / r.total) * 100) / 100 : 0; delete r.masterySum; });
    const weakTopics = Object.values(byTopic)
      .map((r) => ({ ...r, mastery: r.total ? Math.round((r.masterySum / r.total) * 100) / 100 : 0 }))
      .filter((r) => r.fragile > 0 || r.mastery < 0.35)
      .sort((a, b) => (b.fragile - a.fragile) || (a.mastery - b.mastery)).slice(0, 8)
      .map(({ masterySum, ...rest }) => rest);
    const scoredAttempts = (state.attempts || []).filter((a) => !a.diagnostic && !a.immediateRetry);
    const accuracyOf = (arr) => arr.length ? Math.round((arr.filter((a) => a.correct).length / arr.length) * 100) / 100 : null;
    const recent = scoredAttempts.slice(-30);
    const calibration = [1, 2, 3, 4].map((confidence) => {
      const arr = scoredAttempts.filter((a) => Number(a.confidence) === confidence);
      return { confidence, total: arr.length, accuracy: accuracyOf(arr) };
    });
    const confident = scoredAttempts.filter((a) => Number(a.confidence) >= 3);
    const calibrationNote = confident.length >= 8 && accuracyOf(confident) < 0.65
      ? "Tendenza a sovrastimare la sicurezza: rallenta sui trabocchetti e verifica la fonte."
      : confident.length >= 8 && accuracyOf(confident) >= 0.85
        ? "Buona calibrazione: quando ti senti sicuro, di solito hai ragione."
        : "Dati di calibrazione ancora insufficienti.";
    const sims = state.simulations || [];
    const simScores = sims.map((s) => s.result && typeof s.result.score === "number" ? s.result.score : null).filter((v) => v !== null);
    const coverage = published.length ? (published.length - stateCounts.nuovo) / published.length : 0;
    const consolidatedRate = published.length ? (stateCounts.consolidato + stateCounts.padroneggiato) / published.length : 0;
    let readiness;
    if (scoredAttempts.length < 20 && coverage < 0.3) readiness = { level: "dati-insufficienti", label: "Dati insufficienti", detail: "Completa diagnosi e prime missioni: è troppo presto per una stima." };
    else if (simScores.length >= 2 && simScores.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, simScores.length) >= 21 && consolidatedRate >= 0.4) readiness = { level: "consolidato", label: "Consolidato nelle simulazioni", detail: "Simulazioni recenti sopra soglia di riferimento e buona copertura: continua con ripassi e casi." };
    else if (simScores.length >= 2 && simScores.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, simScores.length) >= 21) readiness = { level: "sopra-soglia", label: "Sopra soglia nelle simulazioni", detail: "Bene nelle simulazioni (preset ipotetico): consolida i concetti fragili prima di fidarti del punteggio." };
    else if (simScores.length >= 1 && simScores[simScores.length - 1] >= 17) readiness = { level: "vicino", label: "Vicino alla soglia", detail: "Ultima simulazione vicina alla soglia di riferimento: lavora su argomenti deboli e trabocchetti." };
    else readiness = { level: "in-costruzione", label: "Base in costruzione", detail: "Copertura e consolidamento stanno crescendo: la missione quotidiana è la prossima leva." };
    const weekStart = startOfWeekKey(todayKey);
    const weekAttempts = (state.attempts || []).filter((a) => { const k = romeDateKey(a.answeredAt); return k && diffDateKeys(weekStart, k) >= 0 && diffDateKeys(k, addDaysToDateKey(weekStart, 6)) >= 0; });
    const weekMinutes = Math.round(weekAttempts.reduce((sum, a) => sum + (a.durationMs || 0), 0) / 60000);
    const streak = computeStudyStreak(state, todayKey, state.profile ? state.profile.weeklyGoalDays : 6);
    return {
      total: published.length, stateCounts, bySubject: Object.values(bySubject), weakTopics,
      accuracyHistorical: accuracyOf(scoredAttempts), accuracyRecent: accuracyOf(recent),
      attemptsScored: scoredAttempts.length, calibration, calibrationNote,
      simulations: { count: sims.length, scores: simScores, lastScore: simScores.length ? simScores[simScores.length - 1] : null },
      coverage: Math.round(coverage * 100) / 100, consolidatedRate: Math.round(consolidatedRate * 100) / 100,
      readiness, week: { start: weekStart, attempts: weekAttempts.length, minutes: weekMinutes, ...streak },
      due: planReviewQueue(state, published, todayKey, (MISSION_PRESETS[state.profile ? state.profile.dailyGoalMinutes : 15] || MISSION_PRESETS[15]).reviews),
      casesReviewed: new Set((state.caseReviews || []).map((r) => r.caseId)).size, casesTotal: (cases || []).length
    };
  }

  function buildStudyPlan(state, questions, todayKey) {
    const minutes = [5, 10, 15, 20].includes(Number(state.profile.dailyGoalMinutes)) ? Number(state.profile.dailyGoalMinutes) : 15;
    const weeklyGoalDays = Math.min(7, Math.max(1, Number(state.profile.weeklyGoalDays) || 6));
    const targetDate = isValidDateKey(state.profile.targetDate) ? state.profile.targetDate : null;
    const stats = computeStats(state, questions, [], todayKey);
    const remaining = stats.stateCounts.nuovo + stats.stateCounts.visto + stats.stateCounts.fragile + stats.stateCounts["da-verificare"];
    let daysToTarget = targetDate ? diffDateKeys(todayKey, targetDate) : null;
    let studyDaysToTarget = null; let suggestedNewPerDay = null;
    if (daysToTarget !== null && daysToTarget >= 0) {
      studyDaysToTarget = Math.max(1, Math.round((daysToTarget + 1) * weeklyGoalDays / 7));
      suggestedNewPerDay = Math.max(1, Math.ceil(remaining / studyDaysToTarget));
    }
    const weekStart = startOfWeekKey(todayKey);
    const studied = new Set(studyDateKeys(state));
    const dayNames = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
    const week = dayNames.map((name, i) => {
      const key = addDaysToDateKey(weekStart, i);
      return { name, dateKey: key, isToday: key === todayKey, studied: studied.has(key), plannedMinutes: minutes, rest: false };
    });
    // Riposo settimanale non punitivo: se obiettivo raggiunto, i giorni restanti sono riposo facoltativo.
    const studiedThisWeek = week.filter((d) => d.studied).length;
    if (studiedThisWeek >= weeklyGoalDays) week.forEach((d) => { if (!d.studied && diffDateKeys(todayKey, d.dateKey) >= 0) d.rest = true; });
    let nextAction;
    if (state.activeMission && state.activeMission.status === "in-progress") nextAction = { kind: "resume-mission", label: "Riprendi la missione interrotta", detail: "La missione è salvata sul dispositivo: continui da dove eri rimasto." };
    else if (state.activeDiagnosis && state.activeDiagnosis.status === "in-progress") nextAction = { kind: "resume-diagnosis", label: "Riprendi la diagnosi", detail: "Diagnosi facoltativa già iniziata: puoi completarla o saltarla." };
    else if (!(state.diagnostics || []).length && stats.attemptsScored < 10) nextAction = { kind: "diagnosis", label: "Diagnosi breve facoltativa (14 attività)", detail: "Serve a partire dal punto giusto, senza giudizio definitivo. Puoi saltarla." };
    else if (stats.due.totalDue > 0) nextAction = { kind: "mission", label: `Missione di oggi (${minutes} minuti)`, detail: `${stats.due.totalDue} ripassi in scadenza${stats.due.deferred.length ? `, ${stats.due.deferred.length} redistribuiti nei prossimi giorni senza accumulo punitivo` : ""}.` };
    else if (stats.week.restDayEarned) nextAction = { kind: "rest", label: "Obiettivo settimanale raggiunto: riposo meritato", detail: "Puoi fermarti o fare una missione leggera facoltativa: la serie non si azzera per un giorno di riposo." };
    else nextAction = { kind: "mission", label: `Missione di oggi (${minutes} minuti)`, detail: "Nuovi concetti, fragili, trabocchetti, mini-caso e micro-inglese." };
    return { minutes, weeklyGoalDays, targetDate, daysToTarget, studyDaysToTarget, remainingConcepts: remaining, suggestedNewPerDay, week, nextAction, weeklyMinutes: minutes * weeklyGoalDays };
  }

  /* Schema lessons retrocompatibile:
     { version, manual:{title, sections:[{id,title,items[]|body, subject?, conceptIds?, questionIds?, caseIds?}]},
       dispense:[{id,title,file,subject?,description?,sections?:[{id|anchor,title,page?,summary?,conceptIds?,questionIds?,caseIds?}]}],
       lessons?:[{id,title,subject?,file?,sections:[...]}] }
     Tutti i campi con ? sono opzionali: senza, si usa il fallback per materia. Supporta 5-7+ dispense. */
  function normalizeLessons(lessons) {
    const doc = isPlainObject(lessons) ? lessons : {};
    const manualSections = ((doc.manual && doc.manual.sections) || []).map((s, i) => ({
      id: s.id || s.anchor || `prontuario-${i + 1}`,
      anchor: s.anchor || s.id || `prontuario-${i + 1}`,
      title: s.title || `Sezione ${i + 1}`,
      items: Array.isArray(s.items) ? s.items : (s.body ? [s.body] : []),
      subject: s.subject || null,
      conceptIds: Array.isArray(s.conceptIds) ? s.conceptIds : [],
      questionIds: Array.isArray(s.questionIds) ? s.questionIds : [],
      caseIds: Array.isArray(s.caseIds) ? s.caseIds : []
    }));
    const normalizeSections = (sections) => (Array.isArray(sections) ? sections : []).map((s, i) => ({
      id: s.id || s.anchor || `sezione-${i + 1}`,
      anchor: s.anchor || s.id || `sezione-${i + 1}`,
      title: s.title || `Sezione ${i + 1}`,
      page: Number.isInteger(s.page) && s.page > 0 ? s.page : null,
      summary: s.summary || "",
      items: Array.isArray(s.items) ? s.items : (s.body ? [s.body] : []),
      subject: s.subject || null,
      conceptIds: Array.isArray(s.conceptIds) ? s.conceptIds : [],
      questionIds: Array.isArray(s.questionIds) ? s.questionIds : [],
      caseIds: Array.isArray(s.caseIds) ? s.caseIds : []
    }));
    const dispense = (Array.isArray(doc.dispense) ? doc.dispense : []).map((d, i) => ({
      id: d.id || `dispensa-${i + 1}`, title: d.title || `Dispensa ${i + 1}`, file: d.file || "",
      subject: d.subject || null, description: d.description || "", sections: normalizeSections(d.sections)
    }));
    const extraLessons = (Array.isArray(doc.lessons) ? doc.lessons : []).map((d, i) => ({
      id: d.id || `lezione-${i + 1}`, title: d.title || `Lezione ${i + 1}`, file: d.file || "",
      subject: d.subject || null, description: d.description || "", sections: normalizeSections(d.sections)
    }));
    return { version: doc.version || 1, manualTitle: (doc.manual && doc.manual.title) || "Prontuario rapido unico", manualSections, dispense, lessons: extraLessons };
  }

  const SUBJECT_DISPENSA_HINT = { tulps: ["tulps", "269"], penale: ["penale"], tuel: ["tuel", "enti locali"], amministrativo: ["amministrativo"], privacy: ["privacy", "videosorveglianza"], inglese: ["inglese"], informatica: ["informatica"] };
  function findLessonForQuestion(question, lessons) {
    const norm = normalizeLessons(lessons);
    const matchesRef = (section) => section.questionIds.includes(question.id) || section.conceptIds.includes(question.conceptId);
    for (const dispensa of [...norm.dispense, ...norm.lessons]) {
      for (const section of dispensa.sections) {
        if (matchesRef(section)) {
          return { kind: "dispensa", title: dispensa.title, sectionTitle: section.title, file: dispensa.file, page: section.page, anchor: section.anchor, href: dispensa.file ? dispensa.file + (section.page ? `#page=${section.page}` : "") : null, exact: true };
        }
      }
    }
    for (const section of norm.manualSections) {
      if (matchesRef(section)) return { kind: "manual", title: norm.manualTitle, sectionTitle: section.title, anchor: section.anchor, href: null, exact: true };
    }
    // Fallback per materia (schema P0 senza riferimenti)
    const hints = SUBJECT_DISPENSA_HINT[question.subject] || [];
    const dispensa = norm.dispense.find((d) => d.subject === question.subject)
      || norm.dispense.find((d) => hints.some((h) => `${d.id} ${d.title}`.toLowerCase().includes(h)));
    const manual = norm.manualSections.find((s) => s.subject === question.subject)
      || norm.manualSections.find((s) => hints.some((h) => `${s.id} ${s.title}`.toLowerCase().includes(h)));
    if (dispensa || manual) {
      return {
        kind: dispensa ? "dispensa" : "manual",
        title: dispensa ? dispensa.title : norm.manualTitle,
        sectionTitle: manual ? manual.title : (dispensa.sections[0] ? dispensa.sections[0].title : null),
        file: dispensa ? dispensa.file : null,
        page: null,
        anchor: manual ? manual.anchor : null,
        href: dispensa && dispensa.file ? dispensa.file : null,
        exact: false
      };
    }
    return null;
  }


  /* ================= P2: profili esame, orale, casi a bivi, gamification =================
     Data-driven: nessun conteggio contenuti hardcoded (banca 94->460 domande, 30->48 casi).
     Nessun backend/tracking/notifiche. XP/badge/mappa sono solo personali e locali. */
  const SUBJECTS = ["tulps", "penale", "tuel", "amministrativo", "privacy", "inglese", "informatica"];
  const MAIN_SUBJECTS = ["tulps", "penale", "tuel", "amministrativo", "privacy"];
  const XP_DAILY_CAP = 120;
  const ORAL_RUBRIC = [
    { id: "contenuto", label: "Contenuto e correttezza" },
    { id: "struttura", label: "Struttura dell'esposizione" },
    { id: "terminologia", label: "Terminologia precisa" },
    { id: "sicurezzaLegalita", label: "Sicurezza e legalità (limiti GPG)" },
    { id: "comunicazione", label: "Comunicazione e sintesi" }
  ];
  const BRANCH_DIMENSIONS = [
    { id: "sicurezza", label: "Sicurezza" },
    { id: "legalita", label: "Legalità" },
    { id: "comunicazione", label: "Comunicazione" },
    { id: "documentazione", label: "Documentazione" }
  ];
  const RANKS = [
    { id: "recluta", label: "Recluta", xp: 0 },
    { id: "aspirante", label: "Aspirante GPG", xp: 100 },
    { id: "formazione", label: "Guardia in formazione", xp: 300 },
    { id: "operativa", label: "Guardia operativa", xp: 600 },
    { id: "esperta", label: "Guardia esperta", xp: 1000 },
    { id: "referente", label: "Referente di pattuglia", xp: 1600 },
    { id: "custode", label: "Custode di Cagliari", xp: 2500 }
  ];
  const EXAM_PROFILE_PRESETS = [
    { profileId: "preset-breve", presetId: "breve", label: "Breve (ipotesi)", status: "ipotesi", source: "Preset di allenamento: modalità ufficiali non ancora spiegate", sourceDate: null, instructions: "Allenamento rapido. Inglese e informatica separati, escludibili azzerandoli nel profilo personalizzato.", questionCount: 15, durationMinutes: 18, passingScore: 10.5, pointsCorrect: 1, pointsWrong: 0, pointsBlank: 0, distribution: { tulps: 4, penale: 3, tuel: 2, amministrativo: 2, privacy: 2, inglese: 1, informatica: 1 } },
    { profileId: "preset-standard", presetId: "standard", label: "Standard 30×35 (ipotesi)", status: "ipotesi", source: "Bando Comune di Cagliari: soglia scritta 21/30; numero quesiti, durata e criteri dettagliati non ancora spiegati", sourceDate: "2026-12-21", instructions: "Preset ipotetico di allenamento. Quando saranno spiegate le modalità ufficiali, crea un profilo con stato «ufficiale», fonte e data.", questionCount: 30, durationMinutes: 35, passingScore: 21, pointsCorrect: 1, pointsWrong: 0, pointsBlank: 0, distribution: { tulps: 7, penale: 6, tuel: 5, amministrativo: 5, privacy: 4, inglese: 2, informatica: 1 } },
    { profileId: "preset-intensivo", presetId: "intensivo", label: "Intensivo (ipotesi)", status: "ipotesi", source: "Preset di allenamento: modalità ufficiali non ancora spiegate", sourceDate: null, instructions: "Allenamento lungo per resistenza e gestione del tempo. Non è il formato ufficiale.", questionCount: 45, durationMinutes: 50, passingScore: 31.5, pointsCorrect: 1, pointsWrong: 0, pointsBlank: 0, distribution: { tulps: 10, penale: 9, tuel: 7, amministrativo: 7, privacy: 6, inglese: 3, informatica: 3 } }
  ];
  const MAP_PLACES = [
    { id: "bastione", label: "Bastione Saint Remy", subject: "tulps", module: "TULPS e vigilanza privata", x: 52, y: 38, unlockMastery: 0.25 },
    { id: "castello", label: "Quartiere Castello", subject: "penale", module: "Diritto e procedura penale", x: 58, y: 24, unlockMastery: 0.25 },
    { id: "palazzo-civico", label: "Palazzo Civico · Via Roma", subject: "tuel", module: "TUEL ed enti locali", x: 46, y: 58, unlockMastery: 0.25 },
    { id: "marina", label: "Quartiere Marina", subject: "amministrativo", module: "Diritto amministrativo", x: 38, y: 66, unlockMastery: 0.25 },
    { id: "poetto", label: "Lungomare Poetto", subject: "privacy", module: "Privacy e videosorveglianza", x: 84, y: 62, unlockMastery: 0.25 },
    { id: "porto", label: "Porto e stazione", subject: "inglese", module: "Inglese operativo", x: 30, y: 78, unlockMastery: 0.2 },
    { id: "cittadella", label: "Cittadella universitaria", subject: "informatica", module: "Informatica e sicurezza digitale", x: 66, y: 78, unlockMastery: 0.2 },
    { id: "monte-urpinu", label: "Monte Urpinu", subject: "operativo", module: "Casi pratici e prova orale", x: 72, y: 40, unlockMastery: 0.3 }
  ];
  const BADGE_DEFS = [
    { id: "prima-missione", label: "Prima missione", detail: "Completa la prima missione quotidiana" },
    { id: "sette-giorni", label: "Sette giorni veri", detail: "Studia in 7 giorni distinti (nessuna serie inventata)" },
    { id: "cinquanta-corrette", label: "50 risposte corrette", detail: "50 risposte corrette registrate" },
    { id: "cacciatore-trabocchetti", label: "Cacciatore di trabocchetti", detail: "10 trabocchetti risolti correttamente" },
    { id: "simulazione-sopra-soglia", label: "Simulazione sopra soglia", detail: "Una simulazione sopra la soglia del profilo usato" },
    { id: "prima-orale", label: "Prima urna orale", detail: "Completa la prima estrazione orale con autovalutazione" },
    { id: "orale-completa", label: "Orale completa", detail: "Completa una simulazione orale completa" },
    { id: "caso-senza-critici", label: "Caso senza errori critici", detail: "Caso a bivi completato senza errori critici" },
    { id: "esploratore-casi", label: "Esploratore di casi", detail: "10 casi pratici distinti affrontati" },
    { id: "inglese-operativo", label: "Inglese operativo", detail: "10 risposte corrette di inglese" },
    { id: "informatica-sicura", label: "Informatica sicura", detail: "10 risposte corrette di informatica" },
    { id: "recupero-serie", label: "Recupero usato bene", detail: "Usa un recupero serie per un giorno saltato" },
    { id: "sfida-locale", label: "Sfida locale", detail: "Crea o importa una sfida asincrona locale" },
    { id: "mappa-cagliari", label: "Mappa di Cagliari", detail: "Sblocca 4 luoghi della mappa stilizzata" }
  ];

  function clampNumber(value, min, max, fallback) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }
  function round2(value) { return Math.round(Number(value || 0) * 100) / 100; }
  function numOr(value, fallback) { const n = Number(value); return Number.isFinite(n) ? n : fallback; }

  /* ---- Profili esame ---- */
  function normalizeExamProfile(input) {
    const raw = isPlainObject(input) ? clone(input) : {};
    const distribution = {};
    SUBJECTS.forEach((subject) => { distribution[subject] = Math.max(0, Math.floor(numOr((raw.distribution || {})[subject], 0))); });
    const combined = Math.max(0, Math.floor(numOr((raw.distribution || {})["inglese-informatica"], 0)));
    // Compatibilità profilo P1 (inglese-informatica combinata): se inglese/informatica sono a 0,
    // la combinata viene conservata come chiave separata e gestita da selezione/validazione.
    if (combined > 0 && distribution.inglese === 0 && distribution.informatica === 0) distribution["inglese-informatica"] = combined;
    const distTotal = Object.values(distribution).reduce((a, b) => a + b, 0);
    const questionCount = Math.max(1, Math.floor(numOr(raw.questionCount, distTotal || 30)));
    return {
      profileId: String(raw.profileId || `profilo-${fnv1a(canonicalStringify(raw))}`),
      presetId: raw.presetId || "personalizzato",
      label: String(raw.label || "Profilo personalizzato").slice(0, 90),
      status: raw.status === "ufficiale" ? "ufficiale" : "ipotesi",
      source: String(raw.source || "").slice(0, 400),
      sourceDate: isValidDateKey(raw.sourceDate) ? raw.sourceDate : null,
      instructions: String(raw.instructions || "").slice(0, 1200),
      questionCount,
      durationMinutes: clampNumber(raw.durationMinutes, 1, 600, 35),
      passingScore: round2(numOr(raw.passingScore, Math.ceil(questionCount * 0.7))),
      pointsCorrect: round2(numOr(raw.pointsCorrect, 1)),
      pointsWrong: round2(numOr(raw.pointsWrong, 0)),
      pointsBlank: round2(numOr(raw.pointsBlank, 0)),
      distribution,
      createdAt: raw.createdAt || null,
      updatedAt: raw.updatedAt || null
    };
  }
  function availableBySubject(questions) {
    const concepts = {};
    SUBJECTS.forEach((subject) => { concepts[subject] = new Set(); });
    (questions || []).filter((q) => q.reviewStatus === "verificato").forEach((q) => {
      if (concepts[q.subject]) concepts[q.subject].add(q.conceptId);
    });
    const counts = {};
    SUBJECTS.forEach((subject) => { counts[subject] = concepts[subject].size; });
    counts["inglese-informatica"] = new Set([...concepts.inglese, ...concepts.informatica]).size;
    counts.total = SUBJECTS.reduce((sum, subject) => sum + counts[subject], 0);
    return counts;
  }
  function validateExamProfile(profileInput, questions) {
    const profile = normalizeExamProfile(profileInput);
    const errors = []; const warnings = [];
    const distTotal = Object.values(profile.distribution).reduce((a, b) => a + b, 0);
    if (profile.questionCount < 5 || profile.questionCount > 200) errors.push("Numero domande: usa un valore tra 5 e 200.");
    if (distTotal !== profile.questionCount) errors.push(`Distribuzione materie: somma ${distTotal}, ma le domande sono ${profile.questionCount}.`);
    if (profile.durationMinutes < 5 || profile.durationMinutes > 300) errors.push("Durata: usa un valore tra 5 e 300 minuti.");
    if (!(profile.pointsCorrect > 0)) errors.push("Punti per risposta corretta: devono essere maggiori di 0.");
    if (profile.pointsWrong > profile.pointsCorrect) errors.push("Punti per risposta errata: non possono superare quelli della corretta.");
    if (profile.pointsBlank > profile.pointsCorrect) errors.push("Punti per risposta vuota: non possono superare quelli della corretta.");
    const maxScore = round2(profile.questionCount * profile.pointsCorrect);
    const minScore = round2(profile.questionCount * Math.min(profile.pointsWrong, profile.pointsBlank));
    if (profile.passingScore <= minScore || profile.passingScore > maxScore) errors.push(`Soglia ${profile.passingScore} fuori intervallo possibile (${minScore}–${maxScore}).`);
    if (profile.status === "ufficiale") {
      if (!profile.source.trim()) errors.push("Profilo ufficiale: indica la fonte (es. avviso/bando ufficiale).");
      if (!profile.sourceDate) errors.push("Profilo ufficiale: indica la data della fonte.");
      if (!profile.instructions.trim()) warnings.push("Profilo ufficiale senza istruzioni operative: aggiungile quando saranno spiegate.");
    } else {
      warnings.push("Stato ipotesi: non è il formato ufficiale finché le modalità non saranno spiegate.");
    }
    if (profile.pointsWrong < 0) warnings.push(`Penalità attiva: ogni errata vale ${profile.pointsWrong}; in simulazione conviene valutare se lasciare vuoto (${profile.pointsBlank}).`);
    let availability = null;
    if (Array.isArray(questions)) {
      availability = availableBySubject(questions);
      Object.entries(profile.distribution).forEach(([subject, count]) => {
        if (count > 0 && count > (availability[subject] || 0)) {
          errors.push(`Banca dati insufficiente per ${subject}: richiesti ${count}, disponibili ${availability[subject] || 0} concetti verificati distinti.`);
        }
      });
      if (profile.questionCount > availability.total) errors.push(`Banca dati totale insufficiente: ${availability.total} concetti verificati distinti.`);
      SUBJECTS.forEach((subject) => {
        if ((profile.distribution[subject] || 0) === 0 && subject !== "inglese" && subject !== "informatica") {
          warnings.push(`Materia esclusa dalla distribuzione: ${subject}.`);
        }
      });
      if ((profile.distribution.inglese || 0) === 0 && !profile.distribution["inglese-informatica"]) warnings.push("Inglese escluso da questo profilo.");
      if ((profile.distribution.informatica || 0) === 0 && !profile.distribution["inglese-informatica"]) warnings.push("Informatica esclusa da questo profilo.");
    }
    return { ok: errors.length === 0, errors, warnings, profile, availability, maxScore, minScore };
  }
  function examProfileSnapshot(profile, nowIso = new Date().toISOString()) {
    return { ...normalizeExamProfile(profile), snapshotAt: nowIso };
  }
  function makeExamProfileExport(profile, exportedAt = new Date().toISOString()) {
    return { format: "cagliari-gpg-exam-profile", version: 1, exportedAt, profile: normalizeExamProfile(profile) };
  }
  function parseExamProfileImport(payload) {
    if (!isPlainObject(payload)) throw new Error("File profilo non valido: atteso un oggetto JSON.");
    const raw = payload.format === "cagliari-gpg-exam-profile" ? payload.profile : payload;
    if (!isPlainObject(raw) || !isPlainObject(raw.distribution)) throw new Error("Profilo senza distribuzione materie: importazione annullata.");
    const profile = normalizeExamProfile(raw);
    const validation = validateExamProfile(profile, null);
    if (!validation.ok) throw new Error(`Profilo non valido: ${validation.errors.join(" ")}`);
    return profile;
  }
  function resolveExamProfile(state, bundledPresets, legacyProfile) {
    const presets = (Array.isArray(bundledPresets) && bundledPresets.length ? bundledPresets : EXAM_PROFILE_PRESETS).map(normalizeExamProfile);
    const custom = ((state && state.customExamProfiles) || []).map(normalizeExamProfile);
    const all = [...presets, ...custom];
    const selectedId = state && state.selectedExamProfileId;
    const selected = all.find((pr) => pr.profileId === selectedId);
    if (selected) return { profile: selected, presets, custom, all };
    if (legacyProfile && !selectedId) {
      // Primo avvio P2: standard separato equivalente al preset P1; il legacy resta consultabile.
      const standard = presets.find((pr) => pr.presetId === "standard") || presets[0];
      return { profile: standard, presets, custom, all, legacyProfile: normalizeExamProfile(legacyProfile) };
    }
    return { profile: presets.find((pr) => pr.presetId === "standard") || presets[0], presets, custom, all };
  }

  /* ---- Gamification: stato, XP anti-abuso, gradi, badge, mappa, missioni, sfide ---- */
  function blankGamification() {
    return {
      xp: 0, xpEvents: [], badges: {}, weeklyMissionClaims: {},
      streakRecovery: { recoveredDates: [], usedWeeks: {} },
      personalRecords: {}, challenges: [], importedChallenges: [],
      mapUnlocks: [], migratedXp: 0, migratedXpAt: null
    };
  }
  function normalizeGamification(value) {
    const base = blankGamification();
    const raw = isPlainObject(value) ? clone(value) : {};
    const merged = { ...base, ...raw };
    merged.xp = Math.max(0, Math.floor(numOr(merged.xp, 0)));
    if (!Array.isArray(merged.xpEvents)) merged.xpEvents = [];
    if (!isPlainObject(merged.badges)) merged.badges = {};
    if (!isPlainObject(merged.weeklyMissionClaims)) merged.weeklyMissionClaims = {};
    if (!isPlainObject(merged.streakRecovery)) merged.streakRecovery = base.streakRecovery;
    if (!Array.isArray(merged.streakRecovery.recoveredDates)) merged.streakRecovery.recoveredDates = [];
    if (!isPlainObject(merged.streakRecovery.usedWeeks)) merged.streakRecovery.usedWeeks = {};
    if (!isPlainObject(merged.personalRecords)) merged.personalRecords = {};
    if (!Array.isArray(merged.challenges)) merged.challenges = [];
    if (!Array.isArray(merged.importedChallenges)) merged.importedChallenges = [];
    if (!Array.isArray(merged.mapUnlocks)) merged.mapUnlocks = [];
    return merged;
  }
  function mergeGamification(current, incoming) {
    const next = normalizeGamification(current);
    const other = normalizeGamification(incoming);
    const eventIds = new Set(next.xpEvents.map((e) => e.id));
    other.xpEvents.forEach((event) => { if (!eventIds.has(event.id)) { next.xpEvents.push(clone(event)); eventIds.add(event.id); } });
    next.xp = Math.max(next.xp, other.xp, next.xpEvents.reduce((sum, e) => sum + (e.amount || 0), 0));
    Object.entries(other.badges).forEach(([id, badge]) => {
      if (!next.badges[id] || (badge.unlockedAt && (!next.badges[id].unlockedAt || badge.unlockedAt < next.badges[id].unlockedAt))) next.badges[id] = clone(badge);
    });
    Object.assign(next.weeklyMissionClaims, clone(other.weeklyMissionClaims));
    next.streakRecovery.recoveredDates = [...new Set([...next.streakRecovery.recoveredDates, ...other.streakRecovery.recoveredDates])].sort();
    Object.assign(next.streakRecovery.usedWeeks, clone(other.streakRecovery.usedWeeks));
    Object.entries(other.personalRecords).forEach(([key, value]) => {
      if (typeof value === "number") next.personalRecords[key] = Math.max(numOr(next.personalRecords[key], 0), value);
      else if (!(key in next.personalRecords)) next.personalRecords[key] = clone(value);
    });
    const mergeList = (key) => {
      const ids = new Set(next[key].map((c) => c.id));
      other[key].forEach((c) => { if (!ids.has(c.id)) next[key].push(clone(c)); });
    };
    mergeList("challenges"); mergeList("importedChallenges");
    next.mapUnlocks = [...new Set([...next.mapUnlocks, ...other.mapUnlocks])];
    next.migratedXp = Math.max(next.migratedXp || 0, other.migratedXp || 0);
    next.migratedXpAt = next.migratedXpAt || other.migratedXpAt;
    return next;
  }
  function computeMigratedXp(state) {
    const attempts = (state.attempts || []).filter((a) => !a.immediateRetry && !a.diagnostic);
    const correctConcepts = new Set(attempts.filter((a) => a.correct).map((a) => a.conceptId));
    const consolidated = Object.values(state.concepts || {}).filter((c) => c && ["consolidato", "padroneggiato"].includes(c.state)).length;
    const completedMissions = (state.missions || []).filter((m) => m.status === "completed").length;
    const raw = correctConcepts.size * 2 + consolidated * 5 + completedMissions * 15
      + (state.simulations || []).length * 20 + (state.caseReviews || []).length * 5
      + (state.diagnostics || []).filter((d) => !d.skipped).length * 10;
    return Math.min(400, raw); // tetto prudente: la P2 non parte già "finita"
  }
  function rankForXp(xp) {
    const total = Math.max(0, Math.floor(numOr(xp, 0)));
    let current = RANKS[0]; let nextRank = null;
    RANKS.forEach((rank, index) => {
      if (total >= rank.xp) { current = rank; nextRank = RANKS[index + 1] || null; }
    });
    const span = nextRank ? nextRank.xp - current.xp : 0;
    return { current, next: nextRank, xp: total, xpToNext: nextRank ? nextRank.xp - total : 0, progress: nextRank ? Math.round(((total - current.xp) / span) * 100) / 100 : 1 };
  }
  const XP_BASE = { question: 10, "question-wrong": 2, mission: 20, diagnosis: 15, case: 8, branching: 25, oral: 20, "oral-simulation": 40, simulation: 30, "weekly-mission": 0, challenge: 25 };
  function awardXp(stateInput, eventInput, nowIso = new Date().toISOString()) {
    const state = clone(stateInput);
    state.gamification = normalizeGamification(state.gamification);
    const input = isPlainObject(eventInput) ? eventInput : {};
    const type = input.type || "question";
    const dateKey = isValidDateKey(input.dateKey) ? input.dateKey : romeDateKey(nowIso);
    const sourceKey = input.sourceKey || input.conceptId || input.caseId || input.promptId || input.sessionId || type;
    const deny = (reason) => ({ state, awarded: 0, reason, event: null, rank: rankForXp(state.gamification.xp) });
    if (input.immediateRetry) return deny("Ripasso immediato dopo la soluzione: nessun XP (anti-abuso).");
    if (input.revealedBeforeAnswer) return deny("Soluzione vista prima della risposta: nessun XP.");
    if (type === "question" && input.durationMs != null && input.durationMs < 1200) return deny("Risposta troppo rapida per assegnare XP in modo affidabile.");
    let base = numOr(input.baseXp, XP_BASE[type] ?? 5);
    if (type === "question") {
      base = input.correct ? 10 + (input.trap ? 2 : 0) + (input.wasDue ? 3 : 0) : 2;
    }
    if (["branching", "oral", "simulation", "oral-simulation"].includes(type) && input.scorePercent != null) {
      base = Math.round(base * clampNumber(input.scorePercent, 0, 1, 0));
      if (type === "simulation" && input.passed) base += 10;
    }
    if (type === "weekly-mission") base = Math.max(0, Math.floor(numOr(input.baseXp, 0)));
    if (base <= 0) return deny("Attività registrata, ma XP pari a zero per punteggio o regole anti-abuso.");
    const sameDay = state.gamification.xpEvents.filter((e) => e.dateKey === dateKey && e.type !== "migration");
    // Nessuna ripetizione immediata: stessa fonte entro 10 minuti = 0 XP.
    const nowMs = Date.parse(nowIso);
    const recentSame = sameDay.filter((e) => e.sourceKey === sourceKey && e.type === type && Number.isFinite(nowMs) && Math.abs(nowMs - Date.parse(e.at)) < 10 * 60000);
    if (recentSame.length && ["question", "case", "oral", "branching"].includes(type)) return deny("Ripetizione immediata della stessa attività: XP già assegnato di recente.");
    // Diminishing returns sulla stessa fonte nello stesso giorno: 100% / 50% / 25% / 0.
    const sameSourceCount = sameDay.filter((e) => e.sourceKey === sourceKey && e.type === type).length;
    const factor = sameSourceCount === 0 ? 1 : sameSourceCount === 1 ? 0.5 : sameSourceCount === 2 ? 0.25 : 0;
    if (factor === 0) return deny("Stessa attività già premiata 3 volte oggi: diminishing returns esaurito.");
    let amount = Math.max(1, Math.floor(base * factor));
    const dailyEarned = sameDay.reduce((sum, e) => sum + (e.amount || 0), 0);
    if (dailyEarned >= XP_DAILY_CAP) return deny(`Tetto giornaliero XP raggiunto (${XP_DAILY_CAP}): lo studio resta valido, gli XP riprendono domani.`);
    amount = Math.min(amount, XP_DAILY_CAP - dailyEarned);
    const event = {
      id: input.id || `xp-${type}-${fnv1a(`${sourceKey}|${nowIso}|${state.gamification.xpEvents.length}`)}`,
      type, sourceKey, amount, baseXp: base, factor, dateKey, at: nowIso,
      reason: input.reason || `XP per ${type}`
    };
    if (state.gamification.xpEvents.some((e) => e.id === event.id)) return deny("Evento XP già registrato (idempotenza).");
    const rankBefore = rankForXp(state.gamification.xp).current.id;
    state.gamification.xpEvents.push(event);
    state.gamification.xp += amount;
    const rank = rankForXp(state.gamification.xp);
    return { state, awarded: amount, reason: event.reason, event, rank, rankUp: rank.current.id !== rankBefore };
  }
  function evaluateBadges(stateInput, context = {}, nowIso = new Date().toISOString()) {
    const state = clone(stateInput);
    state.gamification = normalizeGamification(state.gamification);
    const questions = context.questions || [];
    const questionById = new Map(questions.map((q) => [q.id, q]));
    const attempts = (state.attempts || []).filter((a) => !a.immediateRetry);
    const correct = attempts.filter((a) => a.correct);
    const firstDate = (items, pick) => {
      const dates = items.map(pick).filter(Boolean).sort();
      return dates[0] || null;
    };
    const checks = {
      "prima-missione": (state.missions || []).some((m) => m.status === "completed"),
      "sette-giorni": studyDateKeys(state).length >= 7,
      "cinquanta-corrette": correct.length >= 50,
      "cacciatore-trabocchetti": correct.filter((a) => { const q = questionById.get(a.questionId); return q && q.trap; }).length >= 10,
      "simulazione-sopra-soglia": (state.simulations || []).some((s) => s.result && s.result.passed),
      "prima-orale": (state.oralSessions || []).length >= 1,
      "orale-completa": (state.oralSimulations || []).length >= 1,
      "caso-senza-critici": (state.branchingCaseRuns || []).some((r) => r.status === "completed" && !(r.criticalErrors || []).length),
      "esploratore-casi": new Set([...(state.caseReviews || []).map((r) => r.caseId), ...(state.branchingCaseRuns || []).map((r) => r.caseId)]).size >= 10,
      "inglese-operativo": correct.filter((a) => { const q = questionById.get(a.questionId); return q && q.subject === "inglese"; }).length >= 10,
      "informatica-sicura": correct.filter((a) => { const q = questionById.get(a.questionId); return q && q.subject === "informatica"; }).length >= 10,
      "recupero-serie": (state.gamification.streakRecovery.recoveredDates || []).length >= 1,
      "sfida-locale": (state.gamification.challenges || []).length + (state.gamification.importedChallenges || []).length >= 1,
      "mappa-cagliari": evaluateMap(state, questions).filter((place) => place.unlocked).length >= 4
    };
    const evidenceDates = {
      "prima-missione": firstDate((state.missions || []).filter((m) => m.status === "completed"), (m) => m.completedAt),
      "prima-orale": firstDate(state.oralSessions || [], (o) => o.completedAt),
      "orale-completa": firstDate(state.oralSimulations || [], (o) => o.completedAt),
      "simulazione-sopra-soglia": firstDate((state.simulations || []).filter((s) => s.result && s.result.passed), (s) => s.submittedAt)
    };
    const newlyUnlocked = [];
    BADGE_DEFS.forEach((def) => {
      if (checks[def.id] && !state.gamification.badges[def.id]) {
        state.gamification.badges[def.id] = { id: def.id, label: def.label, unlockedAt: evidenceDates[def.id] || nowIso };
        newlyUnlocked.push(def);
      }
    });
    const mapUnlocks = evaluateMap(state, questions).filter((place) => place.unlocked).map((place) => place.id);
    state.gamification.mapUnlocks = [...new Set([...(state.gamification.mapUnlocks || []), ...mapUnlocks])];
    state.gamification.personalRecords = { ...state.gamification.personalRecords, ...computePersonalRecords(state) };
    const badges = BADGE_DEFS.map((def) => ({ ...def, unlocked: Boolean(state.gamification.badges[def.id]), unlockedAt: state.gamification.badges[def.id] ? state.gamification.badges[def.id].unlockedAt : null }));
    return { state, badges, newlyUnlocked };
  }
  function evaluateMap(state, questions) {
    const published = (questions || []).filter((q) => q.reviewStatus === "verificato");
    return MAP_PLACES.map((place) => {
      let progress = 0; let detail = "";
      if (place.subject === "operativo") {
        const casesDone = new Set([...((state && state.caseReviews) || []).map((r) => r.caseId), ...((state && state.branchingCaseRuns) || []).map((r) => r.caseId)]).size;
        const oralDone = ((state && state.oralSessions) || []).length + ((state && state.oralSimulations) || []).length;
        progress = Math.min(1, (casesDone + oralDone) / 10);
        detail = `${casesDone} casi · ${oralDone} orali`;
      } else {
        const subjectQuestions = published.filter((q) => q.subject === place.subject);
        const masterySum = subjectQuestions.reduce((sum, q) => sum + computeMasteryScore(((state && state.concepts) || {})[q.conceptId]), 0);
        progress = subjectQuestions.length ? masterySum / subjectQuestions.length : 0;
        detail = subjectQuestions.length ? `padronanza stimata ${Math.round(progress * 100)}% su ${subjectQuestions.length} concetti` : "nessun concetto in banca dati";
      }
      const previously = ((state && state.gamification && state.gamification.mapUnlocks) || []).includes(place.id);
      return { ...place, progress: Math.round(progress * 100) / 100, detail, unlocked: previously || progress >= place.unlockMastery };
    });
  }
  function weeklyMissions(state, dateKey) {
    const weekStart = startOfWeekKey(dateKey);
    const weekEnd = addDaysToDateKey(weekStart, 6);
    const inWeek = (iso) => { const k = romeDateKey(iso); return k && diffDateKeys(weekStart, k) >= 0 && diffDateKeys(k, weekEnd) >= 0; };
    const attempts = (state.attempts || []).filter((a) => !a.immediateRetry && inWeek(a.answeredAt));
    const missionsDone = (state.missions || []).filter((m) => m.status === "completed" && inWeek(m.completedAt || m.dateKey));
    const oralDone = [...(state.oralSessions || []), ...(state.oralSimulations || [])].filter((o) => inWeek(o.completedAt));
    const branchingDone = (state.branchingCaseRuns || []).filter((r) => r.status === "completed" && inWeek(r.completedAt));
    const simDone = (state.simulations || []).filter((s) => inWeek(s.submittedAt));
    const studyDays = studyDateKeys(state).filter((k) => diffDateKeys(weekStart, k) >= 0 && diffDateKeys(k, weekEnd) >= 0).length;
    const defs = [
      { id: "giorni", label: "Costanza settimanale", detail: "Studia in 4 giorni distinti questa settimana", target: 4, progress: studyDays, rewardXp: 30 },
      { id: "missioni", label: "Missioni quotidiane", detail: "Completa 3 missioni quotidiane", target: 3, progress: missionsDone.length, rewardXp: 30 },
      { id: "risposte", label: "Allenamento mirato", detail: "40 risposte registrate (retry immediati esclusi)", target: 40, progress: attempts.length, rewardXp: 25 },
      { id: "orale-casi", label: "Orale e casi a bivi", detail: "2 attività tra urna orale e casi a bivi", target: 2, progress: oralDone.length + branchingDone.length, rewardXp: 25 },
      { id: "simulazione", label: "Simulazione settimanale", detail: "Consegna 1 simulazione con il profilo scelto", target: 1, progress: simDone.length, rewardXp: 20 }
    ];
    const claims = ((state.gamification || {}).weeklyMissionClaims) || {};
    return defs.map((def) => {
      const id = `${weekStart}:${def.id}`;
      return { ...def, id, weekStart, weekEnd, progress: Math.min(def.progress, def.target), complete: def.progress >= def.target, claimed: Boolean(claims[id]) };
    });
  }
  function claimWeeklyMission(stateInput, missionId, nowIso = new Date().toISOString()) {
    const dateKey = romeDateKey(nowIso);
    const mission = weeklyMissions(stateInput, dateKey).find((m) => m.id === missionId);
    if (!mission) return { state: clone(stateInput), awarded: 0, reason: "Missione settimanale non trovata per questa settimana." };
    if (!mission.complete) return { state: clone(stateInput), awarded: 0, reason: "Missione non ancora completata." };
    if (mission.claimed) return { state: clone(stateInput), awarded: 0, reason: "Ricompensa già riscossa." };
    const result = awardXp(stateInput, { type: "weekly-mission", sourceKey: mission.id, baseXp: mission.rewardXp, id: `xp-weekly-${mission.id}`, reason: `Missione settimanale: ${mission.label}` }, nowIso);
    if (result.awarded > 0) {
      result.state.gamification.weeklyMissionClaims[mission.id] = { claimedAt: nowIso, xp: result.awarded };
    }
    return { ...result, mission };
  }
  function useStreakRecovery(stateInput, recoveredDateKey, nowIso = new Date().toISOString()) {
    const state = clone(stateInput);
    state.gamification = normalizeGamification(state.gamification);
    const todayKey = romeDateKey(nowIso);
    const fail = (reason) => ({ state: clone(stateInput), applied: false, reason });
    if (!isValidDateKey(recoveredDateKey)) return fail("Data di recupero non valida.");
    if (diffDateKeys(recoveredDateKey, todayKey) < 0) return fail("Non puoi recuperare un giorno futuro.");
    if (diffDateKeys(recoveredDateKey, todayKey) > 3) return fail("Recupero possibile solo per un giorno saltato negli ultimi 3 giorni.");
    if (studyDateKeys(state).includes(recoveredDateKey)) return fail("Quel giorno risulta già studiato: recupero non necessario.");
    if (state.gamification.streakRecovery.recoveredDates.includes(recoveredDateKey)) return fail("Giorno già recuperato.");
    const weekStart = startOfWeekKey(recoveredDateKey);
    if (state.gamification.streakRecovery.usedWeeks[weekStart]) return fail("Hai già usato il recupero di questa settimana (massimo 1).");
    const studiedBefore = studyDateKeys(state).some((k) => diffDateKeys(k, recoveredDateKey) > 0);
    if (!studiedBefore) return fail("Serve almeno un giorno di studio precedente: il recupero non inventa una serie.");
    state.gamification.streakRecovery.recoveredDates.push(recoveredDateKey);
    state.gamification.streakRecovery.recoveredDates.sort();
    state.gamification.streakRecovery.usedWeeks[weekStart] = { recoveredDateKey, usedAt: nowIso };
    return { state, applied: true, reason: `Serie protetta per il ${recoveredDateKey}: il giorno resta segnato come recupero, non come studio.` };
  }
  function computePersonalRecords(state) {
    const simPercents = (state.simulations || []).map((s) => s.result && s.result.maxScore ? s.result.score / s.result.maxScore : null).filter((v) => v !== null);
    const oralPercents = [...(state.oralSessions || []), ...(state.oralSimulations || [])].map((o) => o.result ? o.result.percent : null).filter((v) => v !== null && v !== undefined);
    const branchingPercents = (state.branchingCaseRuns || []).filter((r) => r.result).map((r) => r.result.percent);
    const correct = (state.attempts || []).filter((a) => !a.immediateRetry && a.correct).length;
    return {
      bestSimulationPercent: simPercents.length ? Math.round(Math.max(...simPercents) * 100) : 0,
      bestOralPercent: oralPercents.length ? Math.round(Math.max(...oralPercents) * 100) : 0,
      bestBranchingPercent: branchingPercents.length ? Math.round(Math.max(...branchingPercents) * 100) : 0,
      totalCorrect: correct,
      studyDays: studyDateKeys(state).length,
      simulationsCompleted: (state.simulations || []).length,
      oralCompleted: (state.oralSessions || []).length + (state.oralSimulations || []).length
    };
  }
  function base64UrlEncode(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    const encoded = typeof btoa !== "undefined" ? btoa(binary) : Buffer.from(text, "utf8").toString("base64");
    return encoded.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  }
  function base64UrlDecode(code) {
    const padded = code.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (code.length % 4)) % 4);
    if (typeof atob !== "undefined") {
      const binary = atob(padded);
      const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    }
    return Buffer.from(padded, "base64").toString("utf8");
  }
  function createChallenge(input = {}, nowIso = new Date().toISOString()) {
    const challenge = {
      id: input.id || `sfida-${fnv1a(`${nowIso}|${input.title || ""}|${Math.random()}`)}`,
      format: "cagliari-gpg-challenge", version: 1,
      title: String(input.title || "Sfida personale").slice(0, 90),
      type: ["simulation", "quiz", "oral", "branching"].includes(input.type) ? input.type : "simulation",
      subject: SUBJECTS.includes(input.subject) ? input.subject : null,
      target: Math.max(1, numOr(input.target, 21)),
      targetLabel: String(input.targetLabel || "").slice(0, 120),
      creator: String(input.creator || "").slice(0, 60),
      createdAt: nowIso,
      expiresAt: input.expiresAt || null,
      note: "Sfida asincrona locale: nessun backend, nessun invio automatico. Condividi il codice solo con chi vuoi."
    };
    const payload = canonicalStringify(challenge);
    const code = `GPG2.${base64UrlEncode(payload)}.${fnv1a(payload)}`;
    return { challenge, code };
  }
  function decodeChallenge(code) {
    const text = String(code || "").trim();
    const match = text.match(/^GPG2\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/);
    if (!match) throw new Error("Codice sfida non riconosciuto (formato GPG2.…).");
    let payload;
    try { payload = base64UrlDecode(match[1]); } catch (_) { throw new Error("Codice sfida danneggiato: decodifica fallita."); }
    if (fnv1a(payload) !== match[2]) throw new Error("Codice sfida modificato o danneggiato: checksum non corrispondente.");
    const challenge = JSON.parse(payload);
    if (challenge.format !== "cagliari-gpg-challenge") throw new Error("Codice sfida di formato diverso.");
    return challenge;
  }
  function evaluateChallenge(state, challenge, questions = []) {
    const since = challenge.importedAt || challenge.createdAt || "";
    const after = (iso) => !since || String(iso || "") >= since;
    let progress = 0; let detail = "";
    if (challenge.type === "simulation") {
      const scores = (state.simulations || []).filter((s) => after(s.submittedAt) && s.result).map((s) => s.result.score);
      progress = scores.length ? Math.max(...scores) : 0;
      detail = `Miglior punteggio simulazione dal ${since ? since.slice(0, 10) : "inizio"}: ${progress}`;
    } else if (challenge.type === "quiz") {
      const byId = new Map((questions || []).map((q) => [q.id, q]));
      progress = (state.attempts || []).filter((a) => a.correct && !a.immediateRetry && after(a.answeredAt)
        && (!challenge.subject || (byId.get(a.questionId) && byId.get(a.questionId).subject === challenge.subject))).length;
      detail = `${progress} risposte corrette${challenge.subject ? ` in ${challenge.subject}` : ""}`;
    } else if (challenge.type === "oral") {
      progress = [...(state.oralSessions || []), ...(state.oralSimulations || [])].filter((o) => after(o.completedAt)).length;
      detail = `${progress} attività orali completate`;
    } else {
      const percents = (state.branchingCaseRuns || []).filter((r) => r.status === "completed" && after(r.completedAt) && r.result).map((r) => Math.round(r.result.percent * 100));
      progress = percents.length ? Math.max(...percents) : 0;
      detail = `Miglior caso a bivi: ${progress}%`;
    }
    return { progress, target: challenge.target, complete: progress >= challenge.target, detail, expired: Boolean(challenge.expiresAt && new Date().toISOString() > challenge.expiresAt) };
  }
  function importChallenge(stateInput, code, nowIso = new Date().toISOString()) {
    const challenge = decodeChallenge(code);
    const state = clone(stateInput);
    state.gamification = normalizeGamification(state.gamification);
    if (state.gamification.importedChallenges.some((c) => c.id === challenge.id)) {
      return { state, applied: false, challenge, reason: "Sfida già importata." };
    }
    const imported = { ...challenge, importedAt: nowIso };
    state.gamification.importedChallenges.push(imported);
    return { state, applied: true, challenge: imported, reason: "Sfida importata localmente." };
  }

  /* ---- Urna orale e simulazione orale ---- */
  function oralPromptFromQuestion(question, kind) {
    const correct = (question.options || []).find((o) => o.id === question.correctOptionId);
    return {
      promptId: `orale-q-${question.id}`, kind: kind || "domanda", subject: question.subject,
      questionId: question.id, conceptId: question.conceptId, caseId: null,
      title: question.topic || "Argomento orale",
      prompt: question.subject === "inglese"
        ? `In English, explain and use in a work situation: ${question.stem}`
        : `Illustra in modo ordinato: ${question.topic || question.stem}. Domanda di partenza: ${question.stem}`,
      outline: ["Inquadramento: che cos'è e dove si colloca", "Regola principale e fonte", "Applicazione pratica per la GPG del Comune", "Limiti, divieti ed errori da evitare", "Chiusura sintetica"],
      modelAnswer: `${correct ? `Risposta corretta: ${correct.text}. ` : ""}${question.explanation || ""}`,
      keyPoints: [correct ? correct.text : question.topic].filter(Boolean),
      criticalErrors: Object.values(question.distractorExplanations || {}).slice(0, 3),
      sources: question.sources || []
    };
  }
  function oralPromptFromCase(caseItem, kind) {
    return {
      promptId: `orale-case-${caseItem.id}`, kind: kind || "caso", subject: caseItem.subject || "operativo",
      questionId: null, conceptId: (caseItem.conceptIds || [])[0] || null, caseId: caseItem.id,
      title: caseItem.title,
      prompt: `${caseItem.scenario} Esponi come agiresti, in ordine: sicurezza, legalità/limiti, comunicazione, documentazione e allerta.`,
      outline: ["Valutazione immediata del rischio", "Che cosa può e non può fare la GPG", "Comunicazione con utente/responsabile", "Allerta 112/responsabile se serve", "Annotazione finale: fatti, ora, testimoni"],
      modelAnswer: caseItem.solution || "",
      keyPoints: caseItem.keyPoints || [],
      criticalErrors: caseItem.criticalErrors || [],
      sources: caseItem.sources || []
    };
  }
  function drawOralPrompt(input = {}) {
    const { questions = [], cases = [], state = {}, kind = "materia", subject = null, rng = Math.random } = input;
    const published = questions.filter((q) => q.reviewStatus === "verificato");
    const weakConceptIds = new Set(Object.values(state.concepts || {})
      .filter((c) => c && (c.oralWeak || c.state === "fragile" || c.needsReview)).map((c) => c.conceptId));
    const pick = (pool) => {
      if (!pool.length) return null;
      const weak = pool.filter((q) => weakConceptIds.has(q.conceptId));
      const candidates = weak.length && rng() < 0.6 ? weak : pool; // riprogramma deboli senza escludere il resto
      return candidates[Math.floor(rng() * candidates.length)];
    };
    if (kind === "caso") {
      if (!cases.length) throw new Error("Nessun caso disponibile per l'urna orale.");
      return oralPromptFromCase(cases[Math.floor(rng() * cases.length)], "caso");
    }
    let pool = published;
    let resolvedKind = kind;
    if (kind === "inglese" || kind === "informatica") pool = published.filter((q) => q.subject === kind);
    else if (kind === "materia") {
      const chosenSubject = SUBJECTS.includes(subject) ? subject : MAIN_SUBJECTS[Math.floor(rng() * MAIN_SUBJECTS.length)];
      pool = published.filter((q) => q.subject === chosenSubject);
      resolvedKind = "materia";
    } else if (subject && SUBJECTS.includes(subject)) pool = published.filter((q) => q.subject === subject);
    const question = pick(pool);
    if (!question) throw new Error("Nessuna domanda verificata disponibile per questa estrazione orale.");
    return oralPromptFromQuestion(question, resolvedKind);
  }
  function normalizeOralTimers(settings = {}) {
    return {
      prepMinutes: clampNumber(settings.oralPrepMinutes ?? settings.prepMinutes, 0, 5, 2),
      exposureMinutes: clampNumber(settings.oralExposureMinutes ?? settings.exposureMinutes, 3, 5, 4)
    };
  }
  function scoreOralRubric(rubric = {}, criticalErrorsChecked = []) {
    const values = ORAL_RUBRIC.map((criterion) => clampNumber(rubric[criterion.id], 0, 5, 0));
    const average = values.reduce((a, b) => a + b, 0) / ORAL_RUBRIC.length;
    const percent = Math.round((average / 5) * 1000) / 1000;
    const criticalCount = (criticalErrorsChecked || []).filter(Boolean).length;
    const weak = percent < 0.6 || criticalCount > 0;
    return {
      average: Math.round(average * 100) / 100, percent, criticalCount, weak,
      level: criticalCount > 0 ? "da riprogrammare: errore critico segnalato"
        : percent >= 0.85 ? "solida" : percent >= 0.7 ? "buona, da rifinire" : percent >= 0.5 ? "fragile" : "da rafforzare",
      nextReviewDays: criticalCount > 0 ? 1 : percent < 0.5 ? 1 : percent < 0.7 ? 3 : percent < 0.85 ? 7 : 14
    };
  }
  function applyOralSession(stateInput, sessionInput, nowIso = new Date().toISOString()) {
    const state = clone(stateInput);
    if (!Array.isArray(state.oralSessions)) state.oralSessions = [];
    const result = scoreOralRubric(sessionInput.rubric || {}, sessionInput.criticalErrorsChecked || []);
    const todayKey = romeDateKey(nowIso);
    const session = {
      id: sessionInput.id || `oral-${Date.parse(nowIso)}-${fnv1a(JSON.stringify(sessionInput.prompt || {}))}`,
      kind: sessionInput.kind || (sessionInput.prompt && sessionInput.prompt.kind) || "materia",
      prompt: clone(sessionInput.prompt || {}),
      prepMinutes: normalizeOralTimers(sessionInput).prepMinutes,
      exposureMinutes: normalizeOralTimers(sessionInput).exposureMinutes,
      prepUsedSeconds: numOr(sessionInput.prepUsedSeconds, null),
      exposureUsedSeconds: numOr(sessionInput.exposureUsedSeconds, null),
      attemptedAt: sessionInput.attemptedAt || null,
      revealedAt: sessionInput.revealedAt || null,
      rubric: clone(sessionInput.rubric || {}),
      criticalErrorsChecked: clone(sessionInput.criticalErrorsChecked || []),
      selfNotes: String(sessionInput.selfNotes || "").slice(0, 1000),
      audio: sessionInput.audio ? { recorded: true, durationSeconds: numOr(sessionInput.audio.durationSeconds, null), stored: "solo-sessione-locale-non-nel-backup" } : { recorded: false },
      result, nextReviewDate: addDaysToDateKey(todayKey, result.nextReviewDays),
      startedAt: sessionInput.startedAt || nowIso, completedAt: nowIso
    };
    if (!state.oralSessions.some((o) => o.id === session.id)) state.oralSessions.push(session);
    const conceptId = session.prompt.conceptId;
    if (conceptId) {
      const concept = state.concepts[conceptId] || blankConcept(conceptId);
      ensureSrs(concept);
      concept.seenAt = concept.seenAt || nowIso;
      concept.oralWeak = result.weak;
      concept.oralDueDate = session.nextReviewDate;
      concept.lastOralAt = nowIso;
      concept.lastOralPercent = result.percent;
      if (result.weak) {
        concept.needsReview = true;
        if (concept.state === "nuovo" || concept.state === "consolidato" || concept.state === "padroneggiato") concept.state = "fragile";
        const due = session.nextReviewDate;
        if (!concept.srs.dueDate || due < concept.srs.dueDate) { concept.srs.dueDate = due; concept.srs.intervalDays = result.nextReviewDays; }
        concept.srs.reason = "Urna orale debole o errore critico: riprogrammato a breve.";
      } else if (concept.state === "nuovo") concept.state = "visto";
      state.concepts[conceptId] = concept;
    }
    state.activeOral = null;
    return { state, session };
  }
  function buildOralSimulation(input = {}) {
    const { questions = [], cases = [], state = {}, rng = Math.random } = input;
    const sections = [];
    MAIN_SUBJECTS.forEach((subject) => sections.push({ sectionId: `materia-${subject}`, label: subject, prompt: drawOralPrompt({ questions, cases, state, kind: "materia", subject, rng }) }));
    sections.push({ sectionId: "caso", label: "caso pratico", prompt: drawOralPrompt({ questions, cases, state, kind: "caso", rng }) });
    sections.push({ sectionId: "inglese", label: "inglese", prompt: drawOralPrompt({ questions, cases, state, kind: "inglese", rng }) });
    sections.push({ sectionId: "informatica", label: "informatica", prompt: drawOralPrompt({ questions, cases, state, kind: "informatica", rng }) });
    return { sections, timers: normalizeOralTimers(input.settings || {}) };
  }
  function scoreOralSimulation(sectionResults = []) {
    const rows = sectionResults.map((section) => {
      const result = scoreOralRubric(section.rubric || {}, section.criticalErrorsChecked || []);
      return { sectionId: section.sectionId, label: section.label || section.sectionId, ...result };
    });
    const mainRows = rows.filter((r) => !["inglese", "informatica"].includes(r.sectionId));
    const english = rows.find((r) => r.sectionId === "inglese");
    const informatics = rows.find((r) => r.sectionId === "informatica");
    const mainPercent = mainRows.length ? mainRows.reduce((sum, r) => sum + r.percent, 0) / mainRows.length : 0;
    const increments = {
      inglese: english ? round2(english.percent * 1.5) : 0,
      informatica: informatics ? round2(informatics.percent * 1.5) : 0,
      maxEach: 1.5
    };
    const percent = rows.length ? Math.round((rows.reduce((sum, r) => sum + r.percent, 0) / rows.length) * 1000) / 1000 : 0;
    return {
      rows, percent,
      mainReferenceScore30: round2(mainPercent * 30),
      increments,
      criticalCount: rows.reduce((sum, r) => sum + r.criticalCount, 0),
      weakSections: rows.filter((r) => r.weak).map((r) => r.sectionId),
      note: "Report prudente di allenamento: punteggi separati e incrementi inglese/informatica con riferimento massimo 1,5 ciascuno. Non è una previsione del voto ufficiale né sostituisce i criteri della commissione."
    };
  }

  /* ---- Casi a bivi (schema nativo + fallback dalla rubrica) ---- */
  function branchingNodesOf(caseItem) {
    const raw = caseItem.branching || caseItem.branchingCase || null;
    if (raw && Array.isArray(raw.nodes) && raw.nodes.length) return { native: true, startNodeId: raw.startNodeId || raw.nodes[0].id, nodes: raw.nodes };
    if (Array.isArray(caseItem.nodes) && caseItem.nodes.length) return { native: true, startNodeId: caseItem.startNodeId || caseItem.nodes[0].id, nodes: caseItem.nodes };
    if (Array.isArray(caseItem.branchingNodes) && caseItem.branchingNodes.length) return { native: true, startNodeId: caseItem.startNodeId || caseItem.branchingNodes[0].id, nodes: caseItem.branchingNodes };
    return null;
  }
  function normalizeBranchingCase(caseItem) {
    if (!caseItem || !caseItem.id) return null;
    const native = branchingNodesOf(caseItem);
    let nodes; let startNodeId; let synthesized = false;
    if (native) {
      startNodeId = native.startNodeId;
      nodes = native.nodes.map((node, index) => ({
        id: node.id || `nodo-${index + 1}`,
        title: node.title || `Bivio ${index + 1}`,
        prompt: node.prompt || node.text || node.scenario || "",
        choices: (node.choices || node.options || []).map((choice, choiceIndex) => ({
          id: choice.id || `scelta-${choiceIndex + 1}`,
          label: choice.label || choice.text || `Scelta ${choiceIndex + 1}`,
          nextNodeId: choice.nextNodeId || choice.next || null,
          feedback: choice.feedback || choice.explanation || "",
          criticalError: Boolean(choice.criticalError || (Array.isArray(choice.criticalErrors) && choice.criticalErrors.length)),
          criticalErrorLabel: typeof choice.criticalError === "string" ? choice.criticalError : (choice.criticalErrors || [])[0] || null,
          scores: Object.fromEntries(BRANCH_DIMENSIONS.map((dim) => [dim.id, clampNumber((choice.scores || choice.points || {})[dim.id], 0, 2, choice.criticalError ? 0 : 1)]))
        }))
      }));
    } else {
      const keyPoints = (caseItem.keyPoints || []).filter(Boolean);
      const critical = (caseItem.criticalErrors || []).filter(Boolean);
      if (keyPoints.length < 2 || critical.length < 1) return null; // resta consultabile/rubrica
      synthesized = true;
      const steps = keyPoints.slice(0, 3);
      startNodeId = "bivio-1";
      nodes = steps.map((keyPoint, index) => {
        const focus = BRANCH_DIMENSIONS[index % BRANCH_DIMENSIONS.length].id;
        const secondary = BRANCH_DIMENSIONS[(index + 1) % BRANCH_DIMENSIONS.length].id;
        const correctScores = Object.fromEntries(BRANCH_DIMENSIONS.map((dim) => [dim.id, dim.id === secondary ? 1 : 2]));
        const wrongA = critical[index % critical.length];
        const wrongB = critical[(index + 1) % critical.length];
        const choices = [
          { id: "corretta", label: keyPoint, nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: `Corretto: è un punto indispensabile del caso. ${caseItem.solution || ""}`, criticalError: false, criticalErrorLabel: null, scores: correctScores },
          { id: "critica-a", label: wrongA, nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: "Errore critico: questa condotta va evitata. Rileggi la soluzione ragionata nel debrief.", criticalError: true, criticalErrorLabel: wrongA, scores: { sicurezza: 0, legalita: 0, comunicazione: 0, documentazione: 0 } },
          { id: "rimanda", label: "Rimanda la decisione senza annotare nulla e senza avvisare il responsabile", nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: "Scelta debole: mancano comunicazione, allerta e documentazione.", criticalError: false, criticalErrorLabel: null, scores: { sicurezza: 1, legalita: 1, comunicazione: 0, documentazione: 0 } }
        ];
        if (wrongB && wrongB !== wrongA) choices.push({ id: "critica-b", label: wrongB, nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: "Errore critico: condotta da evitare per limiti e sicurezza della GPG.", criticalError: true, criticalErrorLabel: wrongB, scores: { sicurezza: 0, legalita: 0, comunicazione: 1, documentazione: 0 } });
        // Ordine deterministico ma non banale (la corretta non è sempre prima).
        const rotation = parseInt(fnv1a(`${caseItem.id}:${index}`), 16) % choices.length;
        const rotated = [...choices.slice(rotation), ...choices.slice(0, rotation)];
        return {
          id: `bivio-${index + 1}`,
          title: `Bivio ${index + 1} di ${steps.length}`,
          prompt: index === 0 ? caseItem.scenario : "La situazione evolve: qual è la prossima condotta corretta?",
          choices: rotated
        };
      });
    }
    const nodeIds = new Set(nodes.map((n) => n.id));
    const errors = [];
    if (!nodeIds.has(startNodeId)) errors.push(`Nodo iniziale ${startNodeId} inesistente.`);
    nodes.forEach((node) => {
      if (!node.choices.length) errors.push(`Nodo ${node.id} senza scelte.`);
      node.choices.forEach((choice) => {
        if (choice.nextNodeId && !nodeIds.has(choice.nextNodeId)) errors.push(`Scelta ${choice.id} punta a nodo inesistente ${choice.nextNodeId}.`);
      });
    });
    return { caseId: caseItem.id, title: caseItem.title, synthesized, startNodeId, nodes, errors, valid: errors.length === 0 };
  }
  function branchingScore(run) {
    const dimensions = {};
    BRANCH_DIMENSIONS.forEach((dim) => { dimensions[dim.id] = { id: dim.id, label: dim.label, score: 0, max: 0, percent: 0 }; });
    (run.steps || []).forEach((step) => {
      BRANCH_DIMENSIONS.forEach((dim) => {
        dimensions[dim.id].score += numOr((step.scores || {})[dim.id], 0);
        dimensions[dim.id].max += 2;
      });
    });
    let total = 0; let max = 0;
    Object.values(dimensions).forEach((dim) => { dim.percent = dim.max ? Math.round((dim.score / dim.max) * 100) / 100 : 0; total += dim.score; max += dim.max; });
    const percent = max ? Math.round((total / max) * 1000) / 1000 : 0;
    return {
      dimensions: Object.values(dimensions), total, max, percent,
      criticalCount: (run.criticalErrors || []).length,
      level: (run.criticalErrors || []).length ? "da ripassare: errore critico presente" : percent >= 0.85 ? "condotta solida" : percent >= 0.65 ? "buona, con punti da rifinire" : "fragile: ripeti il caso dopo la rubrica"
    };
  }
  function startBranchingRun(caseItem, nowIso = new Date().toISOString()) {
    const normalized = normalizeBranchingCase(caseItem);
    if (!normalized || !normalized.valid) throw new Error(normalized ? `Caso a bivi non valido: ${normalized.errors.join(" ")}` : "Questo caso non ha una struttura a bivi: resta consultabile con rubrica.");
    return {
      id: `branching-${caseItem.id}-${Date.parse(nowIso)}`, caseId: caseItem.id, title: caseItem.title,
      synthesized: normalized.synthesized, status: "in-progress", currentNodeId: normalized.startNodeId,
      steps: [], criticalErrors: [], startedAt: nowIso, completedAt: null, result: null
    };
  }
  function chooseBranch(runInput, caseItem, choiceId, nowIso = new Date().toISOString()) {
    const normalized = normalizeBranchingCase(caseItem);
    if (!normalized || !normalized.valid) throw new Error("Caso a bivi non valido o assente.");
    const run = clone(runInput);
    if (run.status !== "in-progress") throw new Error("Caso a bivi già completato.");
    const node = normalized.nodes.find((n) => n.id === run.currentNodeId);
    if (!node) throw new Error(`Nodo corrente inesistente: ${run.currentNodeId}`);
    const choice = node.choices.find((c) => c.id === choiceId);
    if (!choice) throw new Error(`Scelta inesistente: ${choiceId}`);
    const step = { nodeId: node.id, nodeTitle: node.title, choiceId: choice.id, label: choice.label, feedback: choice.feedback, criticalError: choice.criticalError, scores: clone(choice.scores), at: nowIso };
    run.steps.push(step);
    if (choice.criticalError) run.criticalErrors.push(choice.criticalErrorLabel || choice.label);
    if (choice.nextNodeId) {
      run.currentNodeId = choice.nextNodeId;
    } else {
      run.currentNodeId = null;
      run.status = "completed";
      run.completedAt = nowIso;
      run.result = branchingScore(run);
      run.debrief = {
        solution: caseItem.solution || "",
        keyPoints: caseItem.keyPoints || [],
        criticalErrors: caseItem.criticalErrors || [],
        sources: caseItem.sources || [],
        note: run.criticalErrors.length
          ? "Debrief: hai commesso almeno un errore critico. Rileggi punti indispensabili e limiti GPG, poi ripeti il caso domani."
          : "Debrief: nessuna condotta critica. Confronta comunque le tue scelte con la soluzione ragionata."
      };
    }
    return { run, step, node, choice, normalized };
  }


  return {
    APP_VERSION,
    SCHEMA_VERSION,
    SUPPORTED_SCHEMA_VERSIONS,
    TIME_ZONE,
    MASTERY_STATES,
    MISSION_PRESETS,
    DIAGNOSIS_DISTRIBUTION,
    clone,
    canonicalStringify,
    fnv1a,
    shuffle,
    createEmptyState,
    validateLegacyPayload,
    legacyFingerprint,
    analyzeLegacyImport,
    applyLegacyImport,
    validateStateShape,
    mergeBackupState,
    updateConceptAfterAttempt,
    selectSimulationQuestions,
    scoreSimulation,
    blankConcept,
    blankSrs,
    ensureSrs,
    isValidDateKey,
    romeDateKey,
    addDaysToDateKey,
    diffDateKeys,
    weekdayOfDateKey,
    startOfWeekKey,
    scheduleAfterAttempt,
    computeMasteryScore,
    deriveConceptState,
    seedConceptSrs,
    migrateState,
    dueConcepts,
    planReviewQueue,
    selectDiagnosisQuestions,
    summarizeDiagnosis,
    buildMission,
    studyDateKeys,
    computeStudyStreak,
    computeStats,
    buildStudyPlan,
    normalizeLessons,
    findLessonForQuestion,
    /* P2 */
    SUBJECTS, MAIN_SUBJECTS, XP_DAILY_CAP, ORAL_RUBRIC, BRANCH_DIMENSIONS, RANKS, EXAM_PROFILE_PRESETS, MAP_PLACES, BADGE_DEFS,
    clampNumber, round2,
    normalizeExamProfile, availableBySubject, validateExamProfile, examProfileSnapshot, makeExamProfileExport, parseExamProfileImport, resolveExamProfile,
    blankGamification, normalizeGamification, mergeGamification, computeMigratedXp, rankForXp, awardXp,
    evaluateBadges, evaluateMap, weeklyMissions, claimWeeklyMission, useStreakRecovery, computePersonalRecords,
    createChallenge, decodeChallenge, evaluateChallenge, importChallenge,
    oralPromptFromQuestion, oralPromptFromCase, drawOralPrompt, normalizeOralTimers, scoreOralRubric, applyOralSession, buildOralSimulation, scoreOralSimulation,
    normalizeBranchingCase, branchingScore, startBranchingRun, chooseBranch
  };
})();

if (typeof module !== "undefined" && module.exports) module.exports = CagliariGPGCore;
if (typeof window !== "undefined") window.CagliariGPGCore = CagliariGPGCore;


/* Browser UI */
if (typeof document !== "undefined") {
  const Core = CagliariGPGCore;
  const STORAGE_KEY = "cagliari_gpg_p2_state_v4";
  const P1_STORAGE_KEY = "cagliari_gpg_p1_state_v3";
  const P0_STORAGE_KEY = "cagliari_gpg_p0_state_v2";
  const UNDO_KEY = "cagliari_gpg_p2_import_undo_v4";
  const P1_UNDO_KEY = "cagliari_gpg_p1_import_undo_v3";
  const P0_UNDO_KEY = "cagliari_gpg_p0_import_undo_v2";
  const SUBJECT_LABELS = {
    tulps: "TULPS e vigilanza privata",
    penale: "Diritto e procedura penale",
    tuel: "TUEL ed enti locali",
    amministrativo: "Diritto amministrativo",
    privacy: "Privacy e videosorveglianza",
    inglese: "Inglese operativo",
    informatica: "Informatica e sicurezza digitale"
  };

  let data = { questions: [], cases: [], lessons: null, legacyMap: [], examProfile: null, examPresets: [] };
  let state = loadState();
  let currentView = "home";
  let quizSession = null;
  let simulationTimer = null;
  let pendingLegacy = [];
  let pendingLegacyAnalysis = null;
  let replaceBackupDownloaded = false;
  let pendingBackup = null;
  let backupReplaceDownloaded = false;
  let materialTab = "cases";
  let toastTimer = null;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function escapeHtml(value) {
    return String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function loadState() {
    // Chiave nuova v4; le chiavi P1 (v3) e P0 (v2) vengono lette/migrate ma MAI cancellate.
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      let fromOlderKey = false;
      if (!raw) { raw = localStorage.getItem(P1_STORAGE_KEY); fromOlderKey = Boolean(raw); }
      if (!raw) { raw = localStorage.getItem(P0_STORAGE_KEY); fromOlderKey = Boolean(raw); }
      if (!raw) return Core.createEmptyState();
      const parsed = JSON.parse(raw);
      const validation = Core.validateStateShape(parsed);
      if (!validation.ok) throw new Error(validation.errors.join(" "));
      const migrated = Core.migrateState(parsed);
      if (fromOlderKey || parsed.schemaVersion !== Core.SCHEMA_VERSION) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated)); } catch (_) { /* resta in memoria, vecchie chiavi intatte */ }
      }
      return migrated;
    } catch (error) {
      console.warn("Stato locale non leggibile, avvio con stato vuoto e conservo una copia diagnostica.", error);
      try {
        const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(P1_STORAGE_KEY) || localStorage.getItem(P0_STORAGE_KEY);
        if (raw && !localStorage.getItem(`${STORAGE_KEY}_corrupt_backup`)) {
          localStorage.setItem(`${STORAGE_KEY}_corrupt_backup`, raw);
        }
      } catch (_) { /* storage unavailable */ }
      return Core.createEmptyState();
    }
  }

  function saveState(showError = true) {
    try {
      state.updatedAt = new Date().toISOString();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      if (showError) showToast("Salvataggio non riuscito: esporta un backup e libera spazio nel browser.");
      console.error(error);
      return false;
    }
  }

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
  }

  async function fetchJson(path) {
    const response = await fetch(path, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  }

  async function init() {
    bindStaticEvents();
    applyAccessibility();
    registerPwa();
    try {
      const [questions, cases, lessons, legacyMap, examProfile, examProfiles] = await Promise.all([
        fetchJson("data/questions.json"),
        fetchJson("data/cases.json"),
        fetchJson("data/lessons.json"),
        fetchJson("data/legacy-map.json"),
        fetchJson("data/exam-profile.json"),
        fetchJson("data/exam-profiles.json").catch(() => null) // fallback ai preset core
      ]);
      data = {
        questions: questions.questions || [],
        cases: cases.cases || [],
        lessons,
        legacyMap: legacyMap.entries || [],
        examProfile,
        examPresets: examProfiles && Array.isArray(examProfiles.presets) ? examProfiles.presets : []
      };
      $("#loading").hidden = true;
      populateSubjects();
      renderAll();
      if (state.activeSimulation && state.activeSimulation.status === "in-progress") {
        checkSimulationDeadline();
      }
    } catch (error) {
      $("#loading").hidden = true;
      const box = $("#fatal-error");
      box.hidden = false;
      box.innerHTML = `<h2>Contenuti non caricati</h2><p>${escapeHtml(error.message)}</p><p>Apri l’app tramite GitHub Pages o un server locale: i file JSON non possono essere letti in modo affidabile aprendo soltanto index.html da file locale.</p>`;
      console.error(error);
    }
  }

  function bindStaticEvents() {
    $$("[data-nav]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.nav)));
    $$("[data-go]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.go)));
    $("#study-form").addEventListener("submit", startQuizSession);
    $("#study-mode").addEventListener("change", updateStudyAvailability);
    $("#study-subject").addEventListener("change", updateStudyAvailability);
    $("#legacy-files").addEventListener("change", handleLegacyFiles);
    $("#legacy-preview-button").addEventListener("click", previewLegacyImport);
    $("#legacy-clear-button").addEventListener("click", clearLegacySelection);
    $("#export-backup").addEventListener("click", async () => {
      await downloadBackup();
      showToast("Backup esportato.");
    });
    $("#backup-file").addEventListener("change", handleBackupFile);
    $$("[data-material-tab]").forEach((button) => button.addEventListener("click", () => {
      materialTab = button.dataset.materialTab;
      $$("[data-material-tab]").forEach((b) => b.setAttribute("aria-selected", String(b === button)));
      renderMaterials();
    }));
    $("#materials-search").addEventListener("input", renderMaterials);
    $("#settings-form").addEventListener("submit", saveSettings);
    $("#mission-start").addEventListener("click", () => startMission(false));
    $("#hero-mission").addEventListener("click", () => startMission(false));
    $("#mission-restart").addEventListener("click", () => startMission(true));
    $("#diagnosis-start").addEventListener("click", startDiagnosis);
    $("#diagnosis-skip").addEventListener("click", () => {
      if (state.activeDiagnosis) {
        state.diagnostics.push({ id: state.activeDiagnosis.id, startedAt: state.activeDiagnosis.startedAt, completedAt: new Date().toISOString(), skipped: true, summary: Core.summarizeDiagnosis(Object.values(state.activeDiagnosis.results || {}).filter((r) => r.questionId), data.questions) });
        state.activeDiagnosis = null;
      }
      state.settings.diagnosisSkippedAt = new Date().toISOString();
      saveState(); renderAll(); showToast("Diagnosi saltata: puoi farla quando vuoi.");
    });
    $("#error-notes-copy").addEventListener("click", async () => {
      const text = state.errorNotes.map((n) => `[${n.createdAt}] ${n.subject} · ${n.topic} (${n.questionId})
${n.stem}
Nota: ${n.note}`).join("\n\n");
      try { await navigator.clipboard.writeText(text || "Nessuna nota."); showToast("Note copiate negli appunti."); }
      catch (_) { showToast("Copia non riuscita su questo browser."); }
    });
    $("#error-notes-export").addEventListener("click", () => downloadJson(`cagliari-gpg-note-errori-${todayKey()}.json`, { format: "cagliari-gpg-error-notes", exportedAt: new Date().toISOString(), notes: state.errorNotes }));
    $("#reset-progress").addEventListener("click", resetProgress);
    $("#oral-form").addEventListener("submit", startOralDraw);
    $("#oral-simulation-start").addEventListener("click", startOralSimulation);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") saveState(false);
    });
  }

  function showView(view) {
    currentView = view;
    ["home", "study", "simulation", "oral", "materials", "progress", "settings"].forEach((name) => {
      $(`#view-${name}`).hidden = name !== view;
    });
    $$("[data-nav]").forEach((button) => {
      if (button.dataset.nav === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    renderAll();
    const heading = $(`#view-${view} h2`);
    if (heading) heading.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function publishedQuestions() {
    return data.questions.filter((q) => q.reviewStatus === "verificato");
  }

  function conceptState(conceptId) {
    return state.concepts[conceptId] || null;
  }

  function stats() {
    const st = Core.computeStats(state, data.questions, data.cases, todayKey());
    return {
      total: st.total,
      seen: st.total - st.stateCounts.nuovo,
      fragile: st.stateCounts.fragile + st.stateCounts["da-verificare"],
      consolidating: st.stateCounts["in-consolidamento"] + st.stateCounts.visto,
      consolidated: st.stateCounts.consolidato + st.stateCounts.padroneggiato,
      attempts: state.attempts.length,
      due: st.due.totalDue,
      p1: st
    };
  }

  function statCards() {
    const s = stats();
    return `
      <div class="stat"><strong>${s.seen}/${s.total}</strong><span>concetti incontrati</span></div>
      <div class="stat"><strong>${s.due}</strong><span>ripassi in scadenza</span></div>
      <div class="stat"><strong>${s.fragile}</strong><span>fragili o da verificare</span></div>
      <div class="stat"><strong>${s.consolidated}</strong><span>consolidati o padroneggiati</span></div>`;
  }

  function renderAll() {
    if (!data.questions.length) return;
    renderHome();
    renderDashboard();
    renderProgress();
    renderGamification();
    renderSimulationIntro();
    renderOralHome();
    renderMaterials();
    renderBranching();
    renderSettings();
    renderPwaStatus();
    updateStudyAvailability();
  }

  function renderHome() {
    const s = stats();
    const name = state.profile.displayName ? `, ${state.profile.displayName}` : "";
    $("#home-title").textContent = s.seen ? `Continua dai tuoi progressi${name}` : `Oggi si parte dai progressi veri${name}`;
    $("#home-summary").textContent = `${s.total} concetti distinti verificati, ${data.cases.length} casi pratici, missione quotidiana con ripasso programmato e simulazioni senza ripetizioni. Obiettivo: ${state.profile.dailyGoalMinutes} minuti, ${state.profile.weeklyGoalDays} giorni a settimana.`;
    $("#home-stats").innerHTML = statCards();
    $("#subject-stats").innerHTML = s.p1.bySubject.map((item) => {
      const percent = Math.round(item.mastery * 100);
      return `<div class="subject-row">
        <span><strong>${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject)}</strong><br><span class="muted">${item.seen}/${item.total} incontrati · ${item.fragile} fragili/da verificare · padronanza stimata</span></span>
        <span aria-label="${percent} per cento">${percent}%</span>
        <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${percent}%"></div></div>
      </div>`;
    }).join("");
    renderMissionHome();
    const steps = [...(data.examProfile.nextSteps || [])];
    if (state.settings.customNextStep) steps.unshift({ title: "Promemoria personale", detail: state.settings.customNextStep, date: null });
    $("#next-steps").innerHTML = steps.map((step) => `
      <article class="history-item">
        <strong>${escapeHtml(step.title)}</strong>
        ${step.date ? `<span class="pill">${escapeHtml(step.date)}</span>` : ""}
        <p>${escapeHtml(step.detail)}</p>
      </article>`).join("");
    $("#import-callout").hidden = state.migrations.length > 0;
  }

  function populateSubjects() {
    const entries = Object.entries(SUBJECT_LABELS)
      .filter(([subject]) => publishedQuestions().some((q) => q.subject === subject));
    $("#study-subject").innerHTML = entries
      .map(([subject, label]) => `<option value="${subject}">${escapeHtml(label)}</option>`).join("");
    const oralSelect = $("#oral-subject");
    if (oralSelect) {
      oralSelect.innerHTML = '<option value="">Casuale / tutte</option>' + entries
        .map(([subject, label]) => `<option value="${subject}">${escapeHtml(label)}</option>`).join("");
    }
    $("#oral-prep").value = String(state.settings.oralPrepMinutes ?? 2);
    $("#oral-exposure").value = String(state.settings.oralExposureMinutes ?? 4);
  }

  function quizPool(mode, subject) {
    const questions = publishedQuestions();
    if (mode === "subject") return questions.filter((q) => q.subject === subject);
    if (mode === "new") return questions.filter((q) => {
      const c = conceptState(q.conceptId);
      return !c || (!c.attempts && !c.legacyStatus);
    });
    if (mode === "fragile") return questions.filter((q) => {
      const c = conceptState(q.conceptId);
      return c && (c.state === "fragile" || c.needsReview || c.wrong > 0 || c.legacyStatus === "wrong" || c.legacyStatus === "unstable");
    });
    if (mode === "trap") return questions.filter((q) => q.trap);
    if (mode === "bookmarks") return questions.filter((q) => state.bookmarks.includes(q.conceptId));
    if (mode === "due") return Core.planReviewQueue(state, questions, todayKey(), 50).today.map((x) => x.question);
    return questions;
  }

  function updateStudyAvailability() {
    if (!data.questions.length) return;
    const mode = $("#study-mode").value;
    const subject = $("#study-subject").value;
    const count = quizPool(mode, subject).length;
    $("#study-availability").textContent = count
      ? `${count} concetti disponibili in questa modalità.`
      : "Nessun concetto disponibile in questa modalità: completa prima qualche domanda o cambia filtro.";
  }

  function startQuizSession(event) {
    event.preventDefault();
    const mode = $("#study-mode").value;
    const subject = $("#study-subject").value;
    const requested = Number($("#study-count").value);
    const pool = Core.shuffle(quizPool(mode, subject));
    if (!pool.length) {
      showToast("Nessuna domanda disponibile in questa modalità.");
      return;
    }
    const chosen = pool.slice(0, Math.min(requested, pool.length));
    quizSession = {
      id: `quiz-${Date.now()}`, type: "quiz", mode, subject,
      items: chosen.map((q) => ({ kind: "question", question: q, questionId: q.id, conceptId: q.conceptId, subject: q.subject, role: "studio" })),
      index: 0, answered: 0, correct: 0,
      startedAt: Date.now(), questionStartedAt: Date.now(), feedback: null, optionOrder: null, optionQuestionId: null
    };
    renderQuizQuestion();
    $("#quiz-area").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function sourceList(question) {
    if (!question.sources || !question.sources.length) return "";
    return `<div class="source-list"><strong>Fonte:</strong> ${question.sources.map((source) => {
      const label = escapeHtml(source.label);
      return source.url ? `<a href="${escapeHtml(source.url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label;
    }).join(" · ")}${question.verifiedAt ? ` <span class="muted">(verificata ${escapeHtml(question.verifiedAt)})</span>` : ""}</div>`;
  }

  function sessionTitle() {
    if (quizSession.type === "mission") return "Missione quotidiana";
    if (quizSession.type === "diagnosis") return "Diagnosi breve";
    return "Sessione di studio";
  }
  function renderQuizQuestion() {
    const area = $("#quiz-area");
    if (!quizSession) { area.innerHTML = ""; return; }
    if (quizSession.index >= quizSession.items.length) {
      const wasMission = quizSession.type === "mission";
      const wasDiagnosis = quizSession.type === "diagnosis";
      completeStoredSession();
      let extra = "";
      if (wasDiagnosis) {
        const last = (state.diagnostics || []).slice(-1)[0];
        if (last) extra = `<p>${escapeHtml(last.summary.note)}</p><ul>${last.summary.bySubject.map((r) => `<li><strong>${escapeHtml(SUBJECT_LABELS[r.subject] || r.subject)}:</strong> ${r.correct}/${r.total} · ${escapeHtml(r.label)}</li>`).join("")}</ul><p>I ripassi sono stati impostati in modo prudente: la missione di oggi ne terrà conto.</p>`;
      }
      if (wasMission) extra = `<p>Missione registrata nello storico. I prossimi ripassi sono già programmati in base a risposte e sicurezza.</p>`;
      area.innerHTML = `<section class="card quiz-card" aria-labelledby="quiz-done-title">
        <p class="eyebrow">${sessionTitle()} completata</p>
        <h3 id="quiz-done-title" tabindex="-1">${quizSession.correct}/${quizSession.answered} risposte corrette</h3>
        ${extra}
        <div class="action-row"><button class="button primary" type="button" data-go="home">Torna a Oggi</button>
        <button class="button" type="button" id="quiz-again">Nuova sessione libera</button></div>
      </section>`;
      $("#quiz-again").addEventListener("click", () => $("#study-form").requestSubmit());
      $$("[data-go]", area).forEach((b) => b.addEventListener("click", () => showView(b.dataset.go)));
      $("#quiz-done-title").focus();
      renderAll();
      return;
    }
    const item = quizSession.items[quizSession.index];
    if (item.kind === "case") { renderCaseItem(area, item); return; }
    const question = item.question;
    if (!quizSession.optionOrder || quizSession.optionQuestionId !== question.id + ":" + quizSession.index) {
      quizSession.optionOrder = quizSession.feedback && quizSession.feedback.optionOrder ? [...quizSession.feedback.optionOrder] : Core.shuffle(question.options.map((o) => o.id));
      quizSession.optionQuestionId = question.id + ":" + quizSession.index;
      quizSession.questionStartedAt = Date.now();
      if (!quizSession.feedback || !quizSession.feedback.restored) quizSession.feedback = quizSession.feedback && quizSession.feedback.restored ? quizSession.feedback : null;
    }
    const bookmarked = state.bookmarks.includes(question.conceptId);
    const feedback = quizSession.feedback;
    const concept = state.concepts[question.conceptId];
    area.innerHTML = `<section class="card quiz-card" aria-labelledby="quiz-question-title">
      <div class="meta-row">
        <span class="pill">${escapeHtml(sessionTitle())}</span>
        <span class="pill">${escapeHtml(SUBJECT_LABELS[question.subject] || question.subjectLabel)}</span>
        <span>${quizSession.index + 1} di ${quizSession.items.length}</span>
        <span class="pill">${escapeHtml(ROLE_LABELS[item.role] || item.role || "Studio")}</span>
        ${question.trap ? '<span class="pill warning">Trabocchetto</span>' : ""}
        <button class="text-button" type="button" id="bookmark-toggle" aria-pressed="${bookmarked}">${bookmarked ? "★ Segnalibro attivo" : "☆ Segnalibro"}</button>
      </div>
      <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${Math.round((quizSession.index / quizSession.items.length) * 100)}%"></div></div>
      <h3 id="quiz-question-title" class="question-text" tabindex="-1">${escapeHtml(question.stem)}</h3>
      <form id="quiz-answer-form">
        <fieldset class="options">
          <legend>Scegli una risposta</legend>
          ${quizSession.optionOrder.map((optionId) => {
            const option = question.options.find((o) => o.id === optionId);
            let cls = "";
            if (feedback && optionId === question.correctOptionId) cls = "correct";
            if (feedback && optionId === feedback.selectedOptionId && !feedback.correct) cls = "wrong";
            return `<label class="option ${cls}">
              <input type="radio" name="answer" value="${optionId}" ${feedback ? "disabled" : ""} ${feedback && feedback.selectedOptionId === optionId ? "checked" : ""}>
              <span>${escapeHtml(option.text)}${feedback && optionId === question.correctOptionId ? " <strong>(corretta)</strong>" : ""}${feedback && optionId === feedback.selectedOptionId && !feedback.correct ? " <strong>(tua risposta)</strong>" : ""}</span>
            </label>`;
          }).join("")}
        </fieldset>
        <fieldset class="confidence">
          <legend>Quanto eri sicuro?</legend>
          <div class="confidence-grid">
            ${[[1,"Ho indovinato"],[2,"Incerto"],[3,"Abbastanza sicuro"],[4,"Sicuro, so spiegarlo"]].map(([value,label]) => `
              <label><input type="radio" name="confidence" value="${value}" ${feedback ? "disabled" : ""} ${feedback && feedback.confidence === value ? "checked" : value === 2 && !feedback ? "checked" : ""}>${label}</label>`).join("")}
          </div>
        </fieldset>
        ${feedback ? "" : '<button class="button primary" type="submit">Conferma risposta</button>'}
      </form>
      ${feedback ? `<div class="feedback ${feedback.correct ? "success" : "error"}" role="status">
        <h3>${feedback.correct ? "✓ Risposta corretta" : "✕ Risposta non corretta"}</h3>
        <p>${escapeHtml(question.explanation)}</p>
        ${!feedback.correct && question.distractorExplanations && question.distractorExplanations[feedback.selectedOptionId]
          ? `<p><strong>Perché la tua scelta non va bene:</strong> ${escapeHtml(question.distractorExplanations[feedback.selectedOptionId])}</p>` : ""}
        ${sourceList(question)}
        ${lessonLinkHtml(question)}
        ${concept && concept.srs && concept.srs.dueDate ? `<p class="muted"><strong>Prossimo ripasso:</strong> ${fmtDateKey(concept.srs.dueDate)} · ${escapeHtml(concept.srs.reason || "")}</p>` : ""}
        ${feedback.xpAwarded !== undefined ? `<p class="muted"><strong>XP:</strong> +${feedback.xpAwarded}${feedback.xpAwarded ? "" : ` · ${escapeHtml(feedback.xpReason || "")}`}</p>` : ""}
        ${reportErrorHtml(question)}
        <div class="action-row"><button class="button primary" type="button" id="quiz-next">${quizSession.index + 1 === quizSession.items.length ? "Vedi riepilogo" : "Continua"}</button></div>
      </div>` : ""}
    </section>`;
    $("#bookmark-toggle").addEventListener("click", () => {
      if (state.bookmarks.includes(question.conceptId)) state.bookmarks = state.bookmarks.filter((id) => id !== question.conceptId);
      else state.bookmarks.push(question.conceptId);
      saveState();
      renderQuizQuestion();
      updateStudyAvailability();
    });
    const form = $("#quiz-answer-form");
    if (!feedback) form.addEventListener("submit", answerQuizQuestion);
    bindLessonLinks(area);
    if (feedback) bindReportError(area, question);
    const next = $("#quiz-next");
    if (next) next.addEventListener("click", advanceSession);
  }

  function advanceSession() {
    quizSession.index += 1;
    quizSession.optionOrder = null;
    quizSession.optionQuestionId = null;
    quizSession.feedback = null;
    quizSession.caseRated = null;
    quizSession.caseRevealed = false;
    quizSession.caseAttempted = false;
    persistSessionProgress();
    renderQuizQuestion();
    const title = $("#quiz-question-title") || $("#quiz-done-title") || $("#case-title");
    if (title) title.focus();
  }

  function renderCaseItem(area, item) {
    const caseItem = item.caseItem;
    const revealed = Boolean(quizSession.caseRevealed || quizSession.caseRated);
    area.innerHTML = `<section class="card quiz-card" aria-labelledby="case-title">
      <div class="meta-row">
        <span class="pill">${escapeHtml(sessionTitle())}</span>
        <span class="pill">${escapeHtml(SUBJECT_LABELS[caseItem.subject] || caseItem.subject || "Operativo")}</span>
        <span>${quizSession.index + 1} di ${quizSession.items.length}</span>
        <span class="pill">Mini-caso</span>
      </div>
      <div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${Math.round((quizSession.index / quizSession.items.length) * 100)}%"></div></div>
      <h3 id="case-title" class="question-text" tabindex="-1">${escapeHtml(caseItem.title)}</h3>
      <p>${escapeHtml(caseItem.scenario)}</p>
      <p class="muted">Prova a rispondere a voce o mentalmente, poi confronta con la soluzione ragionata.</p>
      ${revealed ? `<div class="feedback success"><h3>Soluzione ragionata</h3><p>${escapeHtml(caseItem.solution)}</p></div>
        ${caseItem.keyPoints && caseItem.keyPoints.length ? `<div class="key-points"><strong>Punti indispensabili</strong><ul>${caseItem.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
        ${caseItem.criticalErrors && caseItem.criticalErrors.length ? `<div class="key-points"><strong>Errori da evitare</strong><ul>${caseItem.criticalErrors.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
        ${sourceList(caseItem)}
        ${quizSession.caseRated ? `<p><strong>Autovalutazione registrata:</strong> ${escapeHtml(quizSession.caseRated)}</p>
          <div class="action-row"><button class="button primary" type="button" id="quiz-next">${quizSession.index + 1 === quizSession.items.length ? "Vedi riepilogo" : "Continua"}</button></div>`
        : `<fieldset class="confidence"><legend>Come è andata?</legend><div class="confidence-grid">
            ${["Da ripassare", "Quasi: punti mancanti", "Sicuro, so spiegarlo"].map((label) => `<button class="button" type="button" data-case-rate="${escapeHtml(label)}">${escapeHtml(label)}</button>`).join("")}
          </div></fieldset>`}`
      : '<div class="action-row"><button class="button primary" type="button" id="case-attempted">Ho provato a rispondere: mostra soluzione</button><button class="button" type="button" id="case-reveal">Mostra soluzione senza provare (niente XP)</button></div>'}
    </section>`;
    const reveal = $("#case-reveal", area);
    if (reveal) reveal.addEventListener("click", () => { quizSession.caseRevealed = true; renderQuizQuestion(); });
    const attempted = $("#case-attempted", area);
    if (attempted) attempted.addEventListener("click", () => { quizSession.caseAttempted = true; quizSession.caseRevealed = true; renderQuizQuestion(); });
    $$("[data-case-rate]", area).forEach((button) => button.addEventListener("click", () => {
      const rating = button.dataset.caseRate;
      const review = { id: `case-review-${Date.now()}-${Math.random().toString(16).slice(2)}`, caseId: caseItem.id, rating, reviewedAt: new Date().toISOString(), mode: quizSession.type };
      state.caseReviews.push(review);
      // Concetti collegati (se lo schema casi li dichiara): autovalutazione prudente, mai padronanza definitiva.
      (caseItem.conceptIds || []).forEach((conceptId) => {
        const concept = state.concepts[conceptId] || Core.blankConcept(conceptId);
        concept.seenAt = concept.seenAt || review.reviewedAt;
        if (rating === "Da ripassare") { concept.state = "fragile"; concept.needsReview = true; Core.ensureSrs(concept); concept.srs.dueDate = todayKey(); concept.srs.intervalDays = 1; }
        else if (concept.state === "nuovo") concept.state = "visto";
        state.concepts[conceptId] = concept;
      });
      quizSession.caseRated = rating;
      awardAndCelebrate({ type: "case", sourceKey: caseItem.id, revealedBeforeAnswer: !quizSession.caseAttempted, reason: `Mini-caso: ${caseItem.title}` });
      quizSession.answered += 1;
      if (rating === "Sicuro, so spiegarlo") quizSession.correct += 1;
      const stored = quizSession.type === "mission" ? state.activeMission : state.activeDiagnosis;
      if (stored) { stored.results = stored.results || {}; stored.results[quizSession.index] = { caseId: caseItem.id, rating, correct: rating === "Sicuro, so spiegarlo" }; }
      saveState();
      renderQuizQuestion();
    }));
    const next = $("#quiz-next", area);
    if (next) next.addEventListener("click", advanceSession);
  }

  function answerQuizQuestion(event) {
    event.preventDefault();
    const item = quizSession.items[quizSession.index];
    const question = item.question;
    const formData = new FormData(event.currentTarget);
    const selected = formData.get("answer");
    const confidence = Number(formData.get("confidence") || 2);
    if (!selected) {
      showToast("Scegli una risposta prima di confermare.");
      return;
    }
    const now = new Date();
    const attempt = {
      attemptId: `attempt-${now.getTime()}-${Math.random().toString(16).slice(2)}`,
      questionId: question.id,
      conceptId: question.conceptId,
      selectedOptionId: selected,
      correct: selected === question.correctOptionId,
      confidence,
      mode: quizSession.type === "quiz" ? quizSession.mode : quizSession.type,
      role: item.role || "studio",
      diagnostic: quizSession.type === "diagnosis",
      immediateRetry: Boolean(item.immediateRetry),
      sessionId: quizSession.id,
      startedAt: new Date(quizSession.questionStartedAt).toISOString(),
      answeredAt: now.toISOString(),
      durationMs: Math.max(0, now.getTime() - quizSession.questionStartedAt),
      optionOrder: [...quizSession.optionOrder]
    };
    const wasDue = Boolean(state.concepts[question.conceptId] && state.concepts[question.conceptId].srs
      && state.concepts[question.conceptId].srs.dueDate && Core.diffDateKeys(state.concepts[question.conceptId].srs.dueDate, todayKey()) >= 0);
    state.attempts.push(attempt);
    state.concepts[question.conceptId] = Core.updateConceptAfterAttempt(state.concepts[question.conceptId], attempt);
    quizSession.answered += 1;
    if (attempt.correct) quizSession.correct += 1;
    const xpResult = awardAndCelebrate({
      type: "question", sourceKey: question.conceptId, correct: attempt.correct, trap: Boolean(question.trap),
      wasDue, immediateRetry: attempt.immediateRetry, durationMs: attempt.durationMs,
      reason: attempt.correct ? `Risposta corretta (${SUBJECT_LABELS[question.subject] || question.subject})` : "Tentativo registrato: errore da ripassare"
    });
    quizSession.feedback = { ...attempt, xpAwarded: xpResult.awarded, xpReason: xpResult.reason };
    const stored = quizSession.type === "mission" ? state.activeMission : quizSession.type === "diagnosis" ? state.activeDiagnosis : null;
    if (stored) {
      stored.results = stored.results || {};
      stored.results[quizSession.index] = { questionId: question.id, conceptId: question.conceptId, selectedOptionId: selected, correct: attempt.correct, confidence, optionOrder: [...quizSession.optionOrder] };
      // Coda breve: errore in missione ricompare una volta a fine missione, senza far avanzare la padronanza.
      if (quizSession.type === "mission" && !attempt.correct && !item.immediateRetry
          && !quizSession.items.some((i) => i.immediateRetry && i.conceptId === question.conceptId)) {
        quizSession.items.push({ kind: "question", question, questionId: question.id, conceptId: question.conceptId, subject: question.subject, role: "retry", immediateRetry: true });
      }
      stored.items = storedItems(quizSession.items);
      stored.index = quizSession.index;
    }
    saveState();
    renderQuizQuestion();
    renderHome();
    renderProgress();
  }

  function formatTime(ms) {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  function renderSimulationIntro() {
    if (!data.examProfile) return;
    checkSimulationDeadline();
    const profile = currentExamProfile();
    const validation = Core.validateExamProfile(profile, data.questions);
    $("#simulation-profile").innerHTML = `
      <p><span class="pill ${profile.status === "ufficiale" ? "" : "warning"}">${escapeHtml(profile.label)} · ${profile.status === "ufficiale" ? "UFFICIALE" : "IPOTESI"}</span></p>
      <p><strong>${profile.questionCount} domande · ${profile.durationMinutes} minuti · soglia ${profile.passingScore}/${validation.maxScore}</strong></p>
      <p>Punti: corretta <strong>${profile.pointsCorrect}</strong> · errata <strong>${profile.pointsWrong}</strong>${profile.pointsWrong < 0 ? " (penalità attiva)" : ""} · vuota <strong>${profile.pointsBlank}</strong>.</p>
      <p class="muted">${escapeHtml(profile.source || "Nessuna fonte indicata")}${profile.sourceDate ? ` · fonte del ${fmtDateKey(profile.sourceDate)}` : ""}. Distribuzione: ${escapeHtml(distributionLabel(profile))}. Nessun concetto viene ripetuto.</p>
      ${profile.instructions ? `<p class="muted"><strong>Istruzioni:</strong> ${escapeHtml(profile.instructions)}</p>` : ""}
      ${validation.ok ? "" : examValidationHtml(validation)}`;
    const actions = $("#simulation-actions");
    const active = state.activeSimulation;
    if (active && active.status === "in-progress") {
      actions.innerHTML = `<button class="button primary" type="button" id="resume-simulation">Riprendi simulazione</button>
        <button class="button" type="button" id="discard-simulation">Scarta e ricomincia</button>`;
      $("#resume-simulation").addEventListener("click", () => renderSimulation());
      $("#discard-simulation").addEventListener("click", () => {
        if (confirm("Scartare la simulazione in corso? I progressi di studio non saranno modificati.")) {
          state.activeSimulation = null;
          saveState();
          renderSimulationIntro();
          $("#simulation-area").innerHTML = "";
        }
      });
      if (currentView === "simulation") renderSimulation();
    } else if (active && active.status === "submitted") {
      actions.innerHTML = `<button class="button primary" type="button" id="start-simulation" ${validation.ok ? "" : "disabled"}>Avvia nuova simulazione</button>`;
      $("#start-simulation").addEventListener("click", startSimulation);
      if (currentView === "simulation" && !$("#simulation-area").innerHTML) renderSimulationReport(active);
    } else {
      actions.innerHTML = `<button class="button primary" type="button" id="start-simulation" ${validation.ok ? "" : "disabled"}>Avvia nuova simulazione</button>`;
      $("#start-simulation").addEventListener("click", startSimulation);
    }
    renderExamProfileEditor(false);
  }

  function startSimulation() {
    try {
      const profile = Core.examProfileSnapshot(currentExamProfile());
      const validation = Core.validateExamProfile(profile, data.questions);
      if (!validation.ok) throw new Error(validation.errors.join(" "));
      const selected = Core.selectSimulationQuestions(data.questions, profile);
      const now = Date.now();
      state.activeSimulation = {
        id: `simulation-${now}`,
        status: "in-progress",
        profile,
        questionIds: selected.map((q) => q.id),
        optionOrders: Object.fromEntries(selected.map((q) => [q.id, Core.shuffle(q.options.map((o) => o.id))])),
        answers: {},
        flags: [],
        durationsMs: {},
        currentIndex: 0,
        startedAt: new Date(now).toISOString(),
        deadlineAt: new Date(now + profile.durationMinutes * 60000).toISOString(),
        enteredAt: now,
        submittedAt: null,
        result: null
      };
      saveState();
      renderSimulationIntro();
      renderSimulation();
    } catch (error) {
      showToast(error.message);
    }
  }

  function accumulateSimulationTime() {
    const sim = state.activeSimulation;
    if (!sim || sim.status !== "in-progress") return;
    const questionId = sim.questionIds[sim.currentIndex];
    const now = Date.now();
    sim.durationsMs[questionId] = (sim.durationsMs[questionId] || 0) + Math.max(0, now - (sim.enteredAt || now));
    sim.enteredAt = now;
  }

  function checkSimulationDeadline() {
    const sim = state.activeSimulation;
    if (sim && sim.status === "in-progress" && Date.now() >= Date.parse(sim.deadlineAt)) {
      submitSimulation(true);
    }
  }

  function renderSimulation() {
    const area = $("#simulation-area");
    const sim = state.activeSimulation;
    clearInterval(simulationTimer);
    if (!sim) { area.innerHTML = ""; return; }
    if (sim.status === "submitted") {
      renderSimulationReport(sim);
      return;
    }
    const questionId = sim.questionIds[sim.currentIndex];
    const question = data.questions.find((q) => q.id === questionId);
    if (!question) return;
    const answeredCount = Object.keys(sim.answers).length;
    const remaining = Date.parse(sim.deadlineAt) - Date.now();
    area.innerHTML = `<section class="card simulation-card" aria-labelledby="sim-question-title">
      <div class="meta-row">
        <span class="pill">${escapeHtml(SUBJECT_LABELS[question.subject] || question.subjectLabel)}</span>
        <span>Domanda ${sim.currentIndex + 1} di ${sim.questionIds.length}</span>
        <span id="sim-answered-count">${answeredCount} risposte date</span>
        <span class="timer" id="sim-timer" aria-label="Tempo rimanente">${formatTime(remaining)}</span>
      </div>
      <nav class="simulation-nav" aria-label="Navigazione domande simulazione">
        ${sim.questionIds.map((id, index) => `<button type="button" data-sim-index="${index}" class="${sim.answers[id] ? "answered" : ""} ${index === sim.currentIndex ? "current" : ""} ${sim.flags.includes(id) ? "flagged" : ""}" aria-label="Domanda ${index + 1}${sim.answers[id] ? ", risposta data" : ", senza risposta"}${sim.flags.includes(id) ? ", da rivedere" : ""}">${index + 1}</button>`).join("")}
      </nav>
      <h3 id="sim-question-title" class="question-text" tabindex="-1">${escapeHtml(question.stem)}</h3>
      <fieldset class="options">
        <legend>Scegli una risposta</legend>
        ${sim.optionOrders[question.id].map((optionId) => {
          const option = question.options.find((o) => o.id === optionId);
          return `<label class="option"><input type="radio" name="sim-answer" value="${optionId}" ${sim.answers[question.id] === optionId ? "checked" : ""}><span>${escapeHtml(option.text)}</span></label>`;
        }).join("")}
      </fieldset>
      <div class="action-row">
        <button class="button" type="button" id="sim-prev" ${sim.currentIndex === 0 ? "disabled" : ""}>Precedente</button>
        <button class="button" type="button" id="sim-flag" aria-pressed="${sim.flags.includes(question.id)}">${sim.flags.includes(question.id) ? "⚑ Da rivedere" : "☆ Contrassegna"}</button>
        <button class="button" type="button" id="sim-next" ${sim.currentIndex === sim.questionIds.length - 1 ? "disabled" : ""}>Successiva</button>
        <button class="button primary" type="button" id="sim-submit">Consegna</button>
      </div>
      <p class="muted">La simulazione viene salvata automaticamente. Le spiegazioni saranno disponibili solo dopo la consegna.</p>
    </section>`;
    $$("[data-sim-index]", area).forEach((button) => button.addEventListener("click", () => goSimulationIndex(Number(button.dataset.simIndex))));
    $$('input[name="sim-answer"]', area).forEach((input) => input.addEventListener("change", () => {
      sim.answers[question.id] = input.value;
      saveState(false);
      const navButton = $(`[data-sim-index="${sim.currentIndex}"]`, area);
      if (navButton) {
        navButton.classList.add("answered");
        navButton.setAttribute("aria-label", `Domanda ${sim.currentIndex + 1}, risposta data${sim.flags.includes(question.id) ? ", da rivedere" : ""}`);
      }
      const count = $("#sim-answered-count", area);
      if (count) count.textContent = `${Object.keys(sim.answers).length} risposte date`;
    }));
    $("#sim-prev").addEventListener("click", () => goSimulationIndex(sim.currentIndex - 1));
    $("#sim-next").addEventListener("click", () => goSimulationIndex(sim.currentIndex + 1));
    $("#sim-flag").addEventListener("click", () => {
      if (sim.flags.includes(question.id)) sim.flags = sim.flags.filter((id) => id !== question.id);
      else sim.flags.push(question.id);
      saveState(false);
      const flagged = sim.flags.includes(question.id);
      const flagButton = $("#sim-flag", area);
      flagButton.setAttribute("aria-pressed", String(flagged));
      flagButton.textContent = flagged ? "⚑ Da rivedere" : "☆ Contrassegna";
      const navButton = $(`[data-sim-index="${sim.currentIndex}"]`, area);
      if (navButton) navButton.classList.toggle("flagged", flagged);
    });
    $("#sim-submit").addEventListener("click", () => {
      const blank = sim.questionIds.length - Object.keys(sim.answers).length;
      if (blank > 0 && !confirm(`Ci sono ${blank} domande senza risposta. Consegnare comunque?`)) return;
      submitSimulation(false);
    });
    simulationTimer = setInterval(() => {
      const timer = $("#sim-timer");
      if (!timer || !state.activeSimulation || state.activeSimulation.status !== "in-progress") {
        clearInterval(simulationTimer);
        return;
      }
      const left = Date.parse(state.activeSimulation.deadlineAt) - Date.now();
      timer.textContent = formatTime(left);
      if (left <= 0) submitSimulation(true);
      else if (Math.floor(left / 1000) % 15 === 0) saveState(false);
    }, 1000);
  }

  function goSimulationIndex(index) {
    const sim = state.activeSimulation;
    if (!sim || index < 0 || index >= sim.questionIds.length) return;
    accumulateSimulationTime();
    sim.currentIndex = index;
    sim.enteredAt = Date.now();
    saveState(false);
    renderSimulation();
    const title = $("#sim-question-title");
    if (title) title.focus();
  }

  function submitSimulation(auto) {
    const sim = state.activeSimulation;
    if (!sim || sim.status !== "in-progress") return;
    accumulateSimulationTime();
    clearInterval(simulationTimer);
    sim.status = "submitted";
    sim.submittedAt = new Date().toISOString();
    sim.autoSubmitted = Boolean(auto);
    sim.result = Core.scoreSimulation(sim, data.questions, sim.profile);
    const summary = {
      id: sim.id,
      submittedAt: sim.submittedAt,
      profileId: sim.profile.profileId,
      profileStatus: sim.profile.status,
      profile: Core.clone(sim.profile), // snapshot: lo storico resta interpretabile anche se il profilo cambia
      questionIds: [...sim.questionIds],
      answers: { ...sim.answers },
      flags: [...sim.flags],
      durationsMs: { ...sim.durationsMs },
      result: Core.clone(sim.result),
      autoSubmitted: sim.autoSubmitted
    };
    if (!state.simulations.some((item) => item.id === sim.id)) state.simulations.push(summary);
    // Simulation answers are also learning evidence, recorded once at submission.
    sim.questionIds.forEach((questionId) => {
      const question = data.questions.find((q) => q.id === questionId);
      const selected = sim.answers[questionId];
      if (!question || !selected) return;
      if (state.attempts.some((a) => a.simulationId === sim.id && a.questionId === questionId)) return;
      const attempt = {
        attemptId: `attempt-${sim.id}-${questionId}`,
        simulationId: sim.id,
        questionId,
        conceptId: question.conceptId,
        selectedOptionId: selected,
        correct: selected === question.correctOptionId,
        confidence: 2,
        mode: "simulation",
        startedAt: sim.startedAt,
        answeredAt: sim.submittedAt,
        durationMs: sim.durationsMs[questionId] || 0,
        optionOrder: [...sim.optionOrders[questionId]]
      };
      state.attempts.push(attempt);
      state.concepts[question.conceptId] = Core.updateConceptAfterAttempt(state.concepts[question.conceptId], attempt);
    });
    saveState();
    const xp = awardAndCelebrate({ type: "simulation", sourceKey: sim.id, scorePercent: sim.result.percentOfMax, passed: sim.result.passed, reason: `Simulazione ${sim.profile.label}: ${sim.result.score}/${sim.result.maxScore}` });
    renderSimulationIntro();
    renderSimulationReport(sim);
    renderHome();
    renderDashboard();
    renderProgress();
    renderGamification();
    showToast(`${auto ? "Tempo scaduto: simulazione consegnata." : "Simulazione consegnata."} +${xp.awarded} XP`);
  }

  function renderSimulationReport(sim) {
    const area = $("#simulation-area");
    const result = sim.result || Core.scoreSimulation(sim, data.questions, sim.profile);
    const totalDuration = Object.values(sim.durationsMs || {}).reduce((sum, value) => sum + value, 0);
    const errors = sim.questionIds.map((id) => data.questions.find((q) => q.id === id)).filter((q) => q && sim.answers[q.id] !== q.correctOptionId);
    area.innerHTML = `<section class="card simulation-card" aria-labelledby="sim-report-title">
      <p class="eyebrow">Report simulazione ${sim.autoSubmitted ? "· consegna automatica" : ""}</p>
      <h3 id="sim-report-title" tabindex="-1">${result.score}/${result.maxScore} · ${result.passed ? "sopra la soglia" : "sotto la soglia"} (${result.passingScore})</h3>
      <p>${result.correct} corrette · ${result.wrong} errate · ${result.blank} senza risposta · tempo sulle domande ${formatTime(totalDuration)}.</p>
      <p>Punti applicati: corretta ${result.pointsCorrect}, errata ${result.pointsWrong}, vuota ${result.pointsBlank}${result.penaltyTotal ? ` · totale penalità/vuote ${result.penaltyTotal}` : ""}.</p>
      <p class="muted">Profilo usato (snapshot): ${escapeHtml(sim.profile.label)} (${escapeHtml(sim.profile.status)})${sim.profile.source ? ` · fonte: ${escapeHtml(sim.profile.source)}` : ""}${sim.profile.sourceDate ? ` del ${fmtDateKey(sim.profile.sourceDate)}` : ""}. Il risultato è un allenamento, non una previsione ufficiale.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Materia</th><th>Corrette</th><th>Errate</th><th>Vuote</th><th>Totale</th><th>Punti</th></tr></thead>
        <tbody>${result.bySubject.map((row) => `<tr><td>${escapeHtml(SUBJECT_LABELS[row.subject] || row.subject)}</td><td>${row.correct}</td><td>${row.wrong}</td><td>${row.blank}</td><td>${row.total}</td><td>${row.score}/${row.maxScore}</td></tr>`).join("")}</tbody>
      </table></div>
      <h4>Concetti da ripassare (${errors.length})</h4>
      ${errors.length ? errors.map((question) => `<details class="history-item">
        <summary><strong>${escapeHtml(SUBJECT_LABELS[question.subject] || question.subjectLabel)}:</strong> ${escapeHtml(question.stem)}</summary>
        <p><strong>Risposta corretta:</strong> ${escapeHtml(question.options.find((o) => o.id === question.correctOptionId).text)}</p>
        <p>${escapeHtml(question.explanation)}</p>
        ${sourceList(question)}
        ${lessonLinkHtml(question)}
      </details>`).join("") : "<p>Nessun errore in questa simulazione.</p>"}
      <div class="action-row"><button class="button primary" type="button" id="sim-new-after-report">Nuova simulazione</button>
      <button class="button" type="button" id="sim-study-errors">Studia errori e fragili</button></div>
    </section>`;
    $("#sim-new-after-report").addEventListener("click", () => {
      state.activeSimulation = null;
      saveState();
      startSimulation();
    });
    bindLessonLinks(area);
    $("#sim-study-errors").addEventListener("click", () => {
      showView("study");
      $("#study-mode").value = "fragile";
      updateStudyAvailability();
    });
  }

  function renderMaterials() {
    if (!data.lessons) return;
    const norm = Core.normalizeLessons(data.lessons);
    const query = ($("#materials-search").value || "").trim().toLowerCase();
    $("#materials-summary").textContent = `${data.cases.length} casi pratici distinti, prontuario unico e ${norm.dispense.length} dispense PDF. Le sezioni collegate a concetti/domande compaiono anche nel feedback.`;
    const area = $("#materials-area");
    if (materialTab === "cases") {
      const cases = data.cases.filter((item) => !query || `${item.title} ${item.scenario} ${item.solution}`.toLowerCase().includes(query));
      area.innerHTML = cases.length ? cases.map((item) => {
        const branching = Core.normalizeBranchingCase(item);
        return `<article class="card material-card">
        <div class="meta-row"><span class="pill">${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject || "Operativo")}</span><span>Difficoltà ${item.difficulty || 1}/3</span>${branching ? `<span class="pill">${branching.synthesized ? "Bivi dalla rubrica" : "Bivi nativi"}</span>` : '<span class="pill">Solo rubrica</span>'}</div>
        <h3>${escapeHtml(item.title)}</h3>
        <p>${escapeHtml(item.scenario)}</p>
        <div class="action-row">
          ${branching && branching.valid ? `<button class="button primary" type="button" data-branching-case="${escapeHtml(item.id)}">Svolgi caso a bivi</button>` : ""}
          <button class="button" type="button" data-case-toggle="${escapeHtml(item.id)}" aria-expanded="false">Mostra soluzione</button>
        </div>
        <div id="case-${CSS.escape(item.id)}" hidden>
          <div class="feedback success"><h3>Soluzione ragionata</h3><p>${escapeHtml(item.solution)}</p></div>
          ${item.keyPoints && item.keyPoints.length ? `<div class="key-points"><strong>Punti indispensabili</strong><ul>${item.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${item.criticalErrors && item.criticalErrors.length ? `<div class="key-points"><strong>Errori da evitare</strong><ul>${item.criticalErrors.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${sourceList(item)}
        </div>
      </article>`; }).join("") : '<div class="card">Nessun caso corrisponde alla ricerca.</div>';
      $$("[data-branching-case]", area).forEach((button) => button.addEventListener("click", () => startBranching(button.dataset.branchingCase)));
      $$("[data-case-toggle]", area).forEach((button) => button.addEventListener("click", () => {
        const panel = document.getElementById(`case-${button.dataset.caseToggle}`);
        const open = panel.hidden;
        panel.hidden = !open;
        button.setAttribute("aria-expanded", String(open));
        button.textContent = open ? "Nascondi soluzione" : "Mostra soluzione";
      }));
      return;
    }
    if (materialTab === "manual") {
      const sections = norm.manualSections.map((section) => ({
        ...section,
        items: section.items.filter((item) => !query || `${section.title} ${item}`.toLowerCase().includes(query))
      })).filter((section) => section.items.length || (query && section.title.toLowerCase().includes(query)));
      area.innerHTML = sections.length ? sections.map((section) => `<article class="card material-card" id="manual-${escapeHtml(section.anchor)}" tabindex="-1">
        <h3>${escapeHtml(section.title)}</h3>
        ${section.subject ? `<p><span class="pill">${escapeHtml(SUBJECT_LABELS[section.subject] || section.subject)}</span></p>` : ""}
        <ul>${section.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        ${section.conceptIds.length ? `<p class="muted">Concetti collegati: ${section.conceptIds.length}</p>` : ""}
      </article>`).join("") : '<div class="card">Nessuna voce del prontuario corrisponde alla ricerca.</div>';
      return;
    }
    const allDispense = [...norm.dispense, ...norm.lessons];
    const dispense = allDispense.filter((item) => !query || `${item.title} ${item.description} ${item.sections.map((x) => x.title).join(" ")}`.toLowerCase().includes(query));
    area.innerHTML = dispense.length ? dispense.map((item) => `<article class="card material-card">
      <h3>${escapeHtml(item.title)}</h3>
      ${item.subject ? `<p><span class="pill">${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject)}</span></p>` : ""}
      ${item.description ? `<p>${escapeHtml(item.description)}</p>` : '<p class="muted">PDF di ripasso rapido, incluso nella cache offline PWA dopo la prima apertura online.</p>'}
      ${item.file ? `<a class="button" href="${escapeHtml(item.file)}" target="_blank" rel="noopener">Apri dispensa PDF</a>` : ""}
      ${item.sections.length ? `<h4>Sezioni</h4><ul>${item.sections.map((section) => `<li>${item.file ? `<a href="${escapeHtml(item.file + (section.page ? "#page=" + section.page : ""))}" target="_blank" rel="noopener">${escapeHtml(section.title)}</a>` : escapeHtml(section.title)}${section.page ? ` <span class="muted">pag. ${section.page}</span>` : ""}${section.summary ? `<br><span class="muted">${escapeHtml(section.summary)}</span>` : ""}${section.conceptIds.length || section.questionIds.length || section.caseIds.length ? `<br><span class="muted">Collegata a ${section.conceptIds.length} concetti, ${section.questionIds.length} domande, ${section.caseIds.length} casi</span>` : ""}</li>`).join("")}</ul>` : ""}
    </article>`).join("") : '<div class="card">Nessuna dispensa corrisponde alla ricerca.</div>';
  }

  function renderProgress() {
    if (!data.questions.length) return;
    $("#progress-stats").innerHTML = statCards();
    renderMasteryDetail();
    const undo = readUndoSnapshot();
    const canUndo = undo && undo.afterHash && undo.afterHash === stateHash(state);
    $("#migration-status").innerHTML = state.migrations.length
      ? `<p><strong>Migrazioni registrate:</strong> ${state.migrations.length}. I payload legacy originali sono conservati nel backup nuovo formato.</p>
         ${canUndo ? '<button class="button" type="button" id="undo-import">Annulla ultima importazione</button>' : ""}`
      : '<p class="muted">Nessuna migrazione legacy registrata.</p>';
    const undoButton = $("#undo-import");
    if (undoButton) undoButton.addEventListener("click", undoLastImport);

    const recentAttempts = [...state.attempts].slice(-10).reverse();
    const recentSimulations = [...state.simulations].slice(-5).reverse();
    const recentMissions = [...(state.missions || [])].slice(-5).reverse();
    const recentDiagnostics = [...(state.diagnostics || [])].slice(-3).reverse();
    $("#history-list").innerHTML = `
      ${recentMissions.length ? `<h4>Missioni</h4>${recentMissions.map((m) => `<div class="history-item"><strong>${fmtDateKey(m.dateKey)}</strong> · ${escapeHtml(m.status === "completed" ? "completata" : "interrotta")} · ${m.minutes || ""} min${m.correct !== undefined ? ` · ${m.correct}/${m.answered} corrette` : ""}</div>`).join("")}` : ""}
      ${recentDiagnostics.length ? `<h4>Diagnosi</h4>${recentDiagnostics.map((d) => `<div class="history-item">${escapeHtml(new Date(d.completedAt).toLocaleString("it-IT"))} · ${d.skipped ? "saltata/interrotta" : `${d.summary.correct}/${d.summary.total} corrette`} <span class="muted">(orientativa)</span></div>`).join("")}` : ""}
      ${recentSimulations.length ? `<h4>Simulazioni</h4>${recentSimulations.map((sim) => `<div class="history-item"><strong>${sim.result.score}/${sim.result.maxScore ?? sim.questionIds.length}</strong> · ${escapeHtml(new Date(sim.submittedAt).toLocaleString("it-IT"))} · profilo ${escapeHtml(sim.profile ? `${sim.profile.label} (${sim.profile.status})` : sim.profileStatus)}</div>`).join("")}` : ""}
      ${(state.oralSimulations || []).length ? `<h4>Simulazioni orali complete</h4>${[...state.oralSimulations].slice(-3).reverse().map((sim) => `<div class="history-item"><strong>${sim.result.mainReferenceScore30}/30</strong> materie+caso · inglese +${sim.result.increments.inglese}/1,5 · informatica +${sim.result.increments.informatica}/1,5 · ${escapeHtml(new Date(sim.completedAt).toLocaleString("it-IT"))}</div>`).join("")}` : ""}
      ${(state.oralSessions || []).length ? `<h4>Urna orale</h4>${[...state.oralSessions].slice(-5).reverse().map((o) => `<div class="history-item"><strong>${Math.round(o.result.percent * 100)}%</strong> · ${escapeHtml(o.prompt.title || o.kind)} · ripasso ${fmtDateKey(o.nextReviewDate)}</div>`).join("")}` : ""}
      ${(state.branchingCaseRuns || []).length ? `<h4>Casi a bivi</h4>${[...state.branchingCaseRuns].slice(-5).reverse().map((r) => `<div class="history-item"><strong>${Math.round(r.result.percent * 100)}%</strong> · ${escapeHtml(r.title)} · critici ${r.result.criticalCount}</div>`).join("")}` : ""}
      ${recentAttempts.length ? `<h4>Ultimi tentativi</h4>${recentAttempts.map((attempt) => {
        const q = data.questions.find((item) => item.id === attempt.questionId);
        return `<div class="history-item">${attempt.correct ? "✓" : "✕"} <strong>${escapeHtml(q ? SUBJECT_LABELS[q.subject] : "Domanda")}</strong> · ${escapeHtml(q ? q.stem : attempt.questionId)}<br><span class="muted">${escapeHtml(new Date(attempt.answeredAt).toLocaleString("it-IT"))} · sicurezza ${attempt.confidence}/4 · ${Math.round((attempt.durationMs || 0) / 1000)} s · ${escapeHtml(attempt.mode || "studio")}</span></div>`;
      }).join("")}` : '<p class="muted">Nessun tentativo registrato.</p>'}`;
  }

  function suggestedEdition(fileName) {
    const name = fileName.toLowerCase();
    if (name.includes("avanzato") || name.includes("advanced")) return "advanced";
    if (name.includes("base")) return "base";
    return "";
  }

  async function handleLegacyFiles(event) {
    const files = [...event.target.files].slice(0, 2);
    pendingLegacy = [];
    pendingLegacyAnalysis = null;
    replaceBackupDownloaded = false;
    $("#legacy-preview").innerHTML = "";
    if (event.target.files.length > 2) showToast("Puoi importare al massimo due file legacy alla volta: Base e Avanzata.");
    for (const file of files) {
      let payload = null;
      let parseError = null;
      try {
        if (file.size > 2 * 1024 * 1024) throw new Error("File superiore a 2 MB.");
        payload = JSON.parse(await file.text());
      } catch (error) {
        parseError = error.message;
      }
      pendingLegacy.push({
        fileName: file.name,
        size: file.size,
        payload,
        parseError,
        edition: suggestedEdition(file.name),
        confirmed: false
      });
    }
    renderLegacyFileList();
  }

  function renderLegacyFileList() {
    const area = $("#legacy-file-list");
    if (!pendingLegacy.length) {
      area.innerHTML = "";
      $("#legacy-preview-button").disabled = true;
      return;
    }
    area.innerHTML = pendingLegacy.map((item, index) => `<div class="preview-box ${item.parseError ? "warning" : ""}">
      <strong>${escapeHtml(item.fileName)}</strong> <span class="muted">(${Math.ceil(item.size / 1024)} KB)</span>
      ${item.parseError ? `<p role="alert">File non leggibile: ${escapeHtml(item.parseError)} Non verrà applicato alcun dato.</p>` : `
      <label>Edizione del file
        <select data-legacy-edition="${index}">
          <option value="" ${!item.edition ? "selected" : ""}>Seleziona edizione</option>
          <option value="base" ${item.edition === "base" ? "selected" : ""}>Base</option>
          <option value="advanced" ${item.edition === "advanced" ? "selected" : ""}>Avanzata</option>
        </select>
      </label>
      ${item.edition ? '<p class="muted">Edizione suggerita dal nome file: conferma comunque la scelta.</p>' : '<p class="muted">Il nome file non permette di suggerire l’edizione.</p>'}
      <label class="check-line"><input type="checkbox" data-legacy-confirm="${index}" ${item.confirmed ? "checked" : ""}><span>Confermo che questo file proviene dall’edizione selezionata.</span></label>`}
    </div>`).join("");
    $$("[data-legacy-edition]", area).forEach((select) => select.addEventListener("change", () => {
      pendingLegacy[Number(select.dataset.legacyEdition)].edition = select.value;
      pendingLegacy[Number(select.dataset.legacyEdition)].confirmed = false;
      renderLegacyFileList();
    }));
    $$("[data-legacy-confirm]", area).forEach((checkbox) => checkbox.addEventListener("change", () => {
      pendingLegacy[Number(checkbox.dataset.legacyConfirm)].confirmed = checkbox.checked;
      updateLegacyPreviewButton();
    }));
    updateLegacyPreviewButton();
  }

  function updateLegacyPreviewButton() {
    $("#legacy-preview-button").disabled = !pendingLegacy.length || pendingLegacy.some((item) => item.parseError || !item.edition || !item.confirmed);
  }

  function clearLegacySelection() {
    pendingLegacy = [];
    pendingLegacyAnalysis = null;
    replaceBackupDownloaded = false;
    $("#legacy-files").value = "";
    $("#legacy-preview").innerHTML = "";
    renderLegacyFileList();
  }

  function previewLegacyImport() {
    const editions = pendingLegacy.map((item) => item.edition);
    if (new Set(editions).size !== editions.length) {
      showToast("Hai selezionato due volte la stessa edizione: controlla Base e Avanzata.");
      return;
    }
    pendingLegacyAnalysis = Core.analyzeLegacyImport(pendingLegacy, data.legacyMap, data.questions, state);
    replaceBackupDownloaded = false;
    const analysis = pendingLegacyAnalysis;
    const area = $("#legacy-preview");
    if (!analysis.ok) {
      area.innerHTML = `<div class="preview-box warning" role="alert"><h4>Importazione non possibile</h4>
        ${analysis.files.map((file) => `<p><strong>${escapeHtml(file.fileName)}:</strong> ${escapeHtml(file.errors.join(" ") || "Errore sconosciuto")}</p>`).join("")}
        <p>Nessun progresso è stato modificato.</p></div>`;
      return;
    }
    const t = analysis.totals;
    area.innerHTML = `<div class="preview-box">
      <h4>Anteprima importazione</h4>
      <ul>
        <li>${t.validAnswers} risposte legacy valide; ${t.invalidAnswers} scartate.</li>
        <li>${t.concepts} concetti distinti coinvolti.</li>
        <li>${t.correctConcepts} concetti con sole risposte corrette.</li>
        <li>${t.wrongConcepts} concetti con sole risposte errate.</li>
        <li>${t.unstableConcepts} concetti instabili, con risposte corrette ed errate sulle copie: saranno marcati da ripassare.</li>
        ${t.duplicateFiles ? `<li><strong>${t.duplicateFiles} file già importato:</strong> l’operazione sarà bloccata per evitare duplicazioni.</li>` : ""}
      </ul>
      ${analysis.files.map((file) => `<p><strong>${escapeHtml(file.fileName)}</strong> · ${file.edition === "base" ? "Base" : "Avanzata"} · ${file.validCount} valide · ${file.conceptCount} concetti${file.invalidEntries.length ? ` · scartate: ${file.invalidEntries.map((e) => `${escapeHtml(e.legacyId)} (${escapeHtml(e.reason)})`).join(", ")}` : ""}</p>`).join("")}
      <label class="radio-card"><input type="radio" name="legacy-mode" value="merge" checked><span><strong>Unisci ai progressi attuali</strong><br><span class="muted">Scelta consigliata. Tentativi e simulazioni esistenti restano.</span></span></label>
      <label class="radio-card"><input type="radio" name="legacy-mode" value="replace"><span><strong>Sostituisci i progressi attuali</strong><br><span class="muted">Richiede backup preventivo e conferma esplicita.</span></span></label>
      <div id="legacy-replace-safeguards" hidden>
        <p class="muted">Scarica prima il backup completo attuale. Potrai comunque annullare subito dopo l’importazione se non avrai svolto nuove attività.</p>
        <button class="button" type="button" id="legacy-download-before-replace">Scarica backup preventivo</button>
        <label class="check-line"><input type="checkbox" id="legacy-replace-confirm"><span>Confermo la sostituzione dei progressi attuali.</span></label>
      </div>
      <div class="action-row">
        <button class="button primary" type="button" id="legacy-apply" ${t.duplicateFiles ? "disabled" : ""}>Applica importazione</button>
        <button class="button" type="button" id="legacy-cancel-preview">Annulla</button>
      </div>
    </div>`;
    $$('input[name="legacy-mode"]', area).forEach((radio) => radio.addEventListener("change", updateLegacyApplyState));
    $("#legacy-download-before-replace").addEventListener("click", async () => {
      await downloadBackup();
      replaceBackupDownloaded = true;
      updateLegacyApplyState();
      showToast("Backup preventivo scaricato.");
    });
    $("#legacy-replace-confirm").addEventListener("change", updateLegacyApplyState);
    $("#legacy-cancel-preview").addEventListener("click", () => {
      pendingLegacyAnalysis = null;
      area.innerHTML = '<p class="muted">Importazione annullata: nessun dato modificato.</p>';
    });
    $("#legacy-apply").addEventListener("click", applyLegacyPreview);
    updateLegacyApplyState();
  }

  function updateLegacyApplyState() {
    const mode = document.querySelector('input[name="legacy-mode"]:checked')?.value || "merge";
    const safeguards = $("#legacy-replace-safeguards");
    const apply = $("#legacy-apply");
    if (!safeguards || !apply) return;
    safeguards.hidden = mode !== "replace";
    const confirmed = $("#legacy-replace-confirm")?.checked;
    apply.disabled = Boolean(pendingLegacyAnalysis?.totals.duplicateFiles) || (mode === "replace" && !(replaceBackupDownloaded && confirmed));
  }

  function saveUndoSnapshot() {
    try {
      localStorage.setItem(UNDO_KEY, JSON.stringify({
        state: Core.clone(state),
        attemptCount: state.attempts.length,
        simulationCount: state.simulations.length,
        createdAt: new Date().toISOString()
      }));
    } catch (error) {
      console.warn("Snapshot annullamento non salvato", error);
    }
  }

  function stateHash(value) {
    const copy = Core.clone(value);
    delete copy.updatedAt;
    return Core.fnv1a(Core.canonicalStringify(copy));
  }

  function markUndoAfterHash() {
    const undo = readUndoSnapshot();
    if (!undo) return;
    undo.afterHash = stateHash(state);
    try { localStorage.setItem(UNDO_KEY, JSON.stringify(undo)); } catch (_) { /* ignore */ }
  }

  function readUndoSnapshot() {
    try {
      const raw = localStorage.getItem(UNDO_KEY) || localStorage.getItem(P1_UNDO_KEY) || localStorage.getItem(P0_UNDO_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function undoLastImport() {
    const undo = readUndoSnapshot();
    if (!undo) return;
    if (!undo.afterHash || undo.afterHash !== stateHash(state)) {
      showToast("Annullamento non più disponibile dopo nuove attività: usa un backup esportato.");
      return;
    }
    if (!confirm("Annullare l’ultima importazione e ripristinare lo stato precedente?")) return;
    state = Core.migrateState(undo.state);
    localStorage.removeItem(UNDO_KEY); // solo snapshot P2; chiavi P0/P1 mai cancellate
    saveState();
    renderAll();
    showToast("Importazione annullata.");
  }

  function applyLegacyPreview() {
    if (!pendingLegacyAnalysis) return;
    const mode = document.querySelector('input[name="legacy-mode"]:checked')?.value || "merge";
    saveUndoSnapshot();
    const result = Core.applyLegacyImport(state, pendingLegacyAnalysis, mode);
    if (!result.applied) {
      showToast("File già importato: nessun dato duplicato.");
      return;
    }
    state = result.state;
    if (!saveState()) return;
    markUndoAfterHash();
    const totals = pendingLegacyAnalysis.totals;
    pendingLegacyAnalysis = null;
    $("#legacy-preview").innerHTML = `<div class="preview-box"><h4>Progressi recuperati</h4>
      <p>${totals.concepts} concetti distinti importati in modalità ${mode === "merge" ? "unione" : "sostituzione"}. Le copie ripetute non sono state conteggiate come nuovi concetti.</p>
      <button class="button" type="button" id="legacy-undo-now">Annulla importazione</button></div>`;
    $("#legacy-undo-now").addEventListener("click", undoLastImport);
    renderAll();
    showToast("Importazione legacy completata.");
  }

  async function sha256(text) {
    if (crypto?.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    }
    return `fnv1a-${Core.fnv1a(text)}`;
  }

  async function makeBackupEnvelope(payload = state) {
    const cleanPayload = Core.clone(payload);
    return {
      format: "cagliari-gpg-backup",
      schemaVersion: Core.SCHEMA_VERSION,
      appVersion: Core.APP_VERSION,
      exportedAt: new Date().toISOString(),
      payload: cleanPayload,
      checksum: await sha256(Core.canonicalStringify(cleanPayload))
    };
  }

  function downloadJson(fileName, value) {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadBackup() {
    const envelope = await makeBackupEnvelope();
    const date = new Date().toISOString().slice(0, 10);
    downloadJson(`cagliari-gpg-backup-${date}.json`, envelope);
    return envelope;
  }

  async function handleBackupFile(event) {
    const file = event.target.files[0];
    pendingBackup = null;
    backupReplaceDownloaded = false;
    const area = $("#backup-preview");
    if (!file) { area.innerHTML = ""; return; }
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("Backup superiore a 5 MB.");
      const envelope = JSON.parse(await file.text());
      if (envelope.format !== "cagliari-gpg-backup") throw new Error("Formato backup non riconosciuto.");
      if (!Core.SUPPORTED_SCHEMA_VERSIONS.includes(envelope.schemaVersion)) throw new Error(`Versione backup non supportata: ${envelope.schemaVersion}`);
      const validation = Core.validateStateShape(envelope.payload);
      if (!validation.ok) throw new Error(validation.errors.join(" "));
      const checksum = await sha256(Core.canonicalStringify(envelope.payload));
      if (checksum !== envelope.checksum) throw new Error("Checksum non corrispondente: file modificato o danneggiato.");
      pendingBackup = { ...envelope, payload: Core.migrateState(envelope.payload) };
      const payload = pendingBackup.payload;
      area.innerHTML = `<div class="preview-box"><h4>Anteprima backup</h4>
        <p>Esportato il ${escapeHtml(new Date(envelope.exportedAt).toLocaleString("it-IT"))} · schema v${envelope.schemaVersion}${envelope.schemaVersion < 4 ? ` (P${envelope.schemaVersion - 2}: verrà migrato a P2 v4 senza perdita, XP di partenza prudente una tantum)` : ""} · ${Object.keys(payload.concepts || {}).length} concetti · ${payload.attempts.length} tentativi · ${payload.simulations.length} simulazioni · ${payload.missions.length} missioni · ${(payload.oralSessions || []).length} orali · ${(payload.branchingCaseRuns || []).length} casi a bivi · ${payload.gamification ? payload.gamification.xp : 0} XP · ${payload.migrations.length} migrazioni.</p>
        <label class="radio-card"><input type="radio" name="backup-mode" value="merge" checked><span><strong>Unisci</strong><br><span class="muted">Tentativi e simulazioni vengono deduplicati per ID.</span></span></label>
        <label class="radio-card"><input type="radio" name="backup-mode" value="replace"><span><strong>Sostituisci tutto</strong><br><span class="muted">Richiede backup preventivo e conferma.</span></span></label>
        <div id="backup-replace-safeguards" hidden>
          <button class="button" type="button" id="backup-download-before-replace">Scarica backup preventivo</button>
          <label class="check-line"><input type="checkbox" id="backup-replace-confirm"><span>Confermo la sostituzione completa.</span></label>
        </div>
        <div class="action-row"><button class="button primary" type="button" id="backup-apply">Applica backup</button>
        <button class="button" type="button" id="backup-cancel">Annulla</button></div></div>`;
      $$('input[name="backup-mode"]', area).forEach((radio) => radio.addEventListener("change", updateBackupApplyState));
      $("#backup-download-before-replace").addEventListener("click", async () => {
        await downloadBackup();
        backupReplaceDownloaded = true;
        updateBackupApplyState();
      });
      $("#backup-replace-confirm").addEventListener("change", updateBackupApplyState);
      $("#backup-cancel").addEventListener("click", () => {
        pendingBackup = null;
        area.innerHTML = '<p class="muted">Importazione backup annullata.</p>';
        event.target.value = "";
      });
      $("#backup-apply").addEventListener("click", applyBackupPreview);
    } catch (error) {
      area.innerHTML = `<div class="preview-box warning" role="alert"><strong>Backup non importato:</strong> ${escapeHtml(error.message)} Nessun dato è stato modificato.</div>`;
    }
  }

  function updateBackupApplyState() {
    const mode = document.querySelector('input[name="backup-mode"]:checked')?.value || "merge";
    const safeguards = $("#backup-replace-safeguards");
    const apply = $("#backup-apply");
    if (!safeguards || !apply) return;
    safeguards.hidden = mode !== "replace";
    apply.disabled = mode === "replace" && !(backupReplaceDownloaded && $("#backup-replace-confirm")?.checked);
  }

  function applyBackupPreview() {
    if (!pendingBackup) return;
    const mode = document.querySelector('input[name="backup-mode"]:checked')?.value || "merge";
    saveUndoSnapshot();
    state = mode === "replace" ? Core.clone(pendingBackup.payload) : Core.mergeBackupState(state, pendingBackup.payload);
    saveState();
    markUndoAfterHash();
    pendingBackup = null;
    $("#backup-preview").innerHTML = '<div class="preview-box"><strong>Backup applicato.</strong> Puoi annullare dalla sezione migrazioni se non svolgi nuove attività.</div>';
    renderAll();
    showToast("Backup importato.");
  }

  function renderSettings() {
    $("#setting-name").value = state.profile.displayName || "";
    $("#setting-goal").value = String(state.profile.dailyGoalMinutes || 15);
    $("#setting-weekly-days").value = String(state.profile.weeklyGoalDays || 6);
    $("#setting-target-date").value = state.profile.targetDate || "";
    $("#setting-text-size").value = state.settings.textSize || "normal";
    $("#setting-contrast").checked = Boolean(state.settings.highContrast);
    $("#setting-sound").checked = Boolean(state.settings.soundEnabled);
    $("#setting-reduce-motion").checked = Boolean(state.settings.reduceMotion);
    $("#setting-next-step").value = state.settings.customNextStep || "";
  }

  function applyAccessibility() {
    document.documentElement.dataset.textSize = state.settings.textSize || "normal";
    document.documentElement.dataset.contrast = state.settings.highContrast ? "high" : "normal";
    document.documentElement.dataset.motion = state.settings.reduceMotion ? "reduced" : "normal";
  }
  function applyTextSize() { applyAccessibility(); }

  function saveSettings(event) {
    event.preventDefault();
    state.profile.displayName = $("#setting-name").value.trim();
    state.profile.dailyGoalMinutes = Number($("#setting-goal").value);
    state.profile.weeklyGoalDays = Number($("#setting-weekly-days").value);
    state.profile.targetDate = $("#setting-target-date").value || null;
    state.settings.textSize = $("#setting-text-size").value;
    state.settings.highContrast = $("#setting-contrast").checked;
    state.settings.soundEnabled = $("#setting-sound").checked;
    state.settings.reduceMotion = $("#setting-reduce-motion").checked;
    state.settings.customNextStep = $("#setting-next-step").value.trim();
    applyAccessibility();
    saveState();
    $("#settings-message").textContent = "Impostazioni salvate sul dispositivo.";
    renderAll();
  }

  async function resetProgress() {
    if (!confirm("Scaricare un backup completo e azzerare tutti i progressi locali?")) return;
    await downloadBackup();
    const profile = Core.clone(state.profile);
    const settings = Core.clone(state.settings);
    const customExamProfiles = Core.clone(state.customExamProfiles || []);
    const selectedExamProfileId = state.selectedExamProfileId;
    state = Core.createEmptyState();
    state.profile = profile;
    state.settings = settings;
    state.customExamProfiles = customExamProfiles;
    state.selectedExamProfileId = selectedExamProfileId;
    state.gamification.migratedXpAt = new Date().toISOString(); // azzeramento voluto: nessun XP migrato automatico
    oralSession = null; oralSimSession = null; branchingFeedback = null;
    $("#oral-area").innerHTML = "";
    $("#branching-area").innerHTML = "";
    localStorage.removeItem(UNDO_KEY);
    saveState();
    quizSession = null;
    clearInterval(simulationTimer);
    $("#quiz-area").innerHTML = "";
    $("#simulation-area").innerHTML = "";
    renderAll();
    showToast("Progressi azzerati dopo esportazione del backup.");
  }


  /* ---- P1 UI: missione, diagnosi, piano, padronanza, note errore ---- */
  function todayKey() { return Core.romeDateKey(new Date()); }
  function fmtDateKey(key) {
    if (!key) return "—";
    const [y, m, d] = key.split("-");
    return `${d}/${m}/${y}`;
  }
  const STATE_LABELS = { nuovo: "Nuovi", visto: "Visti", fragile: "Fragili", "in-consolidamento": "In consolidamento", consolidato: "Consolidati", padroneggiato: "Padroneggiati", "da-verificare": "Da verificare" };
  const ROLE_LABELS = { ripasso: "Ripasso in scadenza", "nuovo-fragile": "Nuovo/fragile", trabocchetto: "Trabocchetto", "mini-caso": "Mini-caso", inglese: "Micro-inglese", completamento: "Completamento", retry: "Ripasso breve dopo errore", diagnosi: "Diagnosi" };

  function lessonLinkHtml(question) {
    const lesson = Core.findLessonForQuestion(question, data.lessons);
    if (!lesson) return "";
    const label = `${lesson.title}${lesson.sectionTitle ? " · " + lesson.sectionTitle : ""}${lesson.page ? " · pag. " + lesson.page : ""}`;
    if (lesson.href) return `<div class="lesson-link"><strong>Approfondisci:</strong> <a href="${escapeHtml(lesson.href)}" target="_blank" rel="noopener">${escapeHtml(label)}</a>${lesson.exact ? "" : ' <span class="muted">(sezione pertinente per materia)</span>'}</div>`;
    return `<div class="lesson-link"><strong>Approfondisci:</strong> <button class="text-button" type="button" data-open-manual="${escapeHtml(lesson.anchor || "")}">${escapeHtml(label)}</button></div>`;
  }
  function bindLessonLinks(root) {
    $$("[data-open-manual]", root).forEach((button) => button.addEventListener("click", () => {
      showView("materials");
      materialTab = "manual";
      $$("[data-material-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.materialTab === "manual")));
      $("#materials-search").value = "";
      renderMaterials();
      const target = document.getElementById(`manual-${button.dataset.openManual}`);
      if (target) { target.scrollIntoView({ behavior: "smooth", block: "start" }); target.focus({ preventScroll: true }); }
    }));
  }
  function reportErrorHtml(question) {
    return `<details class="report-error"><summary>Segnala possibile errore</summary>
      <label>Nota locale (resta su questo dispositivo)
        <textarea id="report-note" rows="3" maxlength="1000" placeholder="Es. La fonte dice diversamente perché…"></textarea>
      </label>
      <div class="action-row"><button class="button" type="button" id="report-save">Salva nota</button>
      <button class="button" type="button" id="report-copy">Copia nota</button></div>
      <p class="muted" id="report-message" aria-live="polite"></p></details>`;
  }
  function bindReportError(root, question) {
    const save = $("#report-save", root); const copy = $("#report-copy", root);
    if (!save) return;
    const buildNote = () => ({
      id: `note-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      createdAt: new Date().toISOString(),
      questionId: question.id, conceptId: question.conceptId, subject: question.subject, topic: question.topic,
      stem: question.stem, note: ($("#report-note", root).value || "").trim()
    });
    save.addEventListener("click", () => {
      const note = buildNote();
      if (!note.note) { $("#report-message", root).textContent = "Scrivi prima la nota."; return; }
      state.errorNotes.push(note); saveState();
      $("#report-message", root).textContent = "Nota salvata localmente: la trovi in Progressi.";
      renderProgress();
    });
    copy.addEventListener("click", async () => {
      const note = buildNote();
      const text = `Possibile errore CagliariGPG\nDomanda: ${note.stem}\nID: ${note.questionId} · ${note.subject} · ${note.topic}\nNota: ${note.note}`;
      try { await navigator.clipboard.writeText(text); $("#report-message", root).textContent = "Nota copiata negli appunti."; }
      catch (_) { $("#report-message", root).textContent = text; }
    });
  }

  function renderMissionHome() {
    const plan = Core.buildStudyPlan(state, data.questions, todayKey());
    const statsP1 = Core.computeStats(state, data.questions, data.cases, todayKey());
    const active = state.activeMission;
    const doneToday = (state.missions || []).some((m) => m.dateKey === todayKey() && m.status === "completed");
    $("#mission-badge").textContent = `${plan.minutes} min · ${statsP1.week.weekCount}/${plan.weeklyGoalDays} giorni questa settimana`;
    let html = `<p><strong>Prossima azione:</strong> ${escapeHtml(plan.nextAction.label)}<br><span class="muted">${escapeHtml(plan.nextAction.detail)}</span></p>`;
    html += `<p>${statsP1.due.totalDue} ripassi in scadenza${statsP1.due.deferred.length ? ` (${statsP1.due.deferred.length} redistribuiti nei prossimi giorni, senza debito punitivo)` : ""} · serie sobria: ${statsP1.week.streak} giorni di studio${statsP1.week.restDayEarned ? " · obiettivo settimanale raggiunto: riposo facoltativo meritato" : ""}.</p>`;
    if (active && active.status === "in-progress") {
      html += `<p><strong>Missione interrotta da riprendere:</strong> ${active.index} di ${active.items.length} attività completate (${fmtDateKey(active.dateKey)}).</p>`;
      $("#mission-start").textContent = "Riprendi missione";
      $("#mission-restart").hidden = false;
    } else if (doneToday) {
      html += `<p><strong>Missione di oggi completata.</strong> Puoi fermarti o farne una extra facoltativa.</p>`;
      $("#mission-start").textContent = "Missione extra facoltativa";
      $("#mission-restart").hidden = true;
    } else {
      $("#mission-start").textContent = "Inizia missione";
      $("#mission-restart").hidden = true;
    }
    $("#mission-summary").innerHTML = html;
    // Diagnosi
    const lastDiagnosis = (state.diagnostics || []).slice(-1)[0];
    if (state.activeDiagnosis && state.activeDiagnosis.status === "in-progress") {
      $("#diagnosis-summary").innerHTML = `<p>Diagnosi iniziata: ${state.activeDiagnosis.index} di ${state.activeDiagnosis.items.length} attività. Puoi riprenderla o saltarla.</p>`;
      $("#diagnosis-start").textContent = "Riprendi diagnosi";
    } else if (lastDiagnosis) {
      const rows = (lastDiagnosis.summary.bySubject || []).map((r) => `<li><strong>${escapeHtml(SUBJECT_LABELS[r.subject] || r.subject)}:</strong> ${r.correct}/${r.total} · ${escapeHtml(r.label)}</li>`).join("");
      $("#diagnosis-summary").innerHTML = `<p>Ultima diagnosi ${escapeHtml(new Date(lastDiagnosis.completedAt).toLocaleDateString("it-IT"))}: ${lastDiagnosis.summary.correct}/${lastDiagnosis.summary.total}. ${escapeHtml(lastDiagnosis.summary.note)}</p><ul>${rows}</ul>`;
      $("#diagnosis-start").textContent = "Ripeti diagnosi";
    } else if (state.settings.diagnosisSkippedAt) {
      $("#diagnosis-summary").innerHTML = `<p>Diagnosi saltata: la missione si adatta comunque a progressi importati e risposte. Puoi farla quando vuoi.</p>`;
      $("#diagnosis-start").textContent = "Avvia diagnosi (14 attività)";
    } else {
      $("#diagnosis-summary").innerHTML = `<p>14 attività tra materie, inglese e informatica. Non è un esame: serve a impostare ripassi prudenti senza padronanza definitiva.</p>`;
      $("#diagnosis-start").textContent = "Avvia diagnosi (14 attività)";
    }
    // Piano + settimana
    $("#plan-summary").innerHTML = `<p><strong>${plan.minutes} minuti</strong> per <strong>${plan.weeklyGoalDays} giorni/settimana</strong> (${plan.weeklyMinutes} min/settimana)${plan.targetDate ? ` · data obiettivo ${fmtDateKey(plan.targetDate)}${plan.daysToTarget >= 0 ? ` tra ${plan.daysToTarget} giorni, circa ${plan.studyDaysToTarget} giorni di studio: ~${plan.suggestedNewPerDay} concetti da affrontare al giorno` : " (già passata: aggiornala in Impostazioni)"}` : " · nessuna data obiettivo impostata"} · ${plan.remainingConcepts} concetti ancora da consolidare.</p>
      <p><strong>Preparazione stimata (qualitativa):</strong> ${escapeHtml(statsP1.readiness.label)}. <span class="muted">${escapeHtml(statsP1.readiness.detail)}</span></p>`;
    $("#week-view").innerHTML = plan.week.map((d) => `<div class="week-day ${d.isToday ? "today" : ""} ${d.studied ? "studied" : ""} ${d.rest ? "rest" : ""}">
      <strong>${d.name}</strong><span>${d.studied ? "✓ studiato" : d.rest ? "riposo" : d.isToday ? "oggi" : `${d.plannedMinutes} min`}</span></div>`).join("");
  }

  function sessionItemsFromStored(storedItems) {
    return storedItems.map((item) => ({
      ...item,
      question: item.questionId ? data.questions.find((q) => q.id === item.questionId) : null,
      caseItem: item.caseId ? data.cases.find((c) => c.id === item.caseId) : null
    })).filter((item) => item.question || item.caseItem);
  }
  function storedItems(items) {
    return items.map((item) => ({ kind: item.kind, questionId: item.questionId || (item.question && item.question.id) || null, caseId: item.caseId || (item.caseItem && item.caseItem.id) || null, conceptId: item.conceptId || null, subject: item.subject || null, role: item.role || "studio", immediateRetry: Boolean(item.immediateRetry) }));
  }
  function startMission(regenerate = false) {
    if (state.activeMission && state.activeMission.status === "in-progress" && !regenerate) {
      resumeStoredSession("mission");
      return;
    }
    if (regenerate && state.activeMission && !confirm("Rigenerare la missione? Le risposte già date restano nei progressi, la missione interrotta viene archiviata.")) return;
    if (regenerate && state.activeMission) {
      state.missions.push({ ...state.activeMission, status: "interrupted", endedAt: new Date().toISOString() });
      state.activeMission = null;
    }
    const built = Core.buildMission({ questions: data.questions, cases: data.cases, state, dateKey: todayKey(), minutes: state.profile.dailyGoalMinutes });
    state.activeMission = {
      id: `mission-${Date.now()}`, dateKey: todayKey(), minutes: built.preset.minutes, status: "in-progress",
      items: storedItems(built.items), index: 0, results: {}, startedAt: new Date().toISOString(),
      composition: built.composition, dueTotal: built.dueTotal, deferredReviews: built.deferredReviews
    };
    saveState();
    resumeStoredSession("mission");
  }
  function startDiagnosis() {
    if (state.activeDiagnosis && state.activeDiagnosis.status === "in-progress") { resumeStoredSession("diagnosis"); return; }
    const selected = Core.selectDiagnosisQuestions(data.questions, state);
    state.activeDiagnosis = {
      id: `diagnosis-${Date.now()}`, status: "in-progress", dateKey: todayKey(),
      items: selected.map((q) => ({ kind: "question", questionId: q.id, conceptId: q.conceptId, subject: q.subject, role: "diagnosi" })),
      index: 0, results: {}, startedAt: new Date().toISOString()
    };
    delete state.settings.diagnosisSkippedAt;
    saveState();
    resumeStoredSession("diagnosis");
  }
  function resumeStoredSession(type) {
    const stored = type === "mission" ? state.activeMission : state.activeDiagnosis;
    if (!stored) return;
    const items = sessionItemsFromStored(stored.items);
    quizSession = {
      id: stored.id, type, mode: type, items, index: Math.min(stored.index || 0, items.length),
      answered: Object.keys(stored.results || {}).length,
      correct: Object.values(stored.results || {}).filter((r) => r.correct).length,
      startedAt: Date.parse(stored.startedAt) || Date.now(), questionStartedAt: Date.now(),
      feedback: null, optionOrder: null, optionQuestionId: null
    };
    // Se l'attività corrente ha già un risultato (feedback interrotto), mostralo senza registrare di nuovo.
    const current = items[quizSession.index];
    if (current && stored.results && stored.results[quizSession.index]) {
      const result = stored.results[quizSession.index];
      if (current.kind === "question") quizSession.feedback = { ...result, restored: true };
      else quizSession.caseRated = result.rating || null;
    }
    showView("study");
    renderQuizQuestion();
    $("#quiz-area").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function persistSessionProgress() {
    if (!quizSession || (quizSession.type !== "mission" && quizSession.type !== "diagnosis")) return;
    const stored = quizSession.type === "mission" ? state.activeMission : state.activeDiagnosis;
    if (!stored) return;
    stored.items = storedItems(quizSession.items);
    stored.index = quizSession.index;
    saveState(false);
  }
  function completeStoredSession() {
    if (!quizSession) return;
    if (quizSession.type === "mission" && state.activeMission) {
      const mission = { ...state.activeMission, status: "completed", completedAt: new Date().toISOString(), correct: quizSession.correct, answered: quizSession.answered };
      state.missions.push(mission);
      state.activeMission = null;
      saveState();
      awardAndCelebrate({ type: "mission", sourceKey: mission.dateKey, reason: "Missione quotidiana completata" });
    } else if (quizSession.type === "diagnosis" && state.activeDiagnosis) {
      const attempts = Object.values(state.activeDiagnosis.results || {}).filter((r) => r.questionId);
      const summary = Core.summarizeDiagnosis(attempts, data.questions);
      const diagnosisId = state.activeDiagnosis.id;
      state.diagnostics.push({ id: diagnosisId, startedAt: state.activeDiagnosis.startedAt, completedAt: new Date().toISOString(), summary });
      state.activeDiagnosis = null;
      saveState();
      awardAndCelebrate({ type: "diagnosis", sourceKey: diagnosisId, reason: "Diagnosi breve completata" });
    }
  }

  function renderMasteryDetail() {
    const el = $("#mastery-detail");
    if (!el) return;
    const st = Core.computeStats(state, data.questions, data.cases, todayKey());
    const pct = (v) => v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`;
    el.innerHTML = `
      <p><strong>Preparazione qualitativa:</strong> ${escapeHtml(st.readiness.label)} — <span class="muted">${escapeHtml(st.readiness.detail)}</span></p>
      <div class="stat-grid">
        <div class="stat"><strong>${pct(st.accuracyRecent)}</strong><span>accuratezza recente (ultime 30)</span></div>
        <div class="stat"><strong>${pct(st.accuracyHistorical)}</strong><span>accuratezza storica</span></div>
        <div class="stat"><strong>${pct(st.coverage)}</strong><span>copertura concetti</span></div>
        <div class="stat"><strong>${st.simulations.count}</strong><span>simulazioni${st.simulations.lastScore !== null ? ` · ultima ${st.simulations.lastScore}` : ""}</span></div>
        <div class="stat"><strong>${st.week.attempts}</strong><span>attività questa settimana</span></div>
        <div class="stat"><strong>${st.casesReviewed}/${st.casesTotal}</strong><span>casi affrontati</span></div>
      </div>
      <h4>Stati di padronanza</h4>
      <p>${Core.MASTERY_STATES.map((s) => `<span class="pill">${STATE_LABELS[s]}: ${st.stateCounts[s]}</span>`).join(" ")}</p>
      <h4>Padronanza per materia (stima spiegabile, non un voto)</h4>
      ${st.bySubject.map((r) => `<div class="subject-row"><span><strong>${escapeHtml(SUBJECT_LABELS[r.subject] || r.subject)}</strong><br><span class="muted">${r.seen}/${r.total} incontrati · ${r.fragile} fragili/da verificare · ${r.consolidated} consolidati+</span></span><span>${pct(r.mastery)}</span><div class="progress-track" aria-hidden="true"><div class="progress-fill" style="width:${Math.round(r.mastery * 100)}%"></div></div></div>`).join("")}
      <h4>Argomenti deboli</h4>
      ${st.weakTopics.length ? `<ul>${st.weakTopics.map((t) => `<li><strong>${escapeHtml(SUBJECT_LABELS[t.subject] || t.subject)} · ${escapeHtml(t.topic)}</strong> — padronanza ${pct(t.mastery)}, ${t.fragile} fragili/da verificare su ${t.total}</li>`).join("")}</ul>` : "<p>Nessun argomento critico rilevato finora.</p>"}
      <h4>Calibrazione della sicurezza</h4>
      <p>${st.calibration.map((c) => `Sicurezza ${c.confidence}/4: ${c.total ? pct(c.accuracy) + ` su ${c.total}` : "nessun dato"}`).join(" · ")}</p>
      <p class="muted">${escapeHtml(st.calibrationNote)}</p>`;
    const notesEl = $("#error-notes-list");
    if (notesEl) {
      notesEl.innerHTML = state.errorNotes.length
        ? state.errorNotes.slice().reverse().map((n) => `<div class="history-item"><strong>${escapeHtml(SUBJECT_LABELS[n.subject] || n.subject)} · ${escapeHtml(n.topic || "")}</strong><br>${escapeHtml(n.stem)}<br><em>${escapeHtml(n.note)}</em><br><span class="muted">${escapeHtml(new Date(n.createdAt).toLocaleString("it-IT"))} · ${escapeHtml(n.questionId)}</span></div>`).join("")
        : '<p class="muted">Nessuna segnalazione salvata.</p>';
    }
  }


  /* ================= P2 UI ================= */
  let oralSession = null;
  let oralSimSession = null;
  let oralTimer = null;
  let branchingFeedback = null;
  let editorProfileId = null;
  let editorDirty = false;
  let deferredInstallPrompt = null;
  let waitingServiceWorker = null;
  let updateReloadArmed = false;
  const audioState = { recorder: null, stream: null, chunks: [], url: null, startedAt: null, durationSeconds: null };

  function playSound(kind = "ok") {
    if (!state.settings.soundEnabled) return; // off di default
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.value = kind === "rank" ? 880 : 660;
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(); oscillator.stop(ctx.currentTime + 0.25);
      oscillator.onended = () => ctx.close();
    } catch (_) { /* audio non essenziale */ }
  }

  function awardAndCelebrate(input) {
    const result = Core.awardXp(state, input);
    state = result.state;
    const badgeResult = Core.evaluateBadges(state, { questions: data.questions, cases: data.cases });
    state = badgeResult.state;
    saveState(false);
    if (result.awarded > 0) playSound(result.rankUp ? "rank" : "ok");
    const celebrations = [];
    if (result.rankUp) celebrations.push(`Nuovo grado: ${result.rank.current.label}`);
    badgeResult.newlyUnlocked.forEach((badge) => celebrations.push(`Badge sbloccato: ${badge.label}`));
    if (celebrations.length) setTimeout(() => showToast(celebrations.join(" · ")), 350);
    return { ...result, newBadges: badgeResult.newlyUnlocked };
  }

  /* ---- Profili esame UI ---- */
  function examProfilesResolved() {
    return Core.resolveExamProfile(state, data.examPresets, data.examProfile);
  }
  function currentExamProfile() { return examProfilesResolved().profile; }
  function distributionLabel(profile) {
    return Object.entries(profile.distribution).filter(([, count]) => count > 0)
      .map(([subject, count]) => `${count} ${subject === "inglese-informatica" ? "inglese/informatica (combinate)" : (SUBJECT_LABELS[subject] || subject)}`).join(", ");
  }
  function renderExamProfileEditor(force = false) {
    const area = $("#exam-profile-editor");
    if (!area || !data.questions.length) return;
    const resolved = examProfilesResolved();
    const profile = resolved.profile;
    if (!force && editorProfileId === profile.profileId && area.innerHTML) return;
    if (!force && editorDirty && area.innerHTML) return;
    editorProfileId = profile.profileId;
    editorDirty = false;
    const validation = Core.validateExamProfile(profile, data.questions);
    const options = resolved.all.map((pr) => `<option value="${escapeHtml(pr.profileId)}" ${pr.profileId === profile.profileId ? "selected" : ""}>${escapeHtml(pr.label)} · ${pr.status}${pr.presetId !== "personalizzato" ? " · preset" : " · salvato"}</option>`).join("");
    area.innerHTML = `<div class="profile-editor">
      <h3>Profilo esame</h3>
      <p class="muted">Preset breve/standard/intensivo oppure personalizzato. Inglese e informatica sono separati: azzerali per escluderli. Lo storico conserva uno snapshot del profilo usato in ogni simulazione.</p>
      <label>Profilo scelto per le nuove simulazioni
        <select id="ep-select">${options}</select>
      </label>
      <div class="action-row" role="group" aria-label="Preset rapidi">
        ${["breve", "standard", "intensivo"].map((presetId) => `<button class="button" type="button" data-ep-preset="${presetId}">${presetId[0].toUpperCase() + presetId.slice(1)}</button>`).join("")}
        <button class="button" type="button" id="ep-customize">Personalizza da questo profilo</button>
      </div>
      <form id="ep-form" class="form-grid">
        <label>Nome profilo <input id="ep-label" type="text" maxlength="90" value="${escapeHtml(profile.label)}"></label>
        <label>Stato
          <select id="ep-status">
            <option value="ipotesi" ${profile.status === "ipotesi" ? "selected" : ""}>Ipotesi (modalità non ancora spiegate)</option>
            <option value="ufficiale" ${profile.status === "ufficiale" ? "selected" : ""}>Ufficiale (fonte verificata)</option>
          </select>
        </label>
        <label>Numero domande <input id="ep-count" type="number" min="5" max="200" step="1" value="${profile.questionCount}"></label>
        <label>Durata (minuti) <input id="ep-duration" type="number" min="5" max="300" step="1" value="${profile.durationMinutes}"></label>
        <label>Punti corretta <input id="ep-points-correct" type="number" step="0.25" value="${profile.pointsCorrect}"></label>
        <label>Punti errata (penalità se negativo) <input id="ep-points-wrong" type="number" step="0.25" value="${profile.pointsWrong}"></label>
        <label>Punti vuota <input id="ep-points-blank" type="number" step="0.25" value="${profile.pointsBlank}"></label>
        <label>Soglia di superamento <input id="ep-passing" type="number" step="0.25" value="${profile.passingScore}"></label>
        <label>Fonte <input id="ep-source" type="text" maxlength="400" value="${escapeHtml(profile.source)}" placeholder="Es. Avviso ufficiale Comune di Cagliari / InPA"></label>
        <label>Data fonte <input id="ep-source-date" type="date" value="${profile.sourceDate || ""}"></label>
        <label>Istruzioni operative <textarea id="ep-instructions" rows="3" maxlength="1200" placeholder="Modalità, penalità, documenti, orari…">${escapeHtml(profile.instructions)}</textarea></label>
      </form>
      <h4>Distribuzione materie (somma = numero domande)</h4>
      <div class="distribution-grid">
        ${Core.SUBJECTS.map((subject) => `<label>${escapeHtml(SUBJECT_LABELS[subject])}
          <input type="number" min="0" max="200" step="1" data-ep-dist="${subject}" value="${profile.distribution[subject] || 0}">
          <span class="muted">${validation.availability ? validation.availability[subject] : "?"} concetti disponibili</span></label>`).join("")}
      </div>
      ${profile.distribution["inglese-informatica"] ? `<p class="muted">Questo profilo legacy usa ${profile.distribution["inglese-informatica"]} domande inglese/informatica combinate: impostando valori separati sopra e salvando, diventa separabile.</p>` : ""}
      <div id="ep-validation">${examValidationHtml(validation)}</div>
      <div class="action-row">
        <button class="button" type="button" id="ep-validate">Verifica contro banca dati</button>
        <button class="button primary" type="button" id="ep-save">Salva come profilo personalizzato</button>
        ${profile.presetId === "personalizzato" ? '<button class="button danger" type="button" id="ep-delete">Elimina profilo salvato</button>' : ""}
        <button class="button" type="button" id="ep-export">Esporta profilo JSON</button>
        <label class="button file-button">Importa profilo<input id="ep-import" type="file" accept=".json,application/json"></label>
      </div>
    </div>`;
    $("#ep-select").addEventListener("change", (event) => {
      state.selectedExamProfileId = event.target.value;
      editorDirty = false;
      saveState(); renderSimulationIntro(); renderExamProfileEditor(true);
    });
    $$("[data-ep-preset]", area).forEach((button) => button.addEventListener("click", () => {
      const preset = resolved.presets.find((pr) => pr.presetId === button.dataset.epPreset);
      if (!preset) return;
      state.selectedExamProfileId = preset.profileId;
      editorDirty = false;
      saveState(); renderSimulationIntro(); renderExamProfileEditor(true);
      showToast(`Preset ${button.dataset.epPreset} selezionato (ipotesi).`);
    }));
    $("#ep-customize").addEventListener("click", () => {
      const label = $("#ep-label");
      if (!label.value.includes("personalizzato")) label.value = `${label.value} — personalizzato`;
      editorDirty = true;
      $("#ep-count").focus();
      showToast("Modifica i campi e salva come profilo personalizzato.");
    });
    $$("#ep-form input, #ep-form select, #ep-form textarea, [data-ep-dist]", area).forEach((input) => input.addEventListener("input", () => { editorDirty = true; }));
    $("#ep-validate").addEventListener("click", () => {
      const candidate = readExamEditor(profile);
      $("#ep-validation").innerHTML = examValidationHtml(Core.validateExamProfile(candidate, data.questions));
    });
    $("#ep-save").addEventListener("click", () => saveExamProfileFromEditor(profile));
    const deleteButton = $("#ep-delete");
    if (deleteButton) deleteButton.addEventListener("click", () => {
      if (!confirm("Eliminare questo profilo personalizzato? Le simulazioni già svolte conservano il loro snapshot.")) return;
      state.customExamProfiles = state.customExamProfiles.filter((pr) => pr.profileId !== profile.profileId);
      state.selectedExamProfileId = null;
      editorDirty = false;
      saveState(); renderSimulationIntro(); renderExamProfileEditor(true);
    });
    $("#ep-export").addEventListener("click", () => {
      downloadJson(`cagliari-gpg-profilo-esame-${todayKey()}.json`, Core.makeExamProfileExport(readExamEditor(profile)));
      showToast("Profilo esame esportato.");
    });
    $("#ep-import").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > 1024 * 1024) throw new Error("File profilo superiore a 1 MB.");
        const imported = Core.parseExamProfileImport(JSON.parse(await file.text()));
        const validationImported = Core.validateExamProfile(imported, data.questions);
        if (!validationImported.ok) throw new Error(validationImported.errors.join(" "));
        imported.profileId = state.customExamProfiles.some((pr) => pr.profileId === imported.profileId) ? `profilo-importato-${Date.now()}` : imported.profileId;
        imported.presetId = "personalizzato";
        imported.updatedAt = new Date().toISOString();
        state.customExamProfiles.push(imported);
        state.selectedExamProfileId = imported.profileId;
        editorDirty = false;
        saveState(); renderSimulationIntro(); renderExamProfileEditor(true);
        showToast("Profilo esame importato e selezionato.");
      } catch (error) {
        showToast(`Importazione profilo annullata: ${error.message}`);
      }
      event.target.value = "";
    });
  }
  function examValidationHtml(validation) {
    if (!validation.ok) return `<div class="validation-box errors" role="alert"><strong>Profilo non utilizzabile:</strong><ul>${validation.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul></div>`;
    return `<div class="validation-box ${validation.warnings.length ? "warnings" : ""}"><strong>Profilo valido contro la banca dati attuale.</strong>
      <span>Punteggio possibile ${validation.minScore}–${validation.maxScore}, soglia ${validation.profile.passingScore}.</span>
      ${validation.warnings.length ? `<ul>${validation.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>` : ""}</div>`;
  }
  function readExamEditor(baseProfile) {
    const distribution = {};
    Core.SUBJECTS.forEach((subject) => {
      const input = document.querySelector(`[data-ep-dist="${subject}"]`);
      distribution[subject] = input ? Number(input.value) : (baseProfile.distribution[subject] || 0);
    });
    const isCustom = baseProfile.presetId === "personalizzato";
    return Core.normalizeExamProfile({
      profileId: isCustom ? baseProfile.profileId : `profilo-personalizzato-${Date.now()}`,
      presetId: "personalizzato",
      label: $("#ep-label").value,
      status: $("#ep-status").value,
      source: $("#ep-source").value,
      sourceDate: $("#ep-source-date").value || null,
      instructions: $("#ep-instructions").value,
      questionCount: Number($("#ep-count").value),
      durationMinutes: Number($("#ep-duration").value),
      passingScore: Number($("#ep-passing").value),
      pointsCorrect: Number($("#ep-points-correct").value),
      pointsWrong: Number($("#ep-points-wrong").value),
      pointsBlank: Number($("#ep-points-blank").value),
      distribution,
      createdAt: baseProfile.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
  }
  function saveExamProfileFromEditor(baseProfile) {
    const candidate = readExamEditor(baseProfile);
    const validation = Core.validateExamProfile(candidate, data.questions);
    $("#ep-validation").innerHTML = examValidationHtml(validation);
    if (!validation.ok) { showToast("Profilo non salvato: correggi gli errori di validazione."); return; }
    const existingIndex = state.customExamProfiles.findIndex((pr) => pr.profileId === candidate.profileId);
    if (existingIndex >= 0) state.customExamProfiles[existingIndex] = candidate;
    else state.customExamProfiles.push(candidate);
    state.selectedExamProfileId = candidate.profileId;
    editorDirty = false;
    saveState(); renderSimulationIntro(); renderExamProfileEditor(true);
    showToast(`Profilo «${candidate.label}» salvato e selezionato (${candidate.status}).`);
  }

  /* ---- Dashboard / gamification UI ---- */
  function streakRecoveryCandidate() {
    const today = todayKey();
    const studied = new Set(Core.studyDateKeys(state));
    const recovered = new Set(state.gamification.streakRecovery.recoveredDates || []);
    for (let back = 1; back <= 3; back += 1) {
      const key = Core.addDaysToDateKey(today, -back);
      if (!studied.has(key) && !recovered.has(key) && [...studied].some((k) => Core.diffDateKeys(k, key) > 0)) return key;
    }
    return null;
  }
  function renderDashboard() {
    const area = $("#home-dashboard");
    if (!area || !data.questions.length) return;
    const gamification = state.gamification;
    const rank = Core.rankForXp(gamification.xp);
    const streak = Core.computeStudyStreak(state, todayKey(), state.profile.weeklyGoalDays);
    const weekly = Core.weeklyMissions(state, todayKey());
    const badges = Core.BADGE_DEFS.filter((def) => gamification.badges[def.id]).length;
    const places = Core.evaluateMap(state, data.questions).filter((place) => place.unlocked).length;
    const recovery = streakRecoveryCandidate();
    area.innerHTML = `
      <p><strong>${escapeHtml(rank.current.label)}</strong> · ${rank.xp} XP${rank.next ? ` · ${rank.xpToNext} XP a «${escapeHtml(rank.next.label)}»` : " · grado massimo"}
      · serie ${streak.streak} giorni${streak.recoveredUsed ? ` (con ${streak.recoveredUsed} recupero)` : ""} · badge ${badges}/${Core.BADGE_DEFS.length} · luoghi mappa ${places}/${Core.MAP_PLACES.length}</p>
      <div class="xp-track" role="progressbar" aria-label="Avanzamento grado" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(rank.progress * 100)}"><div class="xp-fill" style="width:${Math.round(rank.progress * 100)}%"></div></div>
      <p class="muted">Missioni settimanali: ${weekly.map((m) => `${escapeHtml(m.label)} ${m.progress}/${m.target}${m.claimed ? " ✓" : m.complete ? " (da riscuotere)" : ""}`).join(" · ")}</p>
      ${recovery ? `<p>Hai saltato il ${fmtDateKey(recovery)}: puoi proteggere la serie con il recupero settimanale (il giorno resta segnato come recupero, non come studio).
        <button class="button" type="button" id="streak-recovery">Usa recupero serie</button></p>` : ""}`;
    const recoveryButton = $("#streak-recovery", area);
    if (recoveryButton) recoveryButton.addEventListener("click", () => {
      const result = Core.useStreakRecovery(state, recovery);
      if (!result.applied) { showToast(result.reason); return; }
      state = result.state;
      const badgeResult = Core.evaluateBadges(state, { questions: data.questions, cases: data.cases });
      state = badgeResult.state;
      saveState(); renderAll(); showToast(result.reason);
    });
  }
  function renderGamification() {
    const area = $("#gamification-dashboard");
    if (!area || !data.questions.length) return;
    const gamification = state.gamification;
    const rank = Core.rankForXp(gamification.xp);
    const todayEarned = gamification.xpEvents.filter((e) => e.dateKey === todayKey() && e.type !== "migration").reduce((sum, e) => sum + (e.amount || 0), 0);
    const weekly = Core.weeklyMissions(state, todayKey());
    const badgeResult = Core.BADGE_DEFS.map((def) => ({ ...def, unlocked: Boolean(gamification.badges[def.id]), unlockedAt: gamification.badges[def.id]?.unlockedAt }));
    const places = Core.evaluateMap(state, data.questions);
    const records = { ...gamification.personalRecords, ...Core.computePersonalRecords(state) };
    const challenges = [...(gamification.challenges || []), ...(gamification.importedChallenges || [])];
    area.innerHTML = `
      <p><strong>${escapeHtml(rank.current.label)}</strong> · ${rank.xp} XP totali · oggi ${todayEarned}/${Core.XP_DAILY_CAP} XP (tetto anti-abuso)
      ${gamification.migratedXp ? `· include ${gamification.migratedXp} XP di partenza prudenti da P0/P1` : ""}</p>
      <div class="xp-track" role="progressbar" aria-label="Avanzamento grado" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(rank.progress * 100)}"><div class="xp-fill" style="width:${Math.round(rank.progress * 100)}%"></div></div>
      <p class="muted">Regole XP: niente XP per retry immediato, soluzione vista prima o ripetizione immediata; diminishing returns sulla stessa attività; tetto giornaliero ${Core.XP_DAILY_CAP}. Suoni ${state.settings.soundEnabled ? "attivi" : "disattivati"} (Impostazioni), animazioni ${state.settings.reduceMotion ? "ridotte" : "normali"}.</p>
      <h4>Missioni settimanali (${fmtDateKey(weekly[0].weekStart)}–${fmtDateKey(weekly[0].weekEnd)})</h4>
      ${weekly.map((mission) => `<div class="weekly-mission"><strong>${escapeHtml(mission.label)}</strong> · ${mission.progress}/${mission.target} · ${mission.rewardXp} XP
        <br><span class="muted">${escapeHtml(mission.detail)}</span>
        ${mission.claimed ? '<span class="pill">Riscossa ✓</span>' : mission.complete ? `<button class="button primary" type="button" data-claim-weekly="${escapeHtml(mission.id)}">Riscuoti ${mission.rewardXp} XP</button>` : ""}</div>`).join("")}
      <h4>Badge personali</h4>
      <div class="badge-grid">${badgeResult.map((badge) => `<div class="badge-card ${badge.unlocked ? "unlocked" : ""}"><strong>${badge.unlocked ? "★" : "☆"} ${escapeHtml(badge.label)}</strong><span class="muted">${escapeHtml(badge.detail)}${badge.unlockedAt ? ` · ${escapeHtml(new Date(badge.unlockedAt).toLocaleDateString("it-IT"))}` : ""}</span></div>`).join("")}</div>
      <h4>Mappa stilizzata di Cagliari</h4>
      <p class="muted">Luoghi simbolici sbloccabili con la padronanza dei moduli: i contenuti restano sempre accessibili, la mappa non blocca lo studio.</p>
      <div class="map-wrap" role="img" aria-label="Mappa stilizzata di Cagliari con ${places.filter((p) => p.unlocked).length} luoghi sbloccati su ${places.length}">
        <svg viewBox="0 0 100 92" aria-hidden="true">
          <path d="M4 84 C18 70 26 62 38 58 C52 53 66 56 96 48 L96 92 L4 92 Z" fill="#bfe0f2"/>
          <path d="M8 78 C20 58 30 44 46 34 C60 25 78 24 94 30 L96 48 C66 56 52 53 38 58 C26 62 18 70 4 84 Z" fill="#f7ead0" stroke="#d9c28f"/>
          <text x="70" y="88" font-size="5" fill="#33617f">Golfo degli Angeli</text>
          <text x="10" y="14" font-size="6" font-weight="700" fill="#123c5a">Cagliari</text>
          ${places.map((place) => `<g><circle cx="${place.x}" cy="${place.y}" r="3.4" fill="${place.unlocked ? "#f4c95d" : "#c9d5de"}" stroke="#123c5a" stroke-width="0.7"/><text x="${place.x}" y="${place.y + 1.4}" font-size="3.4" text-anchor="middle" fill="#123c5a">${place.unlocked ? "★" : "·"}</text></g>`).join("")}
        </svg>
      </div>
      <div class="map-place-list">${places.map((place) => `<div class="map-place ${place.unlocked ? "" : "locked"}">
        <span><strong>${place.unlocked ? "★" : "☆"} ${escapeHtml(place.label)}</strong><br><span class="muted">${escapeHtml(place.module)} · ${escapeHtml(place.detail)} · sblocco al ${Math.round(place.unlockMastery * 100)}%</span></span>
        ${place.subject !== "operativo" ? `<button class="button" type="button" data-map-study="${place.subject}">Studia</button>` : '<button class="button" type="button" data-go="oral">Orale</button>'}
      </div>`).join("")}</div>
      <h4>Record personali</h4>
      <div class="stat-grid">
        <div class="stat"><strong>${records.bestSimulationPercent || 0}%</strong><span>migliore simulazione (del massimo)</span></div>
        <div class="stat"><strong>${records.bestOralPercent || 0}%</strong><span>migliore orale</span></div>
        <div class="stat"><strong>${records.bestBranchingPercent || 0}%</strong><span>migliore caso a bivi</span></div>
        <div class="stat"><strong>${records.studyDays || 0}</strong><span>giorni di studio reali</span></div>
      </div>
      <h4>Sfide personali asincrone (solo codice locale, nessun backend)</h4>
      <form id="challenge-form" class="form-grid">
        <label>Titolo sfida <input id="challenge-title" type="text" maxlength="90" value="Sfida della settimana"></label>
        <label>Tipo
          <select id="challenge-type">
            <option value="simulation">Punteggio simulazione</option>
            <option value="quiz">Risposte corrette</option>
            <option value="oral">Attività orali</option>
            <option value="branching">Caso a bivi (%)</option>
          </select>
        </label>
        <label>Obiettivo <input id="challenge-target" type="number" min="1" step="1" value="21"></label>
        <label>Materia (solo quiz, facoltativa)
          <select id="challenge-subject"><option value="">Tutte</option>${Core.SUBJECTS.map((subject) => `<option value="${subject}">${escapeHtml(SUBJECT_LABELS[subject])}</option>`).join("")}</select>
        </label>
        <button class="button primary" type="submit">Crea codice sfida</button>
      </form>
      <div id="challenge-output"></div>
      <label>Codice sfida ricevuto
        <textarea id="challenge-import-code" rows="3" placeholder="Incolla qui un codice GPG2.…"></textarea>
      </label>
      <div class="action-row"><button class="button" type="button" id="challenge-import">Importa sfida</button></div>
      <div id="challenge-list">
        ${challenges.length ? challenges.map((challenge) => {
          const evaluation = Core.evaluateChallenge(state, challenge, data.questions);
          return `<div class="history-item"><strong>${escapeHtml(challenge.title)}</strong> · ${escapeHtml(challenge.type)} · obiettivo ${challenge.target}
            <br><span class="muted">${escapeHtml(evaluation.detail)} · ${evaluation.complete ? "completata ✓" : "in corso"}${evaluation.expired ? " · scaduta" : ""}${challenge.creator ? ` · da ${escapeHtml(challenge.creator)}` : ""}</span></div>`;
        }).join("") : '<p class="muted">Nessuna sfida creata o importata.</p>'}
      </div>
      <h4>Ultimi XP</h4>
      ${gamification.xpEvents.length ? [...gamification.xpEvents].slice(-8).reverse().map((event) => `<div class="history-item">+${event.amount} XP · ${escapeHtml(event.type)} · ${escapeHtml(event.reason || "")} <span class="muted">${escapeHtml(new Date(event.at).toLocaleString("it-IT"))}</span></div>`).join("") : '<p class="muted">Nessun XP ancora: completa una missione o una domanda.</p>'}`;
    $$("[data-claim-weekly]", area).forEach((button) => button.addEventListener("click", () => {
      const result = Core.claimWeeklyMission(state, button.dataset.claimWeekly);
      state = result.state;
      const badgeResult2 = Core.evaluateBadges(state, { questions: data.questions, cases: data.cases });
      state = badgeResult2.state;
      saveState(); renderAll();
      showToast(result.awarded ? `Missione settimanale riscossa: +${result.awarded} XP.` : result.reason);
    }));
    $$("[data-map-study]", area).forEach((button) => button.addEventListener("click", () => {
      showView("study");
      $("#study-mode").value = "subject";
      $("#study-subject").value = button.dataset.mapStudy;
      updateStudyAvailability();
    }));
    $$("[data-go]", area).forEach((button) => button.addEventListener("click", () => showView(button.dataset.go)));
    $("#challenge-form", area).addEventListener("submit", (event) => {
      event.preventDefault();
      const created = Core.createChallenge({
        title: $("#challenge-title", area).value,
        type: $("#challenge-type", area).value,
        target: Number($("#challenge-target", area).value),
        subject: $("#challenge-subject", area).value || null,
        creator: state.profile.displayName || ""
      });
      state.gamification.challenges.push(created.challenge);
      const badgeResult3 = Core.evaluateBadges(state, { questions: data.questions, cases: data.cases });
      state = badgeResult3.state;
      saveState();
      $("#challenge-output", area).innerHTML = `<p><strong>Codice sfida da condividere a mano</strong> (nessun invio automatico, nessun dato personale oltre al nome se impostato):</p>
        <p class="challenge-code">${escapeHtml(created.code)}</p>
        <div class="action-row"><button class="button" type="button" id="challenge-copy">Copia codice</button>
        <button class="button" type="button" id="challenge-download">Scarica JSON</button></div>`;
      $("#challenge-copy", area).addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(created.code); showToast("Codice sfida copiato."); }
        catch (_) { showToast("Copia non riuscita: seleziona il codice manualmente."); }
      });
      $("#challenge-download", area).addEventListener("click", () => downloadJson(`cagliari-gpg-sfida-${todayKey()}.json`, { code: created.code, challenge: created.challenge }));
      renderDashboard();
    });
    $("#challenge-import", area).addEventListener("click", () => {
      try {
        const result = Core.importChallenge(state, $("#challenge-import-code", area).value);
        state = result.state;
        const badgeResult4 = Core.evaluateBadges(state, { questions: data.questions, cases: data.cases });
        state = badgeResult4.state;
        saveState(); renderAll(); showToast(result.reason);
      } catch (error) { showToast(error.message); }
    });
  }

  /* ---- Urna orale UI ---- */
  function oralTimersFromForm() {
    return Core.normalizeOralTimers({
      oralPrepMinutes: Number($("#oral-prep").value),
      oralExposureMinutes: Number($("#oral-exposure").value)
    });
  }
  function persistActiveOral() {
    if (oralSimSession) {
      state.activeOralSimulation = { id: oralSimSession.id, sections: oralSimSession.sections, index: oralSimSession.index, results: oralSimSession.results, timers: oralSimSession.timers, startedAt: oralSimSession.startedAt };
      state.activeOral = null;
    } else if (oralSession) {
      state.activeOral = { prompt: oralSession.prompt, kind: oralSession.kind, timers: oralSession.timers, phase: oralSession.phase, attemptedAt: oralSession.attemptedAt, revealedAt: oralSession.revealedAt, startedAt: oralSession.startedAt };
      state.activeOralSimulation = null;
    } else {
      state.activeOral = null;
      state.activeOralSimulation = null;
    }
    saveState(false);
  }
  function startOralDraw(event) {
    event.preventDefault();
    try {
      const kind = $("#oral-kind").value;
      const subjectValue = $("#oral-subject").value;
      const prompt = Core.drawOralPrompt({ questions: data.questions, cases: data.cases, state, kind, subject: subjectValue || null });
      oralSimSession = null;
      oralSession = { prompt, kind: prompt.kind, timers: oralTimersFromForm(), phase: "prep", attemptedAt: null, revealedAt: null, startedAt: new Date().toISOString(), phaseStartedAt: Date.now(), prepUsedSeconds: null, exposureUsedSeconds: null };
      state.settings.oralPrepMinutes = oralSession.timers.prepMinutes;
      state.settings.oralExposureMinutes = oralSession.timers.exposureMinutes;
      persistActiveOral();
      renderOralPrompt();
      $("#oral-area").scrollIntoView({ behavior: state.settings.reduceMotion ? "auto" : "smooth", block: "start" });
    } catch (error) { showToast(error.message); }
  }
  function startOralSimulation() {
    try {
      const built = Core.buildOralSimulation({ questions: data.questions, cases: data.cases, state, settings: oralTimersFromForm() });
      oralSimSession = { id: `oral-sim-${Date.now()}`, sections: built.sections, index: 0, results: [], timers: built.timers, startedAt: new Date().toISOString() };
      oralSession = null;
      nextOralSimulationSection();
    } catch (error) { showToast(error.message); }
  }
  function nextOralSimulationSection() {
    if (!oralSimSession) return;
    if (oralSimSession.index >= oralSimSession.sections.length) { finishOralSimulation(); return; }
    const section = oralSimSession.sections[oralSimSession.index];
    oralSession = { prompt: section.prompt, kind: section.sectionId, sectionId: section.sectionId, sectionLabel: section.label, timers: oralSimSession.timers, phase: "prep", attemptedAt: null, revealedAt: null, startedAt: new Date().toISOString(), phaseStartedAt: Date.now(), prepUsedSeconds: null, exposureUsedSeconds: null };
    persistActiveOral();
    renderOralPrompt();
    $("#oral-area").scrollIntoView({ behavior: state.settings.reduceMotion ? "auto" : "smooth", block: "start" });
  }
  function oralPhaseSeconds() {
    if (!oralSession) return 0;
    const minutes = oralSession.phase === "prep" ? oralSession.timers.prepMinutes : oralSession.timers.exposureMinutes;
    return Math.max(0, Math.ceil(minutes * 60 - (Date.now() - oralSession.phaseStartedAt) / 1000));
  }
  function renderOralPrompt() {
    const area = $("#oral-area");
    clearInterval(oralTimer);
    if (!oralSession) { area.innerHTML = ""; return; }
    const prompt = oralSession.prompt;
    const inSimulation = Boolean(oralSimSession);
    const phaseLabel = oralSession.phase === "prep" ? "Preparazione" : oralSession.phase === "exposure" ? "Esposizione" : "Autovalutazione";
    area.innerHTML = `<section class="card" aria-labelledby="oral-prompt-title">
      <div class="meta-row">
        <span class="pill">${inSimulation ? `Orale completa ${oralSimSession.index + 1}/${oralSimSession.sections.length} · ${escapeHtml(oralSession.sectionLabel || "")}` : "Urna orale"}</span>
        <span class="pill">${escapeHtml(SUBJECT_LABELS[prompt.subject] || prompt.subject || "Operativo")}</span>
        <span class="pill">${escapeHtml(prompt.kind)}</span>
      </div>
      <h3 id="oral-prompt-title" tabindex="-1">${escapeHtml(prompt.title)}</h3>
      <p class="question-text">${escapeHtml(prompt.prompt)}</p>
      <p class="oral-phase">${phaseLabel}</p>
      <p class="oral-timer" id="oral-timer" aria-label="Tempo rimanente fase">${formatTime(oralPhaseSeconds() * 1000)}</p>
      <p class="muted">Preparazione ${oralSession.timers.prepMinutes} min · esposizione ${oralSession.timers.exposureMinutes} min. Scaletta e modello restano nascosti finché non dichiari di aver provato a rispondere.</p>
      <div class="action-row">
        ${oralSession.phase === "prep" ? '<button class="button primary" type="button" id="oral-start-exposure">Inizia esposizione</button>' : ""}
        ${oralSession.phase !== "done" ? `<button class="button ${oralSession.phase === "exposure" ? "primary" : ""}" type="button" id="oral-attempted">Ho provato a rispondere</button>` : ""}
        <button class="button" type="button" id="oral-reveal" ${oralSession.attemptedAt ? "" : "disabled"}>Mostra scaletta e modello</button>
        <button class="button" type="button" id="oral-abandon">Abbandona estrazione</button>
      </div>
      <div id="oral-audio"></div>
      <div id="oral-revealed">${oralSession.revealedAt ? oralRevealHtml(prompt) : ""}</div>
      <div id="oral-rubric">${oralSession.attemptedAt ? oralRubricHtml(prompt, inSimulation) : '<p class="muted">Dopo il tentativo comparirà la griglia di autovalutazione.</p>'}</div>
    </section>`;
    renderOralAudio();
    if (oralSession.phase !== "done") {
      oralTimer = setInterval(() => {
        const timer = $("#oral-timer");
        if (!timer || !oralSession) { clearInterval(oralTimer); return; }
        const seconds = oralPhaseSeconds();
        timer.textContent = formatTime(seconds * 1000);
        if (seconds <= 0) {
          clearInterval(oralTimer);
          if (oralSession.phase === "prep") startOralExposure();
          else if (oralSession.phase === "exposure") markOralAttempted(true);
        }
      }, 500);
    }
    const startExposure = $("#oral-start-exposure");
    if (startExposure) startExposure.addEventListener("click", startOralExposure);
    const attempted = $("#oral-attempted");
    if (attempted) attempted.addEventListener("click", () => markOralAttempted(false));
    $("#oral-reveal").addEventListener("click", () => {
      if (!oralSession.attemptedAt) { showToast("Prima prova a rispondere: scaletta e modello dopo il tentativo."); return; }
      oralSession.revealedAt = new Date().toISOString();
      persistActiveOral();
      renderOralPrompt();
    });
    $("#oral-abandon").addEventListener("click", () => {
      if (!confirm("Abbandonare questa estrazione orale? Non verrà registrata nello storico.")) return;
      stopAudioRecording(true);
      clearInterval(oralTimer);
      oralSession = null; oralSimSession = null;
      persistActiveOral();
      renderOralPrompt(); renderOralHome();
    });
    bindOralRubric(prompt, inSimulation);
  }
  function startOralExposure() {
    if (!oralSession) return;
    oralSession.prepUsedSeconds = Math.round((Date.now() - oralSession.phaseStartedAt) / 1000);
    oralSession.phase = "exposure";
    oralSession.phaseStartedAt = Date.now();
    persistActiveOral();
    renderOralPrompt();
    showToast("Esposizione: rispondi a voce come davanti alla commissione.");
  }
  function markOralAttempted(auto) {
    if (!oralSession) return;
    if (oralSession.phase === "prep") oralSession.prepUsedSeconds = Math.round((Date.now() - oralSession.phaseStartedAt) / 1000);
    if (oralSession.phase === "exposure") oralSession.exposureUsedSeconds = Math.round((Date.now() - oralSession.phaseStartedAt) / 1000);
    oralSession.phase = "done";
    oralSession.attemptedAt = new Date().toISOString();
    clearInterval(oralTimer);
    persistActiveOral();
    renderOralPrompt();
    showToast(auto ? "Tempo di esposizione finito: ora autovalutati e confronta il modello." : "Tentativo registrato: ora puoi vedere scaletta e modello.");
  }
  function oralRevealHtml(prompt) {
    return `<div class="feedback success"><h3>Scaletta consigliata</h3>
      <ol>${(prompt.outline || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>
      <h3>Modello / soluzione ragionata</h3><p>${escapeHtml(prompt.modelAnswer || "")}</p>
      ${prompt.keyPoints && prompt.keyPoints.length ? `<div class="key-points"><strong>Punti indispensabili</strong><ul>${prompt.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
      ${sourceList(prompt)}</div>`;
  }
  function oralRubricHtml(prompt, inSimulation) {
    return `<form id="oral-rubric-form">
      <h3>Griglia di autovalutazione (0–5)</h3>
      <div class="rubric-grid">
        ${Core.ORAL_RUBRIC.map((criterion) => `<label class="rubric-row"><span>${escapeHtml(criterion.label)}</span>
          <select name="rubric-${criterion.id}" required>
            <option value="">—</option>${[0, 1, 2, 3, 4, 5].map((value) => `<option value="${value}">${value}</option>`).join("")}
          </select></label>`).join("")}
      </div>
      ${prompt.criticalErrors && prompt.criticalErrors.length ? `<fieldset class="confidence"><legend>Errori critici commessi (spunta solo se veri)</legend>
        ${prompt.criticalErrors.map((error, index) => `<label class="check-line"><input type="checkbox" name="oral-critical" value="${index}"><span>${escapeHtml(error)}</span></label>`).join("")}
      </fieldset>` : ""}
      <label>Note personali <textarea id="oral-notes" rows="3" maxlength="1000" placeholder="Che cosa hai dimenticato? Che cosa ripassare?"></textarea></label>
      <div class="action-row"><button class="button primary" type="submit">${inSimulation ? "Salva sezione e continua" : "Salva autovalutazione"}</button></div>
    </form>`;
  }
  function bindOralRubric(prompt, inSimulation) {
    const form = $("#oral-rubric-form");
    if (!form) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const rubric = {};
      let missing = false;
      Core.ORAL_RUBRIC.forEach((criterion) => {
        const value = form.querySelector(`[name="rubric-${criterion.id}"]`).value;
        if (value === "") missing = true;
        rubric[criterion.id] = Number(value);
      });
      if (missing) { showToast("Completa tutti i criteri della griglia (0–5)."); return; }
      const checkedIndexes = new Set($$('input[name="oral-critical"]:checked', form).map((input) => Number(input.value)));
      const criticalErrorsChecked = (prompt.criticalErrors || []).map((_, index) => checkedIndexes.has(index));
      const sessionInput = {
        kind: oralSession.kind, prompt, rubric, criticalErrorsChecked,
        prepMinutes: oralSession.timers.prepMinutes, exposureMinutes: oralSession.timers.exposureMinutes,
        prepUsedSeconds: oralSession.prepUsedSeconds, exposureUsedSeconds: oralSession.exposureUsedSeconds,
        attemptedAt: oralSession.attemptedAt, revealedAt: oralSession.revealedAt,
        selfNotes: $("#oral-notes", form).value,
        audio: audioState.url ? { recorded: true, durationSeconds: audioState.durationSeconds } : null,
        startedAt: oralSession.startedAt
      };
      stopAudioRecording(true);
      if (inSimulation) {
        oralSimSession.results.push({ sectionId: oralSession.sectionId, label: oralSession.sectionLabel, rubric, criticalErrorsChecked, sessionInput });
        oralSimSession.index += 1;
        oralSession = null;
        nextOralSimulationSection();
        return;
      }
      const applied = Core.applyOralSession(state, sessionInput);
      state = applied.state;
      const xp = awardAndCelebrate({ type: "oral", sourceKey: prompt.promptId, scorePercent: applied.session.result.percent, reason: `Urna orale: ${prompt.title}` });
      oralSession = null;
      persistActiveOral();
      $("#oral-area").innerHTML = `<section class="card"><p class="eyebrow">Urna orale completata</p>
        <h3>${Math.round(applied.session.result.percent * 100)}% · ${escapeHtml(applied.session.result.level)}</h3>
        <p>Media griglia ${applied.session.result.average}/5 · errori critici ${applied.session.result.criticalCount} · +${xp.awarded} XP${xp.awarded ? "" : ` (${escapeHtml(xp.reason)})`}</p>
        <p><strong>Prossimo ripasso programmato:</strong> ${fmtDateKey(applied.session.nextReviewDate)}${applied.session.result.weak ? " (debole: riprogrammato a breve)" : ""}.</p>
        <div class="action-row"><button class="button primary" type="button" id="oral-again">Nuova estrazione</button></div></section>`;
      $("#oral-again").addEventListener("click", () => $("#oral-form").requestSubmit());
      renderOralHome(); renderDashboard(); renderGamification(); renderHome(); renderProgress();
    });
  }
  function finishOralSimulation() {
    const sim = oralSimSession;
    const result = Core.scoreOralSimulation(sim.results);
    // Ogni sezione alimenta storico orale e riprogrammazione deboli.
    sim.results.forEach((section) => {
      const applied = Core.applyOralSession(state, { ...section.sessionInput, kind: `orale-completa:${section.sectionId}` });
      state = applied.state;
    });
    const record = {
      id: sim.id, startedAt: sim.startedAt, completedAt: new Date().toISOString(), timers: sim.timers,
      sections: sim.results.map((section) => ({ sectionId: section.sectionId, label: section.label, promptId: section.sessionInput.prompt.promptId, rubric: section.rubric, criticalErrorsChecked: section.criticalErrorsChecked })),
      result
    };
    state.oralSimulations.push(record);
    oralSimSession = null; oralSession = null;
    persistActiveOral();
    const xp = awardAndCelebrate({ type: "oral-simulation", sourceKey: record.id, scorePercent: result.percent, reason: "Simulazione orale completa" });
    $("#oral-area").innerHTML = `<section class="card"><p class="eyebrow">Simulazione orale completa · report prudente</p>
      <h3>Materie+caso: ${result.mainReferenceScore30}/30 di riferimento</h3>
      <p>Incrementi separati: inglese <strong>+${result.increments.inglese}</strong>/1,5 · informatica <strong>+${result.increments.informatica}</strong>/1,5 · errori critici ${result.criticalCount} · +${xp.awarded} XP</p>
      <div class="table-wrap"><table><thead><tr><th>Sezione</th><th>Media</th><th>%</th><th>Livello</th><th>Critici</th></tr></thead>
      <tbody>${result.rows.map((row) => `<tr><td>${escapeHtml(row.label)}</td><td>${row.average}/5</td><td>${Math.round(row.percent * 100)}%</td><td>${escapeHtml(row.level)}</td><td>${row.criticalCount}</td></tr>`).join("")}</tbody></table></div>
      ${result.weakSections.length ? `<p><strong>Sezioni deboli riprogrammate:</strong> ${result.weakSections.map(escapeHtml).join(", ")}.</p>` : "<p>Nessuna sezione debole rilevata in questa simulazione.</p>"}
      <p class="muted">${escapeHtml(result.note)}</p>
      <div class="action-row"><button class="button primary" type="button" id="oral-sim-again">Nuova simulazione orale</button></div></section>`;
    $("#oral-sim-again").addEventListener("click", startOralSimulation);
    renderOralHome(); renderDashboard(); renderGamification(); renderHome(); renderProgress();
  }
  function renderOralAudio() {
    const area = $("#oral-audio");
    if (!area) return;
    const supported = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    area.innerHTML = `<div class="preview-box">
      <strong>Registrazione audio facoltativa (solo locale, mai upload)</strong>
      ${supported ? `<p class="muted">Il browser chiederà il permesso microfono. L'audio resta in questa sessione, non entra nel backup e sparisce chiudendo/ricaricando la pagina.</p>
      <div class="action-row">
        <button class="button" type="button" id="audio-record" ${audioState.recorder ? "disabled" : ""}>● Registra esposizione</button>
        <button class="button" type="button" id="audio-stop" ${audioState.recorder ? "" : "disabled"}>■ Ferma</button>
        ${audioState.url ? '<button class="button danger" type="button" id="audio-delete">Cancella registrazione</button>' : ""}
      </div>
      ${audioState.url ? `<audio controls src="${audioState.url}"></audio><p class="muted">Durata circa ${audioState.durationSeconds || "?"} secondi. Riascoltati prima dell'autovalutazione.</p>` : ""}
      <p class="muted" id="audio-message" aria-live="polite"></p>`
      : '<p class="muted">Registrazione non supportata da questo browser: esponi a voce senza audio, il resto dell’urna funziona normalmente.</p>'}
    </div>`;
    const record = $("#audio-record", area);
    if (record) record.addEventListener("click", startAudioRecording);
    const stop = $("#audio-stop", area);
    if (stop) stop.addEventListener("click", () => stopAudioRecording(false));
    const del = $("#audio-delete", area);
    if (del) del.addEventListener("click", () => { clearAudioRecording(); renderOralAudio(); showToast("Registrazione cancellata dal dispositivo."); });
  }
  async function startAudioRecording() {
    const message = $("#audio-message");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioState.stream = stream;
      audioState.chunks = [];
      audioState.startedAt = Date.now();
      const recorder = new MediaRecorder(stream);
      audioState.recorder = recorder;
      recorder.addEventListener("dataavailable", (event) => { if (event.data.size) audioState.chunks.push(event.data); });
      recorder.addEventListener("stop", () => {
        const blob = new Blob(audioState.chunks, { type: recorder.mimeType || "audio/webm" });
        clearAudioUrlOnly();
        audioState.url = URL.createObjectURL(blob);
        audioState.durationSeconds = Math.max(1, Math.round((Date.now() - audioState.startedAt) / 1000));
        audioState.recorder = null;
        if (audioState.stream) audioState.stream.getTracks().forEach((track) => track.stop());
        audioState.stream = null;
        renderOralAudio();
      });
      recorder.start();
      renderOralAudio();
      const liveMessage = $("#audio-message");
      if (liveMessage) liveMessage.textContent = "Registrazione in corso…";
    } catch (error) {
      if (message) message.textContent = error && error.name === "NotAllowedError"
        ? "Permesso microfono negato: puoi continuare senza audio o abilitarlo nelle impostazioni del browser."
        : `Registrazione non avviata: ${error.message}. Continua senza audio.`;
      audioState.recorder = null;
      if (audioState.stream) audioState.stream.getTracks().forEach((track) => track.stop());
      audioState.stream = null;
    }
  }
  function stopAudioRecording(discard) {
    if (audioState.recorder && audioState.recorder.state !== "inactive") {
      if (discard) audioState.chunks = [];
      try { audioState.recorder.stop(); } catch (_) { /* già fermo */ }
    } else if (audioState.stream) {
      audioState.stream.getTracks().forEach((track) => track.stop());
      audioState.stream = null;
    }
    if (discard) clearAudioRecording();
  }
  function clearAudioUrlOnly() {
    if (audioState.url) URL.revokeObjectURL(audioState.url);
    audioState.url = null;
  }
  function clearAudioRecording() {
    clearAudioUrlOnly();
    audioState.chunks = [];
    audioState.durationSeconds = null;
  }
  function renderOralHome() {
    const history = $("#oral-history");
    const weak = $("#oral-weak");
    if (!history || !data.questions.length) return;
    const weakConcepts = Object.values(state.concepts || {}).filter((c) => c && (c.oralWeak || (c.oralDueDate && Core.diffDateKeys(c.oralDueDate, todayKey()) >= 0)));
    weak.innerHTML = weakConcepts.length
      ? `<p><strong>Da riprogrammare dall’orale:</strong> ${weakConcepts.length} concetti deboli o in scadenza orale. L’urna li favorisce nelle estrazioni.</p>`
      : '<p class="muted">Nessun concetto debole segnalato dall’orale.</p>';
    if ((state.activeOral || state.activeOralSimulation) && !oralSession) {
      weak.innerHTML += '<p><strong>Attività orale interrotta salvata.</strong> <button class="button" type="button" id="oral-resume">Riprendi</button></p>';
      const resume = $("#oral-resume", weak);
      if (resume) resume.addEventListener("click", resumeOral);
    }
    const sessions = [...(state.oralSessions || [])].slice(-8).reverse();
    const simulations = [...(state.oralSimulations || [])].slice(-4).reverse();
    history.innerHTML = `
      ${simulations.length ? `<h4>Simulazioni orali complete</h4>${simulations.map((sim) => `<div class="history-item"><strong>${sim.result.mainReferenceScore30}/30</strong> materie+caso · inglese +${sim.result.increments.inglese}/1,5 · informatica +${sim.result.increments.informatica}/1,5 · ${escapeHtml(new Date(sim.completedAt).toLocaleString("it-IT"))}<br><span class="muted">${escapeHtml(sim.result.note)}</span></div>`).join("")}` : ""}
      ${sessions.length ? `<h4>Estrazioni</h4>${sessions.map((session) => `<div class="history-item"><strong>${Math.round(session.result.percent * 100)}%</strong> · ${escapeHtml(session.prompt.title || session.kind)} · ${escapeHtml(session.result.level)} · ripasso ${fmtDateKey(session.nextReviewDate)}<br><span class="muted">${escapeHtml(new Date(session.completedAt).toLocaleString("it-IT"))} · critici ${session.result.criticalCount}${session.selfNotes ? ` · nota: ${escapeHtml(session.selfNotes)}` : ""}</span></div>`).join("")}` : '<p class="muted">Nessuna estrazione orale registrata.</p>'}`;
  }
  function resumeOral() {
    if (state.activeOralSimulation) {
      const saved = state.activeOralSimulation;
      oralSimSession = { id: saved.id, sections: saved.sections, index: saved.index, results: saved.results || [], timers: saved.timers, startedAt: saved.startedAt };
      nextOralSimulationSection();
      return;
    }
    if (state.activeOral) {
      const saved = state.activeOral;
      oralSession = { prompt: saved.prompt, kind: saved.kind, timers: saved.timers, phase: saved.attemptedAt ? "done" : "prep", attemptedAt: saved.attemptedAt, revealedAt: saved.revealedAt, startedAt: saved.startedAt, phaseStartedAt: Date.now(), prepUsedSeconds: null, exposureUsedSeconds: null };
      renderOralPrompt();
    }
  }

  /* ---- Casi a bivi UI ---- */
  function startBranching(caseId) {
    const caseItem = data.cases.find((item) => item.id === caseId);
    if (!caseItem) return;
    try {
      if (state.activeBranchingCase && state.activeBranchingCase.caseId !== caseId
          && !confirm("C'è un altro caso a bivi in corso: sostituirlo? Le scelte già fatte non saranno registrate.")) return;
      state.activeBranchingCase = Core.startBranchingRun(caseItem);
      branchingFeedback = null;
      saveState();
      renderBranching();
      $("#branching-area").scrollIntoView({ behavior: state.settings.reduceMotion ? "auto" : "smooth", block: "start" });
    } catch (error) { showToast(error.message); }
  }
  function renderBranching() {
    const area = $("#branching-area");
    if (!area || !data.cases.length) return;
    const run = state.activeBranchingCase;
    if (!run) { if (!branchingFeedback || !branchingFeedback.completedHtml) area.innerHTML = ""; return; }
    const caseItem = data.cases.find((item) => item.id === run.caseId);
    if (!caseItem) { area.innerHTML = '<div class="card">Caso a bivi salvato non più presente nella banca dati.</div>'; return; }
    const normalized = Core.normalizeBranchingCase(caseItem);
    const node = normalized.nodes.find((item) => item.id === run.currentNodeId);
    if (!node) return;
    area.innerHTML = `<section class="card" aria-labelledby="branching-title">
      <div class="meta-row"><span class="pill">Caso a bivi${run.synthesized ? " · dalla rubrica del caso" : ""}</span><span class="pill">${escapeHtml(SUBJECT_LABELS[caseItem.subject] || caseItem.subject || "Operativo")}</span><span>Scelte fatte: ${run.steps.length}</span></div>
      <h3 id="branching-title" tabindex="-1">${escapeHtml(caseItem.title)}</h3>
      ${branchingFeedback && branchingFeedback.step ? `<div class="feedback ${branchingFeedback.step.criticalError ? "error" : "success"}" role="status"><strong>${branchingFeedback.step.criticalError ? "Errore critico" : "Scelta registrata"}:</strong> ${escapeHtml(branchingFeedback.step.feedback)}</div>` : ""}
      <h4>${escapeHtml(node.title)}</h4>
      <p class="question-text">${escapeHtml(node.prompt)}</p>
      <div>${node.choices.map((choice) => `<button class="button branch-choice" type="button" data-branch-choice="${escapeHtml(choice.id)}">${escapeHtml(choice.label)}</button>`).join("")}</div>
      <p class="muted">Punteggio finale per sicurezza, legalità, comunicazione e documentazione. La soluzione completa compare nel debrief.</p>
      <div class="action-row"><button class="button" type="button" id="branching-abandon">Abbandona caso a bivi</button></div>
    </section>`;
    $$("[data-branch-choice]", area).forEach((button) => button.addEventListener("click", () => chooseBranching(button.dataset.branchChoice)));
    $("#branching-abandon").addEventListener("click", () => {
      if (!confirm("Abbandonare il caso a bivi in corso?")) return;
      state.activeBranchingCase = null;
      branchingFeedback = null;
      saveState(); renderBranching();
    });
  }
  function chooseBranching(choiceId) {
    const run = state.activeBranchingCase;
    if (!run) return;
    const caseItem = data.cases.find((item) => item.id === run.caseId);
    try {
      const outcome = Core.chooseBranch(run, caseItem, choiceId);
      branchingFeedback = { step: outcome.step };
      if (outcome.run.status === "completed") {
        state.branchingCaseRuns.push(outcome.run);
        state.activeBranchingCase = null;
        saveState();
        const xp = awardAndCelebrate({ type: "branching", sourceKey: caseItem.id, scorePercent: outcome.run.result.percent, reason: `Caso a bivi: ${caseItem.title}` });
        const result = outcome.run.result;
        $("#branching-area").innerHTML = `<section class="card" aria-labelledby="branching-debrief-title">
          <p class="eyebrow">Debrief caso a bivi</p>
          <h3 id="branching-debrief-title" tabindex="-1">${Math.round(result.percent * 100)}% · ${escapeHtml(result.level)}</h3>
          <p>+${xp.awarded} XP${xp.awarded ? "" : ` (${escapeHtml(xp.reason)})`} · errori critici: ${result.criticalCount}</p>
          <div class="dimension-grid">${result.dimensions.map((dim) => `<div class="stat"><strong>${Math.round(dim.percent * 100)}%</strong><span>${escapeHtml(dim.label)} (${dim.score}/${dim.max})</span></div>`).join("")}</div>
          ${outcome.run.criticalErrors.length ? `<div class="feedback error"><strong>Errori critici commessi:</strong><ul>${outcome.run.criticalErrors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul></div>` : ""}
          <h4>Le tue scelte</h4>
          ${outcome.run.steps.map((step) => `<div class="history-item"><strong>${escapeHtml(step.nodeTitle)}:</strong> ${escapeHtml(step.label)}<br><span class="muted">${escapeHtml(step.feedback)}</span></div>`).join("")}
          <div class="feedback success"><h3>Soluzione ragionata</h3><p>${escapeHtml(outcome.run.debrief.solution)}</p></div>
          ${outcome.run.debrief.keyPoints.length ? `<div class="key-points"><strong>Punti indispensabili</strong><ul>${outcome.run.debrief.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${outcome.run.debrief.criticalErrors.length ? `<div class="key-points"><strong>Errori da evitare</strong><ul>${outcome.run.debrief.criticalErrors.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${sourceList(caseItem)}
          <p class="muted">${escapeHtml(outcome.run.debrief.note)}</p>
          <div class="action-row"><button class="button primary" type="button" id="branching-again">Ripeti caso a bivi</button></div>
        </section>`;
        branchingFeedback = { completedHtml: true };
        $("#branching-again").addEventListener("click", () => startBranching(caseItem.id));
        renderDashboard(); renderGamification(); renderProgress();
        return;
      }
      state.activeBranchingCase = outcome.run;
      saveState();
      renderBranching();
    } catch (error) { showToast(error.message); }
  }

  /* ---- PWA UI ---- */
  function renderPwaStatus() {
    const area = $("#pwa-status");
    if (!area) return;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
    const online = navigator.onLine;
    const swSupported = "serviceWorker" in navigator;
    area.innerHTML = `<p>
      <span class="pill">${online ? "Online" : "Offline: uso la cache locale"}</span>
      <span class="pill">${standalone ? "App installata (standalone)" : "Nel browser"}</span>
      <span class="pill">${swSupported ? "Offline PWA supportata" : "Service worker non supportato"}</span>
      ${waitingServiceWorker ? '<span class="pill warning">Nuova versione pronta</span>' : ""}
    </p>`;
    const installButton = $("#pwa-install");
    if (installButton) installButton.hidden = !deferredInstallPrompt || standalone;
    const updateButton = $("#pwa-update");
    if (updateButton) updateButton.hidden = !waitingServiceWorker;
  }
  function showUpdateBanner() {
    const banner = $("#update-banner");
    if (!banner) return;
    banner.innerHTML = `Nuova versione di CagliariGPG pronta. I progressi locali restano salvati.
      <button class="button primary" type="button" id="update-now">Aggiorna ora</button>
      <button class="button" type="button" id="update-later">Più tardi</button>`;
    banner.hidden = false;
    $("#update-now").addEventListener("click", applyPwaUpdate);
    $("#update-later").addEventListener("click", () => { banner.hidden = true; });
    renderPwaStatus();
  }
  function applyPwaUpdate() {
    if (!waitingServiceWorker) return;
    const busy = (state.activeSimulation && state.activeSimulation.status === "in-progress") || oralSession || state.activeBranchingCase;
    if (busy && !confirm("Hai un'attività in corso: è salvata sul dispositivo, ma la pagina si ricaricherà. Aggiornare ora?")) return;
    saveState(false);
    updateReloadArmed = true;
    waitingServiceWorker.postMessage({ type: "SKIP_WAITING" });
    showToast("Aggiornamento in corso…");
  }
  function registerPwa() {
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      renderPwaStatus();
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      state.pwa.installedAt = new Date().toISOString();
      saveState(false);
      renderPwaStatus();
      showToast("CagliariGPG installata: la trovi nella schermata Home.");
    });
    window.addEventListener("online", renderPwaStatus);
    window.addEventListener("offline", renderPwaStatus);
    const installButton = $("#pwa-install");
    if (installButton) installButton.addEventListener("click", async () => {
      if (!deferredInstallPrompt) {
        showToast("Su Android: menu Chrome ⋮ → Installa app / Aggiungi a schermata Home.");
        return;
      }
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome !== "accepted") {
        state.pwa.installDismissedAt = new Date().toISOString();
        saveState(false);
      }
      deferredInstallPrompt = null;
      renderPwaStatus();
    });
    const updateButton = $("#pwa-update");
    if (updateButton) updateButton.addEventListener("click", applyPwaUpdate);
    if (!("serviceWorker" in navigator)) { renderPwaStatus(); return; }
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (updateReloadArmed) window.location.reload();
    });
    navigator.serviceWorker.register("service-worker.js", { scope: "./" }).then((registration) => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        waitingServiceWorker = registration.waiting;
        showUpdateBanner();
      }
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            waitingServiceWorker = registration.waiting || installing;
            showUpdateBanner();
          }
        });
      });
      renderPwaStatus();
    }).catch((error) => {
      console.warn("Service worker non registrato (offline non attivo):", error);
      renderPwaStatus();
    });
  }


  document.addEventListener("DOMContentLoaded", init);
}
