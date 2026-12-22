"use strict";

/* CagliariGPG P2.3.1 “Semplice” — logica + interfaccia. Nessuna dipendenza esterna,
   nessun tracciamento, nessuna notifica, nessun account.
   Dati: archivio locale stabile (chiave senza numero di versione). La partenza
   pulita avviene una sola volta ignorando i vecchi dati; da lì in poi ogni
   aggiornamento conserva i progressi con migrazioni automatiche non distruttive.
   Fase 1+Fase 2 audit P2.3; Fase 3 (validità prove) non inclusa. */
const CagliariGPGCore = (() => {
  const APP_VERSION = "0.5.1-p2.3.1";
  const SCHEMA_VERSION = 6;
  /* Primo schema dei nuovi progressi (P2.3/P2.3.1). Gli schemi precedenti (<=5) sono
     vecchi dati da ignorare alla partenza pulita, mai da migrare. Le versioni
     future aggiungono un passo in SCHEMA_MIGRATIONS e alzano SCHEMA_VERSION,
     senza cambiare chiave di archivio e senza azzerare nulla. */
  const MIN_SUPPORTED_SCHEMA_VERSION = 6;
  const SUPPORTED_SCHEMA_VERSIONS = [6];
  const CLEAN_START_VERSION = "p2.3.1";
  /* Chiavi stabili: NON rinominarle nelle versioni future. */
  const STORAGE_KEYS = {
    main: "cagliari_gpg_state",
    snapshots: ["cagliari_gpg_state_copia_a", "cagliari_gpg_state_copia_b"],
    snapshotMeta: "cagliari_gpg_state_copie_meta",
    undo: "cagliari_gpg_state_annulla_import",
    beforeMigration: "cagliari_gpg_state_prima_aggiornamento"
  };
  /* Chiavi note delle versioni precedenti (fino a P2.2.1): alla partenza pulita
     vengono rimosse automaticamente, senza chiedere nulla. Solo queste chiavi:
     Dati di altri siti/app non CagliariGPG non vengono toccati; i vecchi
     dati CagliariGPG sullo stesso indirizzo (inclusa la vecchia app
     concorso nello stesso browser) vengono rimossi: nessun ritorno con
     progressi alla vecchia app dopo la prima apertura riuscita P2.3.1. */
  const OLD_STORAGE_KEYS = [
    "cagliari_gpg_p221_state_v5", "cagliari_gpg_p221_snapshot_a", "cagliari_gpg_p221_snapshot_b",
    "cagliari_gpg_p221_snapshot_meta", "cagliari_gpg_p221_import_undo_v5",
    "cagliari_gpg_p2_state_v4", "cagliari_gpg_p1_state_v3", "cagliari_gpg_p0_state_v2",
    "cagliari_gpg_p2_import_undo_v4", "cagliari_gpg_p1_import_undo_v3", "cagliari_gpg_p0_import_undo_v2",
    "cagliari_gpg_quiz_v1", "cagliari_gpg_quiz_avanzato_v1", "cagliari_gpg_hub_links_v1"
  ].flatMap((key) => [key, `${key}_corrupt_backup`, `${key}_corrupt_backup_prev`]);
  /* Passi di migrazione schema -> schema+1, applicati in ordine e senza perdita.
     Esempio per il futuro: 6: (state) => { state.nuovoCampo = ...; } e poi
     SCHEMA_VERSION = 7. Prima di scrivere i dati migrati l'app conserva una
     copia interna dei dati precedenti (STORAGE_KEYS.beforeMigration). */
  const SCHEMA_MIGRATIONS = {};
  const SESSION_MINUTES = [5, 10, 15, 20, 30];


  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function canonicalStringify(value, depth = 0) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (depth > 32) return '"[troppo annidato]"';
    if (Array.isArray(value)) return `[${value.map((item) => canonicalStringify(item, depth + 1)).join(",")}]`;
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key], depth + 1)}`).join(",")}}`;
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
      profile: { displayName: "", dailyGoalMinutes: 15, preferredSessionMinutes: 15, weeklyGoalDays: 6, targetDate: null },
      settings: { textSize: "normal", customNextStep: "", highContrast: false, reduceMotion: false, soundEnabled: false, oralPrepMinutes: 2, oralExposureMinutes: 4, cleanStartVersion: CLEAN_START_VERSION, cleanStartAt: nowIso, lastSeenAppVersion: APP_VERSION },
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
      lessonProgress: {},
      course: { lastLessonId: null, lastActivityAt: null, pathMode: "free" },
      gamification: blankGamification(),
      schemaMigrations: [],
      pwa: { installDismissedAt: null, installedAt: null }
    };
  }

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  /* ---- P2.1: validazione profonda e normalizzazione di import/storage ----
     Ogni dato che entra da file, codice sfida o localStorage viene ricostruito
     campo per campo con tipi, enum, limiti e lunghezze massime. Elementi
     malformati vengono scartati (mai persistiti), chiavi pericolose
     (__proto__/constructor/prototype) rifiutate, numeri e date validati.
     Schema utente resta v4: la normalizzazione e' idempotente e senza perdita
     per gli stati generati da P0/P1/P2. */
  const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
  const LIMITS = {
    attempts: 12000, simulations: 250, missions: 600, diagnostics: 100,
    oralSessions: 300, oralSimulations: 100, branchingCaseRuns: 500,
    caseReviews: 2000, errorNotes: 300, migrations: 100, bookmarks: 500,
    concepts: 1000, xpEvents: 12000, challenges: 50, customExamProfiles: 20, lessonProgress: 200,
    backupFileBytes: 10 * 1024 * 1024,
    backupWarnBytes: 8 * 1024 * 1024, stateBudgetBytes: 4 * 1024 * 1024,
    profileFileBytes: 1024 * 1024, challengeCodeChars: 4000
  };
  function isSafeKey(key) {
    return typeof key === "string" && key.length > 0 && key.length <= 128 && !DANGEROUS_KEYS.has(key);
  }
  function cleanString(value, max = 500) {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").slice(0, max);
  }
  function cleanId(value, max = 128) {
    const text = cleanString(value, max).trim();
    return /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(text) && !DANGEROUS_KEYS.has(text) ? text : "";
  }
  function cleanInt(value, min, max, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
  }
  function cleanNum(value, min, max, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  }
  function cleanIso(value) {
    if (typeof value !== "string" || value.length > 40) return null;
    return Number.isFinite(Date.parse(value)) ? value : null;
  }
  function cleanStringArray(value, maxItems = 100, maxLen = 300) {
    if (!Array.isArray(value)) return [];
    const out = [];
    value.slice(0, maxItems).forEach((item) => {
      const text = cleanString(item, maxLen);
      if (text) out.push(text);
    });
    return out;
  }
  function safeUrl(value) {
    const text = cleanString(value, 600).trim();
    if (/^https:\/\/[^\s"'<>]+$/i.test(text)) return text;
    if (/^(dispense|data|assets)\/[A-Za-z0-9._/-]+(#[A-Za-z0-9=_-]+)?$/.test(text)) return text;
    return "";
  }
  function deepSanitizeUnknown(value, depth = 0) {
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    if (typeof value === "string") return cleanString(value, 2000);
    if (Array.isArray(value)) {
      if (depth >= 6) return [];
      return value.slice(0, 200).map((item) => deepSanitizeUnknown(item, depth + 1));
    }
    if (isPlainObject(value)) {
      if (depth >= 6) return {};
      const out = {};
      Object.keys(value).slice(0, 100).forEach((key) => {
        if (isSafeKey(key)) out[key] = deepSanitizeUnknown(value[key], depth + 1);
      });
      return out;
    }
    return null;
  }
  function generatedId(prefix, raw) {
    return `${prefix}-${fnv1a(canonicalStringify(deepSanitizeUnknown(raw)))}`;
  }
  function sanitizeList(rawList, sanitizer, cap, report, idOf) {
    if (!Array.isArray(rawList)) return [];
    const out = [];
    const seen = new Set();
    const items = rawList.length > cap ? rawList.slice(rawList.length - cap) : rawList;
    if (rawList.length > cap && report) report.dropped += rawList.length - cap;
    items.forEach((raw) => {
      const item = sanitizer(raw);
      if (!item) { if (report) report.dropped += 1; return; }
      const id = idOf ? cleanString(idOf(item), 200) : "";
      if (id) {
        if (seen.has(id)) { if (report) report.dropped += 1; return; }
        seen.add(id);
      }
      out.push(item);
    });
    return out;
  }
  function sanitizeSrs(raw) {
    const s = isPlainObject(raw) ? raw : {};
    return {
      intervalDays: cleanInt(s.intervalDays, 0, 365),
      dueDate: isValidDateKey(s.dueDate) ? s.dueDate : null,
      lapses: cleanInt(s.lapses, 0, 1000),
      streak: cleanInt(s.streak, 0, 1000),
      lastIntervalDays: cleanInt(s.lastIntervalDays, 0, 365),
      reason: cleanString(s.reason, 300) || null,
      seededFrom: cleanString(s.seededFrom, 80) || null
    };
  }
  function sanitizeConcept(conceptId, raw) {
    if (!isPlainObject(raw)) return null;
    const correct = cleanInt(raw.correct, 0, 100000);
    const wrong = cleanInt(raw.wrong, 0, 100000);
    let attempts = cleanInt(raw.attempts, 0, 100000);
    if (correct + wrong > attempts) attempts = correct + wrong;
    const legacyStatus = ["correct", "wrong", "unstable"].includes(raw.legacyStatus) ? raw.legacyStatus : null;
    const concept = {
      conceptId,
      state: MASTERY_STATES.includes(raw.state) ? raw.state : null,
      mastery: 0,
      attempts, correct, wrong,
      confidenceSum: cleanInt(raw.confidenceSum, 0, 4 * attempts),
      lastAttemptAt: cleanIso(raw.lastAttemptAt),
      lastOutcome: ["correct", "wrong", "legacy-correct", "legacy-wrong", "legacy-unstable"].includes(raw.lastOutcome) ? raw.lastOutcome : null,
      needsReview: raw.needsReview === true,
      legacyCorrect: cleanInt(raw.legacyCorrect, 0, 500),
      legacyWrong: cleanInt(raw.legacyWrong, 0, 500),
      legacyStatus,
      seenAt: cleanIso(raw.seenAt),
      diagnosticOnly: raw.diagnosticOnly === true,
      shortQueue: raw.shortQueue === true,
      nextReviewReason: cleanString(raw.nextReviewReason, 300) || null,
      oralWeak: raw.oralWeak === true,
      oralDueDate: isValidDateKey(raw.oralDueDate) ? raw.oralDueDate : null,
      lastOralAt: cleanIso(raw.lastOralAt),
      lastOralPercent: raw.lastOralPercent == null ? null : cleanNum(raw.lastOralPercent, 0, 1, null),
      srs: sanitizeSrs(raw.srs)
    };
    if (!concept.state) concept.state = deriveConceptState(concept);
    if (!attempts && !legacyStatus && !concept.diagnosticOnly
        && ["consolidato", "padroneggiato", "in-consolidamento"].includes(concept.state)) {
      concept.state = deriveConceptState(concept);
    }
    if (concept.state === "padroneggiato" && correct < 4) concept.state = deriveConceptState(concept);
    concept.mastery = computeMasteryScore(concept);
    return concept;
  }
  function sanitizeAttempt(raw) {
    if (!isPlainObject(raw)) return null;
    const conceptId = cleanId(raw.conceptId);
    if (!conceptId) return null;
    return {
      attemptId: cleanId(raw.attemptId) || generatedId("attempt", raw),
      questionId: cleanId(raw.questionId) || null,
      conceptId,
      selectedOptionId: cleanId(raw.selectedOptionId, 16) || null,
      correct: raw.correct === true,
      confidence: cleanInt(raw.confidence, 1, 4, 2),
      mode: cleanString(raw.mode, 40) || "studio",
      role: cleanString(raw.role, 40) || null,
      diagnostic: raw.diagnostic === true,
      immediateRetry: raw.immediateRetry === true,
      sessionId: cleanId(raw.sessionId) || null,
      simulationId: cleanId(raw.simulationId) || null,
      startedAt: cleanIso(raw.startedAt),
      answeredAt: cleanIso(raw.answeredAt),
      durationMs: cleanInt(raw.durationMs, 0, 3600000),
      optionOrder: Array.isArray(raw.optionOrder)
        ? raw.optionOrder.slice(0, 8).map((o) => cleanId(o, 16)).filter(Boolean) : []
    };
  }
  function sanitizeSources(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 10).filter(isPlainObject).map((source) => ({
      label: cleanString(source.label || source.title, 300) || "Fonte",
      type: cleanString(source.type, 40) || "fonte",
      url: safeUrl(source.url)
    }));
  }
  function sanitizePrompt(raw) {
    if (!isPlainObject(raw)) return null;
    return {
      promptId: cleanId(raw.promptId) || generatedId("orale", raw),
      kind: cleanString(raw.kind, 40) || "materia",
      subject: cleanString(raw.subject, 40) || "operativo",
      questionId: cleanId(raw.questionId) || null,
      conceptId: cleanId(raw.conceptId) || null,
      caseId: cleanId(raw.caseId) || null,
      title: cleanString(raw.title, 300) || "Argomento orale",
      prompt: cleanString(raw.prompt, 2000),
      outline: cleanStringArray(raw.outline, 10, 300),
      modelAnswer: cleanString(raw.modelAnswer, 4000),
      keyPoints: cleanStringArray(raw.keyPoints, 12, 500),
      criticalErrors: cleanStringArray(raw.criticalErrors, 12, 500),
      sources: sanitizeSources(raw.sources)
    };
  }
  function sanitizeRubric(raw) {
    const rubric = {};
    let hasAny = false;
    if (isPlainObject(raw)) {
      ORAL_RUBRIC.forEach((criterion) => {
        if (criterion.id in raw) { hasAny = true; rubric[criterion.id] = cleanNum(raw[criterion.id], 0, 5, 0); }
      });
    }
    return { rubric, hasAny };
  }
  function sanitizeOralSession(raw) {
    if (!isPlainObject(raw)) return null;
    const prompt = sanitizePrompt(raw.prompt);
    if (!prompt) return null;
    const { rubric, hasAny } = sanitizeRubric(raw.rubric);
    const criticalErrorsChecked = Array.isArray(raw.criticalErrorsChecked)
      ? raw.criticalErrorsChecked.slice(0, 20).map((v) => v === true) : [];
    let result;
    if (hasAny) {
      result = scoreOralRubric(rubric, criticalErrorsChecked);
    } else {
      const r = isPlainObject(raw.result) ? raw.result : {};
      const percent = cleanNum(r.percent, 0, 1, 0);
      result = {
        average: cleanNum(r.average, 0, 5, Math.round(percent * 500) / 100),
        percent,
        criticalCount: cleanInt(r.criticalCount, 0, 20),
        weak: r.weak === true || percent < 0.6,
        level: cleanString(r.level, 120) || "da verificare",
        nextReviewDays: cleanInt(r.nextReviewDays, 1, 30, 3)
      };
    }
    const timers = normalizeOralTimers(raw);
    return {
      id: cleanId(raw.id) || generatedId("oral", raw),
      kind: cleanString(raw.kind, 60) || prompt.kind,
      prompt,
      prepMinutes: timers.prepMinutes,
      exposureMinutes: timers.exposureMinutes,
      prepUsedSeconds: raw.prepUsedSeconds == null ? null : cleanInt(raw.prepUsedSeconds, 0, 3600),
      exposureUsedSeconds: raw.exposureUsedSeconds == null ? null : cleanInt(raw.exposureUsedSeconds, 0, 3600),
      attemptedAt: cleanIso(raw.attemptedAt),
      revealedAt: cleanIso(raw.revealedAt),
      rubric,
      criticalErrorsChecked,
      selfNotes: cleanString(raw.selfNotes, 1000),
      audio: isPlainObject(raw.audio) && raw.audio.recorded === true
        ? { recorded: true, durationSeconds: raw.audio.durationSeconds == null ? null : cleanInt(raw.audio.durationSeconds, 0, 3600), stored: "solo-sessione-locale-non-nel-backup" }
        : { recorded: false },
      result,
      nextReviewDate: isValidDateKey(raw.nextReviewDate) ? raw.nextReviewDate : null,
      startedAt: cleanIso(raw.startedAt),
      completedAt: cleanIso(raw.completedAt)
    };
  }
  function sanitizeIdMap(raw, valueFn, cap = 200) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    Object.keys(raw).slice(0, cap).forEach((key) => {
      const cleanKey = cleanId(key);
      if (!cleanKey) return;
      const value = valueFn(raw[key]);
      if (value !== null && value !== undefined) out[cleanKey] = value;
    });
    return out;
  }
  function sanitizeSimulationResult(raw, questionCount) {
    const r = isPlainObject(raw) ? raw : {};
    const total = cleanInt(questionCount, 0, 200);
    let correct = cleanInt(r.correct, 0, total || 200);
    let wrong = cleanInt(r.wrong, 0, total || 200);
    if (total && correct + wrong > total) wrong = Math.max(0, total - correct);
    const blank = total ? Math.max(0, total - correct - wrong) : cleanInt(r.blank, 0, 200);
    const pointsCorrect = cleanNum(r.pointsCorrect, 0.01, 10, 1);
    const pointsWrong = cleanNum(r.pointsWrong, -10, 10, 0);
    const pointsBlank = cleanNum(r.pointsBlank, -10, 10, 0);
    let maxScore = cleanNum(r.maxScore, 0, 2000, 0);
    if (!maxScore) maxScore = total >= 5 ? total * pointsCorrect : Math.max(total * pointsCorrect, cleanNum(r.score, 0, 2000, 0));
    const minScore = cleanNum(r.minScore, -2000, 2000, total * Math.min(pointsWrong, pointsBlank));
    const score = cleanNum(r.score, minScore, maxScore || 2000, 0);
    const passingScore = cleanNum(r.passingScore, minScore, maxScore || 2000, Math.round(maxScore * 70) / 100);
    return {
      score: round2(score), correct, wrong, blank,
      passed: score >= passingScore,
      passingScore: round2(passingScore),
      maxScore: round2(maxScore),
      minScore: round2(minScore),
      pointsCorrect, pointsWrong, pointsBlank,
      penaltyTotal: round2(cleanNum(r.penaltyTotal, -2000, 2000, wrong * pointsWrong + blank * pointsBlank)),
      percentOfMax: maxScore > 0 ? Math.round(Math.min(1, Math.max(-1, score / maxScore)) * 1000) / 1000 : 0,
      bySubject: Array.isArray(r.bySubject) ? r.bySubject.slice(0, 12).filter(isPlainObject).map((row) => ({
        subject: cleanString(row.subject, 40) || "altro",
        total: cleanInt(row.total, 0, 200), correct: cleanInt(row.correct, 0, 200),
        wrong: cleanInt(row.wrong, 0, 200), blank: cleanInt(row.blank, 0, 200),
        score: round2(cleanNum(row.score, -2000, 2000, 0)),
        maxScore: round2(cleanNum(row.maxScore, 0, 2000, 0))
      })) : []
    };
  }
  function sanitizeSimulationRecord(raw, active = false) {
    if (!isPlainObject(raw)) return null;
    const questionIds = Array.isArray(raw.questionIds)
      ? [...new Set(raw.questionIds.slice(0, 200).map((q) => cleanId(q)).filter(Boolean))] : [];
    if (active && !questionIds.length) return null;
    const profile = isPlainObject(raw.profile)
      ? { ...normalizeExamProfile(raw.profile), snapshotAt: cleanIso(raw.profile.snapshotAt) } : null;
    const base = {
      id: cleanId(raw.id) || generatedId("simulation", raw),
      submittedAt: cleanIso(raw.submittedAt),
      profileId: cleanId(raw.profileId) || (profile ? profile.profileId : null),
      profileStatus: raw.profileStatus === "ufficiale" ? "ufficiale" : "ipotesi",
      profile,
      questionIds,
      answers: sanitizeIdMap(raw.answers, (v) => cleanId(v, 16) || null),
      flags: Array.isArray(raw.flags) ? [...new Set(raw.flags.slice(0, 200).map((f) => cleanId(f)).filter(Boolean))] : [],
      durationsMs: sanitizeIdMap(raw.durationsMs, (v) => cleanInt(v, 0, 3600000)),
      result: raw.result ? sanitizeSimulationResult(raw.result, questionIds.length) : null,
      autoSubmitted: raw.autoSubmitted === true
    };
    if (questionIds.length) {
      const allowed = new Set(questionIds);
      Object.keys(base.answers).forEach((k) => { if (!allowed.has(k)) delete base.answers[k]; });
      Object.keys(base.durationsMs).forEach((k) => { if (!allowed.has(k)) delete base.durationsMs[k]; });
      base.flags = base.flags.filter((f) => allowed.has(f));
    }
    if (!active) return base;
    if (!["in-progress", "submitted"].includes(raw.status)) return null;
    return {
      ...base,
      status: raw.status,
      optionOrders: sanitizeIdMap(raw.optionOrders, (v) => (Array.isArray(v)
        ? [...new Set(v.slice(0, 8).map((o) => cleanId(o, 16)).filter(Boolean))] : null)),
      currentIndex: cleanInt(raw.currentIndex, 0, Math.max(0, questionIds.length - 1)),
      startedAt: cleanIso(raw.startedAt),
      deadlineAt: cleanIso(raw.deadlineAt),
      enteredAt: cleanInt(raw.enteredAt, 0, 4102444800000, 0) || null,
      warned5Min: raw.warned5Min === true,
      warned1Min: raw.warned1Min === true
    };
  }
  function sanitizeSessionItems(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.slice(0, 60).filter(isPlainObject).map((item) => ({
      kind: ["case", "reading"].includes(item.kind) ? item.kind : "question",
      questionId: cleanId(item.questionId) || null,
      caseId: cleanId(item.caseId) || null,
      lessonId: cleanId(item.lessonId) || null,
      conceptId: cleanId(item.conceptId) || null,
      subject: cleanString(item.subject, 40) || null,
      role: cleanString(item.role, 40) || "studio",
      immediateRetry: item.immediateRetry === true
    })).filter((item) => item.questionId || item.caseId
      || (item.kind === "reading" && item.lessonId));
  }
  function sanitizeSessionResults(raw, items = []) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    Object.keys(raw).slice(0, 60).forEach((key) => {
      if (!/^\d{1,3}$/.test(key)) return;
      const index = Number(key);
      if (items.length && index >= items.length) return;
      const r = raw[key];
      if (!isPlainObject(r)) return;
      const item = items[index] || null;
      if (item) {
        if (item.kind === "question" && cleanId(r.questionId) !== item.questionId) return;
        if (item.kind === "case" && cleanId(r.caseId) !== item.caseId) return;
        if (item.kind === "reading" && cleanId(r.lessonId) !== item.lessonId) return;
      }
      out[key] = {
        questionId: cleanId(r.questionId) || null,
        conceptId: cleanId(r.conceptId) || null,
        selectedOptionId: cleanId(r.selectedOptionId, 16) || null,
        correct: r.correct === true,
        confidence: cleanInt(r.confidence, 1, 4, 2),
        optionOrder: Array.isArray(r.optionOrder) ? r.optionOrder.slice(0, 8).map((o) => cleanId(o, 16)).filter(Boolean) : [],
        caseId: cleanId(r.caseId) || null,
        lessonId: cleanId(r.lessonId) || null,
        confirmed: r.confirmed === true,
        rating: cleanString(r.rating, 80) || null
      };
    });
    return out;
  }
  function sanitizeMissionRecord(raw, active = false) {
    if (!isPlainObject(raw)) return null;
    const items = sanitizeSessionItems(raw.items);
    if (active && !items.length) return null;
    const results = sanitizeSessionResults(raw.results, items);
    const resultRows = Object.values(results);
    const answered = resultRows.length;
    const correct = resultRows.filter((r) => r.correct).length;
    let index = cleanInt(raw.index, 0, items.length);
    if (active) index = Math.min(index, Math.max(0, items.length - 1));
    return {
      id: cleanId(raw.id) || generatedId("mission", raw),
      dateKey: isValidDateKey(raw.dateKey) ? raw.dateKey : null,
      minutes: SESSION_MINUTES.includes(Number(raw.minutes)) ? Number(raw.minutes) : 15,
      sessionKind: ["free-lesson", "free-review", "free-mixed", "free-quiz", "mission"].includes(raw.sessionKind) ? raw.sessionKind : "mission",
      lessonId: cleanId(raw.lessonId) || null,
      subject: cleanString(raw.subject, 40) || null,
      status: ["in-progress", "completed", "interrupted"].includes(raw.status) ? raw.status : (active ? "in-progress" : "completed"),
      items,
      index,
      results,
      startedAt: cleanIso(raw.startedAt),
      completedAt: cleanIso(raw.completedAt),
      endedAt: cleanIso(raw.endedAt),
      correct,
      answered,
      composition: isPlainObject(raw.composition)
        ? Object.fromEntries(Object.keys(raw.composition).slice(0, 12).filter(isSafeKey)
          .map((k) => [k, cleanInt(raw.composition[k], 0, 60)])) : {},
      dueTotal: cleanInt(raw.dueTotal, 0, 10000),
      deferredReviews: cleanInt(raw.deferredReviews, 0, 10000)
    };
  }
  function sanitizeActiveDiagnosis(raw) {
    if (!isPlainObject(raw)) return null;
    const items = sanitizeSessionItems(raw.items);
    if (!items.length) return null;
    return {
      id: cleanId(raw.id) || generatedId("diagnosis", raw),
      status: "in-progress",
      dateKey: isValidDateKey(raw.dateKey) ? raw.dateKey : null,
      items,
      index: Math.min(cleanInt(raw.index, 0, items.length), Math.max(0, items.length - 1)),
      results: sanitizeSessionResults(raw.results, items),
      startedAt: cleanIso(raw.startedAt)
    };
  }
  function sanitizeDiagnosisRecord(raw) {
    if (!isPlainObject(raw)) return null;
    const s = isPlainObject(raw.summary) ? raw.summary : {};
    const total = cleanInt(s.total, 0, 100);
    return {
      id: cleanId(raw.id) || generatedId("diagnosis", raw),
      startedAt: cleanIso(raw.startedAt),
      completedAt: cleanIso(raw.completedAt),
      skipped: raw.skipped === true,
      summary: {
        total,
        correct: cleanInt(s.correct, 0, total),
        bySubject: Array.isArray(s.bySubject) ? s.bySubject.slice(0, 12).filter(isPlainObject).map((row) => ({
          subject: cleanString(row.subject, 40),
          total: cleanInt(row.total, 0, 100),
          correct: cleanInt(row.correct, 0, 100),
          rate: cleanNum(row.rate, 0, 1, 0),
          label: cleanString(row.label, 200)
        })) : [],
        note: cleanString(s.note, 500) || "Prova iniziale orientativa: non è un esame."
      }
    };
  }
  function sanitizeErrorNote(raw) {
    if (!isPlainObject(raw)) return null;
    const note = cleanString(raw.note, 1000);
    const stem = cleanString(raw.stem, 1000);
    if (!note && !stem) return null;
    return {
      id: cleanId(raw.id) || generatedId("note", raw),
      createdAt: cleanIso(raw.createdAt),
      questionId: cleanId(raw.questionId) || null,
      conceptId: cleanId(raw.conceptId) || null,
      subject: cleanString(raw.subject, 40),
      topic: cleanString(raw.topic, 200),
      stem, note
    };
  }
  function sanitizeCaseReview(raw) {
    if (!isPlainObject(raw)) return null;
    const caseId = cleanId(raw.caseId);
    if (!caseId) return null;
    return {
      id: cleanId(raw.id) || generatedId("case-review", raw),
      caseId,
      rating: cleanString(raw.rating, 80),
      reviewedAt: cleanIso(raw.reviewedAt),
      mode: cleanString(raw.mode, 40) || null,
      outcome: ["seen", "attempted", "completed", "review"].includes(raw.outcome) ? raw.outcome : null,
      attempted: raw.attempted === true,
      revealedBeforeAttempt: raw.revealedBeforeAttempt === true
    };
  }
  function sanitizeMigration(raw) {
    if (!isPlainObject(raw)) return null;
    return {
      id: cleanId(raw.id) || generatedId("migration", raw),
      fingerprint: cleanString(raw.fingerprint, 160) || null,
      type: cleanString(raw.type, 40) || "import",
      edition: ["base", "advanced"].includes(raw.edition) ? raw.edition : null,
      fileName: cleanString(raw.fileName, 255),
      importedAt: cleanIso(raw.importedAt),
      mode: ["merge", "replace"].includes(raw.mode) ? raw.mode : null,
      validAnswers: cleanInt(raw.validAnswers, 0, 1000),
      invalidAnswers: cleanInt(raw.invalidAnswers, 0, 1000),
      rawPayload: sanitizeMigrationPayload(raw.rawPayload)
    };
  }
  function sanitizeBranchScores(raw) {
    const out = {};
    BRANCH_DIMENSIONS.forEach((dim) => {
      out[dim.id] = cleanNum(isPlainObject(raw) ? raw[dim.id] : 0, 0, 2, 0);
    });
    return out;
  }
  function sanitizeBranchingRun(raw) {
    if (!isPlainObject(raw)) return null;
    const caseId = cleanId(raw.caseId);
    if (!caseId) return null;
    const steps = Array.isArray(raw.steps) ? raw.steps.slice(0, 50).filter(isPlainObject).map((step) => ({
      nodeId: cleanId(step.nodeId) || "",
      nodeTitle: cleanString(step.nodeTitle, 200),
      choiceId: cleanId(step.choiceId) || "",
      label: cleanString(step.label, 600),
      feedback: cleanString(step.feedback, 3000),
      criticalError: step.criticalError === true,
      scores: sanitizeBranchScores(step.scores),
      at: cleanIso(step.at)
    })) : [];
    const criticalErrors = cleanStringArray(raw.criticalErrors, 50, 600);
    let result = null;
    if (raw.result || raw.status === "completed") {
      if (steps.length) {
        result = branchingScore({ steps, criticalErrors });
      } else {
        const r = isPlainObject(raw.result) ? raw.result : {};
        result = {
          dimensions: BRANCH_DIMENSIONS.map((dim) => ({ id: dim.id, label: dim.label, score: 0, max: 0, percent: 0 })),
          total: cleanNum(r.total, 0, 400, 0),
          max: cleanNum(r.max, 0, 400, 0),
          percent: cleanNum(r.percent, 0, 1, 0),
          criticalCount: cleanInt(r.criticalCount, 0, 50),
          level: cleanString(r.level, 160) || "da verificare"
        };
      }
    }
    return {
      id: cleanId(raw.id) || generatedId("branching", raw),
      caseId,
      title: cleanString(raw.title, 300),
      synthesized: raw.synthesized === true,
      status: raw.status === "completed" ? "completed" : "in-progress",
      currentNodeId: cleanId(raw.currentNodeId) || null,
      steps,
      criticalErrors,
      startedAt: cleanIso(raw.startedAt),
      completedAt: cleanIso(raw.completedAt),
      result,
      debrief: isPlainObject(raw.debrief) ? {
        solution: cleanString(raw.debrief.solution, 4000),
        keyPoints: cleanStringArray(raw.debrief.keyPoints, 12, 500),
        criticalErrors: cleanStringArray(raw.debrief.criticalErrors, 12, 500),
        sources: sanitizeSources(raw.debrief.sources),
        note: cleanString(raw.debrief.note, 1000)
      } : null,
      shuffleSeed: cleanString(raw.shuffleSeed, 80) || null
    };
  }
  function sanitizeOralSectionResult(raw) {
    if (!isPlainObject(raw)) return null;
    return {
      sectionId: cleanString(raw.sectionId, 60),
      label: cleanString(raw.label, 120),
      promptId: cleanId(raw.promptId) || null,
      rubric: sanitizeRubric(raw.rubric).rubric,
      criticalErrorsChecked: Array.isArray(raw.criticalErrorsChecked)
        ? raw.criticalErrorsChecked.slice(0, 20).map((v) => v === true) : []
    };
  }
  function sanitizeOralSimulationRecord(raw) {
    if (!isPlainObject(raw)) return null;
    const sections = Array.isArray(raw.sections)
      ? raw.sections.slice(0, 12).map(sanitizeOralSectionResult).filter(Boolean) : [];
    let result;
    if (sections.length && sections.some((s) => Object.keys(s.rubric).length)) {
      result = scoreOralSimulation(sections);
    } else {
      const r = isPlainObject(raw.result) ? raw.result : {};
      const inc = isPlainObject(r.increments) ? r.increments : {};
      result = {
        rows: [],
        percent: cleanNum(r.percent, 0, 1, 0),
        mainReferenceScore30: cleanNum(r.mainReferenceScore30, 0, 30, 0),
        increments: {
          inglese: cleanNum(inc.inglese, 0, 1.5, 0),
          informatica: cleanNum(inc.informatica, 0, 1.5, 0),
          maxEach: 1.5
        },
        criticalCount: cleanInt(r.criticalCount, 0, 100),
        weakSections: cleanStringArray(r.weakSections, 12, 60),
        note: cleanString(r.note, 1000)
      };
    }
    return {
      id: cleanId(raw.id) || generatedId("oral-sim", raw),
      startedAt: cleanIso(raw.startedAt),
      completedAt: cleanIso(raw.completedAt),
      timers: normalizeOralTimers(raw.timers || {}),
      sections,
      result
    };
  }
  function sanitizeActiveOral(raw) {
    if (!isPlainObject(raw)) return null;
    const prompt = sanitizePrompt(raw.prompt);
    if (!prompt) return null;
    return {
      prompt,
      kind: cleanString(raw.kind, 60) || prompt.kind,
      timers: normalizeOralTimers(raw.timers || {}),
      phase: ["prep", "exposure", "done"].includes(raw.phase) ? raw.phase : "prep",
      phaseDeadlineAt: cleanIso(raw.phaseDeadlineAt),
      attemptedAt: cleanIso(raw.attemptedAt),
      revealedAt: cleanIso(raw.revealedAt),
      startedAt: cleanIso(raw.startedAt),
      prepUsedSeconds: raw.prepUsedSeconds == null ? null : cleanInt(raw.prepUsedSeconds, 0, 3600),
      exposureUsedSeconds: raw.exposureUsedSeconds == null ? null : cleanInt(raw.exposureUsedSeconds, 0, 3600)
    };
  }
  function sanitizeActiveOralSimulation(raw) {
    if (!isPlainObject(raw)) return null;
    const sections = Array.isArray(raw.sections) ? raw.sections.slice(0, 12).filter(isPlainObject).map((section) => ({
      sectionId: cleanString(section.sectionId, 60),
      label: cleanString(section.label, 120),
      prompt: sanitizePrompt(section.prompt)
    })).filter((section) => section.prompt) : [];
    if (!sections.length) return null;
    const results = Array.isArray(raw.results) ? raw.results.slice(0, 12).filter(isPlainObject).map((entry) => {
      const base = sanitizeOralSectionResult(entry);
      if (!base) return null;
      const si = isPlainObject(entry.sessionInput) ? entry.sessionInput : null;
      return {
        ...base,
        sessionInput: si ? {
          kind: cleanString(si.kind, 60),
          prompt: sanitizePrompt(si.prompt),
          rubric: sanitizeRubric(si.rubric).rubric,
          criticalErrorsChecked: Array.isArray(si.criticalErrorsChecked)
            ? si.criticalErrorsChecked.slice(0, 20).map((v) => v === true) : [],
          prepMinutes: cleanInt(si.prepMinutes, 0, 5, 2),
          exposureMinutes: cleanInt(si.exposureMinutes, 3, 5, 4),
          prepUsedSeconds: si.prepUsedSeconds == null ? null : cleanInt(si.prepUsedSeconds, 0, 3600),
          exposureUsedSeconds: si.exposureUsedSeconds == null ? null : cleanInt(si.exposureUsedSeconds, 0, 3600),
          attemptedAt: cleanIso(si.attemptedAt),
          revealedAt: cleanIso(si.revealedAt),
          selfNotes: cleanString(si.selfNotes, 1000),
          audio: null,
          startedAt: cleanIso(si.startedAt)
        } : null
      };
    }).filter(Boolean) : [];
    return {
      id: cleanId(raw.id) || generatedId("oral-sim", raw),
      sections,
      index: cleanInt(raw.index, 0, sections.length),
      results,
      timers: normalizeOralTimers(raw.timers || {}),
      startedAt: cleanIso(raw.startedAt),
      currentPhase: ["prep", "exposure", "done"].includes(raw.currentPhase) ? raw.currentPhase : null,
      phaseDeadlineAt: cleanIso(raw.phaseDeadlineAt),
      attemptedAt: cleanIso(raw.attemptedAt),
      revealedAt: cleanIso(raw.revealedAt),
      prepUsedSeconds: raw.prepUsedSeconds == null ? null : cleanInt(raw.prepUsedSeconds, 0, 3600),
      exposureUsedSeconds: raw.exposureUsedSeconds == null ? null : cleanInt(raw.exposureUsedSeconds, 0, 3600)
    };
  }
  function sanitizeLessonProgress(raw) {
    const out = {};
    if (!isPlainObject(raw)) return out;
    Object.keys(raw).slice(0, LIMITS.lessonProgress).forEach((key) => {
      const lessonId = cleanId(key);
      const r = raw[key];
      if (!lessonId || !isPlainObject(r)) return;
      out[lessonId] = {
        lessonId,
        viewedAt: cleanIso(r.viewedAt),
        startedAt: cleanIso(r.startedAt),
        lastActivityAt: cleanIso(r.lastActivityAt),
        studyConfirmedAt: cleanIso(r.studyConfirmedAt),
        completedAt: cleanIso(r.completedAt),
        sessions: cleanInt(r.sessions, 0, 10000)
      };
    });
    return out;
  }
  function sanitizeCourse(raw) {
    const r = isPlainObject(raw) ? raw : {};
    return {
      lastLessonId: cleanId(r.lastLessonId) || null,
      lastActivityAt: cleanIso(r.lastActivityAt),
      pathMode: "free"
    };
  }
  const KNOWN_STATE_KEYS = new Set([
    ...Object.keys(createEmptyState("2026-01-01T00:00:00.000Z")),
    "schemaVersion", "appVersion", "createdAt", "updatedAt"
  ]);
  function sanitizeState(value, nowIso = new Date().toISOString()) {
    const report = { dropped: 0, warnings: [] };
    const raw = isPlainObject(value) ? value : {};
    const state = createEmptyState(cleanIso(raw.createdAt) || nowIso);
    state.schemaVersion = cleanInt(raw.schemaVersion, 0, 99, SCHEMA_VERSION);
    state.appVersion = cleanString(raw.appVersion, 40) || APP_VERSION;
    state.updatedAt = cleanIso(raw.updatedAt) || nowIso;
    const profile = isPlainObject(raw.profile) ? raw.profile : {};
    state.profile = {
      displayName: cleanString(profile.displayName, 60).trim(),
      dailyGoalMinutes: SESSION_MINUTES.includes(Number(profile.dailyGoalMinutes))
        ? Number(profile.dailyGoalMinutes) : 15,
      preferredSessionMinutes: SESSION_MINUTES.includes(Number(profile.preferredSessionMinutes))
        ? Number(profile.preferredSessionMinutes)
        : (SESSION_MINUTES.includes(Number(profile.dailyGoalMinutes)) ? Number(profile.dailyGoalMinutes) : 15),
      weeklyGoalDays: cleanInt(profile.weeklyGoalDays, 1, 7, 6),
      targetDate: isValidDateKey(profile.targetDate) ? profile.targetDate : null
    };
    const settings = isPlainObject(raw.settings) ? raw.settings : {};
    state.settings = {
      textSize: ["normal", "large", "xlarge"].includes(settings.textSize) ? settings.textSize : "normal",
      customNextStep: cleanString(settings.customNextStep, 140),
      highContrast: settings.highContrast === true,
      reduceMotion: settings.reduceMotion === true,
      soundEnabled: settings.soundEnabled === true,
      oralPrepMinutes: cleanInt(settings.oralPrepMinutes, 0, 5, 2),
      oralExposureMinutes: cleanInt(settings.oralExposureMinutes, 3, 5, 4),
      diagnosisSkippedAt: cleanIso(settings.diagnosisSkippedAt),
      theme: ["auto", "light", "dark"].includes(settings.theme) ? settings.theme : "auto",
      ttsEnabled: settings.ttsEnabled !== false,
      ttsRate: cleanNum(settings.ttsRate, 0.6, 1.2, 0.9),
      ttsVoice: cleanString(settings.ttsVoice, 200),
      cleanStartVersion: cleanString(settings.cleanStartVersion, 20) || CLEAN_START_VERSION,
      cleanStartAt: cleanIso(settings.cleanStartAt),
      lastSeenAppVersion: cleanString(settings.lastSeenAppVersion, 40) || null
    };
    state.concepts = {};
    if (isPlainObject(raw.concepts)) {
      const keys = Object.keys(raw.concepts);
      if (keys.length > LIMITS.concepts) report.dropped += keys.length - LIMITS.concepts;
      keys.slice(0, LIMITS.concepts).forEach((key) => {
        const conceptId = cleanId(key);
        if (!conceptId) { report.dropped += 1; return; }
        const concept = sanitizeConcept(conceptId, raw.concepts[key]);
        if (!concept) { report.dropped += 1; return; }
        state.concepts[conceptId] = concept;
      });
    }
    state.attempts = sanitizeList(raw.attempts, sanitizeAttempt, LIMITS.attempts, report, (a) => a.attemptId);
    state.simulations = sanitizeList(raw.simulations, (r) => sanitizeSimulationRecord(r, false), LIMITS.simulations, report, (s) => s.id);
    state.bookmarks = Array.isArray(raw.bookmarks)
      ? [...new Set(raw.bookmarks.slice(0, LIMITS.bookmarks).map((b) => cleanId(b)).filter(Boolean))] : [];
    state.migrations = sanitizeList(raw.migrations, sanitizeMigration, LIMITS.migrations, report, (m) => m.fingerprint || m.id);
    state.diagnostics = sanitizeList(raw.diagnostics, sanitizeDiagnosisRecord, LIMITS.diagnostics, report, (d) => d.id);
    state.missions = sanitizeList(raw.missions, (r) => sanitizeMissionRecord(r, false), LIMITS.missions, report, (m) => m.id);
    state.activeMission = sanitizeMissionRecord(raw.activeMission, true);
    if (state.activeMission && state.activeMission.status !== "in-progress") state.activeMission = null;
    state.activeDiagnosis = sanitizeActiveDiagnosis(raw.activeDiagnosis);
    state.errorNotes = sanitizeList(raw.errorNotes, sanitizeErrorNote, LIMITS.errorNotes, report, (n) => n.id);
    state.caseReviews = sanitizeList(raw.caseReviews, sanitizeCaseReview, LIMITS.caseReviews, report, (r) => r.id);
    state.activeSimulation = sanitizeSimulationRecord(raw.activeSimulation, true);
    state.customExamProfiles = sanitizeList(raw.customExamProfiles, (r) => {
      if (!isPlainObject(r)) return null;
      const normalized = normalizeExamProfile(r);
      return validateExamProfile(normalized, null).ok ? normalized : null;
    }, LIMITS.customExamProfiles, report, (p) => p.profileId);
    state.selectedExamProfileId = cleanId(raw.selectedExamProfileId) || null;
    state.oralSessions = sanitizeList(raw.oralSessions, sanitizeOralSession, LIMITS.oralSessions, report, (o) => o.id);
    state.activeOral = sanitizeActiveOral(raw.activeOral);
    state.oralSimulations = sanitizeList(raw.oralSimulations, sanitizeOralSimulationRecord, LIMITS.oralSimulations, report, (o) => o.id);
    state.activeOralSimulation = sanitizeActiveOralSimulation(raw.activeOralSimulation);
    state.branchingCaseRuns = sanitizeList(raw.branchingCaseRuns, sanitizeBranchingRun, LIMITS.branchingCaseRuns, report, (r) => r.id);
    const activeBranching = sanitizeBranchingRun(raw.activeBranchingCase);
    state.activeBranchingCase = activeBranching && activeBranching.status === "in-progress" && activeBranching.currentNodeId
      ? activeBranching : null;
    state.lessonProgress = sanitizeLessonProgress(raw.lessonProgress);
    state.course = sanitizeCourse(raw.course);
    state.gamification = normalizeGamification(raw.gamification, nowIso, report);
    state.schemaMigrations = sanitizeList(raw.schemaMigrations, (r) => (isPlainObject(r) ? {
      from: cleanInt(r.from, 0, 99), to: cleanInt(r.to, 0, 99),
      at: cleanIso(r.at), appVersion: cleanString(r.appVersion, 40)
    } : null), 20, report, null);
    const pwa = isPlainObject(raw.pwa) ? raw.pwa : {};
    state.pwa = { installDismissedAt: cleanIso(pwa.installDismissedAt), installedAt: cleanIso(pwa.installedAt) };
    let unknownBytes = 0;
    Object.keys(raw).slice(0, 200).forEach((key) => {
      if (KNOWN_STATE_KEYS.has(key) || !isSafeKey(key)) return;
      const value = deepSanitizeUnknown(raw[key]);
      const size = JSON.stringify(value).length;
      if (unknownBytes + size > 65536) { report.dropped += 1; return; }
      unknownBytes += size;
      state[key] = value;
    });
    if (report.dropped > 0) {
      report.warnings.push(`${report.dropped} elementi non validi, duplicati o eccedenti sono stati scartati in sicurezza.`);
    }
    return { state, report };
  }


  function estimateStateBytes(state) {
    try { return new TextEncoder().encode(JSON.stringify(state)).length; }
    catch (_) { return JSON.stringify(state).length; }
  }
  function trimStateToBudget(stateInput, maxBytes = LIMITS.stateBudgetBytes) {
    const state = clone(stateInput);
    const beforeBytes = estimateStateBytes(state);
    let trimmed = 0;
    const trimList = (key, keepFraction) => {
      while (estimateStateBytes(state) > maxBytes && Array.isArray(state[key]) && state[key].length > 10) {
        const remove = Math.max(1, Math.ceil(state[key].length * keepFraction));
        state[key].splice(0, remove);
        trimmed += remove;
      }
    };
    // Si sacrifica solo storico pesante/ridondante: concetti, lezioni, casi e
    // attività attive non vengono mai rimossi per rientrare nella quota.
    ["attempts", "oralSessions", "branchingCaseRuns", "missions", "simulations", "diagnostics", "oralSimulations"].forEach((key) => trimList(key, 0.25));
    if (state.gamification && Array.isArray(state.gamification.xpEvents)) {
      while (estimateStateBytes(state) > maxBytes && state.gamification.xpEvents.length > 100) {
        const remove = Math.max(1, Math.ceil(state.gamification.xpEvents.length * 0.25));
        state.gamification.xpEvents.splice(0, remove);
        trimmed += remove;
      }
    }
    return { state, beforeBytes, afterBytes: estimateStateBytes(state), trimmed, overBudget: estimateStateBytes(state) > maxBytes };
  }

  function sanitizeMigrationPayload(payload) {
    // Solo risposte valide in forma minima; nessun campo arbitrario conservato.
    const answers = {};
    if (isPlainObject(payload) && isPlainObject(payload.answers)) {
      Object.keys(payload.answers).slice(0, 1000).forEach((key) => {
        const value = payload.answers[key];
        if (/^\d+$/.test(key) && Number.isInteger(value) && value >= 0 && value <= 20) answers[key] = value;
      });
    }
    return { answers };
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
      shortQueue: false,
      nextReviewReason: null,
      oralWeak: false,
      oralDueDate: null,
      lastOralAt: null,
      lastOralPercent: null,
      srs: blankSrs()
    };
  }


  function validateStateShape(value) {
    const errors = [];
    const warnings = [];
    if (!isPlainObject(value)) return { ok: false, errors: ["Stato non valido."], warnings };
    if (!Number.isInteger(value.schemaVersion) || value.schemaVersion < MIN_SUPPORTED_SCHEMA_VERSION) {
      errors.push("Dati di una versione precedente: non vengono importati. Usa una copia salvata dalla P2.3.1 o da una versione successiva.");
    }
    if (!isPlainObject(value.concepts)) errors.push("concepts deve essere un oggetto.");
    ["attempts", "simulations", "bookmarks", "migrations"].forEach((key) => {
      if (!Array.isArray(value[key])) errors.push(`${key} deve essere un array.`);
    });
    ["diagnostics", "missions", "errorNotes", "caseReviews", "customExamProfiles",
     "oralSessions", "oralSimulations", "branchingCaseRuns", "schemaMigrations"].forEach((key) => {
      if (key in value && !Array.isArray(value[key])) errors.push(`${key} deve essere un array.`);
    });
    if ("gamification" in value && !isPlainObject(value.gamification)) errors.push("gamification deve essere un oggetto.");
    if (isPlainObject(value.gamification) && "xpEvents" in value.gamification
        && !Array.isArray(value.gamification.xpEvents)) errors.push("gamification.xpEvents deve essere un array.");
    if (!errors.length) {
      // Validazione profonda: gli elementi malformati non bloccano l'intero
      // backup, vengono scartati dalla normalizzazione e segnalati qui.
      const { report } = sanitizeState(value);
      warnings.push(...report.warnings);
    }
    return { ok: errors.length === 0, errors, warnings };
  }
  function summarizeState(state) {
    const s = isPlainObject(state) ? state : {};
    const count = (key) => (Array.isArray(s[key]) ? s[key].length : 0);
    return {
      concepts: isPlainObject(s.concepts) ? Object.keys(s.concepts).length : 0,
      attempts: count("attempts"),
      simulations: count("simulations"),
      missions: count("missions"),
      diagnostics: count("diagnostics"),
      oralSessions: count("oralSessions"),
      oralSimulations: count("oralSimulations"),
      branchingCaseRuns: count("branchingCaseRuns"),
      caseReviews: count("caseReviews"),
      errorNotes: count("errorNotes"),
      bookmarks: count("bookmarks"),
      migrations: count("migrations"),
      customExamProfiles: count("customExamProfiles"),
      lessonRecords: isPlainObject(s.lessonProgress) ? Object.keys(s.lessonProgress).length : 0,
      lessonsConfirmed: isPlainObject(s.lessonProgress) ? Object.values(s.lessonProgress).filter((r) => isPlainObject(r) && r.studyConfirmedAt).length : 0,
      xp: isPlainObject(s.gamification) ? cleanInt(s.gamification.xp, 0, 1000000) : 0,
      badges: isPlainObject(s.gamification) && isPlainObject(s.gamification.badges)
        ? Object.keys(s.gamification.badges).length : 0,
      challenges: isPlainObject(s.gamification)
        ? (Array.isArray(s.gamification.challenges) ? s.gamification.challenges.length : 0)
          + (Array.isArray(s.gamification.importedChallenges) ? s.gamification.importedChallenges.length : 0) : 0
    };
  }
  function activeAdoption(current, incoming, nowIso) {
    // Le attivita' attive sono stato di sessione: si adottano dal backup solo
    // se qui non ce n'e' una e (per la simulazione) la scadenza e' plausibile.
    const adopt = {};
    const ignored = [];
    const nowMs = Date.parse(nowIso);
    ["activeSimulation", "activeMission", "activeDiagnosis", "activeOral", "activeOralSimulation", "activeBranchingCase"].forEach((key) => {
      if (!incoming[key]) { adopt[key] = false; return; }
      if (current[key]) { adopt[key] = false; ignored.push(key); return; }
      if (key === "activeSimulation" && incoming.activeSimulation.status === "in-progress") {
        const sim = incoming.activeSimulation;
        const deadlineMs = Date.parse(sim.deadlineAt || "");
        const startedMs = Date.parse(sim.startedAt || "");
        const durationMs = ((sim.profile && sim.profile.durationMinutes) || 35) * 60000;
        const plausible = Number.isFinite(deadlineMs) && deadlineMs > nowMs
          && deadlineMs - nowMs <= durationMs + 10 * 60000
          && (!Number.isFinite(startedMs) || startedMs <= nowMs + 5 * 60000);
        adopt[key] = plausible;
        if (!plausible) ignored.push(key);
        return;
      }
      adopt[key] = true;
    });
    return { adopt, ignored };
  }
  function mergeConcept(existing, incoming) {
    const later = String(incoming.lastAttemptAt || "") > String(existing.lastAttemptAt || "") ? incoming : existing;
    const merged = clone(later);
    merged.attempts = Math.max(existing.attempts || 0, incoming.attempts || 0);
    merged.correct = Math.max(existing.correct || 0, incoming.correct || 0);
    merged.wrong = Math.max(existing.wrong || 0, incoming.wrong || 0);
    if (merged.correct + merged.wrong > merged.attempts) merged.attempts = merged.correct + merged.wrong;
    merged.confidenceSum = Math.min(4 * merged.attempts,
      Math.max(existing.confidenceSum || 0, incoming.confidenceSum || 0));
    merged.legacyCorrect = Math.max(existing.legacyCorrect || 0, incoming.legacyCorrect || 0);
    merged.legacyWrong = Math.max(existing.legacyWrong || 0, incoming.legacyWrong || 0);
    merged.needsReview = Boolean(existing.needsReview || incoming.needsReview);
    merged.oralWeak = Boolean(existing.oralWeak || incoming.oralWeak);
    merged.oralDueDate = [existing.oralDueDate, incoming.oralDueDate].filter(Boolean).sort()[0] || null;
    merged.diagnosticOnly = Boolean(existing.diagnosticOnly && incoming.diagnosticOnly);
    merged.seenAt = [existing.seenAt, incoming.seenAt].filter(Boolean).sort()[0] || null;
    const dueOf = (c) => (c.srs && c.srs.dueDate ? c.srs.dueDate : "9999-12-31");
    merged.srs = clone(dueOf(incoming) < dueOf(existing) ? incoming.srs : existing.srs);
    merged.srs.lapses = Math.max((existing.srs || {}).lapses || 0, (incoming.srs || {}).lapses || 0);
    if (merged.oralWeak && merged.oralDueDate
        && (!merged.srs.dueDate || merged.oralDueDate < merged.srs.dueDate)) {
      merged.srs.dueDate = merged.oralDueDate;
    }
    merged.mastery = computeMasteryScore(merged);
    return merged;
  }

  function mergeLessonProgress(current, incoming) {
    const out = sanitizeLessonProgress(current);
    const other = sanitizeLessonProgress(incoming);
    const earliest = (a, b) => [a, b].filter(Boolean).sort()[0] || null;
    const latest = (a, b) => [a, b].filter(Boolean).sort().slice(-1)[0] || null;
    Object.entries(other).forEach(([lessonId, r]) => {
      const existing = out[lessonId];
      if (!existing) { out[lessonId] = clone(r); return; }
      out[lessonId] = {
        lessonId,
        viewedAt: earliest(existing.viewedAt, r.viewedAt),
        startedAt: earliest(existing.startedAt, r.startedAt),
        lastActivityAt: latest(existing.lastActivityAt, r.lastActivityAt),
        studyConfirmedAt: latest(existing.studyConfirmedAt, r.studyConfirmedAt),
        completedAt: earliest(existing.completedAt, r.completedAt),
        sessions: Math.max(existing.sessions || 0, r.sessions || 0)
      };
    });
    return out;
  }
  function mergeCourse(current, incoming) {
    const a = sanitizeCourse(current); const b = sanitizeCourse(incoming);
    const later = String(b.lastActivityAt || "") > String(a.lastActivityAt || "") ? b : a;
    return { lastLessonId: later.lastLessonId || a.lastLessonId || b.lastLessonId || null, lastActivityAt: later.lastActivityAt || a.lastActivityAt || b.lastActivityAt || null, pathMode: "free" };
  }
  function schemaVersionOf(value) {
    return isPlainObject(value) && Number.isInteger(value.schemaVersion)
      ? value.schemaVersion : null;
  }
  function assertNotFutureSchema(value, targetVersion = SCHEMA_VERSION) {
    const version = schemaVersionOf(value);
    if (version !== null && version > targetVersion) {
      throw new Error("Progressi salvati da una versione più recente dell’app: qui non vengono uniti né declassati. Apri l’app aggiornata.");
    }
    return version;
  }
  function mergeBackupState(current, incoming, nowIso = new Date().toISOString()) {
    // Una scheda vecchia non deve mai declassare dati di schema futuro:
    // niente unione parziale che perde i campi nuovi.
    assertNotFutureSchema(current);
    assertNotFutureSchema(incoming);
    const next = migrateState(current, nowIso);
    const other = migrateState(incoming, nowIso);
    const mergeById = (key, idOf) => {
      if (!Array.isArray(next[key])) next[key] = [];
      const ids = new Set(next[key].map(idOf));
      (other[key] || []).forEach((item) => {
        const id = idOf(item);
        if (id && !ids.has(id)) { next[key].push(clone(item)); ids.add(id); }
      });
      if (LIMITS[key] && next[key].length > LIMITS[key]) next[key] = next[key].slice(next[key].length - LIMITS[key]);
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
    (other.migrations || []).forEach((migration) => {
      const key = migration.fingerprint || migration.id;
      if (key && !migrationKeys.has(key)) { next.migrations.push(clone(migration)); migrationKeys.add(key); }
    });
    next.bookmarks = [...new Set([...(next.bookmarks || []), ...(other.bookmarks || [])])].slice(0, LIMITS.bookmarks);
    const profileById = new Map((next.customExamProfiles || []).map((pr) => [pr.profileId, pr]));
    (other.customExamProfiles || []).forEach((pr) => {
      const existing = profileById.get(pr.profileId);
      if (!existing || String(pr.updatedAt || "") > String(existing.updatedAt || "")) profileById.set(pr.profileId, clone(pr));
    });
    next.customExamProfiles = [...profileById.values()].slice(0, LIMITS.customExamProfiles);
    if (!next.selectedExamProfileId && other.selectedExamProfileId) next.selectedExamProfileId = other.selectedExamProfileId;
    if (!next.profile.displayName && other.profile.displayName) next.profile = clone(other.profile);
    Object.entries(other.concepts || {}).forEach(([conceptId, incomingConcept]) => {
      const existing = next.concepts[conceptId];
      next.concepts[conceptId] = existing ? mergeConcept(existing, incomingConcept) : clone(incomingConcept);
    });
    const { adopt } = activeAdoption(next, other, nowIso);
    Object.keys(adopt).forEach((key) => { if (adopt[key]) next[key] = clone(other[key]); });
    next.lessonProgress = mergeLessonProgress(next.lessonProgress, other.lessonProgress);
    next.course = mergeCourse(next.course, other.course);
    next.gamification = mergeGamification(next.gamification, other.gamification, nowIso);
    if (other.createdAt && next.createdAt && other.createdAt < next.createdAt) next.createdAt = other.createdAt;
    const cleanStarts = [next.settings.cleanStartAt, other.settings.cleanStartAt].filter(Boolean).sort();
    if (cleanStarts.length) next.settings.cleanStartAt = cleanStarts[0];
    next.settings.lastSeenAppVersion = APP_VERSION;
    next.updatedAt = nowIso;
    next.appVersion = APP_VERSION;
    next.schemaVersion = SCHEMA_VERSION;
    return next;
  }
  function previewBackupMerge(current, incoming, nowIso = new Date().toISOString()) {
    assertNotFutureSchema(current);
    assertNotFutureSchema(incoming);
    const cur = migrateState(current, nowIso);
    const inc = migrateState(incoming, nowIso);
    const newCount = (key, idOf) => {
      const ids = new Set((cur[key] || []).map(idOf));
      return (inc[key] || []).filter((item) => idOf(item) && !ids.has(idOf(item))).length;
    };
    const conceptIds = new Set(Object.keys(cur.concepts || {}));
    const incomingConceptIds = Object.keys(inc.concepts || {});
    const { ignored } = activeAdoption(cur, inc, nowIso);
    return {
      current: summarizeState(cur),
      incoming: summarizeState(inc),
      added: {
        attempts: newCount("attempts", (a) => a.attemptId),
        simulations: newCount("simulations", (s) => s.id),
        missions: newCount("missions", (m) => m.id),
        diagnostics: newCount("diagnostics", (d) => d.id),
        oralSessions: newCount("oralSessions", (o) => o.id),
        oralSimulations: newCount("oralSimulations", (o) => o.id),
        branchingCaseRuns: newCount("branchingCaseRuns", (r) => r.id),
        errorNotes: newCount("errorNotes", (n) => n.id),
        migrations: newCount("migrations", (m) => m.fingerprint || m.id),
        bookmarks: (inc.bookmarks || []).filter((b) => !(cur.bookmarks || []).includes(b)).length,
        lessonRecords: Object.keys(inc.lessonProgress || {}).filter((id) => !(cur.lessonProgress || {})[id]).length,
        caseReviews: newCount("caseReviews", (r) => r.id),
        errorNotesAdded: newCount("errorNotes", (n) => n.id)
      },
      conceptsNew: incomingConceptIds.filter((id) => !conceptIds.has(id)).length,
      conceptsUpdated: incomingConceptIds.filter((id) => conceptIds.has(id)).length,
      xpBefore: cur.gamification.xp,
      xpAfter: mergeGamification(cur.gamification, inc.gamification, nowIso).xp,
      activeIgnored: ignored
    };
  }
  function updateConceptAfterAttempt(existing, attempt) {
    const safeAttempt = isPlainObject(attempt) ? attempt : {};
    const concept = isPlainObject(existing)
      ? sanitizeConcept(cleanId(existing.conceptId) || cleanId(safeAttempt.conceptId), existing)
      : blankConcept(safeAttempt.conceptId);
    attempt = safeAttempt;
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
    const published = (Array.isArray(questions) ? questions : [])
      .filter((q) => isPlainObject(q) && q.reviewStatus === "verificato" && q.id && q.conceptId);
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
      throw new Error("Le domande per materia non tornano con il totale: controlla le impostazioni della prova.");
    }
    return shuffle(selected, rng);
  }

  function scoreSimulation(simulation, questions, profile) {
    const safeSimulation = isPlainObject(simulation) ? simulation : {};
    const normalized = normalizeExamProfile(profile || safeSimulation.profile || {});
    const byId = new Map((Array.isArray(questions) ? questions : []).filter(isPlainObject).map((q) => [q.id, q]));
    let score = 0; let correct = 0; let wrong = 0; let blank = 0;
    const bySubject = {};
    (Array.isArray(safeSimulation.questionIds) ? safeSimulation.questionIds : []).slice(0, 200).forEach((questionId) => {
      const question = byId.get(questionId);
      if (!question) return;
      const selected = (isPlainObject(safeSimulation.answers) ? safeSimulation.answers : {})[questionId] || null;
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
    20: { minutes: 20, reviews: 8, newFragile: 7, traps: 2, cases: 1, english: 1 },
    30: { minutes: 30, reviews: 10, newFragile: 10, traps: 3, cases: 1, english: 2 }
  };
  const FREE_SESSION_PRESETS = {
    5: { minutes: 5, questions: 6, reviews: 2, cases: 0 },
    10: { minutes: 10, questions: 10, reviews: 3, cases: 1 },
    15: { minutes: 15, questions: 14, reviews: 4, cases: 1 },
    20: { minutes: 20, questions: 18, reviews: 5, cases: 1 },
    30: { minutes: 30, questions: 26, reviews: 7, cases: 1 }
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
    if (!isPlainObject(concept)) return blankSrs();
    if (!isPlainObject(concept.srs)) concept.srs = blankSrs();
    const s = concept.srs;
    s.intervalDays = cleanInt(s.intervalDays, 0, 365);
    s.dueDate = isValidDateKey(s.dueDate) ? s.dueDate : null;
    s.lapses = cleanInt(s.lapses, 0, 1000);
    s.streak = cleanInt(s.streak, 0, 1000);
    s.lastIntervalDays = cleanInt(s.lastIntervalDays, 0, 365);
    return s;
  }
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
        reason = "Prova iniziale: ripasso vicino per verificare.";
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
        reason = "Corretta nella prova scritta: ripasso tra 3 giorni.";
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
    if (!isPlainObject(concept)) return 0;
    const attempts = cleanInt(concept.attempts, 0, 100000);
    const legacy = cleanInt(concept.legacyCorrect, 0, 500) + cleanInt(concept.legacyWrong, 0, 500);
    if (!attempts && !legacy) return 0;
    if (!attempts) { // solo legacy: stima prudente, mai definitiva
      if (concept.legacyStatus === "correct") return 0.45;
      if (concept.legacyStatus === "unstable") return 0.3;
      return 0.15;
    }
    const accuracy = cleanInt(concept.correct, 0, attempts) / attempts;
    const srs = isPlainObject(concept.srs) ? concept.srs : {};
    const intervalPart = Math.min(1, cleanInt(srs.intervalDays, 0, 365) / 14);
    const streakPart = Math.min(1, cleanInt(srs.streak, 0, 1000) / 3);
    const confidencePart = Math.min(1, (cleanInt(concept.confidenceSum, 0, 4 * attempts) / attempts) / 4);
    let score = 0.45 * accuracy + 0.2 * intervalPart + 0.2 * streakPart + 0.15 * confidencePart;
    score -= Math.min(0.15, cleanInt(srs.lapses, 0, 1000) * 0.03);
    if (attempts === 1) score = Math.min(score, 0.55);
    if (attempts === 2) score = Math.min(score, 0.72);
    if (concept.diagnosticOnly) score = Math.min(score, 0.45);
    return Math.max(0.02, Math.min(0.98, Math.round(score * 100) / 100));
  }

  function deriveConceptState(concept) {
    if (!isPlainObject(concept)) return "nuovo";
    const attempts = cleanInt(concept.attempts, 0, 100000);
    const srs = isPlainObject(concept.srs) ? concept.srs : {};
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


  function migrateState(value, nowIso = new Date().toISOString(), options = {}) {
    if (!isPlainObject(value)) throw new Error("Dati non validi.");
    const fromVersion = value.schemaVersion;
    if (!Number.isInteger(fromVersion) || fromVersion < MIN_SUPPORTED_SCHEMA_VERSION) {
      throw new Error("Dati di una versione precedente: non vengono importati né caricati. La partenza pulita è già avvenuta.");
    }
    const targetVersion = Number.isInteger(options.targetSchemaVersion)
      ? options.targetSchemaVersion : SCHEMA_VERSION;
    const steps = isPlainObject(options.migrations) ? options.migrations : SCHEMA_MIGRATIONS;
    // Normalizzazione profonda prima di tutto: nessuno stato malformato viene
    // conservato. I campi sconosciuti di una versione futura restano (con tetto
    // di dimensione) invece di essere buttati via.
    const { state: next } = sanitizeState(value, nowIso);
    Object.values(next.concepts).forEach((concept) => {
      ensureSrs(concept);
      concept.mastery = computeMasteryScore(concept);
    });
    // Passi versionati in ordine, mai distruttivi: ogni passo aggiunge o
    // trasforma, non cancella progressi. Se manca un passo si resta allo
    // schema raggiunto, senza inventare conversioni.
    let version = fromVersion;
    while (version < targetVersion && typeof steps[version] === "function") {
      steps[version](next, nowIso);
      next.schemaMigrations.push({
        from: version, to: version + 1, at: nowIso,
        appVersion: cleanString(options.appVersion, 40) || APP_VERSION
      });
      version += 1;
    }
    next.schemaVersion = Math.max(version, Math.min(fromVersion, targetVersion));
    if (fromVersion > targetVersion) next.schemaVersion = fromVersion;
    next.appVersion = cleanString(options.appVersion, 40) || APP_VERSION;
    next.updatedAt = nowIso;
    return trimStateToBudget(next).state;
  }

  /* Avvio dati P2.3.1 e versioni successive. Regole vincolanti:
     - progressi nuovi validi (schema >= 6) non vengono MAI azzerati;
     - se non esistono dati nuovi, i vecchi dati noti (<= P2.2.1) vengono
       rimossi una sola volta, ma SOLO dopo che la pagina ha caricato e
       verificato i contenuti e mostrato la Home (finalizeStoredCleanup):
       un caricamento contenuti fallito non distrugge nulla;
     - dati nuovi illeggibili/parziali senza copia valida: avviso umano,
       dato grezzo preservato, nessuna sovrascrittura silenziosa e
       salvataggio bloccato finché l'utente non ripristina una copia o
       ricomincia esplicitamente da zero;
     - migrazione rimandata (copia preventiva impossibile) o passo di
       migrazione mancante: l'archivio principale NON viene riscritto né
       normalizzato contro l'avviso; uso in memoria e salvataggio bloccato;
     - dati di una versione più recente non vengono sovrascritti né
       declassati da questa, nemmeno da una scheda vecchia rimasta aperta. */
  function initializeStoredState(storage, nowIso = new Date().toISOString(), options = {}) {
    const targetVersion = Number.isInteger(options.targetSchemaVersion)
      ? options.targetSchemaVersion : SCHEMA_VERSION;
    const appVersion = cleanString(options.appVersion, 40) || APP_VERSION;
    const steps = isPlainObject(options.migrations) ? options.migrations : SCHEMA_MIGRATIONS;
    const get = (key) => { try { return storage.getItem(key); } catch (_) { return null; } };
    const set = (key, value) => {
      try {
        storage.setItem(key, value);
        return storage.getItem(key) === value;
      } catch (_) { return false; }
    };
    const parseValid = (raw) => {
      if (!raw) return null;
      try {
        let parsed = JSON.parse(raw);
        // La copia di annullamento import è un involucro {state, ...}.
        if (isPlainObject(parsed) && isPlainObject(parsed.state)
            && !Number.isInteger(parsed.schemaVersion)) parsed = parsed.state;
        if (!isPlainObject(parsed) || !Number.isInteger(parsed.schemaVersion)
            || parsed.schemaVersion < MIN_SUPPORTED_SCHEMA_VERSION) return null;
        if (!validateStateShape(parsed).ok) return null;
        return parsed;
      } catch (_) { return null; }
    };
    const internalKeys = [...STORAGE_KEYS.snapshots, STORAGE_KEYS.snapshotMeta,
      STORAGE_KEYS.undo, STORAGE_KEYS.beforeMigration];
    const pendingCleanupFor = (invalidInternalKeys = []) => ({
      oldKeys: OLD_STORAGE_KEYS.filter((key) => get(key) !== null),
      invalidInternalKeys: [...new Set(invalidInternalKeys)]
    });
    const newerNotice = "I tuoi progressi sono stati salvati da una versione più recente dell’app: qui non vengono modificati. Apri l’app aggiornata per continuare.";
    const migrationDeferredNotice = "Aggiornamento dei progressi rimandato: non c’è abbastanza spazio per la copia di sicurezza. I tuoi progressi non sono stati modificati e in questa apertura non vengono salvati nuovi progressi: libera spazio o salva una copia fuori dal tablet, poi chiudi e riapri l’app.";
    const migrationIncompleteNotice = "Aggiornamento dei progressi non completato: manca un passaggio di conversione in questa versione dell’app. I tuoi progressi non sono stati modificati e in questa apertura non vengono salvati nuovi progressi: aggiorna l’app o chiedi aiuto, senza ricominciare da zero.";
    const saveFailedNotice = "Non riesco a salvare sul tablet (spazio insufficiente?): nessun dato è stato cancellato. Libera spazio, poi chiudi e riapri l’app.";
    const corruptNotice = "I progressi salvati su questo tablet non si riescono a leggere. Non ho cancellato né sovrascritto niente e non salvo nuovi progressi sopra: fai uno screenshot e chiedi aiuto, oppure ripristina una copia dei progressi. Solo se lo scegli tu, puoi ricominciare da zero.";

    // Prepara uno stato valido (principale o recuperato) per l'uso.
    const prepare = (parsed, raw, action) => {
      const previousAppVersion = cleanString(parsed.appVersion, 40) || null;
      const needsMigration = parsed.schemaVersion < targetVersion;
      let reachable = parsed.schemaVersion;
      while (reachable < targetVersion && typeof steps[reachable] === "function") reachable += 1;
      const migrationIncomplete = needsMigration && reachable < targetVersion;
      let migrationDeferred = false;
      if (needsMigration && !migrationIncomplete
          && !set(STORAGE_KEYS.beforeMigration, raw)) {
        migrationDeferred = true;
      }
      if (migrationDeferred || migrationIncomplete) {
        // Nessuna riscrittura/normalizzazione del principale contro l'avviso.
        // Se si stava recuperando da una copia interna e il principale è
        // assente/illeggibile, si ripristina il grezzo della copia così com'è.
        let restoredRaw = false;
        if (action === "recovered" && get(STORAGE_KEYS.main) !== raw) {
          restoredRaw = set(STORAGE_KEYS.main, raw);
        }
        const state = migrateState(parsed, nowIso,
          { ...options, targetSchemaVersion: parsed.schemaVersion });
        return {
          state,
          action: migrationIncomplete ? "migration-incomplete" : "migration-deferred",
          removedOldKeys: 0, pendingCleanup: null, blockSave: true,
          restoredRaw,
          problem: { kind: migrationIncomplete ? "migration-incomplete" : "migration-deferred" },
          notice: migrationIncomplete ? migrationIncompleteNotice : migrationDeferredNotice
        };
      }
      const state = migrateState(parsed, nowIso, { ...options, targetSchemaVersion: targetVersion });
      const updated = previousAppVersion && previousAppVersion !== appVersion;
      if (updated) state.settings.lastSeenAppVersion = appVersion;
      const mustWrite = action === "recovered" || needsMigration || updated;
      let written = true;
      if (mustWrite) written = set(STORAGE_KEYS.main, JSON.stringify(state));
      if (!written) {
        return {
          state, action: action === "recovered" ? "recovered-unsaved" : action,
          removedOldKeys: 0, pendingCleanup: null, blockSave: false, notice: saveFailedNotice
        };
      }
      let notice = null;
      if (action === "recovered") notice = "Progressi recuperati dalla copia interna. Quando puoi, salva una copia dei progressi fuori dal tablet (Progressi).";
      else if (updated) notice = "App aggiornata. I tuoi progressi sono stati conservati.";
      return {
        state,
        action: needsMigration && action === "loaded" ? "migrated" : action,
        // Rimozione vecchie chiavi rimandata a contenuti verificati + Home.
        removedOldKeys: 0, pendingCleanup: pendingCleanupFor(),
        blockSave: false, notice
      };
    };

    const mainRaw = get(STORAGE_KEYS.main);
    const main = parseValid(mainRaw);
    if (main) {
      if (main.schemaVersion > targetVersion) {
        return {
          state: migrateState(main, nowIso, options), action: "newer-preserved",
          removedOldKeys: 0, pendingCleanup: null, blockSave: true,
          problem: { kind: "future", schemaVersion: main.schemaVersion },
          notice: newerNotice
        };
      }
      return prepare(main, mainRaw, "loaded");
    }

    // Recupero da copie interne anche se il principale manca del tutto:
    // copie rotanti, copia prima aggiornamento, copia annulla import.
    const candidateKeys = [
      ...STORAGE_KEYS.snapshots.map((key, index) => ({ key, priority: index })),
      { key: STORAGE_KEYS.beforeMigration, priority: 2 },
      { key: STORAGE_KEYS.undo, priority: 3 }
    ];
    const candidates = candidateKeys
      .map(({ key, priority }) => {
        const raw = get(key);
        const parsed = parseValid(raw);
        return parsed ? { key, priority, raw, parsed } : null;
      })
      .filter(Boolean)
      .sort((a, b) => String(b.parsed.updatedAt || "").localeCompare(String(a.parsed.updatedAt || ""))
        || a.priority - b.priority);
    const future = candidates.find((c) => c.parsed.schemaVersion > targetVersion);
    if (future) {
      return {
        state: migrateState(future.parsed, nowIso, options), action: "newer-preserved",
        removedOldKeys: 0, pendingCleanup: null, blockSave: true,
        problem: { kind: "future", schemaVersion: future.parsed.schemaVersion },
        notice: newerNotice
      };
    }
    if (candidates.length) {
      const best = candidates[0];
      if (mainRaw && !main) {
        // Grezzo illeggibile preservato per diagnosi prima del recupero.
        const previousCorrupt = get(`${STORAGE_KEYS.main}_corrupt_backup`);
        if (previousCorrupt && previousCorrupt !== mainRaw) {
          set(`${STORAGE_KEYS.main}_corrupt_backup_prev`, previousCorrupt);
        }
        if (previousCorrupt !== mainRaw) set(`${STORAGE_KEYS.main}_corrupt_backup`, mainRaw);
      }
      return prepare(best.parsed, best.raw, "recovered");
    }

    // Nessuna copia valida. Distinguere "dati nuovi mai esistiti" (partenza
    // pulita) da "dati nuovi illeggibili" (mai azzeramento silenzioso).
    const corruptKeys = [];
    if (mainRaw) corruptKeys.push(STORAGE_KEYS.main);
    internalKeys.forEach((key) => { if (get(key)) corruptKeys.push(key); });
    [`${STORAGE_KEYS.main}_corrupt_backup`, `${STORAGE_KEYS.main}_corrupt_backup_prev`]
      .forEach((key) => { if (get(key)) corruptKeys.push(key); });
    if (corruptKeys.length) {
      // Preserva il grezzo principale anche in copia diagnosi; il principale
      // resta comunque intatto sul posto finché l'utente non sceglie.
      let rawPreserved = true;
      if (mainRaw) {
        const previousCorrupt = get(`${STORAGE_KEYS.main}_corrupt_backup`);
        if (previousCorrupt && previousCorrupt !== mainRaw) {
          set(`${STORAGE_KEYS.main}_corrupt_backup_prev`, previousCorrupt);
        }
        if (previousCorrupt !== mainRaw) {
          rawPreserved = set(`${STORAGE_KEYS.main}_corrupt_backup`, mainRaw)
            || get(STORAGE_KEYS.main) === mainRaw;
        }
      }
      return {
        state: createEmptyState(nowIso), action: "corrupt-preserved",
        removedOldKeys: 0, pendingCleanup: null, blockSave: true,
        problem: { kind: "corrupt", keys: corruptKeys, rawPreserved },
        notice: corruptNotice
      };
    }

    // Partenza pulita automatica, una sola volta. Prima si scrive e si
    // verifica il nuovo archivio; le vecchie chiavi si rimuovono solo in
    // finalizeStoredCleanup, dopo contenuti verificati e Home mostrata.
    // Se la scrittura fallisce non si cancella nulla.
    const state = createEmptyState(nowIso);
    state.schemaVersion = targetVersion;
    state.appVersion = appVersion;
    state.settings.cleanStartVersion = CLEAN_START_VERSION;
    state.settings.cleanStartAt = nowIso;
    state.settings.lastSeenAppVersion = appVersion;
    state.gamification.migratedXpAt = nowIso;
    if (!set(STORAGE_KEYS.main, JSON.stringify(state))) {
      return {
        state, action: "clean-start-failed", removedOldKeys: 0,
        pendingCleanup: pendingCleanupFor(internalKeys),
        blockSave: false, notice: saveFailedNotice
      };
    }
    return {
      state, action: "clean-start", removedOldKeys: 0,
      pendingCleanup: pendingCleanupFor(internalKeys),
      blockSave: false, notice: null
    };
  }

  /* Rimozione vecchie chiavi SOLO dopo contenuti caricati/verificati e Home
     mostrata. Riverifica che il nuovo archivio principale sia valido prima
     di rimuovere qualsiasi cosa: altrimenti non tocca nulla. */
  function finalizeStoredCleanup(storage, pendingCleanup) {
    const pending = isPlainObject(pendingCleanup) ? pendingCleanup : {};
    const oldKeys = Array.isArray(pending.oldKeys)
      ? pending.oldKeys.filter((key) => OLD_STORAGE_KEYS.includes(key)) : [];
    const invalidInternalKeys = Array.isArray(pending.invalidInternalKeys)
      ? pending.invalidInternalKeys.filter((key) => [...STORAGE_KEYS.snapshots,
        STORAGE_KEYS.snapshotMeta, STORAGE_KEYS.undo,
        STORAGE_KEYS.beforeMigration].includes(key)) : [];
    let mainRaw = null;
    try { mainRaw = storage.getItem(STORAGE_KEYS.main); } catch (_) { mainRaw = null; }
    let mainValid = false;
    try {
      const parsed = mainRaw ? JSON.parse(mainRaw) : null;
      mainValid = isPlainObject(parsed)
        && Number.isInteger(parsed.schemaVersion)
        && parsed.schemaVersion >= MIN_SUPPORTED_SCHEMA_VERSION
        && parsed.schemaVersion <= SCHEMA_VERSION
        && validateStateShape(parsed).ok;
    } catch (_) { mainValid = false; }
    if (!mainValid) return { ok: false, removedOldKeys: 0, failedKeys: [...oldKeys, ...invalidInternalKeys] };
    let removedOldKeys = 0;
    const failedKeys = [];
    oldKeys.forEach((key) => {
      try {
        const existed = storage.getItem(key) !== null;
        storage.removeItem(key);
        if (storage.getItem(key) !== null) { failedKeys.push(key); return; }
        if (existed) removedOldKeys += 1;
      } catch (_) { failedKeys.push(key); }
    });
    invalidInternalKeys.forEach((key) => {
      try {
        storage.removeItem(key);
        if (storage.getItem(key) !== null) failedKeys.push(key);
      } catch (_) { failedKeys.push(key); }
    });
    return { ok: failedKeys.length === 0, removedOldKeys, failedKeys };
  }

  /* Ricomincia da zero atomico: prima scrive e verifica il nuovo stato
     vuoto, solo dopo rimuove copie/vecchie chiavi. A qualsiasi fallimento
     tenta il rollback completo allo stato precedente in memoria. */
  function resetStoredState(storage, nowIso = new Date().toISOString(), options = {}) {
    const empty = createEmptyState(nowIso);
    empty.schemaVersion = Number.isInteger(options.targetSchemaVersion)
      ? options.targetSchemaVersion : SCHEMA_VERSION;
    empty.appVersion = cleanString(options.appVersion, 40) || APP_VERSION;
    empty.settings.cleanStartVersion = CLEAN_START_VERSION;
    empty.settings.cleanStartAt = nowIso;
    empty.settings.lastSeenAppVersion = empty.appVersion;
    empty.gamification.migratedXpAt = nowIso;
    const removeKeys = [...STORAGE_KEYS.snapshots, STORAGE_KEYS.snapshotMeta,
      STORAGE_KEYS.undo, STORAGE_KEYS.beforeMigration,
      `${STORAGE_KEYS.main}_corrupt_backup`, `${STORAGE_KEYS.main}_corrupt_backup_prev`,
      ...OLD_STORAGE_KEYS];
    const allKeys = [STORAGE_KEYS.main, ...removeKeys];
    const previous = new Map();
    allKeys.forEach((key) => {
      try { previous.set(key, storage.getItem(key)); } catch (_) { previous.set(key, null); }
    });
    const serialized = JSON.stringify(empty);
    try {
      storage.setItem(STORAGE_KEYS.main, serialized);
      if (storage.getItem(STORAGE_KEYS.main) !== serialized) {
        throw new Error("Verifica scrittura nuovo stato non riuscita.");
      }
      removeKeys.forEach((key) => {
        storage.removeItem(key);
        if (storage.getItem(key) !== null) throw new Error(`Rimozione non riuscita: ${key}`);
      });
      return { ok: true, state: empty, removedKeys: removeKeys.length, rolledBack: false };
    } catch (error) {
      let rolledBack = true;
      allKeys.forEach((key) => {
        const before = previous.get(key);
        try {
          const current = storage.getItem(key);
          if (current === before) return;
          if (before === null) storage.removeItem(key);
          else storage.setItem(key, before);
          if (storage.getItem(key) !== before) rolledBack = false;
        } catch (_) { rolledBack = false; }
      });
      return { ok: false, state: null, removedKeys: 0, rolledBack, error: String(error && error.message || error) };
    }
  }

  function dueConcepts(state, questions, todayKey) {
    const byConcept = new Map(questions.map((q) => [q.conceptId, q]));
    return Object.values((state && state.concepts) || {})
      .filter((c) => isPlainObject(c) && typeof c.conceptId === "string" && isPlainObject(c.srs) && isValidDateKey(c.srs.dueDate) && diffDateKeys(c.srs.dueDate, todayKey) >= 0 && byConcept.has(c.conceptId))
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
    const byId = new Map((Array.isArray(questions) ? questions : []).filter(isPlainObject).map((q) => [q.id, q]));
    const bySubject = {};
    (Array.isArray(attempts) ? attempts : []).filter(isPlainObject).forEach((a) => {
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
    const safeAttempts = (Array.isArray(attempts) ? attempts : []).filter(isPlainObject);
    const total = safeAttempts.length;
    const correct = safeAttempts.filter((a) => a.correct).length;
    return { total, correct, bySubject: rows, note: "Prova iniziale orientativa: non è un esame." };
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
    const caseReviews = (state.caseReviews || []).filter(isPlainObject);
    const lastCaseAt = {};
    caseReviews.forEach((r) => { if (r.caseId) lastCaseAt[r.caseId] = r.reviewedAt; });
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
    const safe = isPlainObject(state) ? state : {};
    const add = (iso) => { const k = romeDateKey(iso); if (k) keys.add(k); };
    (safe.attempts || []).filter(isPlainObject).forEach((a) => add(a.answeredAt));
    (safe.missions || []).filter(isPlainObject).forEach((m) => {
      if (isValidDateKey(m.dateKey)) keys.add(m.dateKey);
      add(m.completedAt);
    });
    (safe.caseReviews || []).filter(isPlainObject).forEach((r) => add(r.reviewedAt));
    (safe.oralSessions || []).filter(isPlainObject).forEach((o) => add(o.completedAt || o.startedAt));
    (safe.oralSimulations || []).filter(isPlainObject).forEach((o) => add(o.completedAt || o.startedAt));
    (safe.branchingCaseRuns || []).filter(isPlainObject).forEach((r) => add(r.completedAt || r.startedAt));
    (safe.simulations || []).filter(isPlainObject).forEach((sim) => add(sim.submittedAt));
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

  function computeStats(state, questions, cases, todayKey, options = {}) {
    const published = questions.filter((q) => q.reviewStatus === "verificato");
    const stateCounts = Object.fromEntries(MASTERY_STATES.map((s) => [s, 0]));
    const bySubject = {}; const byTopic = {};
    published.forEach((q) => {
      const rawConcept = (state.concepts || {})[q.conceptId];
      const c = isPlainObject(rawConcept) ? rawConcept : null;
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
    const scoredAttempts = (state.attempts || []).filter((a) => isPlainObject(a) && !a.diagnostic && !a.immediateRetry);
    const accuracyOf = (arr) => arr.length ? Math.round((arr.filter((a) => a.correct).length / arr.length) * 100) / 100 : null;
    const recent = scoredAttempts.slice(-30);
    const calibration = [1, 2, 3, 4].map((confidence) => {
      const arr = scoredAttempts.filter((a) => Number(a.confidence) === confidence);
      return { confidence, total: arr.length, accuracy: accuracyOf(arr) };
    });
    const confident = scoredAttempts.filter((a) => Number(a.confidence) >= 3);
    const calibrationNote = confident.length >= 8 && accuracyOf(confident) < 0.65
      ? "Tendi a sentirti più sicuro di quanto sei: rallenta sulle domande insidiose e verifica la fonte."
      : confident.length >= 8 && accuracyOf(confident) >= 0.85
        ? "Buona calibrazione: quando ti senti sicuro, di solito hai ragione."
        : "Dati di calibrazione ancora insufficienti.";
    const sims = (state.simulations || []).filter(isPlainObject);
    const simScores = sims.map((s) => (isPlainObject(s.result) && Number.isFinite(Number(s.result.score)) ? Number(s.result.score) : null)).filter((v) => v !== null);
    const simPercents = sims.map((s) => {
      if (!isPlainObject(s.result)) return null;
      const max = Number(s.result.maxScore);
      const score = Number(s.result.score);
      if (Number.isFinite(max) && max > 0 && Number.isFinite(score)) return score / max;
      const percent = Number(s.result.percentOfMax);
      return Number.isFinite(percent) ? percent : null;
    }).filter((v) => v !== null);
    // Readiness ancorata al profilo scelto (soglia/massimo), non a 21/17 fissi:
    // con un profilo ufficiale diverso le fasce si spostano di conseguenza.
    const profile = isPlainObject(options) ? (options.profile || options) : null;
    const passingRatio = profile && Number(profile.questionCount) > 0 && Number(profile.pointsCorrect) > 0
      ? Math.min(1, Math.max(0.1, Number(profile.passingScore) / (Number(profile.questionCount) * Number(profile.pointsCorrect))))
      : 21 / 30;
    const nearRatio = Math.max(0, passingRatio - 4 / 30);
    const recentSimPercent = simPercents.length
      ? simPercents.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, simPercents.length) : null;
    const coverage = published.length ? (published.length - stateCounts.nuovo) / published.length : 0;
    const consolidatedRate = published.length ? (stateCounts.consolidato + stateCounts.padroneggiato) / published.length : 0;
    let readiness;
    if (scoredAttempts.length < 20 && coverage < 0.3) readiness = { level: "dati-insufficienti", label: "Troppo presto per una stima", detail: "Fai le prime lezioni: per ora non ci sono abbastanza dati." };
    else if (simPercents.length >= 2 && recentSimPercent >= passingRatio && consolidatedRate >= 0.4) readiness = { level: "consolidato", label: "Buone prove scritte recenti", detail: "Prove recenti sopra la soglia e molte domande incontrate: continua con ripassi e casi." };
    else if (simPercents.length >= 2 && recentSimPercent >= passingRatio) readiness = { level: "sopra-soglia", label: "Sopra la soglia nelle prove", detail: "Bene nelle prove scritte: rinforza le domande da rivedere prima di fidarti del punteggio." };
    else if (simPercents.length >= 1 && simPercents[simPercents.length - 1] >= nearRatio) readiness = { level: "vicino", label: "Vicino alla soglia", detail: "Ultima prova scritta vicina alla soglia: lavora sugli argomenti da rinforzare." };
    else readiness = { level: "in-costruzione", label: "Base in costruzione", detail: "Stai avanzando: continua con lezioni e ripassi quando puoi." };
    const weekStart = startOfWeekKey(todayKey);
    const weekAttempts = (state.attempts || []).filter((a) => { if (!isPlainObject(a)) return false; const k = romeDateKey(a.answeredAt); return k && diffDateKeys(weekStart, k) >= 0 && diffDateKeys(k, addDaysToDateKey(weekStart, 6)) >= 0; });
    const weekMinutes = Math.round(weekAttempts.reduce((sum, a) => sum + cleanInt(a.durationMs, 0, 3600000), 0) / 60000);
    const streak = computeStudyStreak(state, todayKey, state.profile ? state.profile.weeklyGoalDays : 6);
    return {
      total: published.length, stateCounts, bySubject: Object.values(bySubject), weakTopics,
      accuracyHistorical: accuracyOf(scoredAttempts), accuracyRecent: accuracyOf(recent),
      attemptsScored: scoredAttempts.length, calibration, calibrationNote,
      simulations: { count: sims.length, scores: simScores, percents: simPercents, passingRatio, lastScore: simScores.length ? simScores[simScores.length - 1] : null, lastPercent: simPercents.length ? simPercents[simPercents.length - 1] : null },
      coverage: Math.round(coverage * 100) / 100, consolidatedRate: Math.round(consolidatedRate * 100) / 100,
      readiness, week: { start: weekStart, attempts: weekAttempts.length, minutes: weekMinutes, ...streak },
      due: planReviewQueue(state, published, todayKey, (MISSION_PRESETS[state.profile ? state.profile.dailyGoalMinutes : 15] || MISSION_PRESETS[15]).reviews),
      casesReviewed: new Set((state.caseReviews || []).filter(isPlainObject).map((r) => r.caseId).filter(Boolean)).size, casesTotal: (cases || []).length
    };
  }

  function buildStudyPlan(state, questions, todayKey) {
    const minutes = SESSION_MINUTES.includes(Number(state.profile.preferredSessionMinutes || state.profile.dailyGoalMinutes)) ? Number(state.profile.preferredSessionMinutes || state.profile.dailyGoalMinutes) : 15;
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
    if (state.activeMission && state.activeMission.status === "in-progress") nextAction = { kind: "resume-mission", label: "CONTINUA", detail: "La sessione è salvata sul dispositivo: continui da dove eri rimasto." };
    else if (state.activeDiagnosis && state.activeDiagnosis.status === "in-progress") nextAction = { kind: "resume-diagnosis", label: "Continua", detail: "Prova iniziale facoltativa già iniziata: puoi finirla o saltarla." };
    else if (!(state.diagnostics || []).length && stats.attemptsScored < 10) nextAction = { kind: "diagnosis", label: "Prova iniziale facoltativa (14 attività)", detail: "Aiuta a impostare i ripassi. Puoi saltarla." };
    else if (stats.due.totalDue > 0) nextAction = { kind: "mission", label: `Sessione libera (${minutes} minuti)`, detail: `${stats.due.totalDue} ripassi in scadenza${stats.due.deferred.length ? `, ${stats.due.deferred.length} redistribuiti nei prossimi giorni senza accumulo punitivo` : ""}.` };
    else if (stats.week.restDayEarned) nextAction = { kind: "rest", label: "Sessione libera facoltativa", detail: "Puoi fermarti o studiare ancora quando vuoi: nessun programma da rispettare." };
    else nextAction = { kind: "mission", label: `Studia ${minutes} minuti`, detail: "Domande nuove, ripassi e un caso pratico." };
    return { minutes, weeklyGoalDays, targetDate, daysToTarget, studyDaysToTarget, remainingConcepts: remaining, suggestedNewPerDay, week, nextAction, weeklyMinutes: minutes * weeklyGoalDays };
  }

  /* Schema lessons retrocompatibile:
     { version, manual:{title, sections:[{id,title,items[]|body, subject?, conceptIds?, questionIds?, caseIds?}]},
       dispense:[{id,title,file,subject?,description?,sections?:[{id|anchor,title,page?,summary?,conceptIds?,questionIds?,caseIds?}]}],
       lessons?:[{id,title,subject?,file?,sections:[...]}] }
     Tutti i campi con ? sono opzionali: senza, si usa il fallback per materia. Supporta 5-7+ dispense. */

  function normalizeLessons(lessons) {
    const doc = isPlainObject(lessons) ? lessons : {};
    const idArray = (value) => (Array.isArray(value) ? value.slice(0, 1000).map((v) => cleanId(v)).filter(Boolean) : []);
    const manualSections = ((doc.manual && Array.isArray(doc.manual.sections) ? doc.manual.sections : [])
      .filter(isPlainObject)).map((s, i) => ({
      id: cleanId(s.id || s.anchor) || `prontuario-${i + 1}`,
      anchor: cleanId(s.anchor || s.id) || `prontuario-${i + 1}`,
      title: cleanString(s.title, 300) || `Sezione ${i + 1}`,
      items: Array.isArray(s.items) ? cleanStringArray(s.items, 200, 1000) : (s.body ? [cleanString(s.body, 2000)] : []),
      subject: cleanString(s.subject, 40) || null,
      conceptIds: idArray(s.conceptIds),
      questionIds: idArray(s.questionIds),
      caseIds: idArray(s.caseIds)
    }));
    const normalizeSections = (sections) => (Array.isArray(sections) ? sections.filter(isPlainObject) : []).map((s, i) => ({
      id: cleanId(s.id || s.anchor) || `sezione-${i + 1}`,
      anchor: cleanId(s.anchor || s.id) || `sezione-${i + 1}`,
      title: cleanString(s.title, 300) || `Sezione ${i + 1}`,
      page: Number.isInteger(s.page) && s.page > 0 && s.page <= 10000 ? s.page : null,
      summary: cleanString(s.summary, 1000),
      body: cleanString(s.body || s.text, 9000),
      items: Array.isArray(s.items) ? cleanStringArray(s.items, 200, 1000) : (s.body ? [cleanString(s.body, 2000)] : []),
      subject: cleanString(s.subject, 40) || null,
      conceptIds: idArray(s.conceptIds),
      questionIds: idArray(s.questionIds),
      caseIds: idArray(s.caseIds)
    }));
    const normalizeDispensa = (d, i, prefix) => ({
      id: cleanId(d.id) || `${prefix}-${i + 1}`,
      title: cleanString(d.title, 300) || `Dispensa ${i + 1}`,
      file: safeUrl(d.file),
      subject: cleanString(d.subject, 40) || null,
      description: cleanString(d.description, 1000),
      sections: normalizeSections(d.sections)
    });
    const dispense = (Array.isArray(doc.dispense) ? doc.dispense.filter(isPlainObject) : [])
      .map((d, i) => normalizeDispensa(d, i, "dispensa"));
    const extraLessons = (Array.isArray(doc.lessons) ? doc.lessons.filter(isPlainObject) : [])
      .map((d, i) => normalizeDispensa(d, i, "lezione"));
    return {
      version: cleanInt(doc.version, 0, 99, 1),
      manualTitle: cleanString(doc.manual && doc.manual.title, 300) || "Prontuario rapido unico",
      manualSections, dispense, lessons: extraLessons
    };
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



  /* ---- P2.2.1: percorso libero per turnista ----
     Le 43 sezioni delle dispense sono le lezioni. Nessun calendario obbligatorio:
     una lezione si inizia, si interrompe e si riprende in qualunque momento.
     Completamento lezione (criteri pubblici e testabili):
       1) conferma esplicita di aver studiato la sezione (aprire il PDF non basta);
       2) almeno il 70% dei concetti collegati affrontati in domande;
       3) almeno il 60% dei concetti affrontati con almeno una risposta corretta;
       4) casi collegati svolti: 1 se pochi, fino a 3 se la lezione ne ha molti
          (20% arrotondato per eccesso, minimo 1, massimo 3).
     Se i criteri sono raggiunti ma oltre il 25% dei concetti è fragile/da
     verificare, la lezione è "da consolidare", non pienamente completata.
     Percentuale corso = 50% lezioni + 35% concetti consolidati/padroneggiati
     + 15% casi svolti (senza casi: 60/40). È completamento del percorso,
     non una previsione di prontezza all'esame. */
  const COURSE_SUBJECTS = ["tulps", "penale", "tuel", "amministrativo", "privacy", "inglese", "informatica"];
  const LESSON_STATUS_LABELS = {
    "da-iniziare": "Da iniziare",
    "in-corso": "In corso",
    "completata": "Completata",
    "da-consolidare": "Quasi completata"
  };


  function englishTextInfo(text) {
    const value = cleanString(text, 2000);
    const lower = ` ${value.toLowerCase()} `;
    const italianHits = [" quale ", " cosa ", " significa", " devi ", " scegli", " frase", " cartello", " domanda", " traduci", " completa", " che ora", " dove ", " perché", " indica", " seleziona", " visitatore", " ufficio", " documento", " bagaglio", " area riservata", " uscita", " ingresso", " piano terra", " vietato", " consentito", " appuntamento", " municipio", " farmacia", " semaforo", " maniglia", " ascensore", " pagamento", " ricevuta", " chiave", " pass identificativo", " che cos'è", " che cosa", " cosa devono", " quando può", " chi può", " dove si trova", " cosa sta", " dialogo", " telefonata", " avviso", " cartello:", " una visitatrice", " in reception ti", " in un edificio", " su un pulsante", " che ora è"]
      .filter((word) => lower.includes(word)).length;
    const englishHits = [" the ", " what ", " where ", " when ", " which ", " please", " you ", " your ", " is ", " are ", " do ", " does ", " can ", " could ", " should ", " must ", " visitor", " office", " morning", " left", " right", " straight", " appointment", " passport", " badge", " smoking", " queue", " pull", " push", " restricted", " authorized", " unattended", " bag", " exit", " keep clear", " half", " past", " nine", " ground", " floor", " operation", " lost", " child", " opening", " hours", " monday", " quarter", " eleven", " entry", " except", " emergency", " vehicles", " case", " fire", " break", " glass", " reception", " cctv"]
      .filter((word) => lower.includes(word)).length;
    return { lang: italianHits >= 2 ? "it" : (englishHits > italianHits ? "en" : "it"), englishHits, italianHits };
  }
  function englishStemInfo(question) {
    const stem = cleanString(isPlainObject(question) ? question.stem : question, 2000);
    const info = englishTextInfo(stem);
    const quoted = [...stem.matchAll(/[“«"]([^”»"]{2,300})[”»"]/g)].map((m) => m[1].trim())
      .filter((part) => englishTextInfo(part).lang === "en");
    const ttsText = info.lang === "en" ? stem : quoted.join(". ");
    return { stemLang: info.lang, ttsText, hasEnglishAudio: Boolean(ttsText), quotedEnglish: quoted };
  }

  function buildCoursePath(lessons, questions = [], cases = []) {
    const norm = normalizeLessons(lessons);
    const questionById = new Map((questions || []).map((q) => [q.id, q]));
    const caseById = new Map((cases || []).map((c) => [c.id, c]));
    const path = [];
    norm.dispense.forEach((dispensa, dispensaIndex) => {
      dispensa.sections.forEach((section, sectionIndex) => {
        let questionIds = section.questionIds.filter((id) => questionById.has(id));
        let conceptIds = section.conceptIds.slice();
        let caseIds = section.caseIds.filter((id) => caseById.has(id));
        if (!questionIds.length) {
          questionIds = (questions || []).filter((q) => q.lessonRef === `${dispensa.id}#${section.id}`).map((q) => q.id);
        }
        if (!conceptIds.length) {
          conceptIds = questionIds.map((id) => questionById.get(id)?.conceptId).filter(Boolean);
        }
        if (!caseIds.length) {
          caseIds = (cases || []).filter((c) => c.lessonRef === `${dispensa.id}#${section.id}`).map((c) => c.id);
        }
        path.push({
          lessonId: section.id,
          dispensaId: dispensa.id,
          dispensaTitle: dispensa.title,
          subject: dispensa.subject || section.subject || COURSE_SUBJECTS[dispensaIndex] || "operativo",
          order: path.length + 1,
          dispensaOrder: dispensaIndex + 1,
          sectionOrder: sectionIndex + 1,
          title: section.title,
          summary: section.summary || "",
          body: section.body || "",
          page: section.page,
          file: dispensa.file,
          href: dispensa.file ? dispensa.file + (section.page ? `#page=${section.page}` : "") : null,
          conceptIds: [...new Set(conceptIds)],
          questionIds: [...new Set(questionIds)],
          caseIds: [...new Set(caseIds)]
        });
      });
    });
    return path;
  }

  function caseOutcomeOfReview(review) {
    if (!isPlainObject(review)) return null;
    if (["seen", "attempted", "completed", "review"].includes(review.outcome)) return review.outcome;
    if (review.revealedBeforeAttempt && review.attempted !== true) return "seen";
    if (review.rating === "Da ripassare") return "review";
    if (["Quasi: punti mancanti", "Sicuro, so spiegarlo"].includes(review.rating)) return "completed";
    return "attempted";
  }
  function caseStatusById(state) {
    const rank = { seen: 1, attempted: 2, review: 3, completed: 4 };
    const out = new Map();
    const put = (caseId, outcome) => {
      if (!caseId || !outcome) return;
      if (!out.has(caseId) || rank[outcome] > rank[out.get(caseId)]) out.set(caseId, outcome);
    };
    (state?.caseReviews || []).filter(isPlainObject).forEach((r) => put(r.caseId, caseOutcomeOfReview(r)));
    (state?.branchingCaseRuns || []).filter(isPlainObject).forEach((r) => {
      if (!r.caseId) return;
      if (r.status !== "completed") { if ((r.steps || []).length) put(r.caseId, "attempted"); return; }
      const percent = Number(r.result?.percent);
      const critical = cleanInt(r.result?.criticalCount, 0, 50) || (r.criticalErrors || []).length;
      put(r.caseId, percent >= 0.6 && critical === 0 ? "completed" : "review");
    });
    return out;
  }
  function completedCaseIds(state) {
    return new Set([...caseStatusById(state).entries()].filter(([, outcome]) => outcome === "completed").map(([id]) => id));
  }
  function attemptedCaseIds(state) {
    return new Set([...caseStatusById(state).entries()].filter(([, outcome]) => outcome !== "seen").map(([id]) => id));
  }

  function conceptAttempted(concept) {
    return Boolean(concept && ((concept.attempts || 0) > 0 || (concept.legacyCorrect || 0) > 0 || (concept.legacyWrong || 0) > 0));
  }
  function conceptCorrectEvidence(concept) {
    return Boolean(concept && ((concept.correct || 0) > 0 || (concept.legacyCorrect || 0) > 0));
  }
  function conceptConsolidated(concept) {
    if (!concept) return false;
    const st = MASTERY_STATES.includes(concept.state) ? concept.state : deriveConceptState(concept);
    return st === "consolidato" || st === "padroneggiato";
  }
  function conceptFragile(concept) {
    if (!concept || conceptConsolidated(concept)) return false;
    const st = MASTERY_STATES.includes(concept.state) ? concept.state : deriveConceptState(concept);
    // needsReview indica solo un ripasso ravvicinato programmato: una risposta
    // corretta con sicurezza 1-3 non è di per sé fragilità e non blocca la lezione.
    return st === "fragile" || st === "da-verificare"
      || ["wrong", "legacy-wrong", "legacy-unstable"].includes(concept.lastOutcome);
  }
  function conceptShortReview(concept) {
    return Boolean(concept && concept.needsReview === true && !conceptFragile(concept));
  }

  function computeLessonProgress(state, lessons, questions = [], cases = []) {
    const safeState = isPlainObject(state) ? state : {};
    const records = sanitizeLessonProgress(safeState.lessonProgress);
    const caseStatuses = caseStatusById(safeState);
    const doneCases = new Set([...caseStatuses.entries()].filter(([, o]) => o === "completed").map(([id]) => id));
    const attemptsByConcept = new Map();
    (safeState.attempts || []).filter(isPlainObject).forEach((a) => {
      if (!a.conceptId) return;
      const prev = attemptsByConcept.get(a.conceptId);
      if (!prev || String(a.answeredAt || "") > String(prev || "")) attemptsByConcept.set(a.conceptId, a.answeredAt || null);
    });
    const caseActivity = new Map();
    [...(safeState.caseReviews || []), ...(safeState.branchingCaseRuns || [])].filter(isPlainObject).forEach((r) => {
      if (!r.caseId) return;
      const at = r.reviewedAt || r.completedAt || r.startedAt || null;
      if (!caseActivity.has(r.caseId) || String(at || "") > String(caseActivity.get(r.caseId) || "")) caseActivity.set(r.caseId, at);
    });
    return buildCoursePath(lessons, questions, cases).map((lesson) => {
      const record = records[lesson.lessonId] || null;
      const concepts = lesson.conceptIds.map((id) => (safeState.concepts || {})[id] || null);
      const totalConcepts = lesson.conceptIds.length;
      const attempted = concepts.filter(conceptAttempted).length;
      const correctEvidence = concepts.filter(conceptCorrectEvidence).length;
      const consolidated = concepts.filter(conceptConsolidated).length;
      const fragile = concepts.filter(conceptFragile).length;
      const shortReview = concepts.filter(conceptShortReview).length;
      const neverSeen = concepts.filter((c) => !c || (!conceptAttempted(c) && !c.seenAt && (!c.state || c.state === "nuovo"))).length;
      const consolidating = concepts.filter((c) => c && conceptAttempted(c) && !conceptConsolidated(c) && !conceptFragile(c)).length;
      const seen = concepts.filter((c) => c && (conceptAttempted(c) || c.seenAt || (c.state && c.state !== "nuovo"))).length;
      const casesDone = lesson.caseIds.filter((id) => doneCases.has(id)).length;
      const casesAttempted = lesson.caseIds.filter((id) => ["attempted", "review", "completed"].includes(caseStatuses.get(id))).length;
      const casesReview = lesson.caseIds.filter((id) => caseStatuses.get(id) === "review").length;
      const casesSeen = lesson.caseIds.filter((id) => caseStatuses.has(id)).length;
      const casesSeenOnly = lesson.caseIds.filter((id) => caseStatuses.get(id) === "seen").length;
      const requiredCoverage = totalConcepts ? Math.ceil(totalConcepts * 0.7) : 0;
      const requiredCorrect = attempted ? Math.ceil(attempted * 0.6) : 0;
      const requiredCases = lesson.caseIds.length
        ? Math.min(3, Math.max(1, Math.ceil(lesson.caseIds.length * 0.2))) : 0;
      const confirmed = Boolean(record && record.studyConfirmedAt);
      const criteria = {
        confirmed,
        coverage: attempted >= requiredCoverage,
        correctEvidence: attempted > 0 && correctEvidence >= requiredCorrect,
        cases: casesDone >= requiredCases
      };
      const criteriaMet = Object.values(criteria).every(Boolean);
      const fragileRatio = totalConcepts ? fragile / totalConcepts : 0;
      const hasActivity = Boolean(record && (record.viewedAt || record.startedAt || record.studyConfirmedAt || record.lastActivityAt))
        || attempted > 0 || casesSeen > 0 || seen > 0;
      let status = "da-iniziare";
      if (criteriaMet && fragileRatio > 0.25) status = "da-consolidare";
      else if (criteriaMet) status = "completata";
      else if (hasActivity) status = "in-corso";
      const coveragePart = requiredCoverage ? Math.min(1, attempted / requiredCoverage) : 1;
      const correctPart = requiredCorrect ? Math.min(1, correctEvidence / requiredCorrect) : 0;
      const casePart = requiredCases ? Math.min(1, casesDone / requiredCases) : 1;
      const progressFraction = Math.round((0.2 * (confirmed ? 1 : 0)
        + (requiredCases ? 0.5 : 0.6) * coveragePart
        + 0.2 * correctPart
        + (requiredCases ? 0.1 : 0) * casePart) * 1000) / 1000;
      const activityDates = [
        record?.lastActivityAt, record?.studyConfirmedAt, record?.startedAt, record?.viewedAt,
        ...lesson.conceptIds.map((id) => attemptsByConcept.get(id)),
        ...lesson.caseIds.map((id) => caseActivity.get(id))
      ].filter(Boolean).sort();
      return {
        ...lesson,
        record,
        status,
        statusLabel: LESSON_STATUS_LABELS[status],
        totalConcepts,
        seenConcepts: seen,
        attemptedConcepts: attempted,
        correctEvidenceConcepts: correctEvidence,
        consolidatedConcepts: consolidated,
        fragileConcepts: fragile,
        fragileThreshold: Math.floor(totalConcepts * 0.25),
        fragileAllowed: Math.floor(totalConcepts * 0.25),
        fragileExcess: Math.max(0, fragile - Math.floor(totalConcepts * 0.25)),
        shortReviewConcepts: shortReview,
        neverSeenConcepts: neverSeen,
        consolidatingConcepts: consolidating,
        totalCases: lesson.caseIds.length,
        casesDone,
        casesAttempted,
        casesReview,
        casesSeen,
        casesSeenOnly,
        requiredCoverage,
        requiredCorrect,
        requiredCases,
        criteria,
        criteriaMet,
        progressFraction,
        lastActivityAt: activityDates.length ? activityDates[activityDates.length - 1] : null,
        missing: [
          ...(confirmed ? [] : ["leggi e conferma lo studio"]),
          ...(attempted < requiredCoverage ? [`altre ${requiredCoverage - attempted} domande`] : []),
          ...(attempted && correctEvidence < requiredCorrect ? [`rinforza ${requiredCorrect - correctEvidence} risposte`] : []),
          ...(casesDone < requiredCases ? [`${requiredCases - casesDone} casi pratici riusciti`] : []),
          ...(criteriaMet && fragileRatio > 0.25 ? [`rinforza ${Math.max(0, fragile - Math.floor(totalConcepts * 0.25))} argomenti da rivedere`] : [])
        ]
      };
    });
  }

  function coursePercent(lessonsDoneEquivalent, lessonsTotal, consolidated, conceptsTotal, casesDone, casesTotal) {
    const lessonPart = lessonsTotal ? lessonsDoneEquivalent / lessonsTotal : 0;
    const conceptPart = conceptsTotal ? consolidated / conceptsTotal : 0;
    // Peso casi proporzionato al numero reale: in una materia con 1 caso quel
    // caso non può valere 15 punti; resta possibile arrivare al 100%.
    const caseWeight = casesTotal ? Math.min(0.15, 0.015 * casesTotal) : 0;
    const rest = 1 - caseWeight;
    const lessonWeight = rest * (30 / 85);
    const conceptWeight = rest * (55 / 85);
    const casePart = casesTotal ? casesDone / casesTotal : 0;
    const raw = (lessonWeight * lessonPart + conceptWeight * conceptPart + caseWeight * casePart) * 100;
    if (raw >= 99.999) return 100;
    return Math.min(99.9, Math.round(raw * 10) / 10);
  }

  function conceptWorkUnits(concept) {
    if (!concept || !conceptAttempted(concept)) return 2;
    if (conceptConsolidated(concept)) return 0;
    if (conceptFragile(concept) || concept.lastOutcome === "wrong") return 2;
    if ((concept.correct || 0) >= 1 && ((concept.srs?.streak || 0) >= 1 || (concept.correct || 0) >= 2)) return 1;
    return 1.5;
  }
  function estimateRemainingSessions(course, state, minutes = 15) {
    const chosenMinutes = SESSION_MINUTES.includes(Number(minutes)) ? Number(minutes) : 15;
    const preset = FREE_SESSION_PRESETS[chosenMinutes];
    const conceptUnits = Number(course.conceptWorkUnits ?? Math.max(0, (course.conceptsTotal || 0) - (course.conceptsConsolidated || 0)) * 2);
    const lessonUnits = (course.lessons || []).reduce((sum, lesson) =>
      sum + (lesson.criteria?.confirmed ? 0 : 2), 0);
    const caseUnits = (course.lessons || []).reduce((sum, lesson) =>
      sum + Math.max(0, (lesson.totalCases || 0) - (lesson.casesDone || 0)) * 1.5
        - Math.min(lesson.casesReview || 0, Math.max(0, (lesson.totalCases || 0) - (lesson.casesDone || 0))) * 0.5, 0);
    const workUnits = Math.round((conceptUnits + lessonUnits + Math.max(0, caseUnits)) * 10) / 10;
    if (workUnits <= 0) {
      return { minutes: chosenMinutes, workUnits: 0, conceptWorkUnits: 0, minSessions: 0, maxSessions: 0, basis: "percorso completato secondo i criteri dell'app" };
    }
    const completedSessions = (state?.missions || []).filter((m) =>
      isPlainObject(m) && m.status === "completed" && Number(m.minutes) > 0)
      .slice().sort((a, b) => String(a.completedAt || a.endedAt || "").localeCompare(String(b.completedAt || b.endedAt || "")))
      .slice(-10);
    let capacity = preset.questions + preset.cases;
    let basis = `assunzione esplicita: circa ${capacity} attività in una sessione da ${chosenMinutes} minuti, lettura inclusa come lavoro`;
    const rates = [];
    completedSessions.forEach((m) => {
      const resultRows = Object.values(m.results || {});
      const questionAnswered = resultRows.length
        ? resultRows.filter((r) => r.questionId && !r.caseId).length
        : Math.max(0, Number(m.answered) || 0);
      if (!questionAnswered) return;
      let elapsedMinutes = Number(m.minutes);
      const started = Date.parse(m.startedAt || "");
      const completed = Date.parse(m.completedAt || m.endedAt || "");
      if (Number.isFinite(started) && Number.isFinite(completed) && completed > started) {
        const actual = (completed - started) / 60000;
        if (actual >= 0.5 && actual <= Number(m.minutes) * 3) elapsedMinutes = actual;
      }
      rates.push(questionAnswered / elapsedMinutes);
    });
    if (rates.length >= 3) {
      rates.sort((a, b) => a - b);
      const medianRate = rates[Math.floor(rates.length / 2)];
      const observed = medianRate * chosenMinutes;
      capacity = Math.max(capacity * 0.5, Math.min(capacity * 1.25, observed));
      basis = `ritmo reale mediano delle ultime ${rates.length} sessioni completate (solo domande, tempo effettivo se plausibile)`;
    }
    const mathematicalFloor = Math.ceil(conceptUnits / preset.questions);
    const minSessions = Math.max(1, mathematicalFloor, Math.ceil(workUnits / (capacity * 1.15)));
    const maxSessions = Math.max(minSessions, Math.ceil(workUnits / (capacity * 0.7)));
    return { minutes: chosenMinutes, workUnits, conceptWorkUnits: conceptUnits, lessonWorkUnits: lessonUnits, caseWorkUnits: Math.max(0, caseUnits), mathematicalFloor, minSessions, maxSessions, basis };
  }

  function computeCourseProgress(state, lessons, questions = [], cases = [], minutes = 15) {
    const lessonRows = computeLessonProgress(state, lessons, questions, cases);
    const published = (questions || []).filter((q) => q.reviewStatus === "verificato");
    const caseStatuses = caseStatusById(state);
    const doneCases = new Set([...caseStatuses.entries()].filter(([, o]) => o === "completed").map(([id]) => id));
    const summarize = (rows, subjectQuestions, subjectCases) => {
      const lessonsCompleted = rows.filter((l) => l.status === "completata").length;
      const lessonsToConsolidate = rows.filter((l) => l.status === "da-consolidare").length;
      const lessonsInProgress = rows.filter((l) => l.status === "in-corso").length;
      const lessonsEquivalent = lessonsCompleted + lessonsToConsolidate * 0.75;
      const conceptsTotal = subjectQuestions.length;
      const conceptsSeen = subjectQuestions.filter((q) => {
        const c = (state?.concepts || {})[q.conceptId];
        return c && (conceptAttempted(c) || c.seenAt || (c.state && c.state !== "nuovo"));
      }).length;
      const conceptsConsolidated = subjectQuestions.filter((q) =>
        conceptConsolidated((state?.concepts || {})[q.conceptId])).length;
      const casesTotal = subjectCases.length;
      const casesDone = subjectCases.filter((c) => doneCases.has(c.id)).length;
      const casesAttempted = subjectCases.filter((c) => ["attempted", "review", "completed"].includes(caseStatuses.get(c.id))).length;
      const casesReview = subjectCases.filter((c) => caseStatuses.get(c.id) === "review").length;
      const casesSeen = subjectCases.filter((c) => caseStatuses.has(c.id)).length;
      const conceptRows = subjectQuestions.map((q) => (state?.concepts || {})[q.conceptId] || null);
      const conceptsNeverSeen = conceptRows.filter((c) => !c || (!conceptAttempted(c) && !c.seenAt && (!c.state || c.state === "nuovo"))).length;
      const conceptsFragile = conceptRows.filter(conceptFragile).length;
      const conceptsInConsolidation = conceptRows.filter((c) => c && conceptAttempted(c) && !conceptConsolidated(c) && !conceptFragile(c)).length;
      const conceptWorkUnitsTotal = conceptRows.reduce((sum, c) => sum + conceptWorkUnits(c), 0);
      return {
        lessonsTotal: rows.length,
        lessonsCompleted,
        lessonsToConsolidate,
        lessonsInProgress,
        lessonsRemaining: rows.length - lessonsCompleted,
        lessonsNotStarted: rows.filter((l) => l.status === "da-iniziare").length,
        lessonsNotCompleted: rows.length - lessonsCompleted,
        conceptsTotal,
        conceptsSeen,
        conceptsConsolidated,
        conceptsToConsolidate: conceptsTotal - conceptsConsolidated,
        conceptsNeverSeen,
        conceptsInConsolidation,
        conceptsFragile,
        conceptWorkUnits: conceptWorkUnitsTotal,
        casesTotal,
        casesDone,
        casesRemaining: casesTotal - casesDone,
        casesAttempted,
        casesReview,
        casesSeen,
        percent: coursePercent(lessonsEquivalent, rows.length, conceptsConsolidated, conceptsTotal, casesDone, casesTotal)
      };
    };
    const total = summarize(lessonRows, published, cases || []);
    const bySubject = COURSE_SUBJECTS.map((subject) => ({
      subject,
      ...summarize(
        lessonRows.filter((l) => l.subject === subject),
        published.filter((q) => q.subject === subject),
        (cases || []).filter((c) => {
          const lesson = lessonRows.find((l) => l.caseIds.includes(c.id));
          return lesson && lesson.subject === subject;
        })
      )
    }));
    const course = { lessons: lessonRows, ...total, bySubject };
    course.estimate = estimateRemainingSessions(course, state, minutes);
    course.nextLesson = lessonRows.find((l) => l.status === "in-corso")
      || lessonRows.find((l) => l.status === "da-consolidare")
      || lessonRows.find((l) => l.status === "da-iniziare")
      || null;
    return course;
  }

  function markLessonActivity(stateInput, lessonId, kind = "viewed", nowIso = new Date().toISOString()) {
    const { state } = sanitizeState(stateInput, nowIso);
    const id = cleanId(lessonId);
    if (!id) return state;
    const record = state.lessonProgress[id] || {
      lessonId: id, viewedAt: null, startedAt: null, lastActivityAt: null,
      studyConfirmedAt: null, completedAt: null, sessions: 0
    };
    if (kind === "viewed") record.viewedAt = record.viewedAt || nowIso;
    if (kind === "started" || kind === "session") {
      record.startedAt = record.startedAt || nowIso;
      record.viewedAt = record.viewedAt || nowIso;
      if (kind === "session") record.sessions = cleanInt(record.sessions, 0, 10000) + 1;
    }
    if (kind === "confirmed") {
      record.studyConfirmedAt = nowIso;
      record.viewedAt = record.viewedAt || nowIso;
      record.startedAt = record.startedAt || nowIso;
    }
    record.lastActivityAt = nowIso;
    state.lessonProgress[id] = record;
    state.course = { lastLessonId: id, lastActivityAt: nowIso, pathMode: "free" };
    state.updatedAt = nowIso;
    state.schemaVersion = SCHEMA_VERSION;
    state.appVersion = APP_VERSION;
    return state;
  }

  function syncLessonCompletions(stateInput, lessons, questions = [], cases = [], nowIso = new Date().toISOString()) {
    const { state } = sanitizeState(stateInput, nowIso);
    const rows = computeLessonProgress(state, lessons, questions, cases);
    const newlyCompleted = [];
    rows.forEach((lesson) => {
      if (!lesson.criteriaMet) return;
      const record = state.lessonProgress[lesson.lessonId] || {
        lessonId: lesson.lessonId, viewedAt: null, startedAt: null, lastActivityAt: null,
        studyConfirmedAt: null, completedAt: null, sessions: 0
      };
      if (!record.completedAt) {
        record.completedAt = nowIso;
        newlyCompleted.push(lesson.lessonId);
      }
      record.lastActivityAt = record.lastActivityAt || nowIso;
      state.lessonProgress[lesson.lessonId] = record;
    });
    return { state, newlyCompleted, lessons: rows };
  }

  function isReviewLikeConcept(concept, todayKey) {
    if (!concept) return false;
    const due = concept.srs && isValidDateKey(concept.srs.dueDate)
      && diffDateKeys(concept.srs.dueDate, todayKey) >= 0;
    return Boolean(due || conceptFragile(concept));
  }
  function buildFreeSession(input = {}) {
    const state = isPlainObject(input.state) ? input.state : createEmptyState();
    const questions = (input.questions || []).filter((q) => q.reviewStatus === "verificato");
    const cases = input.cases || [];
    const minutes = SESSION_MINUTES.includes(Number(input.minutes)) ? Number(input.minutes) : 15;
    const preset = FREE_SESSION_PRESETS[minutes];
    const mode = ["lesson", "review", "mixed"].includes(input.mode) ? input.mode : "mixed";
    const todayKey = isValidDateKey(input.dateKey) ? input.dateKey : romeDateKey(new Date());
    const rng = typeof input.rng === "function" ? input.rng : Math.random;
    const lessonRows = computeLessonProgress(state, input.lessons, questions, cases);
    const lesson = lessonRows.find((l) => l.lessonId === input.lessonId)
      || (mode === "lesson" ? lessonRows.find((l) => l.status !== "completata") : null)
      || null;
    const dueQueue = planReviewQueue(state, questions, todayKey, Math.max(1, preset.reviews));
    if (mode === "review" && dueQueue.totalDue === 0) {
      return {
        preset: { ...preset }, minutes, mode, lessonId: null, subject: null,
        items: [], composition: {}, dueTotal: 0, deferredReviews: 0,
        reviewCap: preset.reviews, reviewLikeCount: 0, hasDueReviews: false,
        emptyReason: "Nessun ripasso in scadenza: scegli una nuova lezione o una sessione libera."
      };
    }
    const used = new Set();
    const items = [];
    // Percorso principale: se lo studio non è confermato, la prima attività
    // è leggere il riassunto e confermare. Se manca SOLO la conferma (e non
    // c'è eccesso di argomenti da rivedere), la sessione è solo lettura e
    // chiusura lezione, senza esercizi inutili.
    const needsReading = Boolean(lesson && mode === "lesson" && !lesson.criteria.confirmed);
    const missingOnlyConfirmation = Boolean(needsReading
      && lesson.criteria.coverage && lesson.criteria.correctEvidence
      && lesson.criteria.cases && !lesson.fragileExcess);
    if (needsReading) {
      items.push({ kind: "reading", lessonId: lesson.lessonId, subject: lesson.subject, role: "lettura" });
      if (missingOnlyConfirmation) {
        return {
          preset: { ...preset }, minutes, mode,
          lessonId: lesson.lessonId, subject: lesson.subject,
          items, composition: { lettura: 1 },
          dueTotal: dueQueue.totalDue, deferredReviews: dueQueue.deferred.length,
          reviewCap: preset.reviews, reviewLikeCount: 0,
          hasDueReviews: dueQueue.totalDue > 0,
          needsReading: true, missingOnlyConfirmation: true
        };
      }
    }
    let reviewLikeCount = 0;
    const questionCount = () => items.filter((i) => i.kind === "question").length;
    const addQuestion = (question, role) => {
      if (!question || used.has(question.conceptId) || questionCount() >= preset.questions) return false;
      const reviewLike = isReviewLikeConcept((state.concepts || {})[question.conceptId], todayKey);
      if (reviewLike && reviewLikeCount >= preset.reviews) return false;
      used.add(question.conceptId);
      if (reviewLike) reviewLikeCount += 1;
      items.push({ kind: "question", questionId: question.id, conceptId: question.conceptId, subject: question.subject, role: reviewLike && role !== "ripasso" ? "ripasso" : role });
      return true;
    };
    const questionById = new Map(questions.map((q) => [q.id, q]));
    dueQueue.today.slice(0, preset.reviews).forEach((entry) => addQuestion(entry.question, "ripasso"));
    if (lesson && mode !== "review") {
      const priority = (question) => {
        const concept = (state.concepts || {})[question.conceptId];
        if (!conceptAttempted(concept)) return 0;
        if (conceptFragile(concept)) return 1;
        if (!conceptConsolidated(concept)) return 2;
        return 3;
      };
      lesson.questionIds.map((id) => questionById.get(id)).filter(Boolean)
        .sort((a, b) => priority(a) - priority(b) || rng() - 0.5)
        .forEach((q) => addQuestion(q, "lezione"));
    }
    if (questionCount() < preset.questions) {
      const pool = questions.filter((q) => !used.has(q.conceptId))
        .sort((a, b) => {
          const sameSubject = Number(Boolean(lesson && b.subject === lesson.subject)) - Number(Boolean(lesson && a.subject === lesson.subject));
          return sameSubject || conceptPriority(state, b, todayKey) - conceptPriority(state, a, todayKey) || rng() - 0.5;
        });
      pool.forEach((q) => addQuestion(q, lesson && q.subject === lesson.subject ? "completamento-materia" : "completamento"));
    }
    let chosenCase = null;
    let caseRole = "mini-caso";
    if (preset.cases > 0 && mode !== "review") {
      const statuses = caseStatusById(state);
      const caseRank = (c) => ({ review: 0, attempted: 1, seen: 2, completed: 4 }[statuses.get(c.id)] ?? 3);
      const linked = lesson ? lesson.caseIds.map((id) => cases.find((c) => c.id === id)).filter(Boolean) : [];
      const sameSubjectCaseIds = new Set(lessonRows.filter((l) => lesson && l.subject === lesson.subject).flatMap((l) => l.caseIds));
      chosenCase = linked.slice().sort((a, b) => caseRank(a) - caseRank(b) || rng() - 0.5)[0] || null;
      if (!chosenCase) {
        chosenCase = cases.filter((c) => sameSubjectCaseIds.has(c.id)).sort((a, b) => caseRank(a) - caseRank(b) || rng() - 0.5)[0]
          || cases.slice().sort((a, b) => caseRank(a) - caseRank(b) || rng() - 0.5)[0]
          || null;
        if (chosenCase) caseRole = "completamento-caso";
      }
      if (chosenCase) items.push({ kind: "case", caseId: chosenCase.id, subject: chosenCase.subject || "operativo", role: caseRole });
    }
    return {
      preset: { ...preset },
      minutes,
      mode,
      lessonId: lesson ? lesson.lessonId : null,
      subject: lesson ? lesson.subject : null,
      items,
      composition: items.reduce((acc, item) => { acc[item.role] = (acc[item.role] || 0) + 1; return acc; }, {}),
      dueTotal: dueQueue.totalDue,
      deferredReviews: dueQueue.deferred.length,
      reviewCap: preset.reviews,
      reviewLikeCount,
      hasDueReviews: dueQueue.totalDue > 0,
      needsReading,
      missingOnlyConfirmation: false
    };
  }

  function resumeAlternatives(state, lessons, questions = [], cases = []) {
    const safeState = isPlainObject(state) ? state : {};
    const rows = computeLessonProgress(safeState, lessons, questions, cases);
    const lessonById = new Map(rows.map((row) => [row.lessonId, row]));
    const actives = [];
    const mission = safeState.activeMission;
    if (mission?.status === "in-progress" && mission.index < (mission.items || []).length) {
      const total = (mission.items || []).length;
      const index = Math.min(mission.index || 0, Math.max(0, total - 1));
      actives.push({
        kind: "session", label: "CONTINUA", startedAt: mission.startedAt,
        lastActivityAt: mission.startedAt, lessonId: mission.lessonId || null,
        lesson: mission.lessonId ? lessonById.get(mission.lessonId) || null : null,
        minutes: mission.minutes || null, index, total,
        progressText: `attività ${index + 1} di ${total}`
      });
    }
    const diagnosis = safeState.activeDiagnosis;
    if (diagnosis && diagnosis.index < (diagnosis.items || []).length) {
      const total = (diagnosis.items || []).length;
      const index = Math.min(diagnosis.index || 0, Math.max(0, total - 1));
      actives.push({
        kind: "diagnosis", label: "CONTINUA LA PROVA INIZIALE",
        startedAt: diagnosis.startedAt, lastActivityAt: diagnosis.startedAt,
        lessonId: null, lesson: null, index, total,
        progressText: `attività ${index + 1} di ${total}`
      });
    }
    const simulation = safeState.activeSimulation;
    if (simulation?.status === "in-progress") {
      const total = (simulation.questionIds || []).length;
      const index = Math.min(simulation.currentIndex || 0, Math.max(0, total - 1));
      actives.push({
        kind: "simulation", label: "CONTINUA LA PROVA SCRITTA",
        startedAt: simulation.startedAt, lastActivityAt: simulation.startedAt,
        lessonId: null, lesson: null, index, total,
        answered: Object.keys(simulation.answers || {}).length,
        progressText: total ? `domanda ${index + 1} di ${total}` : "prova a tempo in corso"
      });
    }
    if (safeState.activeOral && safeState.activeOral.phase !== "done") {
      actives.push({
        kind: "oral", label: "CONTINUA LA PROVA ORALE",
        startedAt: safeState.activeOral.startedAt,
        lastActivityAt: safeState.activeOral.startedAt,
        lessonId: null, lesson: null,
        phase: safeState.activeOral.phase || null,
        progressText: safeState.activeOral.phase === "exposure"
          ? "esposizione in corso" : "preparazione in corso"
      });
    }
    const oralSim = safeState.activeOralSimulation;
    if (oralSim && oralSim.index < (oralSim.sections || []).length) {
      const total = (oralSim.sections || []).length;
      const index = Math.min(oralSim.index || 0, Math.max(0, total - 1));
      actives.push({
        kind: "oral-simulation", label: "CONTINUA LA PROVA ORALE COMPLETA",
        startedAt: oralSim.startedAt, lastActivityAt: oralSim.startedAt,
        lessonId: null, lesson: null, index, total,
        progressText: `sezione ${index + 1} di ${total}`
      });
    }
    const branching = safeState.activeBranchingCase;
    if (branching?.status === "in-progress" && branching.currentNodeId) {
      const steps = (branching.steps || []).length;
      actives.push({
        kind: "branching", label: "CONTINUA IL CASO PRATICO",
        startedAt: branching.startedAt, lastActivityAt: branching.startedAt,
        lessonId: null, lesson: null, caseId: branching.caseId || null,
        caseTitle: branching.title || null, steps,
        progressText: steps ? `scelte fatte: ${steps}` : "caso appena iniziato"
      });
    }
    const lastId = safeState.course && safeState.course.lastLessonId;
    const last = rows.find((l) => l.lessonId === lastId && l.status !== "completata");
    const inProgress = rows.filter((l) => l.status === "in-corso" || l.status === "da-consolidare")
      .sort((a, b) => String(b.lastActivityAt || "").localeCompare(String(a.lastActivityAt || "")))[0];
    const lessonTarget = last || inProgress;
    // Niente doppione: se la sessione interrotta è già di questa lezione,
    // la ripresa sessione è l'unica voce per quella lezione.
    const sessionLessonId = actives.find((a) => a.kind === "session")?.lessonId;
    if (lessonTarget && lessonTarget.lessonId !== sessionLessonId) {
      const missingOnlyConfirmation = Boolean(!lessonTarget.criteria.confirmed
        && lessonTarget.criteria.coverage && lessonTarget.criteria.correctEvidence
        && lessonTarget.criteria.cases && !lessonTarget.fragileExcess);
      actives.push({
        kind: "lesson",
        label: missingOnlyConfirmation
          ? "LEGGI E CONFERMA: CHIUDI LA LEZIONE" : "CONTINUA LA LEZIONE",
        startedAt: lessonTarget.lastActivityAt || null,
        lastActivityAt: lessonTarget.lastActivityAt || null,
        lessonId: lessonTarget.lessonId, lesson: lessonTarget,
        missingOnlyConfirmation,
        needsReading: !lessonTarget.criteria.confirmed,
        progressText: missingOnlyConfirmation
          ? "manca solo leggere e confermare" : "lezione in corso"
      });
    }
    // Priorità per recenza vera, lezione inclusa; a parità, attività già
    // iniziata prima della lezione da riprendere con una nuova sessione.
    const priority = { session: 0, simulation: 1, "oral-simulation": 2, oral: 3, diagnosis: 4, branching: 5, lesson: 6 };
    return actives.sort((a, b) =>
      String(b.lastActivityAt || b.startedAt || "").localeCompare(String(a.lastActivityAt || a.startedAt || ""))
      || (priority[a.kind] ?? 9) - (priority[b.kind] ?? 9));
  }
  function resumeTarget(state, lessons, questions = [], cases = []) {
    const alternatives = resumeAlternatives(state, lessons, questions, cases);
    if (alternatives.length) return { ...alternatives[0], alternatives };
    const rows = computeLessonProgress(isPlainObject(state) ? state : {}, lessons, questions, cases);
    const next = rows.find((l) => l.status === "da-iniziare");
    if (next) return {
      kind: "next-lesson", label: "INIZIA", lessonId: next.lessonId, lesson: next,
      needsReading: !next.criteria.confirmed, missingOnlyConfirmation: false,
      progressText: "nuova lezione", alternatives: []
    };
    return {
      kind: "complete", label: "RIVEDI UNA LEZIONE", lessonId: rows[0]?.lessonId || null,
      lesson: rows[0] || null, progressText: "tutte le lezioni completate", alternatives: []
    };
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
    { id: "prima-missione", label: "Prima sessione libera", detail: "Completa la prima sessione quando vuoi" },
    { id: "sette-giorni", label: "Sette giornate di studio", detail: "Studia in 7 giorni distinti, senza obbligo di continuità" },
    { id: "cinquanta-corrette", label: "50 risposte corrette", detail: "50 risposte corrette registrate" },
    { id: "cacciatore-trabocchetti", label: "Cacciatore di trabocchetti", detail: "10 trabocchetti risolti correttamente" },
    { id: "simulazione-sopra-soglia", label: "Simulazione sopra soglia", detail: "Una simulazione sopra la soglia del profilo usato" },
    { id: "prima-orale", label: "Prima urna orale", detail: "Completa la prima estrazione orale con autovalutazione" },
    { id: "orale-completa", label: "Orale completa", detail: "Completa una simulazione orale completa" },
    { id: "caso-senza-critici", label: "Caso senza errori critici", detail: "Caso a bivi completato senza errori critici" },
    { id: "esploratore-casi", label: "Esploratore di casi", detail: "10 casi pratici distinti affrontati" },
    { id: "inglese-operativo", label: "Inglese operativo", detail: "10 risposte corrette di inglese" },
    { id: "informatica-sicura", label: "Informatica sicura", detail: "10 risposte corrette di informatica" },
    { id: "recupero-serie", label: "Ripartenza serena", detail: "Traguardo storico delle versioni precedenti" },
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
    const raw = isPlainObject(input) ? input : {};
    const rawDistribution = isPlainObject(raw.distribution) ? raw.distribution : {};
    const distribution = {};
    SUBJECTS.forEach((subject) => { distribution[subject] = cleanInt(rawDistribution[subject], 0, 200); });
    const combined = cleanInt(rawDistribution["inglese-informatica"], 0, 200);
    // Compatibilita' profilo P1 (inglese-informatica combinata).
    if (combined > 0 && distribution.inglese === 0 && distribution.informatica === 0) {
      distribution["inglese-informatica"] = combined;
    }
    const distTotal = Object.values(distribution).reduce((a, b) => a + b, 0);
    const questionCount = cleanInt(raw.questionCount, 1, 200, distTotal || 30);
    const status = raw.status === "ufficiale" ? "ufficiale" : "ipotesi";
    return {
      profileId: cleanId(raw.profileId) || `profilo-${fnv1a(canonicalStringify(deepSanitizeUnknown(raw)))}`,
      presetId: cleanString(raw.presetId, 40) || "personalizzato",
      label: cleanString(raw.label, 90) || "Profilo personalizzato",
      status,
      // "Ufficiale" creato/importato dall'utente e' solo dichiarato: l'app non
      // puo' verificarlo e l'interfaccia deve dirlo. I preset inclusi nell'app
      // vengono marcati non dichiarati da resolveExamProfile.
      officialDeclared: status === "ufficiale" && raw.officialDeclared === true,
      source: cleanString(raw.source, 400),
      sourceDate: isValidDateKey(raw.sourceDate) ? raw.sourceDate : null,
      instructions: cleanString(raw.instructions, 1200),
      questionCount,
      durationMinutes: clampNumber(raw.durationMinutes, 1, 600, 35),
      passingScore: round2(cleanNum(raw.passingScore, -100, 2000, Math.ceil(questionCount * 0.7))),
      pointsCorrect: round2(cleanNum(raw.pointsCorrect, 0, 10, 1)),
      pointsWrong: round2(cleanNum(raw.pointsWrong, -10, 10, 0)),
      pointsBlank: round2(cleanNum(raw.pointsBlank, -10, 10, 0)),
      distribution,
      createdAt: cleanIso(raw.createdAt),
      updatedAt: cleanIso(raw.updatedAt)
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
      if (profile.officialDeclared) warnings.push("Stato «ufficiale» dichiarato dall'utente o da file importato: l'app non può verificarlo, controlla fonte e data prima di fidarti.");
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
    profile.officialDeclared = profile.status === "ufficiale";
    const validation = validateExamProfile(profile, null);
    if (!validation.ok) throw new Error(`Profilo non valido: ${validation.errors.join(" ")}`);
    return profile;
  }

  function resolveExamProfile(state, bundledPresets, legacyProfile) {
    const presets = (Array.isArray(bundledPresets) && bundledPresets.length ? bundledPresets : EXAM_PROFILE_PRESETS)
      .map((preset) => ({ ...normalizeExamProfile(preset), officialDeclared: false }));
    const custom = ((state && state.customExamProfiles) || [])
      .map((profile) => {
        const normalized = normalizeExamProfile(profile);
        normalized.officialDeclared = normalized.status === "ufficiale";
        return normalized;
      });
    const all = [...presets, ...custom];
    const selectedId = state && state.selectedExamProfileId;
    const selected = all.find((pr) => pr.profileId === selectedId);
    if (selected) return { profile: selected, presets, custom, all };
    if (legacyProfile && !selectedId) {
      const standard = presets.find((pr) => pr.presetId === "standard") || presets[0];
      const legacy = normalizeExamProfile(legacyProfile);
      legacy.officialDeclared = false;
      return { profile: standard, presets, custom, all, legacyProfile: legacy };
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

  const XP_EVENT_MAX = {
    question: 15, "question-wrong": 2, mission: 20, diagnosis: 15, case: 8,
    branching: 25, oral: 20, "oral-simulation": 40, simulation: 30,
    "weekly-mission": 30, challenge: 25, migration: 400
  };
  function normalizeGamification(value, nowIso = new Date().toISOString(), report = null) {
    const raw = isPlainObject(value) ? value : {};
    const todayKey = romeDateKey(nowIso);
    const maxDateKey = todayKey ? addDaysToDateKey(todayKey, 1) : null;
    let events = [];
    if (Array.isArray(raw.xpEvents)) {
      const seen = new Set();
      let migrationSeen = false;
      const sorted = raw.xpEvents.filter(isPlainObject)
        .sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
      sorted.slice(-LIMITS.xpEvents).forEach((event) => {
        const type = cleanString(event.type, 40);
        if (!(type in XP_EVENT_MAX)) { if (report) report.dropped += 1; return; }
        const id = cleanId(event.id) || generatedId("xp", event);
        if (seen.has(id)) { if (report) report.dropped += 1; return; }
        const dateKey = isValidDateKey(event.dateKey) ? event.dateKey : romeDateKey(event.at);
        if (!dateKey || (maxDateKey && dateKey > maxDateKey)) { if (report) report.dropped += 1; return; }
        if (type === "migration") {
          if (migrationSeen) { if (report) report.dropped += 1; return; }
          migrationSeen = true;
        }
        seen.add(id);
        events.push({
          id, type,
          sourceKey: cleanString(event.sourceKey, 160) || type,
          amount: cleanInt(event.amount, 0, XP_EVENT_MAX[type]),
          baseXp: cleanInt(event.baseXp, 0, 400),
          factor: cleanNum(event.factor, 0, 1, 1),
          dateKey,
          at: cleanIso(event.at) || `${dateKey}T12:00:00.000Z`,
          reason: cleanString(event.reason, 300)
        });
      });
    }
    // XP ricalcolati dagli eventi validati, con tetto giornaliero applicato
    // anche agli eventi importati: un backup artigianale non puo' gonfiare gli XP.
    const daily = new Map();
    const capped = [];
    events.forEach((event) => {
      if (event.type === "migration") { capped.push(event); return; }
      const used = daily.get(event.dateKey) || 0;
      const allowed = Math.max(0, XP_DAILY_CAP - used);
      const amount = Math.min(event.amount, allowed);
      if (amount <= 0) { if (report) report.dropped += 1; return; }
      daily.set(event.dateKey, used + amount);
      capped.push({ ...event, amount });
    });
    events = capped;
    const badges = {};
    if (isPlainObject(raw.badges)) {
      BADGE_DEFS.forEach((def) => {
        const badge = raw.badges[def.id];
        if (isPlainObject(badge)) badges[def.id] = { id: def.id, label: def.label, unlockedAt: cleanIso(badge.unlockedAt) };
      });
    }
    const weeklyMissionClaims = {};
    if (isPlainObject(raw.weeklyMissionClaims)) {
      Object.keys(raw.weeklyMissionClaims).slice(0, 200).forEach((key) => {
        if (!/^\d{4}-\d{2}-\d{2}:[a-z-]+$/.test(key)) return;
        const claim = raw.weeklyMissionClaims[key];
        if (isPlainObject(claim)) {
          weeklyMissionClaims[key] = { claimedAt: cleanIso(claim.claimedAt), xp: cleanInt(claim.xp, 0, 30) };
        }
      });
    }
    const streakRaw = isPlainObject(raw.streakRecovery) ? raw.streakRecovery : {};
    const recoveredDates = Array.isArray(streakRaw.recoveredDates)
      ? [...new Set(streakRaw.recoveredDates.filter(isValidDateKey))].sort().slice(-366) : [];
    const usedWeeks = {};
    if (isPlainObject(streakRaw.usedWeeks)) {
      Object.keys(streakRaw.usedWeeks).slice(0, 200).forEach((key) => {
        if (!isValidDateKey(key)) return;
        const entry = streakRaw.usedWeeks[key];
        if (isPlainObject(entry) && isValidDateKey(entry.recoveredDateKey)) {
          usedWeeks[key] = { recoveredDateKey: entry.recoveredDateKey, usedAt: cleanIso(entry.usedAt) };
        }
      });
    }
    const personalRecords = {};
    ["bestSimulationPercent", "bestOralPercent", "bestBranchingPercent", "totalCorrect",
     "studyDays", "simulationsCompleted", "oralCompleted"].forEach((key) => {
      personalRecords[key] = cleanInt(isPlainObject(raw.personalRecords) ? raw.personalRecords[key] : 0, 0, 1000000);
    });
    const eventXp = events.reduce((sum, event) => sum + event.amount, 0);
    const declaredXp = cleanInt(raw.xp, 0, 1000000);
    return {
      // Compatibilita' P2: un totale dichiarato senza eventi a supporto non viene
      // azzerato (progressi reali), ma e' limitato a +400 XP non verificabili:
      // un backup artigianale non puo' ottenere gradi alti solo dichiarando XP.
      xp: Math.max(eventXp, Math.min(declaredXp, eventXp + 400)),
      xpEvents: events,
      badges,
      weeklyMissionClaims,
      streakRecovery: { recoveredDates, usedWeeks },
      personalRecords,
      challenges: sanitizeList(raw.challenges, (r) => normalizeChallenge(r), LIMITS.challenges, report, (c) => c.id),
      importedChallenges: sanitizeList(raw.importedChallenges, (r) => normalizeChallenge(r), LIMITS.challenges, report, (c) => c.id),
      mapUnlocks: Array.isArray(raw.mapUnlocks)
        ? [...new Set(raw.mapUnlocks.filter((id) => MAP_PLACES.some((place) => place.id === id)))] : [],
      migratedXp: cleanInt(raw.migratedXp, 0, 400),
      migratedXpAt: cleanIso(raw.migratedXpAt)
    };
  }

  function mergeGamification(current, incoming, nowIso = new Date().toISOString()) {
    const next = normalizeGamification(current, nowIso);
    const other = normalizeGamification(incoming, nowIso);
    const badges = {};
    [other.badges, next.badges].forEach((source) => {
      Object.entries(source).forEach(([id, badge]) => {
        if (!badges[id] || (badge.unlockedAt && (!badges[id].unlockedAt || badge.unlockedAt < badges[id].unlockedAt))) {
          badges[id] = clone(badge);
        }
      });
    });
    const weeklyMissionClaims = {};
    [other.weeklyMissionClaims, next.weeklyMissionClaims].forEach((source) => {
      Object.entries(source).forEach(([id, claim]) => {
        if (!weeklyMissionClaims[id] || claim.xp > weeklyMissionClaims[id].xp) weeklyMissionClaims[id] = clone(claim);
      });
    });
    const usedWeeks = { ...other.streakRecovery.usedWeeks, ...next.streakRecovery.usedWeeks };
    const personalRecords = {};
    Object.keys(next.personalRecords).forEach((key) => {
      personalRecords[key] = Math.max(next.personalRecords[key] || 0, other.personalRecords[key] || 0);
    });
    const migratedDates = [next.migratedXpAt, other.migratedXpAt].filter(Boolean).sort();
    return normalizeGamification({
      xp: Math.max(next.xp || 0, other.xp || 0),
      xpEvents: [...next.xpEvents, ...other.xpEvents],
      badges,
      weeklyMissionClaims,
      streakRecovery: {
        recoveredDates: [...next.streakRecovery.recoveredDates, ...other.streakRecovery.recoveredDates],
        usedWeeks
      },
      personalRecords,
      challenges: [...next.challenges, ...other.challenges],
      importedChallenges: [...next.importedChallenges, ...other.importedChallenges],
      mapUnlocks: [...next.mapUnlocks, ...other.mapUnlocks],
      migratedXp: Math.max(next.migratedXp || 0, other.migratedXp || 0),
      migratedXpAt: migratedDates[0] || null
    }, nowIso);
  }
  function computeMigratedXp(state) {
    const attempts = (state.attempts || []).filter((a) => isPlainObject(a) && !a.immediateRetry && !a.diagnostic);
    const correctConcepts = new Set(attempts.filter((a) => a.correct).map((a) => a.conceptId));
    const consolidated = Object.values(state.concepts || {}).filter((c) => c && ["consolidato", "padroneggiato"].includes(c.state)).length;
    const completedMissions = (state.missions || []).filter((m) => isPlainObject(m) && m.status === "completed").length;
    const raw = correctConcepts.size * 2 + consolidated * 5 + completedMissions * 15
      + (state.simulations || []).filter(isPlainObject).length * 20
      + (state.caseReviews || []).filter(isPlainObject).length * 5
      + (state.diagnostics || []).filter((d) => isPlainObject(d) && !d.skipped).length * 10;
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

  const XP_TYPE_DAILY_CAP = { oral: 40, "oral-simulation": 40, branching: 50, simulation: 40, case: 24, mission: 20, diagnosis: 15 };
  function awardXp(stateInput, eventInput, nowIso = new Date().toISOString()) {
    const state = clone(stateInput);
    state.gamification = normalizeGamification(state.gamification, nowIso);
    const input = isPlainObject(eventInput) ? eventInput : {};
    const type = cleanString(input.type, 40) || "question";
    const dateKey = romeDateKey(nowIso); // mai fidarsi di dateKey del chiamante/import
    const sourceKey = cleanString(input.sourceKey || input.conceptId || input.caseId || input.promptId || input.sessionId || type, 160);
    const deny = (reason) => ({ state, awarded: 0, reason, event: null, rank: rankForXp(state.gamification.xp) });
    if (!(type in XP_BASE) && type !== "weekly-mission") return deny("Tipo di attività non riconosciuto: nessun punto.");
    if (input.immediateRetry) return deny("Ripasso immediato dopo la soluzione: nessun punto.");
    if (input.revealedBeforeAnswer) return deny("Soluzione vista prima della risposta: nessun punto.");
    if (type === "question" && input.durationMs != null && Number(input.durationMs) < 1200) {
      return deny("Risposta troppo rapida per assegnare punti in modo affidabile.");
    }
    if (type === "oral" && input.exposureUsedSeconds != null && Number(input.exposureUsedSeconds) < 30) {
      return deny("Prova orale troppo breve per assegnare punti: prova a rispondere per almeno 30 secondi.");
    }
    if (type === "branching" && input.durationMs != null && Number(input.durationMs) < 15000) {
      return deny("Caso pratico completato troppo in fretta per assegnare punti: rileggi scenario e scelte.");
    }
    if (type === "case" && input.durationMs != null && Number(input.durationMs) < 5000) {
      return deny("Caso troppo rapido per assegnare punti in modo affidabile.");
    }
    if (type === "simulation" && input.durationMs != null && Number(input.questionCount) > 0
        && Number(input.durationMs) < Number(input.questionCount) * 3000) {
      return deny("Prova scritta consegnata troppo in fretta per assegnare punti in modo affidabile.");
    }
    const events = state.gamification.xpEvents;
    // Diagnosi: XP pieno solo la prima volta, poi solo dopo 14 giorni e ridotto.
    let diagnosisBase = null;
    if (type === "diagnosis") {
      const prior = events.filter((e) => e.type === "diagnosis");
      const recent = prior.some((e) => {
        const diff = diffDateKeys(e.dateKey, dateKey);
        return diff !== null && diff >= 0 && diff < 14;
      });
      if (recent) return deny("Prova iniziale già premiata di recente: ripeterla serve a orientarsi, non ad accumulare punti.");
      diagnosisBase = prior.length ? 5 : XP_BASE.diagnosis;
    }
    // Missione: una sola ricompensa al giorno, anche per missioni extra.
    if (type === "mission" && events.some((e) => e.type === "mission" && e.dateKey === dateKey)) {
      return deny("Punti sessione già assegnati oggi: le sessioni extra restano studio valido senza punti aggiuntivi.");
    }
    let base = XP_BASE[type] ?? 0;
    if (type === "question") base = input.correct ? 10 + (input.trap ? 2 : 0) + (input.wasDue ? 3 : 0) : 2;
    if (type === "diagnosis") base = diagnosisBase;
    if (["branching", "oral", "simulation", "oral-simulation"].includes(type) && input.scorePercent != null) {
      base = Math.round(base * clampNumber(input.scorePercent, 0, 1, 0));
      if (type === "simulation" && input.passed) base += 10;
    }
    if (type === "weekly-mission") base = cleanInt(input.baseXp, 0, 30);
    if (base <= 0) return deny("Attività registrata, ma punti pari a zero per punteggio o regole anti-abuso.");
    const sameDay = events.filter((e) => e.dateKey === dateKey && e.type !== "migration");
    const nowMs = Date.parse(nowIso);
    const diminishingExempt = ["weekly-mission", "mission", "diagnosis"].includes(type);
    if (!diminishingExempt) {
      const recentSame = sameDay.filter((e) => e.sourceKey === sourceKey && e.type === type
        && Number.isFinite(nowMs) && Math.abs(nowMs - Date.parse(e.at)) < 10 * 60000);
      if (recentSame.length && ["question", "case", "oral", "branching"].includes(type)) {
        return deny("Ripetizione immediata della stessa attività: punti già assegnati di recente.");
      }
    }
    const sameSourceCount = diminishingExempt ? 0
      : sameDay.filter((e) => e.sourceKey === sourceKey && e.type === type).length;
    const factor = sameSourceCount === 0 ? 1 : sameSourceCount === 1 ? 0.5 : sameSourceCount === 2 ? 0.25 : 0;
    if (factor === 0) return deny("Stessa attività già premiata 3 volte oggi: punti ridotti esauriti per oggi.");
    let amount = Math.max(1, Math.floor(base * factor));
    const dailyEarned = sameDay.reduce((sum, e) => sum + e.amount, 0);
    if (dailyEarned >= XP_DAILY_CAP) {
      return deny(`Tetto giornaliero punti raggiunto (${XP_DAILY_CAP}): lo studio resta valido, i punti riprendono domani.`);
    }
    amount = Math.min(amount, XP_DAILY_CAP - dailyEarned);
    // Sottotetti per attività autovalutate/ripetibili: l'orale non puo' da solo
    // saturare il tetto giornaliero, idem simulazioni e casi a bivi ripetuti.
    if (XP_TYPE_DAILY_CAP[type]) {
      const typeEarned = sameDay.filter((e) => e.type === type).reduce((sum, e) => sum + e.amount, 0);
      const remaining = XP_TYPE_DAILY_CAP[type] - typeEarned;
      if (remaining <= 0) return deny(`Tetto giornaliero punti per questa attività raggiunto (${XP_TYPE_DAILY_CAP[type]}): continua pure a studiare, i punti riprendono domani.`);
      amount = Math.min(amount, remaining);
    }
    if (type === "oral" || type === "oral-simulation") {
      const oralEarned = sameDay.filter((e) => e.type === "oral" || e.type === "oral-simulation")
        .reduce((sum, e) => sum + e.amount, 0);
      const remaining = 40 - oralEarned;
      if (remaining <= 0) return deny("Tetto giornaliero punti orale raggiunto (40): l'autovalutazione resta registrata, i punti riprendono domani.");
      amount = Math.min(amount, remaining);
    }
    const event = {
      id: cleanId(input.id) || `xp-${type}-${fnv1a(`${sourceKey}|${nowIso}|${events.length}`)}`,
      type, sourceKey, amount, baseXp: base, factor, dateKey, at: nowIso,
      reason: cleanString(input.reason, 300) || ({
        question: "Punti per la risposta", "question-wrong": "Punti per il tentativo",
        mission: "Punti per la sessione", diagnosis: "Punti per la prova iniziale",
        case: "Punti per il caso pratico", branching: "Punti per il caso con scelte",
        oral: "Punti per la prova orale", "oral-simulation": "Punti per la prova orale completa",
        simulation: "Punti per la prova scritta", "weekly-mission": "Punti per l’obiettivo settimanale",
        challenge: "Punti per la sfida personale"
      }[type] || "Punti personali")
    };
    if (events.some((e) => e.id === event.id)) return deny("Punti già registrati per questa attività.");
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
    const attempts = (state.attempts || []).filter((a) => isPlainObject(a) && !a.immediateRetry);
    const correct = attempts.filter((a) => a.correct);
    const firstDate = (items, pick) => {
      const dates = items.map(pick).filter(Boolean).sort();
      return dates[0] || null;
    };
    const checks = {
      "prima-missione": (state.missions || []).some((m) => isPlainObject(m) && m.status === "completed"),
      "sette-giorni": studyDateKeys(state).length >= 7,
      "cinquanta-corrette": correct.length >= 50,
      "cacciatore-trabocchetti": correct.filter((a) => { const q = questionById.get(a.questionId); return q && q.trap; }).length >= 10,
      "simulazione-sopra-soglia": (state.simulations || []).some((s) => isPlainObject(s) && isPlainObject(s.result) && s.result.passed),
      "prima-orale": (state.oralSessions || []).filter(isPlainObject).length >= 1,
      "orale-completa": (state.oralSimulations || []).filter(isPlainObject).length >= 1,
      "caso-senza-critici": (state.branchingCaseRuns || []).some((r) => isPlainObject(r) && r.status === "completed" && !(r.criticalErrors || []).length),
      "esploratore-casi": new Set([...(state.caseReviews || []).filter(isPlainObject).map((r) => r.caseId), ...(state.branchingCaseRuns || []).filter(isPlainObject).map((r) => r.caseId)].filter(Boolean)).size >= 10,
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
    // Badge importati senza evidenza nello stato vengono rimossi: un backup
    // artigianale non puo' dichiarare traguardi mai raggiunti.
    Object.keys(state.gamification.badges).forEach((id) => {
      if (!checks[id]) delete state.gamification.badges[id];
    });
    const newlyUnlocked = [];
    BADGE_DEFS.forEach((def) => {
      if (checks[def.id] && !state.gamification.badges[def.id]) {
        state.gamification.badges[def.id] = { id: def.id, label: def.label, unlockedAt: evidenceDates[def.id] || nowIso };
        newlyUnlocked.push(def);
      }
    });
    const mapUnlocks = evaluateMap(state, questions).filter((place) => place.unlocked).map((place) => place.id);
    state.gamification.mapUnlocks = mapUnlocks;
    state.gamification.personalRecords = { ...state.gamification.personalRecords, ...computePersonalRecords(state) };
    const badges = BADGE_DEFS.map((def) => ({ ...def, unlocked: Boolean(state.gamification.badges[def.id]), unlockedAt: state.gamification.badges[def.id] ? state.gamification.badges[def.id].unlockedAt : null }));
    return { state, badges, newlyUnlocked };
  }
  function evaluateMap(state, questions) {
    const published = (questions || []).filter((q) => q.reviewStatus === "verificato");
    return MAP_PLACES.map((place) => {
      let progress = 0; let detail = "";
      if (place.subject === "operativo") {
        const casesDone = new Set([...((state && state.caseReviews) || []).filter(isPlainObject).map((r) => r.caseId), ...((state && state.branchingCaseRuns) || []).filter(isPlainObject).map((r) => r.caseId)].filter(Boolean)).size;
        const oralDone = ((state && state.oralSessions) || []).filter(isPlainObject).length + ((state && state.oralSimulations) || []).filter(isPlainObject).length;
        progress = Math.min(1, (casesDone + oralDone) / 10);
        detail = `${casesDone} casi · ${oralDone} orali`;
      } else {
        const subjectQuestions = published.filter((q) => q.subject === place.subject);
        const masterySum = subjectQuestions.reduce((sum, q) => sum + computeMasteryScore(((state && state.concepts) || {})[q.conceptId]), 0);
        progress = subjectQuestions.length ? masterySum / subjectQuestions.length : 0;
        detail = subjectQuestions.length ? `padronanza stimata ${Math.round(progress * 100)}% su ${subjectQuestions.length} concetti` : "nessun concetto in banca dati";
      }
      const previously = ((state && state.gamification && state.gamification.mapUnlocks) || []).includes(place.id);
      // Sblocco "appiccicoso" solo con progresso reale vicino alla soglia:
      // mapUnlocks importati senza studio non sbloccano nulla.
      const unlocked = progress >= place.unlockMastery || (previously && progress >= place.unlockMastery * 0.6);
      return { ...place, progress: Math.round(progress * 100) / 100, detail, unlocked };
    });
  }
  function weeklyMissions(state, dateKey) {
    const weekStart = startOfWeekKey(dateKey);
    const weekEnd = addDaysToDateKey(weekStart, 6);
    const inWeek = (iso) => { const k = romeDateKey(iso); return k && diffDateKeys(weekStart, k) >= 0 && diffDateKeys(k, weekEnd) >= 0; };
    const attempts = (state.attempts || []).filter((a) => isPlainObject(a) && !a.immediateRetry && inWeek(a.answeredAt));
    const missionsDone = (state.missions || []).filter((m) => isPlainObject(m) && m.status === "completed" && inWeek(m.completedAt || m.dateKey));
    const oralDone = [...(state.oralSessions || []), ...(state.oralSimulations || [])].filter((o) => isPlainObject(o) && inWeek(o.completedAt));
    const branchingDone = (state.branchingCaseRuns || []).filter((r) => isPlainObject(r) && r.status === "completed" && inWeek(r.completedAt));
    const simDone = (state.simulations || []).filter((s) => isPlainObject(s) && inWeek(s.submittedAt));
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
      const claimedXp = isPlainObject(claims[id]) ? cleanInt(claims[id].xp, 0, def.rewardXp) : 0;
      return {
        ...def, id, weekStart, weekEnd,
        progress: Math.min(def.progress, def.target),
        complete: def.progress >= def.target,
        claimed: claimedXp >= def.rewardXp,
        claimedXp,
        remainingXp: Math.max(0, def.rewardXp - claimedXp)
      };
    });
  }

  function claimWeeklyMission(stateInput, missionId, nowIso = new Date().toISOString()) {
    const dateKey = romeDateKey(nowIso);
    const mission = weeklyMissions(stateInput, dateKey).find((m) => m.id === missionId);
    if (!mission) return { state: clone(stateInput), awarded: 0, reason: "Missione settimanale non trovata per questa settimana." };
    if (!mission.complete) return { state: clone(stateInput), awarded: 0, reason: "Missione non ancora completata." };
    if (mission.claimed || mission.remainingXp <= 0) {
      return { state: clone(stateInput), awarded: 0, reason: "Ricompensa già riscossa per intero." };
    }
    // Riscossione anche parziale (tetto giornaliero): la parte mancante resta
    // riscuotibile nei giorni successivi della stessa settimana, senza perdite
    // e senza doppi accrediti.
    const result = awardXp(stateInput, {
      type: "weekly-mission",
      sourceKey: mission.id,
      baseXp: mission.remainingXp,
      id: `xp-weekly-${mission.id}-${mission.claimedXp}`,
      reason: `Missione settimanale: ${mission.label}`
    }, nowIso);
    if (result.awarded > 0) {
      result.state.gamification.weeklyMissionClaims[mission.id] = {
        claimedAt: nowIso,
        xp: mission.claimedXp + result.awarded
      };
    }
    return {
      ...result,
      mission,
      partial: result.awarded > 0 && mission.claimedXp + result.awarded < mission.rewardXp
    };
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
    const safe = isPlainObject(state) ? state : {};
    const percentOf = (value) => {
      const n = Number(value);
      return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
    };
    const simPercents = (safe.simulations || []).filter(isPlainObject)
      .map((s) => (isPlainObject(s.result) && Number(s.result.maxScore) > 0
        ? percentOf(Number(s.result.score) / Number(s.result.maxScore)) : null))
      .filter((v) => v !== null);
    const oralPercents = [...(safe.oralSessions || []), ...(safe.oralSimulations || [])]
      .filter(isPlainObject).map((o) => (isPlainObject(o.result) ? percentOf(o.result.percent) : null))
      .filter((v) => v !== null);
    const branchingPercents = (safe.branchingCaseRuns || []).filter(isPlainObject)
      .map((r) => (isPlainObject(r.result) ? percentOf(r.result.percent) : null))
      .filter((v) => v !== null);
    const correct = (safe.attempts || []).filter((a) => isPlainObject(a) && !a.immediateRetry && a.correct).length;
    return {
      bestSimulationPercent: simPercents.length ? Math.round(Math.max(...simPercents) * 100) : 0,
      bestOralPercent: oralPercents.length ? Math.round(Math.max(...oralPercents) * 100) : 0,
      bestBranchingPercent: branchingPercents.length ? Math.round(Math.max(...branchingPercents) * 100) : 0,
      totalCorrect: correct,
      studyDays: studyDateKeys(safe).length,
      simulationsCompleted: (safe.simulations || []).filter(isPlainObject).length,
      oralCompleted: (safe.oralSessions || []).filter(isPlainObject).length
        + (safe.oralSimulations || []).filter(isPlainObject).length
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

  function normalizeChallenge(raw) {
    if (!isPlainObject(raw)) return null;
    const type = ["simulation", "quiz", "oral", "branching"].includes(raw.type) ? raw.type : null;
    if (!type) return null;
    const targetMax = { simulation: 200, quiz: 1000, oral: 100, branching: 100 }[type];
    const challenge = {
      id: cleanId(raw.id) || generatedId("sfida", raw),
      format: "cagliari-gpg-challenge",
      version: 1,
      title: cleanString(raw.title, 90) || "Sfida personale",
      type,
      subject: SUBJECTS.includes(raw.subject) ? raw.subject : null,
      target: cleanInt(raw.target, 1, targetMax, 1),
      targetLabel: cleanString(raw.targetLabel, 120),
      creator: cleanString(raw.creator, 60),
      createdAt: cleanIso(raw.createdAt),
      expiresAt: cleanIso(raw.expiresAt),
      note: "Sfida asincrona locale: nessun backend, nessun invio automatico. Condividi il codice solo con chi vuoi."
    };
    if (raw.importedAt) challenge.importedAt = cleanIso(raw.importedAt);
    return challenge;
  }
  function createChallenge(input = {}, nowIso = new Date().toISOString()) {
    const safeInput = isPlainObject(input) ? input : {};
    const challenge = normalizeChallenge({
      ...safeInput,
      id: cleanId(safeInput.id) || `sfida-${fnv1a(`${nowIso}|${cleanString(safeInput.title, 90)}|${Math.random()}`)}`,
      createdAt: nowIso
    });
    const payload = canonicalStringify(challenge);
    const code = `GPG2.${base64UrlEncode(payload)}.${fnv1a(payload)}`;
    return { challenge, code };
  }

  function decodeChallenge(code) {
    const text = String(code || "").trim();
    if (text.length > LIMITS.challengeCodeChars) throw new Error("Codice sfida troppo lungo: importazione annullata.");
    const match = text.match(/^GPG2\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/);
    if (!match) throw new Error("Codice sfida non riconosciuto (formato GPG2.…).");
    let payload;
    try { payload = base64UrlDecode(match[1]); } catch (_) { throw new Error("Codice sfida danneggiato: decodifica fallita."); }
    if (payload.length > 3000) throw new Error("Codice sfida troppo grande: importazione annullata.");
    if (fnv1a(payload) !== match[2]) throw new Error("Codice sfida modificato o danneggiato: checksum non corrispondente.");
    let parsed;
    try { parsed = JSON.parse(payload); } catch (_) { throw new Error("Codice sfida danneggiato: contenuto non leggibile."); }
    if (!isPlainObject(parsed) || parsed.format !== "cagliari-gpg-challenge" || parsed.version !== 1) {
      throw new Error("Codice sfida di formato diverso.");
    }
    const challenge = normalizeChallenge(parsed);
    if (!challenge) throw new Error("Codice sfida non valido: tipo o obiettivo non riconosciuti.");
    return challenge;
  }

  function evaluateChallenge(state, challengeInput, questions = []) {
    const challenge = normalizeChallenge(challengeInput) || {
      type: "quiz", target: 1, subject: null, createdAt: null, expiresAt: null
    };
    const since = challenge.importedAt || challenge.createdAt || "";
    const after = (iso) => !since || String(iso || "") >= since;
    const safe = isPlainObject(state) ? state : {};
    let progress = 0;
    let detail = "";
    if (challenge.type === "simulation") {
      const scores = (safe.simulations || []).filter((s) => isPlainObject(s) && after(s.submittedAt) && isPlainObject(s.result))
        .map((s) => cleanNum(s.result.score, -1000, 2000, 0));
      progress = scores.length ? Math.max(...scores) : 0;
      detail = `Miglior punteggio simulazione dal ${since ? since.slice(0, 10) : "inizio"}: ${progress}`;
    } else if (challenge.type === "quiz") {
      const byId = new Map((Array.isArray(questions) ? questions : []).filter(isPlainObject).map((q) => [q.id, q]));
      progress = (safe.attempts || []).filter((a) => isPlainObject(a) && a.correct && !a.immediateRetry && after(a.answeredAt)
        && (!challenge.subject || (byId.get(a.questionId) && byId.get(a.questionId).subject === challenge.subject))).length;
      detail = `${progress} risposte corrette${challenge.subject ? ` in ${challenge.subject}` : ""}`;
    } else if (challenge.type === "oral") {
      progress = [...(safe.oralSessions || []), ...(safe.oralSimulations || [])]
        .filter((o) => isPlainObject(o) && after(o.completedAt)).length;
      detail = `${progress} attività orali completate`;
    } else {
      const percents = (safe.branchingCaseRuns || [])
        .filter((r) => isPlainObject(r) && r.status === "completed" && after(r.completedAt) && isPlainObject(r.result))
        .map((r) => Math.round(cleanNum(r.result.percent, 0, 1, 0) * 100));
      progress = percents.length ? Math.max(...percents) : 0;
      detail = `Miglior caso a bivi: ${progress}%`;
    }
    return {
      progress,
      target: challenge.target,
      complete: progress >= challenge.target,
      detail,
      expired: Boolean(challenge.expiresAt && Date.now() > Date.parse(challenge.expiresAt))
    };
  }

  function importChallenge(stateInput, code, nowIso = new Date().toISOString()) {
    const challenge = decodeChallenge(code);
    const state = clone(stateInput);
    state.gamification = normalizeGamification(state.gamification, nowIso);
    if (state.gamification.importedChallenges.some((c) => c.id === challenge.id)) {
      return { state, applied: false, challenge, reason: "Sfida già importata." };
    }
    if (state.gamification.importedChallenges.length >= LIMITS.challenges) {
      return { state, applied: false, challenge, reason: "Troppe sfide importate: rimuovi prima quelle vecchie da un backup pulito." };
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
    const published = (Array.isArray(questions) ? questions : [])
      .filter((q) => isPlainObject(q) && q.reviewStatus === "verificato");
    const weakConceptIds = new Set(Object.values((state && state.concepts) || {})
      .filter((c) => isPlainObject(c) && typeof c.conceptId === "string" && (c.oralWeak || c.state === "fragile" || c.needsReview))
      .map((c) => c.conceptId));
    const pick = (pool) => {
      if (!pool.length) return null;
      const weak = pool.filter((q) => weakConceptIds.has(q.conceptId));
      const candidates = weak.length && rng() < 0.6 ? weak : pool; // riprogramma deboli senza escludere il resto
      return candidates[Math.floor(rng() * candidates.length)];
    };
    if (kind === "caso") {
      const safeCases = (Array.isArray(cases) ? cases : []).filter(isPlainObject);
      if (!safeCases.length) throw new Error("Nessun caso disponibile per l'urna orale.");
      return oralPromptFromCase(safeCases[Math.floor(rng() * safeCases.length)], "caso");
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
      id: cleanId(sessionInput.id) || `oral-${Date.parse(nowIso)}-${fnv1a(JSON.stringify(sessionInput.prompt || {}))}`,
      kind: cleanString(sessionInput.kind, 60) || (sessionInput.prompt && sessionInput.prompt.kind) || "materia",
      prompt: sanitizePrompt(sessionInput.prompt) || sanitizePrompt({}),
      prepMinutes: normalizeOralTimers(sessionInput).prepMinutes,
      exposureMinutes: normalizeOralTimers(sessionInput).exposureMinutes,
      prepUsedSeconds: sessionInput.prepUsedSeconds == null ? null : cleanInt(sessionInput.prepUsedSeconds, 0, 3600),
      exposureUsedSeconds: sessionInput.exposureUsedSeconds == null ? null : cleanInt(sessionInput.exposureUsedSeconds, 0, 3600),
      attemptedAt: cleanIso(sessionInput.attemptedAt),
      revealedAt: cleanIso(sessionInput.revealedAt),
      rubric: sanitizeRubric(sessionInput.rubric).rubric,
      criticalErrorsChecked: Array.isArray(sessionInput.criticalErrorsChecked)
        ? sessionInput.criticalErrorsChecked.slice(0, 20).map((v) => v === true) : [],
      selfNotes: String(sessionInput.selfNotes || "").slice(0, 1000),
      audio: isPlainObject(sessionInput.audio) && sessionInput.audio.recorded
        ? { recorded: true, durationSeconds: sessionInput.audio.durationSeconds == null ? null : cleanInt(sessionInput.audio.durationSeconds, 0, 3600), stored: "solo-sessione-locale-non-nel-backup" }
        : { recorded: false },
      result, nextReviewDate: addDaysToDateKey(todayKey, result.nextReviewDays),
      startedAt: cleanIso(sessionInput.startedAt) || nowIso, completedAt: nowIso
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
    const rows = (Array.isArray(sectionResults) ? sectionResults : []).filter(isPlainObject).map((section) => {
      const result = scoreOralRubric(section.rubric || {}, section.criticalErrorsChecked || []);
      return { sectionId: cleanString(section.sectionId, 60), label: cleanString(section.label, 120) || cleanString(section.sectionId, 60), ...result };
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

  function seededShuffle(items, seedText) {
    let seed = parseInt(fnv1a(String(seedText)), 16) >>> 0;
    const rng = () => {
      seed = (1664525 * seed + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    return shuffle(items, rng);
  }
  function normalizeBranchingCase(caseItem, shuffleSeed = null) {
    if (!isPlainObject(caseItem) || !caseItem.id) return null;
    const native = branchingNodesOf(caseItem);
    let nodes; let startNodeId; let synthesized = false;
    if (native) {
      startNodeId = cleanId(native.startNodeId) || null;
      nodes = native.nodes.slice(0, 50).filter(isPlainObject).map((node, index) => ({
        id: cleanId(node.id) || `nodo-${index + 1}`,
        title: cleanString(node.title, 200) || `Bivio ${index + 1}`,
        prompt: cleanString(node.prompt || node.text || node.scenario, 2000),
        choices: (Array.isArray(node.choices) ? node.choices : (Array.isArray(node.options) ? node.options : []))
          .slice(0, 8).filter(isPlainObject).map((choice, choiceIndex) => ({
            id: cleanId(choice.id) || `scelta-${choiceIndex + 1}`,
            label: cleanString(choice.label || choice.text, 600) || `Scelta ${choiceIndex + 1}`,
            nextNodeId: cleanId(choice.nextNodeId || choice.next) || null,
            feedback: cleanString(choice.feedback || choice.explanation, 3000),
            criticalError: Boolean(choice.criticalError || (Array.isArray(choice.criticalErrors) && choice.criticalErrors.length)),
            criticalErrorLabel: typeof choice.criticalError === "string"
              ? cleanString(choice.criticalError, 600)
              : cleanString((choice.criticalErrors || [])[0], 600) || null,
            scores: Object.fromEntries(BRANCH_DIMENSIONS.map((dim) => [
              dim.id,
              clampNumber((isPlainObject(choice.scores) ? choice.scores : (isPlainObject(choice.points) ? choice.points : {}))[dim.id],
                0, 2, choice.criticalError ? 0 : 1)
            ]))
          }))
      }));
      if (!startNodeId && nodes.length) startNodeId = nodes[0].id;
    } else {
      const keyPoints = cleanStringArray(caseItem.keyPoints, 12, 600);
      const critical = cleanStringArray(caseItem.criticalErrors, 12, 600);
      if (keyPoints.length < 2 || critical.length < 1) return null;
      synthesized = true;
      const steps = keyPoints.slice(0, 3);
      startNodeId = "bivio-1";
      nodes = steps.map((keyPoint, index) => {
        const secondary = BRANCH_DIMENSIONS[(index + 1) % BRANCH_DIMENSIONS.length].id;
        const correctScores = Object.fromEntries(BRANCH_DIMENSIONS.map((dim) => [dim.id, dim.id === secondary ? 1 : 2]));
        const wrongA = critical[index % critical.length];
        const wrongB = critical[(index + 1) % critical.length];
        const choices = [
          { id: "corretta", label: index % 3 === 0 ? `${keyPoint} e documenta subito quanto accaduto` : keyPoint, nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: cleanString(`Corretto: è un punto indispensabile del caso. ${caseItem.solution || ""}`, 3000), criticalError: false, criticalErrorLabel: null, scores: correctScores },
          { id: "critica-a", label: wrongA, nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: "Errore critico: questa condotta va evitata. Rileggi la soluzione ragionata nel debrief.", criticalError: true, criticalErrorLabel: wrongA, scores: { sicurezza: 0, legalita: 0, comunicazione: 0, documentazione: 0 } },
          { id: "rimanda", label: "Rimanda senza annotare né avvisare", nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: "Scelta debole: mancano comunicazione, allerta e documentazione.", criticalError: false, criticalErrorLabel: null, scores: { sicurezza: 1, legalita: 1, comunicazione: 0, documentazione: 0 } }
        ];
        if (wrongB && wrongB !== wrongA) {
          choices.push({ id: "critica-b", label: wrongB, nextNodeId: index + 1 < steps.length ? `bivio-${index + 2}` : null, feedback: "Errore critico: condotta da evitare per limiti e sicurezza della GPG.", criticalError: true, criticalErrorLabel: wrongB, scores: { sicurezza: 0, legalita: 0, comunicazione: 1, documentazione: 0 } });
        }
        const rotate = (parseInt(fnv1a(`${caseItem.id}:${index}`), 16) + index) % choices.length;
        return {
          id: `bivio-${index + 1}`,
          title: `Bivio ${index + 1} di ${steps.length}`,
          prompt: cleanString(index === 0 ? caseItem.scenario : "La situazione evolve: qual è la prossima condotta corretta?", 2000),
          choices: [...choices.slice(rotate), ...choices.slice(0, rotate)]
        };
      });
    }
    // Mescolamento a ogni tentativo (seed salvato nel run): la scelta migliore
    // non deve essere prevedibile per posizione, nativa o fallback che sia.
    // Senza seed l'ordine resta quello dei dati (solo controlli di validita').
    if (shuffleSeed) {
      nodes.forEach((node) => {
        node.choices = seededShuffle(node.choices, `${shuffleSeed}:${caseItem.id}:${node.id}`);
      });
    }
    const errors = [];
    const nodeIds = new Set();
    nodes.forEach((node) => {
      if (nodeIds.has(node.id)) errors.push(`Nodo duplicato: ${node.id}.`);
      nodeIds.add(node.id);
      if (!node.choices.length) errors.push(`Nodo ${node.id} senza scelte.`);
      const choiceIds = new Set();
      node.choices.forEach((choice) => {
        if (choiceIds.has(choice.id)) errors.push(`Scelta duplicata ${choice.id} nel nodo ${node.id}.`);
        choiceIds.add(choice.id);
        if (choice.nextNodeId && !nodes.some((n) => n.id === choice.nextNodeId)) {
          errors.push(`Scelta ${choice.id} punta a nodo inesistente ${choice.nextNodeId}.`);
        }
      });
    });
    if (!nodeIds.has(startNodeId)) errors.push(`Nodo iniziale ${startNodeId} inesistente.`);
    // Cicli raggiungibili: un grafo con ciclo potrebbe intrappolare l'utente.
    if (!errors.length) {
      const byId = new Map(nodes.map((node) => [node.id, node]));
      const visiting = new Set();
      const visited = new Set();
      const visit = (nodeId) => {
        if (visited.has(nodeId)) return false;
        if (visiting.has(nodeId)) return true;
        visiting.add(nodeId);
        const node = byId.get(nodeId);
        const cyclic = node.choices.some((choice) => choice.nextNodeId && visit(choice.nextNodeId));
        visiting.delete(nodeId);
        visited.add(nodeId);
        return cyclic;
      };
      if (visit(startNodeId)) errors.push("Il caso a bivi contiene un ciclo: struttura non valida.");
    }
    return {
      caseId: caseItem.id,
      title: cleanString(caseItem.title, 300),
      synthesized,
      startNodeId,
      nodes,
      errors,
      valid: errors.length === 0
    };
  }
  function branchingScore(run) {
    const dimensions = {};
    BRANCH_DIMENSIONS.forEach((dim) => { dimensions[dim.id] = { id: dim.id, label: dim.label, score: 0, max: 0, percent: 0 }; });
    (Array.isArray(run.steps) ? run.steps : []).filter(isPlainObject).forEach((step) => {
      BRANCH_DIMENSIONS.forEach((dim) => {
        dimensions[dim.id].score += cleanNum(isPlainObject(step.scores) ? step.scores[dim.id] : 0, 0, 2, 0);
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
    const shuffleSeed = `${caseItem && caseItem.id}-${Date.parse(nowIso) || Date.now()}-${Math.random().toString(16).slice(2)}`;
    const normalized = normalizeBranchingCase(caseItem, shuffleSeed);
    if (!normalized || !normalized.valid) {
      throw new Error(normalized
        ? `Caso a bivi non valido: ${normalized.errors.join(" ")}`
        : "Questo caso non ha una struttura a bivi: resta consultabile con rubrica.");
    }
    return {
      id: `branching-${caseItem.id}-${Date.parse(nowIso)}`,
      caseId: caseItem.id,
      title: cleanString(caseItem.title, 300),
      synthesized: normalized.synthesized,
      status: "in-progress",
      currentNodeId: normalized.startNodeId,
      steps: [],
      criticalErrors: [],
      startedAt: nowIso,
      completedAt: null,
      result: null,
      shuffleSeed
    };
  }
  function chooseBranch(runInput, caseItem, choiceId, nowIso = new Date().toISOString()) {
    const normalized = normalizeBranchingCase(caseItem, isPlainObject(runInput) ? runInput.shuffleSeed : null);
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
        solution: cleanString(caseItem.solution, 4000),
        keyPoints: cleanStringArray(caseItem.keyPoints, 12, 500),
        criticalErrors: cleanStringArray(caseItem.criticalErrors, 12, 500),
        sources: sanitizeSources(caseItem.sources),
        note: run.criticalErrors.length
          ? "Debrief: hai commesso almeno un errore critico. Rileggi punti indispensabili e limiti GPG, poi ripeti il caso domani."
          : "Debrief: nessuna condotta critica. Confronta comunque le tue scelte con la soluzione ragionata."
      };
    }
    return { run, step, node, choice, normalized };
  }


  /* ---- Informatica interattiva: ordinamento azioni ---- */
  function createOrderingActivity(steps, rng = Math.random) {
    const clean = (Array.isArray(steps) ? steps : []).slice(0, 12).filter(isPlainObject)
      .map((step, index) => ({
        id: cleanId(step.id) || `passo-${index + 1}`,
        label: cleanString(step.label || step.text, 300)
      }))
      .filter((step) => step.label);
    return {
      type: "ordering",
      steps: shuffle(clean, rng),
      correctOrder: clean.map((step) => step.id)
    };
  }
  function scoreOrderingActivity(activity, submittedIds) {
    const correct = activity && Array.isArray(activity.correctOrder) ? activity.correctOrder : [];
    const submitted = Array.isArray(submittedIds) ? submittedIds.map((id) => cleanId(id)) : [];
    const exact = correct.filter((id, index) => submitted[index] === id).length;
    return {
      total: correct.length,
      exact,
      percent: correct.length ? Math.round((exact / correct.length) * 1000) / 1000 : 0,
      complete: correct.length > 0 && exact === correct.length && submitted.length === correct.length
    };
  }

  return {
    APP_VERSION,
    SCHEMA_VERSION,
    MIN_SUPPORTED_SCHEMA_VERSION,
    SUPPORTED_SCHEMA_VERSIONS,
    CLEAN_START_VERSION,
    STORAGE_KEYS,
    OLD_STORAGE_KEYS,
    SCHEMA_MIGRATIONS,
    TIME_ZONE,
    MASTERY_STATES,
    MISSION_PRESETS,
    DIAGNOSIS_DISTRIBUTION,
    clone,
    canonicalStringify,
    fnv1a,
    shuffle,
    LIMITS,
    safeUrl,
    sanitizeState,
    summarizeState,
    previewBackupMerge,
    normalizeChallenge,
    createOrderingActivity,
    scoreOrderingActivity,
    createEmptyState,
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
    initializeStoredState,
    finalizeStoredCleanup,
    resetStoredState,
    schemaVersionOf,
    assertNotFutureSchema,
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
    SESSION_MINUTES, FREE_SESSION_PRESETS, COURSE_SUBJECTS, LESSON_STATUS_LABELS,
    buildCoursePath, computeLessonProgress, computeCourseProgress, estimateRemainingSessions,
    markLessonActivity, syncLessonCompletions, buildFreeSession, resumeTarget, resumeAlternatives, completedCaseIds, attemptedCaseIds, caseStatusById, caseOutcomeOfReview, conceptFragile, conceptShortReview, conceptWorkUnits, isReviewLikeConcept, estimateStateBytes, trimStateToBudget, englishStemInfo, englishTextInfo,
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
  const STORAGE_KEY = Core.STORAGE_KEYS.main;
  const SNAPSHOT_KEYS = Core.STORAGE_KEYS.snapshots;
  const SNAPSHOT_META_KEY = Core.STORAGE_KEYS.snapshotMeta;
  const UNDO_KEY = Core.STORAGE_KEYS.undo;
  const SUBJECT_LABELS = {
    tulps: "TULPS e vigilanza privata",
    penale: "Diritto e procedura penale",
    tuel: "TUEL ed enti locali",
    amministrativo: "Diritto amministrativo",
    privacy: "Privacy e videosorveglianza",
    inglese: "Inglese operativo",
    informatica: "Informatica e sicurezza digitale"
  };

  let data = { questions: [], cases: [], lessons: null, examProfile: null, examPresets: [] };
  let pendingStorageNotice = null;
  let lastSavedHash = null;
  let lastPersistedRawHash = null;
  let storageWarning = null;
  let multiTabConflictState = null;
  let saveFailureNotified = false;
  let persistenceBlocked = false;
  let dataProblem = null;
  let pendingCleanup = null;
  let settingsDirty = false;
  let informaticaDirty = false;
  let updateDeferred = false;
  let selectedLessonId = null;
  let state = loadState();
  let currentView = "home";
  let quizSession = null;
  let simulationTimer = null;
  let pendingBackup = null;
  let backupReplaceDownloaded = false;
  let materialTab = "cases";
  let lastSessionLabel = "";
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


  function progressBarHtml(percent) {
    const value = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
    return `<div class="progress-track" aria-hidden="true"><div class="progress-fill progress-fill--${value}" data-progress="${value}"></div></div>`;
  }
  function applyProgressBars(root = document) {
    // CSP-safe: niente attributi style nel markup; classi progress-fill--N dal
    // CSS, piu' custom property e larghezza via CSSOM come rinforzo.
    $$("[data-progress]", root).forEach((element) => {
      const value = Math.max(0, Math.min(100, Math.round(Number(element.dataset.progress) || 0)));
      element.style.setProperty("--progress", `${value}%`);
      element.style.width = `${value}%`;
    });
  }
  function refreshBadges() {
    if (!data.questions.length) return;
    const snapshot = () => JSON.stringify({
      badges: state.gamification.badges,
      mapUnlocks: state.gamification.mapUnlocks,
      records: state.gamification.personalRecords
    });
    const before = snapshot();
    state = Core.evaluateBadges(state, { questions: data.questions, cases: data.cases }).state;
    if (snapshot() !== before) saveState(false);
  }
  function rawHash(raw) { return raw ? Core.fnv1a(raw) : null; }
  function readMainRaw() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (_) { return null; }
  }
  function readExternalInfo() {
    const raw = readMainRaw();
    if (!raw || rawHash(raw) === lastPersistedRawHash) return null;
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (_) {
      return { kind: "corrupt", raw };
    }
    const version = Core.schemaVersionOf(parsed);
    if (version !== null && version > Core.SCHEMA_VERSION) {
      return { kind: "future", schemaVersion: version, raw };
    }
    if (!Core.validateStateShape(parsed).ok) return { kind: "corrupt", raw };
    try {
      const external = Core.migrateState(parsed);
      return stateHash(external) === lastSavedHash
        ? null : { kind: "state", state: external, raw };
    } catch (_) { return { kind: "corrupt", raw }; }
  }
  function readExternalState() {
    const info = readExternalInfo();
    return info && info.kind === "state" ? info.state : null;
  }
  function blockForExternalProblem(info) {
    if (!info || (info.kind !== "future" && info.kind !== "corrupt")) return false;
    persistenceBlocked = true;
    dataProblem = info.kind === "future"
      ? { kind: "future", schemaVersion: info.schemaVersion }
      : { kind: "corrupt", keys: [STORAGE_KEY], rawPreserved: true };
    pendingStorageNotice = info.kind === "future"
      ? "I tuoi progressi sono stati salvati da una versione più recente dell’app: qui non vengono modificati né declassati. Apri l’app aggiornata per continuare."
      : "I progressi salvati su questo tablet non si riescono a leggere. Non ho cancellato né sovrascritto niente: fai uno screenshot e chiedi aiuto, oppure ripristina una copia dei progressi.";
    renderDataProblem();
    showToast(pendingStorageNotice);
    return true;
  }
  function announce(message) {
    const announcer = $("#sr-announcer");
    if (announcer) announcer.textContent = message;
  }
  function renderDataProblem() {
    const area = $("#data-problem");
    if (!area) return;
    if (!dataProblem) { area.hidden = true; area.innerHTML = ""; return; }
    const titles = {
      corrupt: "Progressi non leggibili: non ho cancellato niente",
      future: "Progressi di una versione più recente",
      "migration-deferred": "Aggiornamento dei progressi rimandato",
      "migration-incomplete": "Aggiornamento dei progressi non completato"
    };
    area.hidden = false;
    area.innerHTML = `<h2 id="data-problem-title" tabindex="-1">${escapeHtml(titles[dataProblem.kind] || "Problema con i progressi salvati")}</h2>
      <p>${escapeHtml(pendingStorageNotice || "")}</p>
      ${dataProblem.kind === "corrupt" ? `<p>Puoi ripristinare una copia dei progressi salvata fuori dal tablet, scaricare i dati illeggibili per chiedere aiuto, oppure — solo se lo scegli tu — ricominciare da zero. Finché non scegli, non salvo nuovi progressi sopra quelli illeggibili.</p>
      <div class="action-row">
        <button class="button primary" type="button" id="data-problem-restore">Ripristina da una copia</button>
        <button class="button" type="button" id="data-problem-download-raw">Scarica i dati illeggibili</button>
        <button class="button danger" type="button" id="data-problem-reset">Ricomincia da zero</button>
      </div>` : ""}
      ${dataProblem.kind === "future" ? "<p>Chiudi questa scheda vecchia e apri l’app aggiornata: i progressi nuovi restano intatti.</p>" : ""}`;
    const restore = $("#data-problem-restore", area);
    if (restore) restore.addEventListener("click", () => {
      showView("progress");
      const input = $("#backup-file");
      if (input) input.focus();
    });
    const downloadRaw = $("#data-problem-download-raw", area);
    if (downloadRaw) downloadRaw.addEventListener("click", () => {
      const raw = readMainRaw() || "";
      const blob = new Blob([raw], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `cagliari-gpg-dati-illeggibili-${todayKey()}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Dati illeggibili scaricati: conservali e chiedi aiuto, non cancellare i dati del browser.");
    });
    const reset = $("#data-problem-reset", area);
    if (reset) reset.addEventListener("click", resetProgress);
  }
  function finalizeCleanupAfterVerifiedRender() {
    if (!pendingCleanup) return true;
    const result = Core.finalizeStoredCleanup(localStorage, pendingCleanup);
    if (result.ok) {
      pendingCleanup = null;
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({ type: "CLEAN_OLD_CACHES" });
      }
      return true;
    }
    // Vecchie chiavi ancora presenti: restano finché il nuovo archivio non
    // è verificato; alla prossima apertura riuscita si riprova.
    return false;
  }
  function isFreshResetState(candidate, reference) {
    return Boolean(candidate?.settings?.cleanStartAt
      && String(candidate.settings.cleanStartAt) > String(reference?.updatedAt || "")
      && !(candidate.attempts || []).length && !Object.keys(candidate.concepts || {}).length);
  }
  function writeStateToStorage(nextState, options = {}) {
    const trimmed = Core.trimStateToBudget(nextState);
    const toWrite = trimmed.state;
    if (trimmed.trimmed) storageWarning = `Cronologia vecchia ridotta di ${trimmed.trimmed} elementi per spazio: progressi e lezioni conservati. Salva una copia dei progressi.`;
    const serialized = JSON.stringify(toWrite);
    const bytes = Core.estimateStateBytes(toWrite);
    if (bytes > Core.LIMITS.stateBudgetBytes) storageWarning = `Dati molto grandi (${Math.ceil(bytes / 1024)} KB): salva una copia dei progressi fuori dal tablet.`;
    const previousRaw = readMainRaw();
    if (previousRaw && previousRaw !== serialized && !options.allowOverwriteProblem) {
      // Ultima linea di difesa: mai sovrascrivere/declassare dati futuri o
      // illeggibili comparsi in un'altra scheda.
      let previousParsed = null;
      try { previousParsed = JSON.parse(previousRaw); } catch (_) { previousParsed = null; }
      const previousVersion = Core.schemaVersionOf(previousParsed);
      if (previousVersion !== null && previousVersion > Core.SCHEMA_VERSION) {
        throw new Error("Progressi di una versione più recente: salvataggio bloccato per non declassarli.");
      }
      if (rawHash(previousRaw) !== lastPersistedRawHash
          && (!previousParsed || !Core.validateStateShape(previousParsed).ok)) {
        throw new Error("Progressi illeggibili in archivio: salvataggio bloccato per non sovrascriverli.");
      }
    }
    if (options.snapshot !== false && previousRaw && previousRaw !== serialized) {
      try {
        JSON.parse(previousRaw);
        let meta = {};
        try { meta = JSON.parse(localStorage.getItem(SNAPSHOT_META_KEY) || "{}"); } catch (_) { meta = {}; }
        const slot = meta.nextSlot === 1 ? 1 : 0;
        localStorage.setItem(SNAPSHOT_KEYS[slot], previousRaw);
        localStorage.setItem(SNAPSHOT_META_KEY, JSON.stringify({ nextSlot: 1 - slot, updatedAt: new Date().toISOString(), hash: rawHash(previousRaw) }));
      } catch (error) {
        storageWarning = "Copia interna non aggiornata (spazio insufficiente?): salva una copia dei progressi fuori dal tablet.";
        console.warn("Copia interna non salvata", error);
      }
    }
    localStorage.setItem(STORAGE_KEY, serialized);
    if (readMainRaw() !== serialized) throw new Error("Verifica scrittura locale non riuscita.");
    lastSavedHash = stateHash(toWrite);
    lastPersistedRawHash = rawHash(serialized);
    return toWrite;
  }
  function loadState() {
    try {
      const result = Core.initializeStoredState(localStorage);
      persistenceBlocked = Boolean(result.blockSave);
      dataProblem = result.problem || null;
      pendingCleanup = result.pendingCleanup || null;
      if (result.notice) pendingStorageNotice = result.notice;
      lastSavedHash = stateHash(result.state);
      lastPersistedRawHash = rawHash(readMainRaw());
      return result.state;
    } catch (error) {
      console.error(error);
      pendingStorageNotice = "Archivio del browser non disponibile: i progressi di questa apertura potrebbero non restare salvati. Usa Chrome sul tablet e salva una copia dei progressi.";
      const empty = Core.createEmptyState();
      lastSavedHash = stateHash(empty);
      return empty;
    }
  }

  function saveState(showError = true) {
    if (persistenceBlocked) return false;
    try {
      const info = multiTabConflictState
        ? { kind: "state", state: multiTabConflictState } : readExternalInfo();
      multiTabConflictState = null;
      if (blockForExternalProblem(info)) return false;
      let external = info && info.kind === "state" ? info.state : null;
      if (external) {
        if (isFreshResetState(external, state)) {
          state = external;
          showToast("Ripartenza da zero rilevata in un'altra scheda.");
        } else {
          state = Core.mergeBackupState(state, external);
          showToast("Progressi di un'altra scheda uniti ai tuoi per non perdere dati.");
        }
      }
      state.updatedAt = new Date().toISOString();
      state = writeStateToStorage(state);
      saveFailureNotified = false;
      if (storageWarning && showError) { showToast(storageWarning); storageWarning = null; }
      return true;
    } catch (error) {
      console.error(error);
      if (showError || !saveFailureNotified) {
        showToast("Salvataggio non riuscito: salva una copia dei progressi e libera spazio nel browser.");
      }
      saveFailureNotified = true;
      return false;
    }
  }
  function commitState(nextState, options = {}) {
    const resolvingCorrupt = Boolean(options.resolveDataProblem
      && dataProblem && dataProblem.kind === "corrupt");
    if (persistenceBlocked && !resolvingCorrupt) {
      showToast(pendingStorageNotice || "Salvataggio bloccato per proteggere i progressi salvati.");
      return false;
    }
    try {
      const info = multiTabConflictState
        ? { kind: "state", state: multiTabConflictState } : readExternalInfo();
      multiTabConflictState = null;
      if (!resolvingCorrupt && blockForExternalProblem(info)) return false;
      const external = !resolvingCorrupt && info && info.kind === "state" ? info.state : null;
      if (external && options.mode !== "reset") {
        if (options.mode === "merge") {
          nextState = Core.mergeBackupState(nextState, external);
          showToast("Progressi di un'altra scheda uniti prima dell'importazione.");
        } else {
          showToast("Dati aggiornati in un'altra scheda: operazione annullata per non perdere lavoro. Chiudi le altre schede, ricarica e riprova.");
          return false;
        }
      }
      nextState.updatedAt = new Date().toISOString();
      state = writeStateToStorage(nextState, {
        snapshot: options.snapshot !== false,
        allowOverwriteProblem: resolvingCorrupt
      });
      if (resolvingCorrupt) {
        dataProblem = null;
        persistenceBlocked = false;
        pendingStorageNotice = null;
        renderDataProblem();
      }
    } catch (error) {
      console.error(error);
      showToast("Salvataggio non riuscito: nessun dato modificato. Salva una copia dei progressi e libera spazio.");
      return false;
    }
    saveFailureNotified = false;
    if (storageWarning) { showToast(storageWarning); storageWarning = null; }
    return true;
  }
  function clearTransientSessions() {
    stopAudioRecording(true);
    stopSpeech();
    clearInterval(simulationTimer);
    clearInterval(oralTimer);
    quizSession = null;
    oralSession = null;
    oralSimSession = null;
    branchingFeedback = null;
    ["#quiz-area", "#simulation-area", "#oral-area", "#branching-area"].forEach((selector) => {
      const area = $(selector);
      if (area) area.innerHTML = "";
    });
  }
  function validateActiveSessionsAgainstData() {
    const questionById = new Map(data.questions.map((q) => [q.id, q]));
    const sim = state.activeSimulation;
    if (sim) {
      const valid = sim.questionIds.every((id) => {
        const question = questionById.get(id);
        const order = sim.optionOrders[id];
        return Boolean(question && Array.isArray(order) && order.length === question.options.length
          && order.every((optionId) => question.options.some((option) => option.id === optionId)));
      });
      if (!valid) {
        state.activeSimulation = null;
        pendingStorageNotice = `${pendingStorageNotice ? `${pendingStorageNotice} ` : ""}Prova scritta interrotta non più utilizzabile: rimossa senza toccare i progressi.`;
        saveState(false);
      }
    }
    if (state.activeBranchingCase) {
      const caseItem = data.cases.find((item) => item.id === state.activeBranchingCase.caseId);
      const normalized = caseItem
        ? Core.normalizeBranchingCase(caseItem, state.activeBranchingCase.shuffleSeed) : null;
      if (!normalized || !normalized.valid
          || !normalized.nodes.some((node) => node.id === state.activeBranchingCase.currentNodeId)) {
        state.activeBranchingCase = null;
        saveState(false);
      }
    }
  }
  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 8000);
  }

  async function fetchJson(path) {
    const response = await fetch(path, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    return response.json();
  }

  async function init() {
    bindStaticEvents();
    initLabs();
    applyAccessibility();
    registerPwa();
    try {
      const [questions, cases, lessons, examProfile, examProfiles] = await Promise.all([
        fetchJson("data/questions.json"),
        fetchJson("data/cases.json"),
        fetchJson("data/lessons.json"),
        fetchJson("data/exam-profile.json"),
        fetchJson("data/exam-profiles.json").catch(() => null)
      ]);
      data = {
        questions: questions.questions || [],
        cases: cases.cases || [],
        lessons,
        examProfile,
        examPresets: examProfiles && Array.isArray(examProfiles.presets) ? examProfiles.presets : []
      };
      // Contenuti verificati prima di rimuovere vecchie chiavi/cache e
      // prima di mostrare la Home: un caricamento a metà non distrugge
      // la possibilità di tornare alla vecchia app funzionante.
      const coursePath = Core.buildCoursePath(data.lessons, data.questions, data.cases);
      if (!data.questions.length || !data.cases.length || !coursePath.length
          || !data.examProfile) {
        throw new Error("Contenuti incompleti o illeggibili.");
      }
      $("#loading").hidden = true;
      populateSubjects();
      validateActiveSessionsAgainstData();
      renderAll();
      showView("home");
      renderDataProblem();
      finalizeCleanupAfterVerifiedRender();
      if (dataProblem) {
        const title = $("#data-problem-title");
        if (title) title.focus({ preventScroll: true });
      } else if (pendingStorageNotice) showToast(pendingStorageNotice);
      if (state.activeSimulation && state.activeSimulation.status === "in-progress") {
        checkSimulationDeadline();
      }
    } catch (error) {
      $("#loading").hidden = true;
      const box = $("#fatal-error");
      box.hidden = false;
      box.innerHTML = `<h2>Contenuti non caricati</h2><p>Controlla la connessione e riprova. Se hai già aperto l’app online una volta, dovrebbe funzionare anche senza internet. I tuoi progressi e i vecchi dati non sono stati cancellati.</p><div class="action-row"><button class="button primary" type="button" id="fatal-retry">Riprova</button></div>`;
      const retry = $("#fatal-retry", box);
      if (retry) retry.addEventListener("click", () => window.location.reload());
      renderDataProblem();
      console.error(error);
    }
  }

  function bindStaticEvents() {
    $$("[data-nav]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.nav)));
    $$("[data-go]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.go)));
    $$("[data-scroll-to]").forEach((button) => button.addEventListener("click", () => {
      const target = document.getElementById(button.dataset.scrollTo);
      if (!target) return;
      target.scrollIntoView({ behavior: state.settings.reduceMotion ? "auto" : "smooth", block: "start" });
      const heading = target.querySelector("h3, h2") || target;
      if (heading && typeof heading.focus === "function") {
        if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
        heading.focus({ preventScroll: true });
      }
    }));
    $("#session-pause").addEventListener("click", pauseSession);
    $("#study-form").addEventListener("submit", startQuizSession);
    $("#study-mode").addEventListener("change", updateStudyAvailability);
    $("#study-subject").addEventListener("change", updateStudyAvailability);
    $("#export-backup").addEventListener("click", async () => {
      const envelope = await downloadBackup({ warn: true });
      if (envelope) showToast("Copia dei progressi salvata: verifica il download e conservala fuori dal tablet.");
    });
    $$("[data-action]").forEach((button) => button.addEventListener("click", () => handleDataAction(button.dataset.action, button)));
    $("#backup-file").addEventListener("change", handleBackupFile);
    $$("[data-material-tab]").forEach((button, index, buttons) => {
      button.addEventListener("click", () => selectMaterialTab(button.dataset.materialTab));
      button.addEventListener("keydown", (event) => {
        let nextIndex = null;
        if (event.key === "ArrowRight") nextIndex = (index + 1) % buttons.length;
        else if (event.key === "ArrowLeft") nextIndex = (index - 1 + buttons.length) % buttons.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = buttons.length - 1;
        if (nextIndex === null) return;
        event.preventDefault();
        selectMaterialTab(buttons[nextIndex].dataset.materialTab, { focus: true });
      });
    });
    $("#materials-search").addEventListener("input", renderMaterials);
    $("#settings-form").addEventListener("submit", saveSettings);
    $$("#settings-form input, #settings-form select").forEach((input) => {
      input.addEventListener("input", () => { settingsDirty = true; });
      input.addEventListener("change", () => { settingsDirty = true; });
    });
    $("#hero-resume").addEventListener("click", resumeFreePath);
    $("#hero-new-lesson").addEventListener("click", startNewLesson);
    $("#hero-review").addEventListener("click", () => startFreeSession("review"));
    $("#review-start").addEventListener("click", () => startFreeSession("review"));
    $$('input[name="session-minutes"]').forEach((radio) => radio.addEventListener("change", () => {
      state.profile.preferredSessionMinutes = Number(radio.value);
      state.profile.dailyGoalMinutes = Number(radio.value);
      saveState(false);
      renderHome();
    }));
    $("#lesson-subject-filter").addEventListener("change", renderLessons);
    $("#diagnosis-start").addEventListener("click", startDiagnosis);
    $("#diagnosis-skip").addEventListener("click", () => {
      if (state.activeDiagnosis) {
        state.diagnostics.push({ id: state.activeDiagnosis.id, startedAt: state.activeDiagnosis.startedAt, completedAt: new Date().toISOString(), skipped: true, summary: Core.summarizeDiagnosis(Object.values(state.activeDiagnosis.results || {}).filter((r) => r.questionId), data.questions) });
        state.activeDiagnosis = null;
      }
      state.settings.diagnosisSkippedAt = new Date().toISOString();
      const saved = saveState();
      renderAll();
      if (saved) showToast("Prova iniziale saltata: puoi farla quando vuoi da Altro.");
    });
    $("#error-notes-copy").addEventListener("click", async () => {
      const text = state.errorNotes.map((n) => `[${n.createdAt}] ${n.subject} · ${n.topic} (${n.questionId})
${n.stem}
Nota: ${n.note}`).join("\n\n");
      try { await navigator.clipboard.writeText(text || "Nessuna nota."); showToast("Note copiate negli appunti."); }
      catch (_) { showToast("Copia non riuscita su questo browser."); }
    });
    $("#error-notes-export").addEventListener("click", () => {
      downloadJson(`cagliari-gpg-note-errori-${todayKey()}.json`, { format: "cagliari-gpg-error-notes", exportedAt: new Date().toISOString(), notes: state.errorNotes });
      showToast("Note generate: contengono le tue annotazioni in chiaro, custodiscile.");
    });
    $("#reset-progress").addEventListener("click", resetProgress);
    $("#oral-form").addEventListener("submit", startOralDraw);
    $("#oral-simulation-start").addEventListener("click", startOralSimulation);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        stopAudioRecording(false);
        stopSpeech();
        saveState(false);
      } else {
        // Ritorno in foreground: scadenza simulazione e fasi orale controllate
        // subito, senza aspettare il prossimo tick del timer.
        checkSimulationDeadline();
        if (state.activeSimulation && state.activeSimulation.status === "in-progress" && currentView === "prove") {
          renderSimulation();
        }
        oralForegroundCheck();
        if (pwaRegistration) pwaRegistration.update().catch(() => {});
      }
    });
    window.addEventListener("pagehide", () => {
      stopAudioRecording(true);
      stopSpeech();
      saveState(false);
    });
    window.addEventListener("storage", (event) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      let parsed = null;
      try { parsed = JSON.parse(event.newValue); } catch (_) {
        blockForExternalProblem({ kind: "corrupt" });
        return;
      }
      const externalVersion = Core.schemaVersionOf(parsed);
      if (externalVersion !== null && externalVersion > Core.SCHEMA_VERSION) {
        // Scheda vecchia: mai unire/declassare dati di schema futuro.
        blockForExternalProblem({ kind: "future", schemaVersion: externalVersion });
        return;
      }
      if (!Core.validateStateShape(parsed).ok) {
        blockForExternalProblem({ kind: "corrupt" });
        return;
      }
      let external = null;
      try { external = Core.migrateState(parsed); } catch (_) {
        blockForExternalProblem({ kind: "corrupt" });
        return;
      }
      if (stateHash(external) === lastSavedHash) return;
      if (isSessionBusy()) {
        multiTabConflictState = external;
        showToast("Progressi aggiornati in un'altra scheda: verranno uniti al prossimo salvataggio per non perdere l'attività in corso.");
        return;
      }
      state = external;
      lastSavedHash = stateHash(state);
      lastPersistedRawHash = rawHash(event.newValue);
      renderAll();
      showToast("Progressi aggiornati da un'altra scheda.");
    });
  }

  const VIEW_ALIASES = { study: "lessons", simulation: "prove", oral: "prove", materials: "lessons" };
  function selectMaterialTab(tab, options = {}) {
    materialTab = ["cases", "manual", "dispense"].includes(tab) ? tab : "cases";
    $$("[data-material-tab]").forEach((button) => {
      const selected = button.dataset.materialTab === materialTab;
      button.setAttribute("aria-selected", String(selected));
      button.tabIndex = selected ? 0 : -1;
      if (selected && options.focus) button.focus();
    });
    const panel = $("#materials-area");
    if (panel) panel.setAttribute("aria-labelledby", `tab-${materialTab}`);
    renderMaterials();
  }
  function isSessionBusy() {
    // Completo e indipendente dalla vista: un aggiornamento non deve mai
    // ricaricare sopra attività in corso o lavoro non salvato.
    const reportNote = $("#report-note");
    return Boolean(
      (quizSession && quizSession.index < quizSession.items.length)
      || (state.activeMission && state.activeMission.status === "in-progress"
        && state.activeMission.index < (state.activeMission.items || []).length)
      || (state.activeDiagnosis
        && state.activeDiagnosis.index < (state.activeDiagnosis.items || []).length)
      || (state.activeSimulation && state.activeSimulation.status === "in-progress")
      || oralSession
      || oralSimSession
      || state.activeOral
      || state.activeOralSimulation
      || (state.activeBranchingCase && state.activeBranchingCase.status === "in-progress")
      || editorDirty
      || settingsDirty
      || informaticaDirty
      || pendingBackup
      || (reportNote && reportNote.value && reportNote.value.trim())
      || (typeof audioState !== "undefined" && (audioState.recorder || audioState.starting))
      || ("speechSynthesis" in window
        && (window.speechSynthesis.speaking || window.speechSynthesis.paused))
    );
  }
  function pauseSession() {
    persistSessionProgress();
    // Onestà sul salvataggio: se è bloccato (dati da proteggere) o fallisce
    // (spazio), non dire «è tutto salvato». Il secondo saveState scrive
    // l'intero stato, quindi il suo esito è quello che conta.
    const saved = saveState(false);
    showView("home");
    showToast(saved
      ? "Pausa: è tutto salvato. Premi CONTINUA quando vuoi riprendere."
      : "Pausa: salvataggio non riuscito o bloccato per proteggere i progressi. Non chiudere l’app: risolvi l’avviso sui dati o salva una copia dei progressi, poi riprova.");
  }
  function showView(viewInput) {
    const view = VIEW_ALIASES[viewInput] || viewInput;
    if (view !== "prove") stopAudioRecording(false);
    if (view !== "session" && view !== "prove") stopSpeech();
    currentView = view;
    document.body.dataset.view = view;
    ["home", "session", "lessons", "prove", "progress", "settings"].forEach((name) => {
      const el = $(`#view-${name}`);
      if (el) el.hidden = name !== view;
    });
    $$("[data-nav]").forEach((button) => {
      if (button.dataset.nav === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    renderAll();
    const heading = $(`#view-${view} h2`);
    if (heading) heading.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: state.settings.reduceMotion ? "auto" : "smooth" });
    maybeShowDeferredUpdate();
  }

  function publishedQuestions() {
    return data.questions.filter((q) => q.reviewStatus === "verificato");
  }

  function conceptState(conceptId) {
    return state.concepts[conceptId] || null;
  }

  function stats() {
    const st = Core.computeStats(state, data.questions, data.cases, todayKey(), { profile: currentExamProfile() });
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
    const course = courseProgress();
    const remaining = course.lessonsTotal - course.lessonsCompleted;
    return `
      <p class="progress-big"><strong>${course.lessonsCompleted}/${course.lessonsTotal} lezioni fatte</strong> · ${remaining} rimaste</p>
      ${progressBarHtml(course.percent)}
      <div class="stat-grid">
        <div class="stat"><strong>${course.lessonsCompleted}/${course.lessonsTotal}</strong><span>lezioni fatte</span></div>
        <div class="stat"><strong>${remaining}</strong><span>lezioni rimaste</span></div>
        <div class="stat"><strong>${course.casesDone}/${course.casesTotal}</strong><span>casi riusciti</span></div>
        <div class="stat"><strong>${course.conceptsConsolidated}/${course.conceptsTotal}</strong><span>domande sicure</span></div>
      </div>`;
  }

  function renderAll() {
    if (!data.questions.length) return;
    refreshBadges();
    renderHome();
    renderLessons();
    renderReviewHome();
    renderDiagnosisHome();
    renderReadinessHome();
    renderDashboard();
    renderProgress();
    renderGamification();
    renderSimulationIntro();
    renderOralHome();
    renderMaterials();
    renderBranching();
    renderSettings();
    renderPwaStatus();
    updateSessionBar();
    updateStudyAvailability();
    applyProgressBars();
    maybeShowDeferredUpdate();
  }

  function preferredMinutes() {
    const value = Number(state.profile.preferredSessionMinutes || state.profile.dailyGoalMinutes);
    return Core.SESSION_MINUTES.includes(value) ? value : 15;
  }
  function courseProgress() {
    return Core.computeCourseProgress(state, data.lessons, data.questions, data.cases, preferredMinutes());
  }
  function fmtDateTime(iso) {
    if (!iso) return "mai";
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "mai" : date.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function fmtPercent(value) {
    const n = Number(value) || 0;
    return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
  }
  function estimateText(course) {
    const estimate = course.estimate;
    if (!estimate || estimate.maxSessions === 0) return "Tutte le lezioni sono completate secondo i criteri dell’app.";
    const range = estimate.minSessions === estimate.maxSessions
      ? `circa ${estimate.minSessions} sessioni`
      : `circa ${estimate.minSessions}–${estimate.maxSessions} sessioni`;
    return `Quanto manca, a grandi linee: ${range} da ${estimate.minutes} minuti. È una stima del lavoro rimasto, non una data né una promessa.`;
  }
  function renderHome() {
    const course = courseProgress();
    const resume = Core.resumeTarget(state, data.lessons, data.questions, data.cases);
    const name = state.profile.displayName ? `, ${state.profile.displayName}` : "";
    const remaining = course.lessonsTotal - course.lessonsCompleted;
    const started = course.lessonsCompleted > 0 || state.attempts.length > 0 || resume.kind !== "next-lesson";
    $("#home-title").textContent = started ? `Riprendi quando puoi${name}` : `Inizia quando puoi${name}`;
    $("#home-summary").textContent = `${course.lessonsCompleted}/${course.lessonsTotal} lezioni fatte · ${remaining} rimaste`;
    $("#course-progress-summary").innerHTML = progressBarHtml(course.percent);
    $$('input[name="session-minutes"]').forEach((radio) => { radio.checked = Number(radio.value) === preferredMinutes(); });
    const minutes = preferredMinutes();
    const primary = $("#hero-resume");
    const lesson = resume.lesson
      || (resume.lessonId ? course.lessons.find((l) => l.lessonId === resume.lessonId) : null)
      || null;
    const storedResume = ["session", "diagnosis", "simulation", "oral", "oral-simulation", "branching"].includes(resume.kind);
    const legend = $("#duration-legend");
    if (legend) {
      legend.textContent = storedResume || resume.missingOnlyConfirmation
        ? "Durata per la prossima sessione nuova"
        : "Quanto tempo hai adesso?";
    }
    // Minuti veri: solo per una sessione nuova. Una ripresa mostra il punto
    // esatto (attività/domanda/sezione), non una durata che non verrà usata.
    if (resume.kind === "next-lesson") {
      primary.textContent = `INIZIA LA ${course.lessonsCompleted === 0 && !state.attempts.length ? "PRIMA " : ""}LEZIONE · ${minutes} MINUTI`;
    } else if (resume.kind === "lesson" && resume.missingOnlyConfirmation) {
      primary.textContent = "LEGGI E CONFERMA: CHIUDI LA LEZIONE";
    } else if (resume.kind === "lesson" || resume.kind === "complete") {
      primary.textContent = `${resume.label} · ${minutes} MINUTI`;
    } else {
      primary.textContent = resume.progressText
        ? `${resume.label} · ${resume.progressText.toUpperCase()}`
        : resume.label;
    }
    const lessonName = lesson
      ? `${SUBJECT_LABELS[lesson.subject] || lesson.subject} — ${lesson.title}` : "";
    let detail = "";
    if (resume.kind === "session") {
      detail = `${lesson ? `Lezione: ${lessonName}. ` : ""}Sessione interrotta: eri all’${resume.progressText}. Riprendi dal punto esatto; la durata scelta qui vale per la prossima sessione nuova. Puoi fermarti: è salvato.`;
    } else if (resume.kind === "diagnosis") {
      detail = `Prova iniziale interrotta: eri all’${resume.progressText}. Riprendi dal punto esatto. Puoi fermarti: è salvato.`;
    } else if (resume.kind === "simulation") {
      detail = `Prova scritta a tempo in corso: ${resume.progressText}, ${resume.answered || 0} risposte date. Allenamento indicativo, non una misura definitiva.`;
    } else if (resume.kind === "oral") {
      detail = `Prova orale interrotta: ${resume.progressText}. Riprendi da lì.`;
    } else if (resume.kind === "oral-simulation") {
      detail = `Prova orale completa interrotta: ${resume.progressText}. Riprendi da lì.`;
    } else if (resume.kind === "branching") {
      detail = `Caso pratico con scelte in corso${resume.caseTitle ? `: ${resume.caseTitle}` : ""}. ${resume.progressText}. Riprendi dal punto esatto.`;
    } else if (resume.kind === "lesson" && resume.missingOnlyConfirmation) {
      detail = `Lezione: ${lessonName}. Ti manca solo leggere il riassunto e confermare lo studio per chiudere la lezione.`;
    } else if (resume.kind === "lesson") {
      detail = `Lezione in corso: ${lessonName}. ${resume.needsReading
        ? "Prima leggi il riassunto e premi «Ho letto: fai gli esercizi», poi rispondi."
        : "Studio già confermato: fai gli esercizi per chiudere la lezione."} Puoi interrompere quando vuoi: resta salvato.`;
    } else if (resume.kind === "next-lesson" && lesson) {
      detail = `${course.lessonsCompleted === 0 && !state.attempts.length ? "Prima lezione" : "Prossima lezione"}: ${lessonName}. Prima leggi il riassunto e premi «Ho letto: fai gli esercizi», poi rispondi ad alcune domande. Puoi interrompere quando vuoi: resta salvato.`;
    } else if (resume.kind === "complete") {
      detail = "Tutte le lezioni sono completate secondo i criteri dell’app. Puoi rivedere una lezione quando vuoi.";
    } else {
      detail = "Puoi fermarti quando vuoi: è salvato.";
    }
    $("#home-primary-detail").textContent = detail;
    const alternatives = (resume.alternatives || []).slice(1);
    const altArea = $("#resume-alternatives");
    if (altArea) {
      const hasSession = (resume.alternatives || []).some((item) => item.kind === "session");
      altArea.innerHTML = alternatives.length
        ? `<span class="muted">Altre attività da riprendere:</span> ${alternatives.map((item, index) => `<button class="button" type="button" data-resume-alt="${index + 1}">${escapeHtml(item.label)}${item.lesson ? ` · ${escapeHtml(item.lesson.title)}` : ""}${item.progressText ? ` · ${escapeHtml(item.progressText)}` : ""}</button>`).join("")}${hasSession ? '<span class="muted">Se scegli un’altra attività, ti chiedo conferma prima di mettere da parte la sessione interrotta: le risposte già date restano.</span>' : ""}`
        : "";
      $$("[data-resume-alt]", altArea).forEach((button) => button.addEventListener("click", () => {
        const item = resume.alternatives[Number(button.dataset.resumeAlt)];
        if (item) resumeTargetAction(item);
      }));
    }
    // Niente doppione: se il pulsante grande inizia già la prossima lezione,
    // "Nuova lezione" sparisce; resta "Scegli materia".
    $("#hero-new-lesson").hidden = resume.kind === "next-lesson" || resume.kind === "complete";
    const steps = [...(data.examProfile.nextSteps || [])];
    if (state.settings.customNextStep) steps.unshift({ title: "Promemoria personale", detail: state.settings.customNextStep, date: null });
    const nextSteps = $("#next-steps");
    if (nextSteps) nextSteps.innerHTML = steps.map((step) => `
      <article class="history-item">
        <strong>${escapeHtml(step.title)}</strong>
        ${step.date ? `<span class="pill">${escapeHtml(step.date)}</span>` : ""}
        <p>${escapeHtml(step.detail)}</p>
      </article>`).join("");
    const subjectStats = $("#subject-stats");
    if (subjectStats) subjectStats.innerHTML = course.bySubject.map((item) => `
      <div class="subject-row">
        <span><strong>${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject)}</strong><br>
        <span class="muted">Lezioni ${item.lessonsCompleted}/${item.lessonsTotal} · domande sicure ${item.conceptsConsolidated}/${item.conceptsTotal} · casi riusciti ${item.casesDone}/${item.casesTotal}</span></span>
        <span aria-label="${fmtPercent(item.percent)} per cento del corso">${fmtPercent(item.percent)}%</span>
        ${progressBarHtml(item.percent)}
      </div>`).join("");
    const homeStats = $("#home-stats");
    if (homeStats) homeStats.innerHTML = statCards();
    applyProgressBars();
  }
  function populateSubjects() {
    const entries = Object.entries(SUBJECT_LABELS)
      .filter(([subject]) => publishedQuestions().some((q) => q.subject === subject));
    $("#study-subject").innerHTML = entries
      .map(([subject, label]) => `<option value="${subject}">${escapeHtml(label)}</option>`).join("");
    const lessonFilter = $("#lesson-subject-filter");
    if (lessonFilter && lessonFilter.options.length <= 1) {
      lessonFilter.innerHTML = '<option value="">Tutte le materie</option>' + entries
        .map(([subject, label]) => `<option value="${subject}">${escapeHtml(label)}</option>`).join("");
    }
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
      ? `${count} domande disponibili.`
      : "Nessuna domanda disponibile qui: prova un’altra scelta.";
  }

  function startQuizSession(event) {
    event.preventDefault();
    const mode = $("#study-mode").value;
    const subject = $("#study-subject").value;
    const requested = Number($("#study-count").value);
    const pool = Core.shuffle(quizPool(mode, subject));
    if (!pool.length) {
      showToast("Nessuna domanda disponibile qui: prova un’altra scelta.");
      return;
    }
    if (state.activeMission && state.activeMission.status === "in-progress") {
      if (!confirm("Hai una sessione interrotta. Le risposte già date restano salvate. Metterla da parte e iniziare questo allenamento?")) {
        resumeStoredSession("mission");
        return;
      }
      archiveActiveSession();
    }
    const chosen = pool.slice(0, Math.min(requested, pool.length));
    const nowIso = new Date().toISOString();
    state.activeMission = {
      id: `session-${Date.now()}`, dateKey: todayKey(), minutes: preferredMinutes(),
      sessionKind: "free-quiz", lessonId: null, subject: subject || null, status: "in-progress",
      items: chosen.map((q) => ({ kind: "question", questionId: q.id, conceptId: q.conceptId, subject: q.subject, role: "studio" })),
      index: 0, results: {}, startedAt: nowIso, composition: {}, dueTotal: 0, deferredReviews: 0
    };
    saveState();
    resumeStoredSession("mission");
  }

  function sourceList(question) {
    if (!question.sources || !question.sources.length) return "";
    return `<div class="source-list"><strong>Fonte:</strong> ${question.sources.map((source) => {
      const label = escapeHtml(source.label || source.title || source.type || "Fonte");
      const url = Core.safeUrl(source.url);
      return url
        ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        : label;
    }).join(" · ")}${question.verifiedAt ? ` <span class="muted">(verificata ${escapeHtml(question.verifiedAt)})</span>` : ""}</div>`;
  }
  function sessionTitle() {
    if (!quizSession) return "Stai studiando";
    if (quizSession.type === "diagnosis") return "Prova iniziale facoltativa";
    if (quizSession.sessionKind === "free-review") return "Ripassi";
    if (quizSession.sessionKind === "free-quiz") return "Allenamento libero";
    return quizSession.lessonTitle ? `Lezione · ${quizSession.lessonTitle}` : "Stai studiando";
  }
  function updateSessionBar() {
    const title = $("#session-title");
    const label = $("#session-progress-label");
    if (!title || !label) return;
    title.textContent = sessionTitle();
    label.textContent = quizSession
      ? `Attività ${Math.min(quizSession.index + 1, quizSession.items.length)} di ${quizSession.items.length} · puoi fermarti quando vuoi`
      : "";
    // L'etichetta «è salvato» vale solo se il salvataggio funziona davvero:
    // se è bloccato o è fallito, il pulsante lo dice prima del tocco.
    const pause = $("#session-pause");
    if (pause) {
      pause.textContent = persistenceBlocked
        ? "Pausa ed esci — salvataggio bloccato"
        : saveFailureNotified
          ? "Pausa ed esci — salvataggio non riuscito"
          : "Pausa ed esci — è salvato";
    }
  }
  function renderQuizQuestion(options = {}) {
    const area = $("#quiz-area");
    if (!quizSession) { area.innerHTML = ""; updateSessionBar(); return; }
    updateSessionBar();
    if (quizSession.index >= quizSession.items.length) {
      const wasMission = quizSession.type === "mission";
      const wasDiagnosis = quizSession.type === "diagnosis";
      completeStoredSession();
      let extra = "";
      if (wasDiagnosis) {
        const last = (state.diagnostics || []).slice(-1)[0];
        if (last) extra = `<p>${escapeHtml(last.summary.note)}</p><ul>${last.summary.bySubject.map((r) => `<li><strong>${escapeHtml(SUBJECT_LABELS[r.subject] || r.subject)}:</strong> ${r.correct}/${r.total} · ${escapeHtml(r.label)}</li>`).join("")}</ul><p>I ripassi sono stati impostati con prudenza e compariranno quando saranno pronti.</p>`;
      }
      if (wasMission) extra = `<p>Fatto. Puoi fermarti, farne subito un’altra o riprendere in un altro momento: nessun recupero da fare.</p>`;
      area.innerHTML = `<section class="card quiz-card" aria-labelledby="quiz-done-title">
        <p class="eyebrow">${sessionTitle()} · finita</p>
        <h3 id="quiz-done-title" tabindex="-1">${quizSession.correct}/${quizSession.answered} risposte corrette</h3>
        ${extra}
        <div class="action-row"><button class="button primary" type="button" data-go="home">Torna a Inizia</button>
        <button class="button" type="button" id="quiz-again">Ancora ${preferredMinutes()} minuti</button></div>
      </section>`;
      $("#quiz-again").addEventListener("click", () => startFreeSession(quizSession.sessionKind === "free-review" ? "review" : "lesson", quizSession.lessonId || null));
      $$("[data-go]", area).forEach((b) => b.addEventListener("click", () => showView(b.dataset.go)));
      $("#quiz-done-title").focus();
      renderAll();
      return;
    }
    const item = quizSession.items[quizSession.index];
    if (item.kind === "reading") { renderReadingItem(area, item); return; }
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
        <span class="pill">${escapeHtml(SUBJECT_LABELS[question.subject] || question.subjectLabel)}</span>
        <span>Domanda ${quizSession.index + 1} di ${quizSession.items.length}</span>
        <button class="text-button" type="button" id="bookmark-toggle" aria-pressed="${bookmarked}">${bookmarked ? "★ Segnalibro attivo" : "☆ Segnalibro"}</button>
      </div>
      ${progressBarHtml((quizSession.index / quizSession.items.length) * 100)}
      <h3 id="quiz-question-title" class="question-text" tabindex="-1" lang="${question.subject === "inglese" ? Core.englishStemInfo(question).stemLang : "it"}">${escapeHtml(question.stem)}</h3>
      ${question.subject === "inglese" && state.settings.ttsEnabled !== false && Core.englishStemInfo(question).hasEnglishAudio ? '<div class="action-row"><button class="button" type="button" id="quiz-tts">▶ Ascolta la parte in inglese</button></div>' : ""}
      <form id="quiz-answer-form">
        <fieldset class="options">
          <legend>Scegli una risposta</legend>
          ${quizSession.optionOrder.map((optionId) => {
            const option = question.options.find((o) => o.id === optionId) || { id: optionId, text: "" };
            let cls = "";
            if (feedback && optionId === question.correctOptionId) cls = "correct";
            if (feedback && optionId === feedback.selectedOptionId && !feedback.correct) cls = "wrong";
            return `<label class="option ${cls}">
              <input type="radio" name="answer" value="${escapeHtml(optionId)}" ${feedback ? "disabled" : ""} ${feedback && feedback.selectedOptionId === optionId ? "checked" : ""}>
              <span lang="${question.subject === "inglese" ? Core.englishTextInfo(option.text).lang : "it"}">${escapeHtml(option.text)}${feedback && optionId === question.correctOptionId ? " <strong>(corretta)</strong>" : ""}${feedback && optionId === feedback.selectedOptionId && !feedback.correct ? " <strong>(tua risposta)</strong>" : ""}</span>
            </label>`;
          }).join("")}
        </fieldset>
        <fieldset class="confidence">
          <legend>Quanto eri sicuro?</legend>
          <div class="confidence-grid">
            ${[[1,"Ho indovinato"],[2,"Incerto"],[3,"Abbastanza sicuro"],[4,"Sicuro, so spiegarlo"]].map(([value,label]) => `
              <label><input type="radio" name="confidence" value="${value}" ${feedback ? "disabled" : ""} ${feedback && feedback.confidence === value ? "checked" : ""}>${label}</label>`).join("")}
          </div>
        </fieldset>
        ${feedback ? "" : '<p class="muted">Tocca risposta e sicurezza, in qualsiasi ordine: l’invio parte da solo. Puoi correggere finché non hai toccato entrambi.</p><button class="button primary" type="submit">Conferma risposta</button>'}
      </form>
      ${feedback ? `<div class="feedback ${feedback.correct ? "success" : "error"}" role="status">
        <h3>${feedback.correct ? "✓ Giusto" : "✕ Non è questa"}</h3>
        <p>${escapeHtml(String(question.explanation || "").split(/(?<=[.!?])\s+/)[0] || question.explanation || "")}</p>
        ${question.trap ? '<p class="muted">Era una domanda insidiosa.</p>' : ""}
        <div class="action-row"><button class="button primary large-action" type="button" id="quiz-next">${quizSession.index + 1 === quizSession.items.length ? "Vedi riepilogo" : "Continua"}</button></div>
        <details class="advanced-details">
          <summary>Spiegazione completa e fonte</summary>
          <p>${escapeHtml(question.explanation)}</p>
          ${!feedback.correct && question.distractorExplanations && question.distractorExplanations[feedback.selectedOptionId]
            ? `<p><strong>Perché la tua scelta non va bene:</strong> ${escapeHtml(question.distractorExplanations[feedback.selectedOptionId])}</p>` : ""}
          ${sourceList(question)}
          ${lessonLinkHtml(question)}
          ${concept && concept.srs && concept.srs.dueDate ? `<p class="muted"><strong>Prossimo ripasso:</strong> ${fmtDateKey(concept.srs.dueDate)}</p>` : ""}
          ${reportErrorHtml(question)}
        </details>
      </div>` : ""}
    </section>`;
    $("#bookmark-toggle").addEventListener("click", () => {
      if (state.bookmarks.includes(question.conceptId)) state.bookmarks = state.bookmarks.filter((id) => id !== question.conceptId);
      else state.bookmarks.push(question.conceptId);
      saveState();
      renderQuizQuestion();
      updateStudyAvailability();
      const bookmark = $("#bookmark-toggle");
      if (bookmark) bookmark.focus();
    });
    applyProgressBars(area);
    const quizTts = $("#quiz-tts", area);
    if (quizTts) quizTts.addEventListener("click", () => speakText(Core.englishStemInfo(question).ttsText, "en-GB"));
    const form = $("#quiz-answer-form");
    if (!feedback) {
      form.addEventListener("submit", answerQuizQuestion);
      const maybeAutoSubmit = () => {
        if (form.querySelector('input[name="answer"]:checked')
            && form.querySelector('input[name="confidence"]:checked')) form.requestSubmit();
      };
      $$('input[name="confidence"]', form).forEach((radio) => radio.addEventListener("change", maybeAutoSubmit));
      $$('input[name="answer"]', form).forEach((radio) => radio.addEventListener("change", maybeAutoSubmit));
    }
    bindLessonLinks(area);
    if (feedback) bindReportError(area, question);
    const next = $("#quiz-next");
    if (next) next.addEventListener("click", advanceSession);
    if (options.focusFeedback && next) {
      next.scrollIntoView({ behavior: state.settings.reduceMotion ? "auto" : "smooth", block: "center" });
      next.focus({ preventScroll: true });
    }
  }

  function renderReadingItem(area, item) {
    const course = courseProgress();
    const lesson = course.lessons.find((row) => row.lessonId === item.lessonId)
      || Core.buildCoursePath(data.lessons, data.questions, data.cases)
        .find((row) => row.lessonId === item.lessonId);
    if (!lesson) { advanceSession(); return; }
    const confirmed = Boolean(lesson.criteria && lesson.criteria.confirmed);
    const isLast = quizSession.index + 1 >= quizSession.items.length;
    const paragraphs = String(lesson.body || lesson.summary || "")
      .split(/\n+/).map((part) => part.trim()).filter(Boolean).slice(0, 80);
    const buttonLabel = confirmed
      ? (isLast ? "Studio già confermato: chiudi" : "Studio già confermato: continua")
      : (isLast ? "Ho studiato: chiudi la lezione" : "Ho letto: fai gli esercizi");
    area.innerHTML = `<section class="card quiz-card" aria-labelledby="reading-title">
      <div class="meta-row">
        <span class="pill">${escapeHtml(SUBJECT_LABELS[lesson.subject] || lesson.subject)}</span>
        <span>Attività ${quizSession.index + 1} di ${quizSession.items.length} · Leggi il riassunto</span>
      </div>
      ${progressBarHtml((quizSession.index / quizSession.items.length) * 100)}
      <h3 id="reading-title" class="question-text" tabindex="-1">${escapeHtml(lesson.title)}</h3>
      ${lesson.summary ? `<h4>Che cosa devi sapere</h4><p>${escapeHtml(lesson.summary)}</p>` : ""}
      <div class="lesson-body">${paragraphs.length ? paragraphs.map((part) => `<p>${escapeHtml(part)}</p>`).join("") : "<p>Testo non disponibile: usa la dispensa PDF in Lezioni.</p>"}</div>
      <p class="muted">${isLast
        ? "Se hai letto e studiato il riassunto, conferma: è l’ultimo passo per chiudere questa lezione."
        : "Quando hai letto, conferma lo studio e passa agli esercizi. Puoi fermarti prima con Pausa: riprendi da questa lettura."}</p>
      <div class="action-row">
        <button class="button primary large-action" type="button" id="reading-confirm">${buttonLabel}</button>
        ${lesson.href ? `<a class="button" href="${escapeHtml(Core.safeUrl(lesson.href) || "#")}" target="_blank" rel="noopener noreferrer">Apri dispensa PDF${lesson.page ? ` pag. ${lesson.page}` : ""}</a>` : ""}
      </div>
    </section>`;
    applyProgressBars(area);
    $("#reading-confirm", area).addEventListener("click", () => {
      const nowIso = new Date().toISOString();
      if (!confirmed) {
        state = Core.markLessonActivity(state, lesson.lessonId, "confirmed", nowIso);
        const synced = Core.syncLessonCompletions(state, data.lessons, data.questions, data.cases, nowIso);
        state = synced.state;
        if (synced.newlyCompleted.includes(lesson.lessonId)) {
          showToast("Lezione completata.");
          announce("Lezione completata.");
        } else {
          announce("Studio confermato.");
        }
      }
      const stored = quizSession.type === "mission" ? state.activeMission : state.activeDiagnosis;
      if (stored) {
        stored.results = stored.results || {};
        stored.results[quizSession.index] = {
          kind: "reading", lessonId: lesson.lessonId, confirmed: true
        };
        stored.items = storedItems(quizSession.items);
        stored.index = quizSession.index;
      }
      saveState();
      advanceSession();
    });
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
    const title = $("#quiz-question-title") || $("#quiz-done-title")
      || $("#case-title") || $("#reading-title");
    if (title) title.focus();
  }

  function touchLessonFromRef(ref, nowIso = new Date().toISOString()) {
    const lessonId = quizSession?.lessonId || (typeof ref === "string" && ref.includes("#") ? ref.split("#")[1] : null);
    if (!lessonId) return;
    state = Core.markLessonActivity(state, lessonId, "started", nowIso);
    const synced = Core.syncLessonCompletions(state, data.lessons, data.questions, data.cases, nowIso);
    state = synced.state;
  }
  function renderCaseItem(area, item) {
    const caseItem = item.caseItem;
    if (quizSession.caseStartedIndex !== quizSession.index) {
      quizSession.caseStartedIndex = quizSession.index;
      quizSession.caseStartedAt = Date.now();
    }
    const revealed = Boolean(quizSession.caseRevealed || quizSession.caseRated);
    area.innerHTML = `<section class="card quiz-card" aria-labelledby="case-title">
      <div class="meta-row">
        <span class="pill">${escapeHtml(SUBJECT_LABELS[caseItem.subject] || caseItem.subject || "Operativo")}</span>
        <span>Caso pratico · ${quizSession.index + 1} di ${quizSession.items.length}</span>
      </div>
      ${progressBarHtml((quizSession.index / quizSession.items.length) * 100)}
      <h3 id="case-title" class="question-text" tabindex="-1">${escapeHtml(caseItem.title)}</h3>
      <p>${escapeHtml(caseItem.scenario)}</p>
      <p class="muted">Prova a rispondere a voce o mentalmente, poi confronta con la soluzione. Leggere solo la soluzione non conta come caso riuscito.</p>
      ${revealed ? `<div class="feedback success"><h3>Soluzione ragionata</h3><p>${escapeHtml(caseItem.solution)}</p></div>
        ${caseItem.keyPoints && caseItem.keyPoints.length ? `<div class="key-points"><strong>Punti indispensabili</strong><ul>${caseItem.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
        ${caseItem.criticalErrors && caseItem.criticalErrors.length ? `<div class="key-points"><strong>Errori da evitare</strong><ul>${caseItem.criticalErrors.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
        ${sourceList(caseItem)}
        ${quizSession.caseRated ? `<p><strong>Autovalutazione registrata:</strong> ${escapeHtml(quizSession.caseRated)}</p>
          <div class="action-row"><button class="button primary" type="button" id="quiz-next">${quizSession.index + 1 === quizSession.items.length ? "Vedi riepilogo" : "Continua"}</button></div>`
        : `<fieldset class="confidence"><legend>Come è andata?</legend><div class="confidence-grid">
            ${["Da ripassare", "Quasi: punti mancanti", "Sicuro, so spiegarlo"].map((label) => `<button class="button" type="button" data-case-rate="${escapeHtml(label)}">${escapeHtml(label)}</button>`).join("")}
          </div></fieldset>`}`
      : '<div class="action-row"><button class="button primary" type="button" id="case-attempted">Ho provato: mostra la soluzione</button><button class="button" type="button" id="case-reveal">Mostra la soluzione senza provare</button></div>'}
    </section>`;
    const reveal = $("#case-reveal", area);
    if (reveal) reveal.addEventListener("click", () => {
      quizSession.caseRevealed = true;
      renderQuizQuestion();
      const first = $("[data-case-rate]") || $("#quiz-next");
      if (first) first.focus();
    });
    const attempted = $("#case-attempted", area);
    if (attempted) attempted.addEventListener("click", () => {
      quizSession.caseAttempted = true;
      quizSession.caseRevealed = true;
      renderQuizQuestion();
      const first = $("[data-case-rate]") || $("#quiz-next");
      if (first) first.focus();
    });
    $$("[data-case-rate]", area).forEach((button) => button.addEventListener("click", () => {
      const rating = button.dataset.caseRate;
      const outcome = !quizSession.caseAttempted ? "seen" : rating === "Da ripassare" ? "review" : "completed";
      const review = { id: `case-review-${Date.now()}-${Math.random().toString(16).slice(2)}`, caseId: caseItem.id, rating, reviewedAt: new Date().toISOString(), mode: quizSession.type, outcome, attempted: Boolean(quizSession.caseAttempted), revealedBeforeAttempt: !quizSession.caseAttempted };
      state.caseReviews.push(review);
      touchLessonFromRef(caseItem.lessonRef, review.reviewedAt);
      // Concetti collegati (se lo schema casi li dichiara): autovalutazione prudente, mai padronanza definitiva.
      (caseItem.conceptIds || []).forEach((conceptId) => {
        const concept = state.concepts[conceptId] || Core.blankConcept(conceptId);
        concept.seenAt = concept.seenAt || review.reviewedAt;
        if (rating === "Da ripassare") { concept.state = "fragile"; concept.needsReview = true; Core.ensureSrs(concept); concept.srs.dueDate = todayKey(); concept.srs.intervalDays = 1; }
        else if (concept.state === "nuovo") concept.state = "visto";
        state.concepts[conceptId] = concept;
      });
      quizSession.caseRated = rating;
      awardAndCelebrate({
        type: "case", sourceKey: caseItem.id,
        revealedBeforeAnswer: !quizSession.caseAttempted,
        durationMs: quizSession.caseStartedAt ? Date.now() - quizSession.caseStartedAt : null,
        reason: `Caso pratico: ${caseItem.title}`
      });
      quizSession.answered += 1;
      if (outcome === "completed" && rating === "Sicuro, so spiegarlo") quizSession.correct += 1;
      const stored = quizSession.type === "mission" ? state.activeMission : state.activeDiagnosis;
      if (stored) { stored.results = stored.results || {}; stored.results[quizSession.index] = { caseId: caseItem.id, rating, correct: outcome === "completed" && rating === "Sicuro, so spiegarlo" }; }
      saveState();
      renderQuizQuestion();
      announce(`Autovalutazione registrata: ${rating}.`);
      const nextButton = $("#quiz-next");
      if (nextButton) nextButton.focus();
    }));
    const next = $("#quiz-next", area);
    if (next) next.addEventListener("click", advanceSession);
    applyProgressBars(area);
  }

  function answerQuizQuestion(event) {
    event.preventDefault();
    const item = quizSession.items[quizSession.index];
    const question = item.question;
    const formData = new FormData(event.currentTarget);
    const selected = formData.get("answer");
    const confidence = Number(formData.get("confidence"));
    if (!selected) {
      showToast("Scegli una risposta prima di confermare.");
      return;
    }
    if (![1, 2, 3, 4].includes(confidence)) {
      showToast("Indica quanto eri sicuro: serve per i ripassi.");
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
    touchLessonFromRef(question.lessonRef, attempt.answeredAt);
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
      // Coda breve: errore in sessione ricompare una volta a fine sessione, senza far avanzare la padronanza.
      if (quizSession.type === "mission" && !attempt.correct && !item.immediateRetry
          && !quizSession.items.some((i) => i.immediateRetry && i.conceptId === question.conceptId)) {
        quizSession.items.push({ kind: "question", question, questionId: question.id, conceptId: question.conceptId, subject: question.subject, role: "retry", immediateRetry: true });
      }
      stored.items = storedItems(quizSession.items);
      stored.index = quizSession.index;
    }
    saveState();
    renderQuizQuestion({ focusFeedback: true });
    announce(attempt.correct
      ? "Giusto. Premi Continua per la prossima attività."
      : "Non è questa. Leggi la spiegazione, poi premi Continua.");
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
      <p><strong>Prova di allenamento: ${profile.questionCount} domande, ${profile.durationMinutes} minuti</strong></p>
      <p class="muted">${profile.status === "ufficiale"
        ? (profile.officialDeclared ? "Formato dichiarato ufficiale da chi lo ha inserito: verifica fonte e data nelle impostazioni avanzate." : "Formato ufficiale.")
        : "Non è ancora il formato ufficiale: le modalità ufficiali non sono note. Allenamento indicativo: finché non è fatta la Fase 3 di validità, il punteggio non è una misura definitiva."}
      Punti: corretta ${profile.pointsCorrect} · errata ${profile.pointsWrong} · vuota ${profile.pointsBlank} · soglia ${profile.passingScore}/${validation.maxScore}.</p>
      ${profile.instructions ? `<p class="muted"><strong>Istruzioni:</strong> ${escapeHtml(profile.instructions)}</p>` : ""}
      ${validation.ok ? "" : examValidationHtml(validation)}`;
    const actions = $("#simulation-actions");
    const active = state.activeSimulation;
    if (active && active.status === "in-progress") {
      actions.innerHTML = `<button class="button primary" type="button" id="resume-simulation">Continua la prova scritta</button>
        <button class="button" type="button" id="discard-simulation">Scarta e ricomincia</button>`;
      $("#resume-simulation").addEventListener("click", () => renderSimulation());
      $("#discard-simulation").addEventListener("click", () => {
        if (confirm("Scartare la prova scritta in corso? I progressi di studio non saranno modificati.")) {
          state.activeSimulation = null;
          saveState();
          renderSimulationIntro();
          $("#simulation-area").innerHTML = "";
        }
      });
      if (currentView === "prove") renderSimulation();
    } else if (active && active.status === "submitted") {
      actions.innerHTML = `<button class="button primary" type="button" id="start-simulation" ${validation.ok ? "" : "disabled"}>Inizia la prova scritta</button>`;
      $("#start-simulation").addEventListener("click", startSimulation);
      if (currentView === "prove" && !$("#simulation-area").innerHTML) renderSimulationReport(active);
    } else {
      actions.innerHTML = `<button class="button primary" type="button" id="start-simulation" ${validation.ok ? "" : "disabled"}>Inizia la prova scritta</button>`;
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
        warned5Min: false,
        warned1Min: false,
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
      <nav class="simulation-nav" aria-label="Domande della prova scritta">
        ${sim.questionIds.map((id, index) => `<button type="button" data-sim-index="${index}" class="${sim.answers[id] ? "answered" : ""} ${index === sim.currentIndex ? "current" : ""} ${sim.flags.includes(id) ? "flagged" : ""}" aria-label="Domanda ${index + 1}${sim.answers[id] ? ", risposta data" : ", senza risposta"}${sim.flags.includes(id) ? ", da rivedere" : ""}">${index + 1}</button>`).join("")}
      </nav>
      <h3 id="sim-question-title" class="question-text" tabindex="-1">${escapeHtml(question.stem)}</h3>
      <fieldset class="options">
        <legend>Scegli una risposta</legend>
        ${(sim.optionOrders[question.id] || question.options.map((o) => o.id)).map((optionId) => {
          const option = question.options.find((o) => o.id === optionId) || { id: optionId, text: "" };
          return `<label class="option"><input type="radio" name="sim-answer" value="${escapeHtml(optionId)}" ${sim.answers[question.id] === optionId ? "checked" : ""}><span>${escapeHtml(option.text)}</span></label>`;
        }).join("")}
      </fieldset>
      <div class="action-row">
        <button class="button" type="button" id="sim-prev" ${sim.currentIndex === 0 ? "disabled" : ""}>Precedente</button>
        <button class="button" type="button" id="sim-flag" aria-pressed="${sim.flags.includes(question.id)}">${sim.flags.includes(question.id) ? "⚑ Da rivedere" : "☆ Contrassegna"}</button>
        <button class="button" type="button" id="sim-next" ${sim.currentIndex === sim.questionIds.length - 1 ? "disabled" : ""}>Successiva</button>
        <button class="button primary" type="button" id="sim-submit">Consegna</button>
      </div>
      <p class="muted">La prova viene salvata automaticamente: puoi fermarti e riprenderla. Le spiegazioni arrivano dopo la consegna.</p>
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
      const simNow = state.activeSimulation;
      const left = Date.parse(simNow.deadlineAt) - Date.now();
      timer.textContent = formatTime(left);
      if (left <= 0) { submitSimulation(true); return; }
      if (left <= 60000 && !simNow.warned1Min) {
        simNow.warned1Min = true;
        timer.dataset.warning = "1min";
        showToast("Prova scritta: manca 1 minuto.");
        saveState(false);
      } else if (left <= 5 * 60000 && !simNow.warned5Min) {
        simNow.warned5Min = true;
        timer.dataset.warning = "5min";
        showToast("Prova scritta: mancano 5 minuti. Controlla le domande contrassegnate.");
        saveState(false);
      }
      if (Math.floor(left / 1000) % 15 === 0) saveState(false);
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
    const xp = awardAndCelebrate({
      type: "simulation", sourceKey: sim.id,
      scorePercent: sim.result.percentOfMax, passed: sim.result.passed,
      durationMs: Object.values(sim.durationsMs || {}).reduce((sum, value) => sum + (Number(value) || 0), 0),
      questionCount: sim.questionIds.length,
      reason: `Prova scritta: ${sim.result.score}/${sim.result.maxScore}`
    });
    renderSimulationIntro();
    renderSimulationReport(sim);
    renderHome();
    renderDashboard();
    renderProgress();
    renderGamification();
    showToast(auto ? "Tempo scaduto: prova consegnata." : "Prova consegnata.");
  }

  function renderSimulationReport(sim) {
    const area = $("#simulation-area");
    const result = sim.result || Core.scoreSimulation(sim, data.questions, sim.profile);
    const totalDuration = Object.values(sim.durationsMs || {}).reduce((sum, value) => sum + value, 0);
    const errors = sim.questionIds.map((id) => data.questions.find((q) => q.id === id)).filter((q) => q && sim.answers[q.id] !== q.correctOptionId);
    area.innerHTML = `<section class="card simulation-card" aria-labelledby="sim-report-title">
      <p class="eyebrow">Risultato della prova scritta${sim.autoSubmitted ? " · consegnata a tempo scaduto" : ""}</p>
      <h3 id="sim-report-title" tabindex="-1">${result.score}/${result.maxScore} · ${result.passed ? "sopra la soglia" : "sotto la soglia"} (${result.passingScore})</h3>
      <p>${result.correct} corrette · ${result.wrong} errate · ${result.blank} senza risposta · tempo sulle domande ${formatTime(totalDuration)}.</p>
      <p>Punti applicati: corretta ${result.pointsCorrect}, errata ${result.pointsWrong}, vuota ${result.pointsBlank}${result.penaltyTotal ? ` · totale penalità/vuote ${result.penaltyTotal}` : ""}.</p>
      <p class="muted"><strong>Allenamento indicativo:</strong> finché non è fatta la Fase 3 di validità delle prove, questo punteggio non è una misura definitiva di preparazione.</p>
      <p class="muted">Impostazioni usate in questa prova: ${escapeHtml(sim.profile.label)}${sim.profile.source ? ` · fonte: ${escapeHtml(sim.profile.source)}` : ""}${sim.profile.sourceDate ? ` del ${fmtDateKey(sim.profile.sourceDate)}` : ""}. È un allenamento, non una previsione ufficiale.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Materia</th><th>Corrette</th><th>Errate</th><th>Vuote</th><th>Totale</th><th>Punti</th></tr></thead>
        <tbody>${result.bySubject.map((row) => `<tr><td>${escapeHtml(SUBJECT_LABELS[row.subject] || row.subject)}</td><td>${row.correct}</td><td>${row.wrong}</td><td>${row.blank}</td><td>${row.total}</td><td>${row.score}/${row.maxScore}</td></tr>`).join("")}</tbody>
      </table></div>
      <h4>Domande da ripassare (${errors.length})</h4>
      ${errors.length ? errors.map((question) => `<details class="history-item">
        <summary><strong>${escapeHtml(SUBJECT_LABELS[question.subject] || question.subjectLabel)}:</strong> ${escapeHtml(question.stem)}</summary>
        <p><strong>Risposta corretta:</strong> ${escapeHtml((question.options.find((o) => o.id === question.correctOptionId) || {}).text || "")}</p>
        <p>${escapeHtml(question.explanation)}</p>
        ${sourceList(question)}
        ${lessonLinkHtml(question)}
      </details>`).join("") : "<p>Nessun errore in questa prova.</p>"}
      <div class="action-row"><button class="button primary" type="button" id="sim-new-after-report">Nuova prova scritta</button>
      <button class="button" type="button" id="sim-study-errors">Ripassa gli errori</button></div>
    </section>`;
    $("#sim-new-after-report").addEventListener("click", () => {
      state.activeSimulation = null;
      saveState();
      startSimulation();
    });
    bindLessonLinks(area);
    $("#sim-study-errors").addEventListener("click", () => {
      showView("lessons");
      $("#study-mode").value = "fragile";
      updateStudyAvailability();
    });
  }

  function renderMaterials() {
    if (!data.lessons) return;
    const norm = Core.normalizeLessons(data.lessons);
    const query = ($("#materials-search").value || "").trim().toLowerCase();
    const statuses = Core.caseStatusById(state);
    const statusLabel = { seen: "solo letto", attempted: "provato", review: "da rifare", completed: "riuscito" };
    $("#materials-summary").textContent = `${data.cases.length} casi pratici, riassunti rapidi e ${norm.dispense.length} dispense PDF. Tocca un caso per aprirlo.`;
    const area = $("#materials-area");
    if (materialTab === "cases") {
      const cases = data.cases.filter((item) => !query || `${item.title} ${item.scenario} ${item.solution}`.toLowerCase().includes(query));
      area.innerHTML = cases.length ? cases.map((item) => {
        const branching = Core.normalizeBranchingCase(item);
        const status = statuses.get(item.id);
        return `<details class="card material-card compact-card">
        <summary><strong>${escapeHtml(item.title)}</strong>
          <span class="muted"> · ${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject || "Operativo")}${status ? ` · ${statusLabel[status]}` : " · mai aperto"}</span></summary>
        <p>${escapeHtml(item.scenario)}</p>
        <div class="action-row">
          ${branching && branching.valid ? `<button class="button primary" type="button" data-branching-case="${escapeHtml(item.id)}">Svolgi il caso con scelte</button>` : ""}
          <button class="button" type="button" data-case-toggle="${escapeHtml(item.id)}" aria-expanded="false">Mostra soluzione</button>
        </div>
        <div id="case-${CSS.escape(item.id)}" hidden>
          <div class="feedback success"><h3>Soluzione ragionata</h3><p>${escapeHtml(item.solution)}</p></div>
          ${item.keyPoints && item.keyPoints.length ? `<div class="key-points"><strong>Punti indispensabili</strong><ul>${item.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${item.criticalErrors && item.criticalErrors.length ? `<div class="key-points"><strong>Errori da evitare</strong><ul>${item.criticalErrors.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${sourceList(item)}
        </div>
      </details>`; }).join("") : '<div class="card">Nessun caso corrisponde alla ricerca.</div>';
      $$("[data-branching-case]", area).forEach((button) => button.addEventListener("click", () => startBranching(button.dataset.branchingCase)));
      $$("[data-case-toggle]", area).forEach((button) => button.addEventListener("click", () => {
        const panel = document.getElementById(`case-${button.dataset.caseToggle}`);
        const open = panel.hidden;
        panel.hidden = !open;
        button.setAttribute("aria-expanded", String(open));
        button.textContent = open ? "Nascondi soluzione" : "Mostra soluzione";
        if (open && !state.caseReviews.some((r) => r.caseId === button.dataset.caseToggle)) {
          state.caseReviews.push({ id: `case-seen-${Date.now()}`, caseId: button.dataset.caseToggle, rating: "Solo letto", reviewedAt: new Date().toISOString(), mode: "materials", outcome: "seen", attempted: false, revealedBeforeAttempt: true });
          saveState(false);
        }
      }));
      return;
    }
    if (materialTab === "manual") {
      const sections = norm.manualSections.map((section) => ({
        ...section,
        items: section.items.filter((item) => !query || `${section.title} ${item}`.toLowerCase().includes(query))
      })).filter((section) => section.items.length || (query && section.title.toLowerCase().includes(query)));
      area.innerHTML = sections.length ? sections.map((section) => `<details class="card material-card compact-card" id="manual-${escapeHtml(section.anchor)}">
        <summary><strong>${escapeHtml(section.title)}</strong>${section.subject ? ` <span class="muted">· ${escapeHtml(SUBJECT_LABELS[section.subject] || section.subject)}</span>` : ""}</summary>
        <ul>${section.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </details>`).join("") : '<div class="card">Nessun riassunto corrisponde alla ricerca.</div>';
      return;
    }
    const allDispense = [...norm.dispense, ...norm.lessons];
    const dispense = allDispense.filter((item) => !query || `${item.title} ${item.description} ${item.sections.map((x) => x.title).join(" ")}`.toLowerCase().includes(query));
    area.innerHTML = dispense.length ? dispense.map((item) => `<details class="card material-card compact-card">
      <summary><strong>${escapeHtml(item.title)}</strong>${item.subject ? ` <span class="muted">· ${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject)}</span>` : ""}</summary>
      ${item.description ? `<p>${escapeHtml(item.description)}</p>` : '<p class="muted">Dispensa PDF, disponibile anche senza internet dopo la prima apertura online.</p>'}
      ${Core.safeUrl(item.file) ? `<a class="button" href="${escapeHtml(Core.safeUrl(item.file))}" target="_blank" rel="noopener noreferrer">Apri dispensa PDF</a>` : ""}
      ${item.sections.length ? `<h4>Sezioni</h4><ul>${item.sections.map((section) => `<li>${Core.safeUrl(item.file) ? `<a href="${escapeHtml(Core.safeUrl(item.file) + (section.page ? "#page=" + section.page : ""))}" target="_blank" rel="noopener noreferrer">${escapeHtml(section.title)}</a>` : escapeHtml(section.title)}${section.page ? ` <span class="muted">pag. ${section.page}</span>` : ""}${section.summary ? `<br><span class="muted">${escapeHtml(section.summary)}</span>` : ""}</li>`).join("")}</ul>` : ""}
    </details>`).join("") : '<div class="card">Nessuna dispensa corrisponde alla ricerca.</div>';
  }

  function renderProgress() {
    if (!data.questions.length) return;
    $("#progress-stats").innerHTML = statCards();
    renderMasteryDetail();
    const undo = readUndoSnapshot();
    const canUndo = undo && undo.afterHash && undo.afterHash === stateHash(state);
    $("#migration-status").innerHTML = `${pendingStorageNotice ? `<div class="preview-box warning" role="alert">${escapeHtml(pendingStorageNotice)}</div>` : ""}${canUndo ? '<button class="button" type="button" id="undo-import">Annulla ultimo ripristino</button>' : ""}`;
    const undoButton = $("#undo-import");
    if (undoButton) undoButton.addEventListener("click", undoLastImport);
    const backupSize = $("#backup-size");
    if (backupSize) backupSize.textContent = `Dati sul tablet: circa ${Math.ceil(Core.estimateStateBytes(state) / 1024)} KB. L’app conserva anche copie interne, ma non sostituiscono la copia fuori dal tablet.`;
    const recentAttempts = [...state.attempts].slice(-10).reverse();
    const recentSimulations = [...state.simulations].slice(-5).reverse();
    const recentMissions = [...(state.missions || [])].slice(-5).reverse();
    const recentDiagnostics = [...(state.diagnostics || [])].slice(-3).reverse();
    $("#history-list").innerHTML = `
      ${recentMissions.length ? `<h4>Sessioni</h4>${recentMissions.map((m) => `<div class="history-item"><strong>${fmtDateKey(m.dateKey)}</strong> · ${escapeHtml(m.status === "completed" ? "finita" : "messa da parte")} · ${escapeHtml(m.minutes || "")} min${m.correct !== undefined ? ` · ${escapeHtml(m.correct)}/${escapeHtml(m.answered)} corrette` : ""}</div>`).join("")}` : ""}
      ${recentDiagnostics.length ? `<h4>Prova iniziale</h4>${recentDiagnostics.map((d) => `<div class="history-item">${escapeHtml(new Date(d.completedAt).toLocaleString("it-IT"))} · ${d.skipped ? "saltata" : `${escapeHtml(d.summary.correct)}/${escapeHtml(d.summary.total)} corrette`}</div>`).join("")}` : ""}
      ${recentSimulations.length ? `<h4>Prove scritte</h4>${recentSimulations.map((sim) => `<div class="history-item"><strong>${escapeHtml(sim.result ? sim.result.score : "—")}/${escapeHtml(sim.result && sim.result.maxScore != null ? sim.result.maxScore : sim.questionIds.length)}</strong> · ${escapeHtml(new Date(sim.submittedAt).toLocaleString("it-IT"))}</div>`).join("")}` : ""}
      ${(state.oralSimulations || []).length ? `<h4>Prove orali complete</h4>${[...state.oralSimulations].slice(-3).reverse().map((sim) => `<div class="history-item"><strong>${escapeHtml(sim.result.mainReferenceScore30)}/30</strong> materie e caso · inglese +${escapeHtml(sim.result.increments.inglese)}/1,5 · informatica +${escapeHtml(sim.result.increments.informatica)}/1,5 · ${escapeHtml(new Date(sim.completedAt).toLocaleString("it-IT"))}</div>`).join("")}` : ""}
      ${(state.oralSessions || []).length ? `<h4>Prove orali</h4>${[...state.oralSessions].slice(-5).reverse().map((o) => `<div class="history-item"><strong>${Math.round((o.result.percent || 0) * 100)}%</strong> · ${escapeHtml(o.prompt.title || o.kind)} · ripasso ${fmtDateKey(o.nextReviewDate)}</div>`).join("")}` : ""}
      ${(state.branchingCaseRuns || []).length ? `<h4>Casi pratici con scelte</h4>${[...state.branchingCaseRuns].slice(-5).reverse().map((r) => `<div class="history-item"><strong>${Math.round(((r.result && r.result.percent) || 0) * 100)}%</strong> · ${escapeHtml(r.title)}</div>`).join("")}` : ""}
      ${recentAttempts.length ? `<h4>Ultime risposte</h4>${recentAttempts.map((attempt) => {
        const q = data.questions.find((item) => item.id === attempt.questionId);
        return `<div class="history-item">${attempt.correct ? "✓" : "✕"} <strong>${escapeHtml(q ? SUBJECT_LABELS[q.subject] : "Domanda")}</strong> · ${escapeHtml(q ? q.stem : attempt.questionId)}<br><span class="muted">${escapeHtml(new Date(attempt.answeredAt).toLocaleString("it-IT"))}</span></div>`;
      }).join("")}` : '<p class="muted">Nessuna risposta registrata.</p>'}`;
  }

  function stateLossesHtml() {
    const s = Core.summarizeState(state);
    return `<p><strong>Con la sostituzione perderesti i progressi attuali:</strong> ${s.attempts} risposte, ${s.missions} sessioni, ${s.simulations} prove scritte, ${s.oralSessions + s.oralSimulations} prove orali, ${s.caseReviews} casi, ${s.bookmarks} segnalibri e ${s.errorNotes} note. Impostazioni e impostazioni della prova restano.</p>`;
  }
  function saveUndoSnapshot() {
    try {
      localStorage.setItem(UNDO_KEY, JSON.stringify({
        state: Core.clone(state),
        attemptCount: state.attempts.length,
        simulationCount: state.simulations.length,
        createdAt: new Date().toISOString(),
        afterHash: null
      }));
      return true;
    } catch (error) {
      console.warn("Copia di annullamento non salvata", error);
      return false;
    }
  }
  function stateHash(value) {
    const copy = Core.clone(value);
    delete copy.updatedAt;
    return Core.fnv1a(Core.canonicalStringify(copy));
  }


  function markUndoAfterHash() {
    const undo = readUndoSnapshot();
    if (!undo) return false;
    undo.afterHash = stateHash(state);
    try {
      localStorage.setItem(UNDO_KEY, JSON.stringify(undo));
      return true;
    } catch (_) {
      return false;
    }
  }

  function readUndoSnapshot() {
    try {
      const raw = localStorage.getItem(UNDO_KEY);
      if (!raw) return null;
      const undo = JSON.parse(raw);
      if (!undo || typeof undo !== "object" || !Core.validateStateShape(undo.state).ok) return null;
      return undo;
    } catch {
      return null;
    }
  }

  function undoLastImport() {
    const undo = readUndoSnapshot();
    if (!undo) return;
    if (!undo.afterHash || undo.afterHash !== stateHash(state)) {
      showToast("Annullamento non più disponibile dopo nuove attività: usa una copia salvata.");
      return;
    }
    if (!confirm("Annullare l’ultimo ripristino e tornare ai progressi precedenti?")) return;
    if (!commitState(Core.migrateState(undo.state), { mode: "replace" })) return;
    try { localStorage.removeItem(UNDO_KEY); } catch (_) { /* undo già rimosso */ }
    clearTransientSessions();
    pendingBackup = null;
    renderAll();
    showToast("Ripristino annullato: progressi precedenti recuperati.");
  }

  async function sha256Hex(text) {
    if (!crypto?.subtle) return null;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  async function makeBackupEnvelope(payload = state) {
    // Payload sempre normalizzato: il backup non contiene mai stato malformato.
    const cleanPayload = Core.migrateState(payload);
    const canonical = Core.canonicalStringify(cleanPayload);
    const hex = await sha256Hex(canonical);
    return {
      format: "cagliari-gpg-backup",
      schemaVersion: Core.SCHEMA_VERSION,
      appVersion: Core.APP_VERSION,
      exportedAt: new Date().toISOString(),
      payload: cleanPayload,
      checksum: hex || `fnv1a-${Core.fnv1a(canonical)}`,
      checksumAlgorithm: hex ? "SHA-256" : "FNV-1a (fallback non crittografico: contesto senza WebCrypto)"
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


  async function downloadBackup(options = {}) {
    const envelope = await makeBackupEnvelope();
    const bytes = Core.estimateStateBytes(envelope);
    const kb = Math.ceil(bytes / 1024);
    if (options.warn && !confirm(`La copia (${kb} KB) contiene nome, note, cronologia e progressi leggibili da chi apre il file (audio escluso). Conservala fuori dal tablet in un posto sicuro. Salvarla?`)) {
      return null;
    }
    if (bytes > Core.LIMITS.backupWarnBytes
        && !confirm(`Attenzione: la copia è molto grande (${kb} KB) e potrebbe essere lenta da ripristinare. Salvarla comunque?`)) {
      return null;
    }
    downloadJson(`cagliari-gpg-progressi-${todayKey()}.json`, envelope);
    showToast(`Copia salvata (${kb} KB): verifica il download e conservala fuori dal tablet.`);
    return envelope;
  }

  async function handleBackupFile(event) {
    const file = event.target.files[0];
    pendingBackup = null;
    backupReplaceDownloaded = false;
    const area = $("#backup-preview");
    if (!file) { area.innerHTML = ""; return; }
    try {
      if (file.size > Core.LIMITS.backupFileBytes) throw new Error("File troppo grande (oltre 10 MB).");
      const envelope = JSON.parse(await file.text());
      if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)
          || envelope.format !== "cagliari-gpg-backup") {
        throw new Error("Questo file non è una copia dei progressi CagliariGPG.");
      }
      if (!Number.isInteger(envelope.schemaVersion) || envelope.schemaVersion < Core.MIN_SUPPORTED_SCHEMA_VERSION) {
        throw new Error("Questa copia è di una versione precedente e non viene importata: la partenza pulita è già avvenuta. Usa una copia salvata dalla P2.3.1 o da una versione successiva compatibile.");
      }
      if (envelope.schemaVersion > Core.SCHEMA_VERSION
          || (envelope.payload && Number.isInteger(envelope.payload.schemaVersion)
            && envelope.payload.schemaVersion > Core.SCHEMA_VERSION)) {
        throw new Error("Questa copia è stata salvata da una versione più recente dell’app e qui non viene importata, per non perdere dati nuovi. Aggiorna prima l’app, poi ripristina la copia.");
      }
      const validation = Core.validateStateShape(envelope.payload);
      if (!validation.ok) throw new Error(validation.errors.join(" "));
      const canonical = Core.canonicalStringify(envelope.payload);
      const algorithm = envelope.checksumAlgorithm
        || (String(envelope.checksum || "").startsWith("fnv1a-") ? "FNV-1a" : "SHA-256");
      let checksumOk = false;
      if (algorithm === "SHA-256") {
        const hex = await sha256Hex(canonical);
        if (!hex) {
          throw new Error("Verifica del file non disponibile qui: copia non importata per sicurezza.");
        }
        checksumOk = hex === envelope.checksum;
      } else if (String(algorithm).startsWith("FNV")) {
        checksumOk = `fnv1a-${Core.fnv1a(canonical)}` === envelope.checksum;
      } else {
        throw new Error("Verifica del file non riconosciuta: copia non importata.");
      }
      if (!checksumOk) throw new Error("File modificato o danneggiato: copia non importata.");
      pendingBackup = { ...envelope, payload: Core.migrateState(envelope.payload) };
      const payload = pendingBackup.payload;
      const preview = Core.previewBackupMerge(state, payload);
      const added = preview.added;
      area.innerHTML = `<div class="preview-box"><h4>Copia dei progressi trovata</h4>
        <p>Salvata il ${escapeHtml(new Date(envelope.exportedAt).toLocaleString("it-IT"))}. File verificato: non risulta modificato o danneggiato.${envelope.schemaVersion > Core.SCHEMA_VERSION ? " " : ""}</p>
        <p>Contiene: ${preview.incoming.attempts} risposte · ${preview.incoming.missions} sessioni · ${preview.incoming.simulations} prove scritte · ${preview.incoming.oralSessions + preview.incoming.oralSimulations} prove orali · ${preview.incoming.caseReviews} casi · ${preview.incoming.lessonRecords} lezioni con attività.</p>
        ${validation.warnings.length ? `<p role="alert"><strong>Attenzione:</strong> ${validation.warnings.map(escapeHtml).join(" ")}</p>` : ""}
        <label class="radio-card"><input type="radio" name="backup-mode" value="merge" checked><span><strong>Unisci ai progressi attuali</strong><br><span class="muted">Scelta consigliata. Aggiunge ${added.attempts} risposte, ${added.missions} sessioni, ${added.simulations} prove scritte, ${added.caseReviews} casi e ${added.lessonRecords} lezioni nuove, senza cancellare il resto.</span></span></label>
        <label class="radio-card"><input type="radio" name="backup-mode" value="replace"><span><strong>Sostituisci tutto</strong><br><span class="muted">Richiede prima una copia dei progressi attuali e una conferma.</span></span></label>
        <div id="backup-replace-safeguards" hidden>
          ${stateLossesHtml()}
          <button class="button" type="button" id="backup-download-before-replace">Salva prima una copia attuale</button>
          <label class="check-line"><input type="checkbox" id="backup-replace-confirm"><span>Confermo la sostituzione completa.</span></label>
        </div>
        <div class="action-row"><button class="button primary" type="button" id="backup-apply">Applica</button>
        <button class="button" type="button" id="backup-cancel">Annulla</button></div></div>`;
      $$('input[name="backup-mode"]', area).forEach((radio) => radio.addEventListener("change", updateBackupApplyState));
      $("#backup-download-before-replace").addEventListener("click", async () => {
        const downloaded = await downloadBackup();
        backupReplaceDownloaded = Boolean(downloaded);
        updateBackupApplyState();
        if (downloaded) showToast("Copia attuale salvata: verifica il download prima di sostituire.");
      });
      $("#backup-replace-confirm").addEventListener("change", updateBackupApplyState);
      $("#backup-cancel").addEventListener("click", () => {
        pendingBackup = null;
        area.innerHTML = '<p class="muted">Ripristino annullato: nessun dato modificato.</p>';
        event.target.value = "";
      });
      $("#backup-apply").addEventListener("click", applyBackupPreview);
    } catch (error) {
      area.innerHTML = `<div class="preview-box warning" role="alert"><strong>Copia non importata:</strong> ${escapeHtml(error.message)} Nessun dato è stato modificato.</div>`;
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
    const nextState = mode === "replace"
      ? Core.migrateState(pendingBackup.payload)
      : Core.mergeBackupState(state, pendingBackup.payload);
    if (!saveUndoSnapshot()) {
      if (mode === "replace") {
        showToast("Copia di sicurezza interna non salvata (spazio insufficiente?): sostituzione annullata.");
        return;
      }
      if (!confirm("Copia interna di annullamento non salvata (spazio insufficiente?): unire comunque, senza annullamento immediato?")) return;
    }
    if (!commitState(nextState, { mode, resolveDataProblem: true })) return;
    finalizeCleanupAfterVerifiedRender();
    const undoReady = markUndoAfterHash();
    pendingBackup = null;
    const backupInput = $("#backup-file");
    if (backupInput) backupInput.value = "";
    clearTransientSessions();
    $("#backup-preview").innerHTML = `<div class="preview-box"><strong>Progressi ripristinati e salvati</strong> (${mode === "replace" ? "sostituzione" : "unione"}).${undoReady ? " Puoi annullare qui sopra se non svolgi nuove attività." : ""}</div>`;
    renderAll();
    showToast("Progressi ripristinati e salvati.");
  }
  function renderSettings() {
    if (settingsDirty) return;
    $("#setting-name").value = state.profile.displayName || "";
    $("#setting-goal").value = String(preferredMinutes());
    $("#setting-text-size").value = state.settings.textSize || "normal";
    const themeSelect = $("#setting-theme");
    if (themeSelect) themeSelect.value = state.settings.theme || "auto";
    const ttsCheckbox = $("#setting-tts");
    if (ttsCheckbox) ttsCheckbox.checked = state.settings.ttsEnabled !== false;
    $("#setting-contrast").checked = Boolean(state.settings.highContrast);
    $("#setting-sound").checked = Boolean(state.settings.soundEnabled);
    $("#setting-reduce-motion").checked = Boolean(state.settings.reduceMotion);
    $("#setting-next-step").value = state.settings.customNextStep || "";
  }


  function applyAccessibility() {
    document.documentElement.dataset.textSize = state.settings.textSize || "normal";
    document.documentElement.dataset.contrast = state.settings.highContrast ? "high" : "normal";
    document.documentElement.dataset.motion = state.settings.reduceMotion ? "reduced" : "normal";
    document.documentElement.dataset.theme = ["auto", "light", "dark"].includes(state.settings.theme)
      ? state.settings.theme : "auto";
  }
  function applyTextSize() { applyAccessibility(); }

  function saveSettings(event) {
    event.preventDefault();
    state.profile.displayName = $("#setting-name").value.trim().slice(0, 60);
    state.profile.preferredSessionMinutes = Number($("#setting-goal").value);
    state.profile.dailyGoalMinutes = Number($("#setting-goal").value);
    state.settings.textSize = $("#setting-text-size").value;
    state.settings.highContrast = $("#setting-contrast").checked;
    state.settings.soundEnabled = $("#setting-sound").checked;
    state.settings.reduceMotion = $("#setting-reduce-motion").checked;
    state.settings.customNextStep = $("#setting-next-step").value.trim().slice(0, 140);
    const themeSelect = $("#setting-theme");
    if (themeSelect) state.settings.theme = themeSelect.value;
    const ttsCheckbox = $("#setting-tts");
    if (ttsCheckbox) state.settings.ttsEnabled = ttsCheckbox.checked;
    applyAccessibility();
    const saved = saveState();
    if (saved) settingsDirty = false;
    $("#settings-message").textContent = saved
      ? "Impostazioni salvate sul dispositivo."
      : "Impostazioni non salvate: spazio insufficiente nel browser.";
    renderAll();
  }


  async function resetProgress() {
    if (dataProblem && dataProblem.kind === "future") {
      showToast("Progressi di una versione più recente: da questa scheda vecchia non vengono cancellati. Apri l’app aggiornata.");
      return;
    }
    const corrupt = Boolean(dataProblem && dataProblem.kind === "corrupt");
    if (corrupt) {
      if (!confirm("I progressi salvati non si riescono a leggere. Ricominciare da zero li cancella definitivamente, insieme ai vecchi dati CagliariGPG sullo stesso indirizzo. Se non hai una copia fuori dal tablet, prima fai uno screenshot e chiedi aiuto. Vuoi davvero ricominciare da zero?")) return;
      if (!confirm("Conferma definitiva: dopo vedrai 0/43 lezioni fatte e 43 rimaste, e i dati illeggibili non saranno recuperabili dall’app. Ricominciare da zero?")) return;
    } else {
      if (!confirm("Ricominciare da zero su questo tablet? Prima viene salvata una copia dei progressi attuali. Vengono cancellati i dati CagliariGPG su questo indirizzo, inclusi eventuali vecchi dati della vecchia app concorso nello stesso browser; dati di altri siti o app non CagliariGPG non vengono toccati.")) return;
      const envelope = await downloadBackup();
      if (!envelope) return;
      if (!confirm("Copia salvata: verifica che il download sia riuscito. Confermi di ricominciare da zero (0/43 lezioni fatte, 43 rimaste)?")) return;
    }
    const info = readExternalInfo();
    if (!corrupt && info && info.kind === "future") {
      blockForExternalProblem(info);
      return;
    }
    if (!corrupt && info && info.kind === "corrupt") {
      blockForExternalProblem(info);
      return;
    }
    const external = info && info.kind === "state" ? info.state : null;
    if (external && !isFreshResetState(external, state)) {
      showToast("Progressi aggiornati in un’altra scheda: ricominciare annullato per non perdere lavoro. Chiudi le altre schede, riapri e riprova.");
      return;
    }
    // Atomico: prima nuovo stato vuoto scritto e verificato, poi rimozioni;
    // a qualsiasi fallimento rollback allo stato precedente.
    const result = Core.resetStoredState(localStorage);
    if (!result.ok) {
      showToast(result.rolledBack
        ? "Ricominciare da zero non riuscito: nessun dato è stato cancellato e i progressi precedenti sono stati ripristinati. Libera spazio e riprova."
        : "Ricominciare da zero non riuscito e ripristino incompleto: fai uno screenshot e chiedi aiuto, senza cancellare i dati del browser.");
      renderDataProblem();
      renderAll();
      return;
    }
    clearTransientSessions();
    state = result.state;
    editorDirty = false;
    settingsDirty = false;
    informaticaDirty = false;
    pendingBackup = null;
    backupReplaceDownloaded = false;
    dataProblem = null;
    persistenceBlocked = false;
    pendingCleanup = null;
    pendingStorageNotice = null;
    multiTabConflictState = null;
    lastSavedHash = stateHash(state);
    lastPersistedRawHash = rawHash(readMainRaw());
    renderDataProblem();
    applyAccessibility();
    const backupPreview = $("#backup-preview");
    if (backupPreview) backupPreview.innerHTML = "";
    renderAll();
    showView("home");
    showToast("Fatto: 0/43 lezioni fatte, 43 rimaste.");
  }
  /* ---- P1 UI: missione, diagnosi, piano, padronanza, note errore ---- */
  function todayKey() { return Core.romeDateKey(new Date()); }

  function fmtDateKey(key) {
    if (!Core.isValidDateKey(key)) return "—";
    const [y, m, d] = key.split("-");
    return `${d}/${m}/${y}`;
  }
  const STATE_LABELS = { nuovo: "Mai viste", visto: "Viste", fragile: "Da rivedere", "in-consolidamento": "Da rinforzare", consolidato: "Sicure", padroneggiato: "Sicure", "da-verificare": "Da verificare" };
  const ROLE_LABELS = { lezione: "Lezione", ripasso: "Ripasso", "nuovo-fragile": "Nuova domanda", trabocchetto: "Domanda insidiosa", "mini-caso": "Caso pratico", inglese: "Inglese", completamento: "Lezione", "completamento-materia": "Stessa materia", "completamento-caso": "Caso pratico", retry: "Riprova", diagnosi: "Prova iniziale", studio: "Allenamento" };

  function lessonLinkHtml(question) {
    const lesson = Core.findLessonForQuestion(question, data.lessons);
    if (!lesson) return "";
    const label = `${lesson.title}${lesson.sectionTitle ? " · " + lesson.sectionTitle : ""}${lesson.page ? " · pag. " + lesson.page : ""}`;
    const lessonUrl = Core.safeUrl(lesson.href);
    if (lessonUrl) return `<div class="lesson-link"><strong>Approfondisci:</strong> <a href="${escapeHtml(lessonUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>${lesson.exact ? "" : ' <span class="muted">(sezione pertinente per materia)</span>'}</div>`;
    return `<div class="lesson-link"><strong>Approfondisci:</strong> <button class="text-button" type="button" data-open-manual="${escapeHtml(lesson.anchor || "")}">${escapeHtml(label)}</button></div>`;
  }
  function bindLessonLinks(root) {
    $$("[data-open-manual]", root).forEach((button) => button.addEventListener("click", () => {
      showView("materials");
      $("#materials-search").value = "";
      selectMaterialTab("manual");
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
      if (state.errorNotes.length >= Core.LIMITS.errorNotes) {
        $("#report-message", root).textContent = "Troppe note salvate: esportale da Progressi prima di aggiungerne altre.";
        return;
      }
      state.errorNotes.push(note);
      const saved = saveState();
      $("#report-message", root).textContent = saved
        ? "Nota salvata localmente: la trovi in Progressi."
        : "Nota non salvata: spazio insufficiente nel browser. Copiala con il pulsante qui sotto.";
      renderProgress();
    });
    copy.addEventListener("click", async () => {
      const note = buildNote();
      const text = `Possibile errore CagliariGPG\nDomanda: ${note.stem}\nID: ${note.questionId} · ${note.subject} · ${note.topic}\nNota: ${note.note}`;
      try { await navigator.clipboard.writeText(text); $("#report-message", root).textContent = "Nota copiata negli appunti."; }
      catch (_) { $("#report-message", root).textContent = text; }
    });
  }

  function lessonActionLabel(lesson) {
    if (lesson.status === "completata") return "Rivedi questa lezione";
    if (lesson.status === "in-corso" || lesson.status === "da-consolidare") return "Continua questa lezione";
    return "Studia questa lezione";
  }
  function lessonMissingText(lesson) {
    if (lesson.status === "completata") return "Completata.";
    const parts = [];
    if (!lesson.criteria.confirmed) parts.push("leggi il riassunto e conferma di averlo studiato");
    const needQuestions = Math.max(0, lesson.requiredCoverage - lesson.attemptedConcepts);
    if (needQuestions) parts.push(`rispondi ad altre ${needQuestions} domande`);
    else if (!lesson.criteria.correctEvidence) parts.push("rinforza le risposte non corrette");
    const needCases = Math.max(0, lesson.requiredCases - lesson.casesDone);
    if (needCases) parts.push(`riesci in ${needCases} ${needCases === 1 ? "caso pratico" : "casi pratici"}`);
    if (lesson.fragileExcess) parts.push(`rinforza ${lesson.fragileExcess} ${lesson.fragileExcess === 1 ? "argomento" : "argomenti"} da rivedere`);
    return parts.length ? `Ti manca: ${parts.join(", ")}.` : "Quasi completata: fai ancora un ripasso.";
  }
  function renderLessons(courseInput = null) {
    const list = $("#lesson-list");
    if (!list || !data.questions.length) return;
    const course = courseInput || courseProgress();
    const filter = $("#lesson-subject-filter")?.value || "";
    $("#lessons-badge").textContent = `${course.lessonsCompleted}/${course.lessonsTotal} lezioni fatte · ${course.lessonsTotal - course.lessonsCompleted} rimaste`;
    const subjects = Core.COURSE_SUBJECTS.filter((subject) => !filter || subject === filter);
    list.innerHTML = subjects.map((subject) => {
      const rows = course.lessons.filter((lesson) => lesson.subject === subject);
      const summary = course.bySubject.find((item) => item.subject === subject);
      const open = filter === subject || rows.some((lesson) => lesson.lessonId === selectedLessonId)
        || (course.nextLesson && course.nextLesson.subject === subject);
      return `<details class="lesson-group" ${open ? "open" : ""}>
        <summary><span>${escapeHtml(SUBJECT_LABELS[subject] || subject)}</span><span>${summary.lessonsCompleted}/${summary.lessonsTotal} fatte</span></summary>
        <div class="lesson-rows">
          ${rows.map((lesson) => `<article class="lesson-row">
            <div>
              <span class="pill">${lesson.order}. ${escapeHtml(lesson.statusLabel)}</span>
              <h4>${escapeHtml(lesson.title)}</h4>
              <p class="muted">${escapeHtml(lessonMissingText(lesson))}</p>
              ${progressBarHtml(Math.round(lesson.progressFraction * 100))}
            </div>
            <div class="action-row">
              <button class="button primary" type="button" data-start-lesson="${escapeHtml(lesson.lessonId)}">${lessonActionLabel(lesson)} · ${preferredMinutes()} min</button>
              <button class="text-button" type="button" data-open-lesson="${escapeHtml(lesson.lessonId)}">Leggi il riassunto</button>
            </div>
          </article>`).join("")}
        </div>
      </details>`;
    }).join("");
    $$("[data-open-lesson]", list).forEach((button) => button.addEventListener("click", () => openLesson(button.dataset.openLesson)));
    $$("[data-start-lesson]", list).forEach((button) => button.addEventListener("click", () => startFreeSession("lesson", button.dataset.startLesson)));
    if (selectedLessonId) renderLessonDetail(selectedLessonId, course);
    applyProgressBars(list);
  }
  function renderLessonDetail(lessonId, courseInput = null) {
    const area = $("#lesson-detail");
    if (!area) return;
    const course = courseInput || courseProgress();
    const lesson = course.lessons.find((item) => item.lessonId === lessonId);
    if (!lesson) { area.innerHTML = ""; return; }
    const paragraphs = String(lesson.body || lesson.summary || "")
      .split(/\n+/).map((part) => part.trim()).filter(Boolean).slice(0, 80);
    area.innerHTML = `<article class="lesson-detail" aria-labelledby="lesson-detail-title">
      <p class="eyebrow">${escapeHtml(SUBJECT_LABELS[lesson.subject] || lesson.subject)} · Lezione ${lesson.order} di ${course.lessonsTotal}</p>
      <h4 id="lesson-detail-title" tabindex="-1">${escapeHtml(lesson.title)}</h4>
      <p><strong>${escapeHtml(lesson.statusLabel)}.</strong> ${escapeHtml(lessonMissingText(lesson))}</p>
      ${lesson.summary ? `<h5>Che cosa devi sapere</h5><p>${escapeHtml(lesson.summary)}</p>` : ""}
      <div class="lesson-body">${paragraphs.length ? paragraphs.map((part) => `<p>${escapeHtml(part)}</p>`).join("") : "<p>Testo non disponibile: usa la dispensa PDF.</p>"}</div>
      <div class="action-row">
        <button class="button" type="button" id="lesson-confirm-study">${lesson.criteria.confirmed ? "Studio già confermato ✓" : "Ho letto: conferma lo studio"}</button>
        <button class="button primary large-action" type="button" id="lesson-start-practice">Ho letto: fai gli esercizi · ${preferredMinutes()} min</button>
        ${lesson.href ? `<a class="button" href="${escapeHtml(Core.safeUrl(lesson.href) || "#")}" target="_blank" rel="noopener noreferrer">Apri dispensa PDF${lesson.page ? ` pag. ${lesson.page}` : ""}</a>` : ""}
      </div>
      <details class="advanced-details">
        <summary>Perché non è ancora completata?</summary>
        <ul class="lesson-criteria">
          <li>${lesson.criteria.confirmed ? "✓" : "○"} Hai confermato di aver studiato il riassunto.</li>
          <li>${lesson.criteria.coverage ? "✓" : "○"} Hai risposto ad almeno ${lesson.requiredCoverage} delle ${lesson.totalConcepts} domande collegate.</li>
          <li>${lesson.criteria.correctEvidence ? "✓" : "○"} Almeno 6 risposte corrette ogni 10 domande affrontate.</li>
          <li>${lesson.criteria.cases ? "✓" : "○"} Casi pratici riusciti: ${lesson.casesDone} su ${lesson.requiredCases} richiesti${lesson.totalCases ? ` (${lesson.totalCases} collegati)` : ""}. Solo letti: ${lesson.casesSeenOnly || 0} · provati: ${lesson.casesAttempted} · da rifare: ${lesson.casesReview}.</li>
          <li>${lesson.fragileConcepts <= lesson.fragileThreshold ? "✓" : "○"} Argomenti da rivedere: ${lesson.fragileConcepts} (massimo ${lesson.fragileThreshold} per completare).${lesson.fragileExcess ? ` Rinforzane almeno ${lesson.fragileExcess}.` : ""}</li>
        </ul>
        <p class="muted">Domande sicure ${lesson.consolidatedConcepts} · da rinforzare ${lesson.consolidatingConcepts} · da rivedere ${lesson.fragileConcepts} · mai viste ${lesson.neverSeenConcepts}. Aprire il PDF non completa la lezione.</p>
      </details>
    </article>`;
    $("#lesson-confirm-study", area).addEventListener("click", () => confirmLessonStudy(lesson.lessonId));
    $("#lesson-start-practice", area).addEventListener("click", () => {
      // L'etichetta promette "Ho letto": conferma lo studio e poi esercizi.
      if (!lesson.criteria.confirmed) {
        state = Core.markLessonActivity(state, lesson.lessonId, "confirmed");
        state = Core.syncLessonCompletions(state, data.lessons, data.questions, data.cases).state;
        saveState();
        announce("Studio confermato.");
      }
      startFreeSession("lesson", lesson.lessonId);
    });
  }
  function openLesson(lessonId) {
    selectedLessonId = lessonId;
    state = Core.markLessonActivity(state, lessonId, "viewed");
    saveState(false);
    if (currentView !== "lessons") showView("lessons");
    renderLessons();
    const title = $("#lesson-detail-title");
    if (title) { title.scrollIntoView({ behavior: "smooth", block: "start" }); title.focus({ preventScroll: true }); }
  }
  function confirmLessonStudy(lessonId) {
    state = Core.markLessonActivity(state, lessonId, "confirmed");
    const synced = Core.syncLessonCompletions(state, data.lessons, data.questions, data.cases);
    state = synced.state;
    const saved = saveState();
    renderAll();
    const practice = $("#lesson-start-practice");
    if (practice) practice.focus({ preventScroll: true });
    showToast(saved
      ? (synced.newlyCompleted.includes(lessonId) ? "Lezione completata." : "Studio confermato. Ora fai gli esercizi per chiudere la lezione.")
      : "Conferma non salvata: spazio insufficiente nel browser.");
  }
  function renderReviewHome() {
    const due = Core.planReviewQueue(state, publishedQuestions(), todayKey(), Core.FREE_SESSION_PRESETS[preferredMinutes()].reviews);
    const area = $("#review-summary");
    if (area) area.innerHTML = due.totalDue
      ? `<p><strong>${due.totalDue} ripassi pronti.</strong> Adesso ne fai ${due.today.length}; gli altri restano per quando rientri, senza accumulo.</p>`
      : "<p>Nessun ripasso pronto adesso. Inizia una lezione: i ripassi compariranno quando serviranno.</p>";
    const hero = $("#hero-review");
    if (hero) {
      hero.hidden = due.totalDue === 0;
      hero.textContent = `Ripassi pronti: ne fai ${due.today.length} adesso`;
    }
    const line = $("#home-review-line");
    if (line) line.textContent = due.totalDue ? "" : "Nessun ripasso pronto adesso.";
    const start = $("#review-start");
    if (start) {
      start.disabled = due.totalDue === 0;
      start.textContent = due.totalDue ? `Fai i ripassi pronti (${due.today.length} adesso)` : "Nessun ripasso pronto adesso";
    }
  }
  function renderDiagnosisHome() {
    const lastDiagnosis = (state.diagnostics || []).slice(-1)[0];
    if (state.activeDiagnosis && state.activeDiagnosis.status === "in-progress") {
      $("#diagnosis-summary").innerHTML = `<p>Prova iniziale iniziata: ${state.activeDiagnosis.index} di ${state.activeDiagnosis.items.length} attività. Puoi continuarla o saltarla.</p>`;
      $("#diagnosis-start").textContent = "Continua la prova iniziale";
    } else if (lastDiagnosis) {
      const rows = (lastDiagnosis.summary.bySubject || []).map((r) => `<li><strong>${escapeHtml(SUBJECT_LABELS[r.subject] || r.subject)}:</strong> ${r.correct}/${r.total} · ${escapeHtml(r.label)}</li>`).join("");
      $("#diagnosis-summary").innerHTML = `<p>Ultima prova iniziale ${escapeHtml(new Date(lastDiagnosis.completedAt).toLocaleDateString("it-IT"))}: ${lastDiagnosis.summary.correct}/${lastDiagnosis.summary.total}. ${escapeHtml(lastDiagnosis.summary.note)}</p><ul>${rows}</ul>`;
      $("#diagnosis-start").textContent = "Ripeti la prova iniziale";
    } else if (state.settings.diagnosisSkippedAt) {
      $("#diagnosis-summary").innerHTML = "<p>Prova iniziale saltata: l’app si adatta comunque alle tue risposte. Puoi farla quando vuoi.</p>";
      $("#diagnosis-start").textContent = "Inizia la prova iniziale (14 attività)";
    } else {
      $("#diagnosis-summary").innerHTML = "<p>14 attività tra materie, inglese e informatica. Non è un esame e non serve per iniziare: aiuta solo a impostare i ripassi.</p>";
      $("#diagnosis-start").textContent = "Inizia la prova iniziale (14 attività)";
    }
  }
  function renderReadinessHome() {
    const area = $("#readiness-summary");
    if (!area) return;
    const st = Core.computeStats(state, data.questions, data.cases, todayKey(), { profile: currentExamProfile() });
    area.innerHTML = `<p><strong>${escapeHtml(st.readiness.label)}</strong> — ${escapeHtml(st.readiness.detail)}</p>
      <p class="muted">Prove scritte svolte: ${st.simulations.count}${st.simulations.lastScore !== null ? ` · ultima ${escapeHtml(st.simulations.lastScore)}` : ""}. È una stima prudente, separata dalle lezioni fatte: nessuna promessa di prontezza.</p>`;
  }

  function sessionItemsFromStored(storedItems) {
    return storedItems.map((item) => ({
      ...item,
      question: item.questionId ? data.questions.find((q) => q.id === item.questionId) : null,
      caseItem: item.caseId ? data.cases.find((c) => c.id === item.caseId) : null
    })).filter((item) => item.question || item.caseItem
      || (item.kind === "reading" && item.lessonId));
  }
  function storedItems(items) {
    return items.map((item) => ({
      kind: item.kind,
      questionId: item.questionId || (item.question && item.question.id) || null,
      caseId: item.caseId || (item.caseItem && item.caseItem.id) || null,
      lessonId: item.lessonId || null,
      conceptId: item.conceptId || null,
      subject: item.subject || null,
      role: item.role || "studio",
      immediateRetry: Boolean(item.immediateRetry)
    }));
  }
  function archiveActiveSession() {
    if (!state.activeMission) return;
    state.missions.push({ ...state.activeMission, status: "interrupted", endedAt: new Date().toISOString() });
    state.activeMission = null;
    quizSession = null;
  }
  function startFreeSession(mode = "mixed", lessonId = null) {
    if (state.activeMission && state.activeMission.status === "in-progress") {
      const sameLesson = mode === "lesson" && lessonId && state.activeMission.lessonId === lessonId;
      const sameReview = mode === "review" && state.activeMission.sessionKind === "free-review";
      if (sameLesson || sameReview) { resumeStoredSession("mission"); return; }
      if (!confirm("Hai una sessione interrotta. Le risposte già date restano salvate. Metterla da parte e iniziare questa?")) {
        resumeStoredSession("mission");
        return;
      }
      archiveActiveSession();
    }
    const built = Core.buildFreeSession({
      state, lessons: data.lessons, questions: data.questions, cases: data.cases,
      minutes: preferredMinutes(), mode, lessonId, dateKey: todayKey()
    });
    if (!built.items.length) { showToast(built.emptyReason || "Nessuna attività disponibile per questa sessione."); renderReviewHome(); return; }
    const nowIso = new Date().toISOString();
    if (built.lessonId) state = Core.markLessonActivity(state, built.lessonId, "session", nowIso);
    state.activeMission = {
      id: `session-${Date.now()}`, dateKey: todayKey(), minutes: built.minutes,
      sessionKind: mode === "lesson" ? "free-lesson" : mode === "review" ? "free-review" : "free-mixed",
      lessonId: built.lessonId, subject: built.subject, status: "in-progress",
      items: storedItems(built.items), index: 0, results: {}, startedAt: nowIso,
      composition: built.composition, dueTotal: built.dueTotal || 0, deferredReviews: built.deferredReviews || 0
    };
    selectedLessonId = built.lessonId || selectedLessonId;
    saveState();
    resumeStoredSession("mission");
  }
  function startNewLesson() {
    const course = courseProgress();
    const next = course.lessons.find((lesson) => lesson.status === "da-iniziare")
      || course.lessons.find((lesson) => lesson.status === "da-consolidare")
      || course.lessons[0];
    if (!next) { showToast("Nessuna lezione disponibile."); return; }
    startFreeSession("lesson", next.lessonId);
  }
  function resumeTargetAction(target) {
    if (target.kind === "session") { resumeStoredSession("mission"); return; }
    if (target.kind === "diagnosis") { resumeStoredSession("diagnosis"); return; }
    if (target.kind === "simulation") { showView("prove"); renderSimulation(); return; }
    if (target.kind === "oral" || target.kind === "oral-simulation") { showView("prove"); resumeOral(); return; }
    if (target.kind === "branching") { showView("lessons"); renderBranching(); return; }
    if (target.lessonId) { startFreeSession("lesson", target.lessonId); return; }
    startFreeSession("mixed");
  }
  function resumeFreePath() {
    resumeTargetAction(Core.resumeTarget(state, data.lessons, data.questions, data.cases));
  }
  function startMission(regenerate = false) {
    // Compatibilità interna: le vecchie "missioni" sono ora sessioni libere.
    if (regenerate && state.activeMission) {
      if (!confirm("Mettere da parte la sessione interrotta? Le risposte già date restano nei progressi.")) return;
      archiveActiveSession();
    }
    startFreeSession("mixed");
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
      answered: Object.values(stored.results || {}).filter((r) => r.questionId || r.caseId).length,
      correct: Object.values(stored.results || {}).filter((r) => r.correct).length,
      startedAt: Date.parse(stored.startedAt) || Date.now(), questionStartedAt: Date.now(),
      feedback: null, optionOrder: null, optionQuestionId: null,
      lessonId: stored.lessonId || null, sessionKind: stored.sessionKind || null,
      lessonTitle: stored.lessonId ? (Core.buildCoursePath(data.lessons, data.questions, data.cases).find((l) => l.lessonId === stored.lessonId)?.title || null) : null
    };
    // Se l'attività corrente ha già un risultato (feedback interrotto), mostralo senza registrare di nuovo.
    const current = items[quizSession.index];
    if (current && stored.results && stored.results[quizSession.index]) {
      const result = stored.results[quizSession.index];
      if (current.kind === "question") quizSession.feedback = { ...result, restored: true };
      else quizSession.caseRated = result.rating || null;
    }
    showView("session");
    renderQuizQuestion();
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
      if (mission.lessonId) state = Core.markLessonActivity(state, mission.lessonId, "started", mission.completedAt);
      const synced = Core.syncLessonCompletions(state, data.lessons, data.questions, data.cases, mission.completedAt);
      state = synced.state;
      saveState();
      awardAndCelebrate({ type: "mission", sourceKey: mission.dateKey, reason: "Sessione completata" });
      if (synced.newlyCompleted.length) showToast("Lezione completata.");
    } else if (quizSession.type === "diagnosis" && state.activeDiagnosis) {
      const attempts = Object.values(state.activeDiagnosis.results || {}).filter((r) => r.questionId);
      const summary = Core.summarizeDiagnosis(attempts, data.questions);
      const diagnosisId = state.activeDiagnosis.id;
      state.diagnostics.push({ id: diagnosisId, startedAt: state.activeDiagnosis.startedAt, completedAt: new Date().toISOString(), summary });
      state.activeDiagnosis = null;
      saveState();
      awardAndCelebrate({ type: "diagnosis", sourceKey: diagnosisId, reason: "Prova iniziale completata" });
    }
  }

  function renderMasteryDetail() {
    const el = $("#mastery-detail");
    if (!el) return;
    const st = Core.computeStats(state, data.questions, data.cases, todayKey(), { profile: currentExamProfile() });
    const pct = (v) => v === null || v === undefined ? "—" : `${Math.round(v * 100)}%`;
    el.innerHTML = `
      <p><strong>Prontezza all’esame (stima prudente):</strong> ${escapeHtml(st.readiness.label)} — <span class="muted">${escapeHtml(st.readiness.detail)}</span></p>
      <div class="stat-grid">
        <div class="stat"><strong>${pct(st.accuracyRecent)}</strong><span>risposte corrette recenti (ultime 30)</span></div>
        <div class="stat"><strong>${pct(st.accuracyHistorical)}</strong><span>risposte corrette in totale</span></div>
        <div class="stat"><strong>${pct(st.coverage)}</strong><span>domande già incontrate</span></div>
        <div class="stat"><strong>${st.simulations.count}</strong><span>prove scritte${st.simulations.lastScore !== null ? ` · ultima ${st.simulations.lastScore}` : ""}</span></div>
        <div class="stat"><strong>${st.week.attempts}</strong><span>attività negli ultimi 7 giorni</span></div>
        <div class="stat"><strong>${st.casesReviewed}/${st.casesTotal}</strong><span>casi provati</span></div>
      </div>
      <h4>Come stanno le domande</h4>
      <p>${Core.MASTERY_STATES.map((s) => `<span class="pill">${STATE_LABELS[s]}: ${st.stateCounts[s]}</span>`).join(" ")}</p>
      <h4>Per materia (stima, non un voto)</h4>
      ${st.bySubject.map((r) => `<div class="subject-row"><span><strong>${escapeHtml(SUBJECT_LABELS[r.subject] || r.subject)}</strong><br><span class="muted">${r.seen}/${r.total} incontrate · ${r.fragile} da rivedere · ${r.consolidated} sicure</span></span><span>${pct(r.mastery)}</span>${progressBarHtml(r.mastery * 100)}</div>`).join("")}
      <h4>Argomenti da rinforzare</h4>
      ${st.weakTopics.length ? `<ul>${st.weakTopics.map((t) => `<li><strong>${escapeHtml(SUBJECT_LABELS[t.subject] || t.subject)} · ${escapeHtml(t.topic)}</strong> — stima ${pct(t.mastery)}, ${t.fragile} da rivedere su ${t.total}</li>`).join("")}</ul>` : "<p>Nessun argomento critico finora.</p>"}
      <h4>Quanto eri sicuro, e quanto avevi ragione</h4>
      <p>${st.calibration.map((c) => `Sicurezza ${c.confidence}/4: ${c.total ? pct(c.accuracy) + ` su ${c.total}` : "nessun dato"}`).join(" · ")}</p>
      <p class="muted">${escapeHtml(st.calibrationNote)}</p>`;
    applyProgressBars(el);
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
  let pwaRegistration = null;
  let updateReloadArmed = false;
  const audioState = {
    recorder: null, stream: null, chunks: [], url: null, startedAt: null,
    durationSeconds: null, discard: false, starting: false, token: 0,
    maxTimer: null, bytes: 0, message: ""
  };
  const AUDIO_MAX_SECONDS = 360;
  const AUDIO_MAX_BYTES = 10 * 1024 * 1024;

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
    if (result.rankUp) celebrations.push(`Nuovo traguardo: ${result.rank.current.label}`);
    badgeResult.newlyUnlocked.forEach((badge) => celebrations.push(`Traguardo raggiunto: ${badge.label}`));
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
    const options = resolved.all.map((pr) => `<option value="${escapeHtml(pr.profileId)}" ${pr.profileId === profile.profileId ? "selected" : ""}>${escapeHtml(pr.label)} · ${escapeHtml(pr.status)}${pr.officialDeclared ? " dichiarato" : ""}${pr.presetId !== "personalizzato" ? " · già pronto" : " · salvato da te"}</option>`).join("");
    area.innerHTML = `<div class="profile-editor">
      <h3>Impostazioni della prova</h3>
      <p class="muted">Formati già pronti (breve, standard, intensivo) oppure personalizzato. Inglese e informatica sono separati: mettili a zero per escluderli. Ogni prova passata conserva le impostazioni usate.</p>
      <label>Formato per le nuove prove
        <select id="ep-select">${options}</select>
      </label>
      <div class="action-row" role="group" aria-label="Formati già pronti">
        ${["breve", "standard", "intensivo"].map((presetId) => `<button class="button" type="button" data-ep-preset="${presetId}">${presetId[0].toUpperCase() + presetId.slice(1)}</button>`).join("")}
        <button class="button" type="button" id="ep-customize">Personalizza questo formato</button>
      </div>
      <form id="ep-form" class="form-grid">
        <label>Nome del formato <input id="ep-label" type="text" maxlength="90" value="${escapeHtml(profile.label)}"></label>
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
          <span class="muted">${validation.availability ? validation.availability[subject] : "?"} domande disponibili</span></label>`).join("")}
      </div>
      ${profile.distribution["inglese-informatica"] ? `<p class="muted">Questo formato usa ${profile.distribution["inglese-informatica"]} domande inglese/informatica insieme: impostando valori separati sopra e salvando, si separano.</p>` : ""}
      <div id="ep-validation">${examValidationHtml(validation)}</div>
      <div class="action-row">
        <button class="button" type="button" id="ep-validate">Verifica contro banca dati</button>
        <button class="button primary" type="button" id="ep-save">Salva come formato personalizzato</button>
        ${profile.presetId === "personalizzato" ? '<button class="button danger" type="button" id="ep-delete">Elimina formato salvato</button>' : ""}
        <button class="button" type="button" id="ep-export">Esporta queste impostazioni</button>
        <label class="button file-button">Importa impostazioni<input id="ep-import" type="file" accept=".json,application/json"></label>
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
      showToast(`Formato ${button.dataset.epPreset} scelto (ipotesi di allenamento).`);
    }));
    $("#ep-customize").addEventListener("click", () => {
      const label = $("#ep-label");
      if (!label.value.includes("personalizzato")) label.value = `${label.value} — personalizzato`;
      editorDirty = true;
      $("#ep-count").focus();
      showToast("Modifica i campi e salva come formato personalizzato.");
    });
    $$("#ep-form input, #ep-form select, #ep-form textarea, [data-ep-dist]", area).forEach((input) => input.addEventListener("input", () => { editorDirty = true; }));
    $("#ep-validate").addEventListener("click", () => {
      const candidate = readExamEditor(profile);
      $("#ep-validation").innerHTML = examValidationHtml(Core.validateExamProfile(candidate, data.questions));
    });
    $("#ep-save").addEventListener("click", () => saveExamProfileFromEditor(profile));
    const deleteButton = $("#ep-delete");
    if (deleteButton) deleteButton.addEventListener("click", () => {
      if (!confirm("Eliminare questo formato personalizzato? Le prove già fatte conservano le impostazioni usate.")) return;
      state.customExamProfiles = state.customExamProfiles.filter((pr) => pr.profileId !== profile.profileId);
      state.selectedExamProfileId = null;
      editorDirty = false;
      const saved = saveState();
      renderSimulationIntro(); renderExamProfileEditor(true);
      if (!saved) showToast("Eliminazione non salvata: spazio insufficiente nel browser.");
    });
    $("#ep-export").addEventListener("click", () => {
      downloadJson(`cagliari-gpg-profilo-esame-${todayKey()}.json`, Core.makeExamProfileExport(readExamEditor(profile)));
      showToast("Impostazioni della prova esportate.");
    });
    $("#ep-import").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > Core.LIMITS.profileFileBytes) throw new Error("File troppo grande (oltre 1 MB).");
        const imported = Core.parseExamProfileImport(JSON.parse(await file.text()));
        const validationImported = Core.validateExamProfile(imported, data.questions);
        if (!validationImported.ok) throw new Error(validationImported.errors.join(" "));
        imported.profileId = state.customExamProfiles.some((pr) => pr.profileId === imported.profileId) ? `profilo-importato-${Date.now()}` : imported.profileId;
        imported.presetId = "personalizzato";
        imported.updatedAt = new Date().toISOString();
        state.customExamProfiles.push(imported);
        state.selectedExamProfileId = imported.profileId;
        editorDirty = false;
        const saved = saveState();
        renderSimulationIntro(); renderExamProfileEditor(true);
        showToast(saved
          ? `Impostazioni importate e scelte${imported.officialDeclared ? " (dichiarate ufficiali nel file: verifica fonte e data)" : ""}.`
          : "Impostazioni importate ma non salvate: spazio insufficiente nel browser.");
      } catch (error) {
        showToast(`Importazione annullata: ${error.message}`);
      }
      event.target.value = "";
    });
  }
  function examValidationHtml(validation) {
    if (!validation.ok) return `<div class="validation-box errors" role="alert"><strong>Impostazioni non utilizzabili:</strong><ul>${validation.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul></div>`;
    return `<div class="validation-box ${validation.warnings.length ? "warnings" : ""}"><strong>Impostazioni valide con le domande disponibili.</strong>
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
    if (!validation.ok) { showToast("Non salvato: correggi gli errori indicati."); return; }
    const existingIndex = state.customExamProfiles.findIndex((pr) => pr.profileId === candidate.profileId);
    if (existingIndex >= 0) state.customExamProfiles[existingIndex] = candidate;
    else state.customExamProfiles.push(candidate);
    candidate.officialDeclared = candidate.status === "ufficiale";
    state.selectedExamProfileId = candidate.profileId;
    editorDirty = false;
    const saved = saveState();
    renderSimulationIntro(); renderExamProfileEditor(true);
    showToast(saved
      ? `Formato «${candidate.label}» salvato e scelto (${candidate.status}${candidate.officialDeclared ? " dichiarato da te" : ""}).`
      : "Formato non salvato: spazio insufficiente nel browser.");
  }

  /* ---- Dashboard / gamification UI ---- */

  function renderDashboard() {
    const area = $("#home-dashboard");
    if (!area || !data.questions.length) return;
    const course = courseProgress();
    area.innerHTML = `
      <p><strong>${fmtPercent(course.percent)}% del corso</strong> · lezioni fatte ${course.lessonsCompleted}/${course.lessonsTotal} · da iniziare ${course.lessonsNotStarted} · in corso ${course.lessonsInProgress} · quasi completate ${course.lessonsToConsolidate}</p>
      ${progressBarHtml(course.percent)}
      <div class="stat-grid">
        <div class="stat"><strong>${course.lessonsCompleted}/${course.lessonsTotal}</strong><span>lezioni completate</span></div>
        <div class="stat"><strong>${course.conceptsConsolidated}/${course.conceptsTotal}</strong><span>domande sicure</span></div>
        <div class="stat"><strong>${course.casesDone}/${course.casesTotal}</strong><span>casi riusciti</span></div>
        <div class="stat"><strong>${course.conceptsSeen}/${course.conceptsTotal}</strong><span>domande incontrate</span></div>
      </div>
      <p>${escapeHtml(estimateText(course))}</p>
      <p class="muted">Come è calcolata la percentuale: circa 30% lezioni, 55% domande sicure e fino a 15% casi riusciti (meno, nelle materie con pochi casi). Le lezioni quasi completate contano 0,75. I conteggi semplici qui sopra dicono quanto manca davvero.</p>
      <div class="course-subject-grid">
        ${course.bySubject.map((item) => `<div class="subject-row">
          <span><strong>${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject)}</strong><br>
          <span class="muted">Lezioni ${item.lessonsCompleted}/${item.lessonsTotal} · mancano ${item.lessonsRemaining} · domande sicure ${item.conceptsConsolidated}/${item.conceptsTotal}</span></span>
          <span>${fmtPercent(item.percent)}%</span>${progressBarHtml(item.percent)}
        </div>`).join("")}
      </div>`;
    applyProgressBars(area);
    renderCourseDetail(course);
  }
  function renderCourseDetail(courseInput = null) {
    const area = $("#course-detail");
    if (!area || !data.questions.length) return;
    const course = courseInput || courseProgress();
    area.innerHTML = `
      <p><strong>${fmtPercent(course.percent)}% avanzamento ponderato</strong> · ${course.lessonsCompleted}/${course.lessonsTotal} lezioni fatte · ${course.lessonsNotStarted} da iniziare · ${course.lessonsInProgress} in corso · ${course.lessonsToConsolidate} da consolidare</p>
      ${progressBarHtml(course.percent)}
      <p>Domande: ${course.conceptsConsolidated}/${course.conceptsTotal} sicure · ${course.conceptsInConsolidation} da rinforzare · ${course.conceptsFragile} da rivedere · ${course.conceptsNeverSeen} mai viste.<br>
      Casi: ${course.casesDone}/${course.casesTotal} riusciti · ${course.casesAttempted} provati · ${course.casesReview} da rifare · ${course.casesRemaining} non ancora riusciti.</p>
      <p>${escapeHtml(estimateText(course))}</p>
      <div class="course-subject-grid">
        ${course.bySubject.map((item) => `<div class="subject-row">
          <span><strong>${escapeHtml(SUBJECT_LABELS[item.subject] || item.subject)}</strong><br>
          <span class="muted">Lezioni ${item.lessonsCompleted}/${item.lessonsTotal} · domande sicure ${item.conceptsConsolidated}/${item.conceptsTotal} · casi ${item.casesDone}/${item.casesTotal}</span></span>
          <span>${fmtPercent(item.percent)}%</span>${progressBarHtml(item.percent)}
        </div>`).join("")}
      </div>
      <p class="muted">Una lezione è completata quando: hai confermato lo studio, hai risposto ad almeno il 70% delle domande collegate, almeno il 60% ha una risposta corretta e i casi richiesti sono riusciti. Se troppi argomenti restano da rivedere, la lezione è “quasi completata”.</p>`;
    applyProgressBars(area);
  }
  function renderGamification() {
    const area = $("#gamification-dashboard");
    if (!area || !data.questions.length) return;
    const gamification = state.gamification;
    const rank = Core.rankForXp(gamification.xp);
    const todayEarned = gamification.xpEvents.filter((e) => e.dateKey === todayKey() && e.type !== "migration").reduce((sum, e) => sum + (e.amount || 0), 0);
    const badgeResult = Core.BADGE_DEFS.map((def) => ({ ...def, unlocked: Boolean(gamification.badges[def.id]), unlockedAt: gamification.badges[def.id]?.unlockedAt }));
    const places = Core.evaluateMap(state, data.questions);
    const records = { ...gamification.personalRecords, ...Core.computePersonalRecords(state) };
    const challenges = [...(gamification.challenges || []), ...(gamification.importedChallenges || [])];
    area.innerHTML = `
      <p><strong>${escapeHtml(rank.current.label)}</strong> · ${rank.xp} punti personali · oggi ${todayEarned}/${Core.XP_DAILY_CAP}
      </p>
      <div class="xp-track" role="progressbar" aria-label="Avanzamento verso il prossimo traguardo" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(rank.progress * 100)}"><div class="xp-fill xp-fill--${Math.max(0, Math.min(100, Math.round(rank.progress * 100)))}" data-progress="${Math.max(0, Math.min(100, Math.round(rank.progress * 100)))}"></div></div>
      <p class="muted">Regole dei punti: niente punti per riprovare subito la stessa domanda, per la soluzione vista prima o per ripetizioni immediate; massimo ${Core.XP_DAILY_CAP} punti al giorno. Sono solo motivazione personale.</p>
      <h4>Traguardi personali</h4>
      <div class="badge-grid">${badgeResult.map((badge) => `<div class="badge-card ${badge.unlocked ? "unlocked" : ""}"><strong>${badge.unlocked ? "★" : "☆"} ${escapeHtml(badge.label)}</strong><span class="muted">${escapeHtml(badge.detail)}${badge.unlockedAt ? ` · ${escapeHtml(new Date(badge.unlockedAt).toLocaleDateString("it-IT"))}` : ""}</span></div>`).join("")}</div>
      <h4>Mappa stilizzata di Cagliari</h4>
      <p class="muted">Luoghi simbolici che si sbloccano studiando: i contenuti restano sempre accessibili.</p>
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
        <div class="stat"><strong>${escapeHtml(records.bestSimulationPercent || 0)}%</strong><span>migliore prova scritta</span></div>
        <div class="stat"><strong>${escapeHtml(records.bestOralPercent || 0)}%</strong><span>migliore orale</span></div>
        <div class="stat"><strong>${escapeHtml(records.bestBranchingPercent || 0)}%</strong><span>migliore caso con scelte</span></div>
        <div class="stat"><strong>${escapeHtml(records.studyDays || 0)}</strong><span>giornate con studio registrato</span></div>
      </div>
      <details class="advanced-details"><summary>Sfide personali con codice (facoltative)</summary>
      <form id="challenge-form" class="form-grid">
        <label>Titolo sfida <input id="challenge-title" type="text" maxlength="90" value="Sfida personale"></label>
        <label>Tipo
          <select id="challenge-type">
            <option value="simulation">Punteggio prova scritta</option>
            <option value="quiz">Risposte corrette</option>
            <option value="oral">Attività orali</option>
            <option value="branching">Caso con scelte (%)</option>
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
          return `<div class="history-item"><strong>${escapeHtml(challenge.title)}</strong> · ${escapeHtml(challenge.type)} · obiettivo ${escapeHtml(challenge.target)}
            <br><span class="muted">${escapeHtml(evaluation.detail)} · ${evaluation.complete ? "completata ✓" : "in corso"}${evaluation.expired ? " · scaduta" : ""}${challenge.creator ? ` · da ${escapeHtml(challenge.creator)}` : ""}</span></div>`;
        }).join("") : '<p class="muted">Nessuna sfida creata o importata.</p>'}
      </div>
      </details><details class="advanced-details"><summary>Ultimi punti personali</summary>
      ${gamification.xpEvents.length ? [...gamification.xpEvents].slice(-8).reverse().map((event) => `<div class="history-item">+${escapeHtml(event.amount)} punti · ${escapeHtml(String(event.reason || "").replace(/^XP per /, "Punti per ").replace(/\bquestion\b/g, "la risposta"))} <span class="muted">${escapeHtml(new Date(event.at).toLocaleString("it-IT"))}</span></div>`).join("") : '<p class="muted">Nessun punto ancora: fai una sessione o rispondi a una domanda.</p>'}</details>`;
    applyProgressBars(area);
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
      if (state.gamification.challenges.length >= Core.LIMITS.challenges) {
        showToast("Troppe sfide create.");
        return;
      }
      state.gamification.challenges.push(created.challenge);
      const badgeResult3 = Core.evaluateBadges(state, { questions: data.questions, cases: data.cases });
      state = badgeResult3.state;
      if (!saveState()) showToast("Sfida creata ma non salvata: spazio insufficiente nel browser.");
      $("#challenge-output", area).innerHTML = `<p><strong>Codice sfida da condividere a mano</strong> (nessun invio automatico, nessun dato personale oltre al nome se impostato):</p>
        <p class="challenge-code">${escapeHtml(created.code)}</p>
        <div class="action-row"><button class="button" type="button" id="challenge-copy">Copia codice</button>
        <button class="button" type="button" id="challenge-download">Scarica file</button></div>`;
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
        const saved = saveState();
        renderAll();
        showToast(saved ? result.reason : "Sfida importata ma non salvata: spazio insufficiente nel browser.");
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

  function newOralSession(prompt, kind, timers, extra = {}) {
    const now = Date.now();
    const startsInExposure = !timers.prepMinutes;
    return {
      prompt, kind, timers,
      phase: startsInExposure ? "exposure" : "prep",
      phaseStartedAt: now,
      phaseDeadlineAt: new Date(now + (startsInExposure ? timers.exposureMinutes : timers.prepMinutes) * 60000).toISOString(),
      attemptedAt: null,
      revealedAt: null,
      startedAt: new Date(now).toISOString(),
      prepUsedSeconds: startsInExposure ? 0 : null,
      exposureUsedSeconds: null,
      warned60: false,
      warned10: false,
      ...extra
    };
  }
  function persistActiveOral() {
    if (oralSimSession) {
      state.activeOralSimulation = {
        id: oralSimSession.id,
        sections: oralSimSession.sections,
        index: oralSimSession.index,
        results: oralSimSession.results,
        timers: oralSimSession.timers,
        startedAt: oralSimSession.startedAt,
        currentPhase: oralSession ? oralSession.phase : null,
        phaseDeadlineAt: oralSession ? oralSession.phaseDeadlineAt : null,
        attemptedAt: oralSession ? oralSession.attemptedAt : null,
        revealedAt: oralSession ? oralSession.revealedAt : null,
        prepUsedSeconds: oralSession ? oralSession.prepUsedSeconds : null,
        exposureUsedSeconds: oralSession ? oralSession.exposureUsedSeconds : null
      };
      state.activeOral = null;
    } else if (oralSession) {
      state.activeOral = {
        prompt: oralSession.prompt,
        kind: oralSession.kind,
        timers: oralSession.timers,
        phase: oralSession.phase,
        phaseDeadlineAt: oralSession.phaseDeadlineAt,
        attemptedAt: oralSession.attemptedAt,
        revealedAt: oralSession.revealedAt,
        startedAt: oralSession.startedAt,
        prepUsedSeconds: oralSession.prepUsedSeconds,
        exposureUsedSeconds: oralSession.exposureUsedSeconds
      };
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
      stopAudioRecording(true);
      oralSimSession = null;
      oralSession = newOralSession(prompt, prompt.kind, oralTimersFromForm());
      state.settings.oralPrepMinutes = oralSession.timers.prepMinutes;
      state.settings.oralExposureMinutes = oralSession.timers.exposureMinutes;
      persistActiveOral();
      renderOralPrompt();
      $("#oral-area").scrollIntoView({ behavior: state.settings.reduceMotion ? "auto" : "smooth", block: "start" });
    } catch (error) { showToast(error.message); }
  }
  function startOralSimulation() {
    try {
      stopAudioRecording(true);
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
    oralSession = newOralSession(section.prompt, section.sectionId, oralSimSession.timers, {
      sectionId: section.sectionId,
      sectionLabel: section.label
    });
    persistActiveOral();
    renderOralPrompt();
    $("#oral-area").scrollIntoView({ behavior: state.settings.reduceMotion ? "auto" : "smooth", block: "start" });
  }

  function oralPhaseSeconds() {
    if (!oralSession || oralSession.phase === "done") return 0;
    if (oralSession.phaseDeadlineAt) {
      return Math.max(0, Math.ceil((Date.parse(oralSession.phaseDeadlineAt) - Date.now()) / 1000));
    }
    const minutes = oralSession.phase === "prep" ? oralSession.timers.prepMinutes : oralSession.timers.exposureMinutes;
    return Math.max(0, Math.ceil(minutes * 60 - (Date.now() - oralSession.phaseStartedAt) / 1000));
  }
  function oralForegroundCheck() {
    // Al ritorno in foreground (o alla ripresa) il tempo trascorso in
    // background conta davvero: la preparazione scaduta consuma l'esposizione.
    if (!oralSession || oralSession.phase === "done" || !oralSession.phaseDeadlineAt) return;
    const overdueMs = Date.now() - Date.parse(oralSession.phaseDeadlineAt);
    if (overdueMs < 0) return;
    if (oralSession.phase === "prep") {
      const exposureMs = oralSession.timers.exposureMinutes * 60000;
      oralSession.prepUsedSeconds = oralSession.timers.prepMinutes * 60;
      if (overdueMs >= exposureMs) {
        oralSession.exposureUsedSeconds = oralSession.timers.exposureMinutes * 60;
        oralSession.phase = "done";
        oralSession.attemptedAt = new Date(Date.parse(oralSession.phaseDeadlineAt) + exposureMs).toISOString();
        oralSession.phaseDeadlineAt = null;
        stopAudioRecording(false);
        clearInterval(oralTimer);
        persistActiveOral();
        renderOralPrompt();
        showToast("Tempo orale scaduto mentre l'app era in background: ora autovalutati.");
        return;
      }
      oralSession.phase = "exposure";
      oralSession.phaseStartedAt = Date.now() - overdueMs;
      oralSession.phaseDeadlineAt = new Date(Date.now() + (exposureMs - overdueMs)).toISOString();
      oralSession.warned60 = false;
      oralSession.warned10 = false;
      persistActiveOral();
      renderOralPrompt();
      showToast("Preparazione finita in background: esposizione già iniziata, il tempo continua a scorrere.");
      return;
    }
    if (oralSession.phase === "exposure") {
      oralSession.exposureUsedSeconds = oralSession.timers.exposureMinutes * 60;
      markOralAttempted(true);
    }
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
        <span class="pill">${inSimulation ? `Orale completa ${oralSimSession.index + 1}/${oralSimSession.sections.length} · ${escapeHtml(oralSession.sectionLabel || "")}` : "Prova orale"}</span>
        <span class="pill">${escapeHtml(SUBJECT_LABELS[prompt.subject] || prompt.subject || "Operativo")}</span>
        <span class="pill">${escapeHtml(prompt.kind)}</span>
      </div>
      <h3 id="oral-prompt-title" tabindex="-1">${escapeHtml(prompt.title)}</h3>
      <p class="question-text">${escapeHtml(prompt.prompt)}</p>
      <p class="oral-phase">${phaseLabel}</p>
      <p class="oral-timer" id="oral-timer" aria-label="Tempo rimanente fase">${formatTime(oralPhaseSeconds() * 1000)}</p>
      <p class="muted">Preparazione ${oralSession.timers.prepMinutes} min · esposizione ${oralSession.timers.exposureMinutes} min. Scaletta, modello e griglia restano nascosti finché non hai provato a rispondere in esposizione.</p>
      <div class="action-row">
        ${oralSession.phase === "prep" ? '<button class="button primary" type="button" id="oral-start-exposure">Inizia esposizione</button>' : ""}
        ${oralSession.phase === "exposure" ? '<button class="button primary" type="button" id="oral-attempted">Ho provato a rispondere</button>' : ""}
        ${prompt.subject === "inglese" && state.settings.ttsEnabled !== false ? '<button class="button" type="button" id="oral-tts">▶ Ascolta la traccia in inglese</button>' : ""}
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
          oralForegroundCheck();
          return;
        }
        if (oralSession.phase === "exposure" && seconds <= 60 && !oralSession.warned60) {
          oralSession.warned60 = true;
          showToast("Orale: manca 1 minuto di esposizione, avvia la chiusura.");
        }
        if (seconds <= 10 && !oralSession.warned10) {
          oralSession.warned10 = true;
          showToast(oralSession.phase === "prep"
            ? "Orale: preparazione quasi finita."
            : "Orale: ultimi 10 secondi di esposizione.");
        }
      }, 500);
    }
    const oralTts = $("#oral-tts");
    if (oralTts) oralTts.addEventListener("click", () => speakText(prompt.prompt, "en-GB"));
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
    if (!oralSession || oralSession.phase !== "prep") return;
    oralSession.prepUsedSeconds = Math.min(
      oralSession.timers.prepMinutes * 60,
      Math.round((Date.now() - oralSession.phaseStartedAt) / 1000)
    );
    oralSession.phase = "exposure";
    oralSession.phaseStartedAt = Date.now();
    oralSession.phaseDeadlineAt = new Date(Date.now() + oralSession.timers.exposureMinutes * 60000).toISOString();
    oralSession.warned60 = false;
    oralSession.warned10 = false;
    persistActiveOral();
    renderOralPrompt();
    showToast("Esposizione: rispondi a voce come davanti alla commissione.");
  }

  function markOralAttempted(auto) {
    if (!oralSession || oralSession.phase === "done") return;
    if (oralSession.phase === "prep" && !auto) {
      showToast("Prima inizia l'esposizione: scaletta e griglia arrivano dopo il tentativo a voce.");
      return;
    }
    if (oralSession.phase === "prep") oralSession.prepUsedSeconds = oralSession.timers.prepMinutes * 60;
    if (oralSession.phase === "exposure" && oralSession.exposureUsedSeconds == null) {
      oralSession.exposureUsedSeconds = Math.min(
        oralSession.timers.exposureMinutes * 60,
        Math.round((Date.now() - oralSession.phaseStartedAt) / 1000)
      );
    }
    oralSession.phase = "done";
    oralSession.phaseDeadlineAt = null;
    oralSession.attemptedAt = oralSession.attemptedAt || new Date().toISOString();
    clearInterval(oralTimer);
    stopAudioRecording(false); // microfono spento a fine esposizione, audio conservato per riascolto
    persistActiveOral();
    renderOralPrompt();
    showToast(auto
      ? "Tempo di esposizione finito: ora autovalutati e confronta il modello."
      : "Tentativo registrato: ora puoi vedere scaletta e modello.");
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
      const xp = awardAndCelebrate({
        type: "oral", sourceKey: prompt.promptId,
        scorePercent: applied.session.result.percent,
        exposureUsedSeconds: sessionInput.exposureUsedSeconds,
        reason: `Prova orale: ${prompt.title}`
      });
      oralSession = null;
      persistActiveOral();
      $("#oral-area").innerHTML = `<section class="card"><p class="eyebrow">Prova orale finita</p>
        <h3>${Math.round(applied.session.result.percent * 100)}% · ${escapeHtml(applied.session.result.level)}</h3>
        <p>Media griglia ${applied.session.result.average}/5 · errori critici ${applied.session.result.criticalCount} </p>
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
    const xp = awardAndCelebrate({ type: "oral-simulation", sourceKey: record.id, scorePercent: result.percent, reason: "Prova orale completa" });
    $("#oral-area").innerHTML = `<section class="card"><p class="eyebrow">Prova orale completa · risultato prudente</p>
      <h3>Materie+caso: ${result.mainReferenceScore30}/30 di riferimento</h3>
      <p>Incrementi separati: inglese <strong>+${result.increments.inglese}</strong>/1,5 · informatica <strong>+${result.increments.informatica}</strong>/1,5 · errori critici ${result.criticalCount}</p>
      <div class="table-wrap"><table><thead><tr><th>Sezione</th><th>Media</th><th>%</th><th>Livello</th><th>Critici</th></tr></thead>
      <tbody>${result.rows.map((row) => `<tr><td>${escapeHtml(row.label)}</td><td>${row.average}/5</td><td>${Math.round(row.percent * 100)}%</td><td>${escapeHtml(row.level)}</td><td>${row.criticalCount}</td></tr>`).join("")}</tbody></table></div>
      ${result.weakSections.length ? `<p><strong>Parti da rinforzare:</strong> ${result.weakSections.map(escapeHtml).join(", ")}.</p>` : "<p>Nessuna parte debole in questa prova.</p>"}
      <p class="muted">${escapeHtml(result.note)}</p>
      <div class="action-row"><button class="button primary" type="button" id="oral-sim-again">Nuova prova orale completa</button></div></section>`;
    $("#oral-sim-again").addEventListener("click", startOralSimulation);
    renderOralHome(); renderDashboard(); renderGamification(); renderHome(); renderProgress();
  }

  function renderOralAudio(message) {
    const area = $("#oral-audio");
    if (!area) return;
    if (typeof message === "string") audioState.message = message;
    const supported = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    const recording = Boolean(audioState.recorder);
    area.innerHTML = `<div class="preview-box">
      <strong>Registrazione audio facoltativa (solo locale, mai upload)</strong>
      ${supported ? `<p class="muted">Il browser chiederà il permesso microfono. L'audio resta in questa sessione, non entra nella copia dei progressi e sparisce chiudendo/ricaricando la pagina. Durata massima ${Math.floor(AUDIO_MAX_SECONDS / 60)} minuti; il microfono si spegne a fine esposizione, cambio vista o abbandono.</p>
      <div class="action-row">
        <button class="button" type="button" id="audio-record" ${recording || audioState.starting ? "disabled" : ""}>${audioState.starting ? "Richiesta permesso…" : "● Registra esposizione"}</button>
        <button class="button" type="button" id="audio-stop" ${recording ? "" : "disabled"}>■ Ferma</button>
        ${audioState.url && !recording ? '<button class="button danger" type="button" id="audio-delete">Cancella registrazione</button>' : ""}
      </div>
      ${audioState.url ? `<audio controls src="${audioState.url}"></audio><p class="muted">Durata circa ${escapeHtml(audioState.durationSeconds || "?")} secondi. Riascoltati prima dell'autovalutazione.</p>` : ""}
      <p class="muted" id="audio-message" aria-live="polite">${escapeHtml(audioState.message || "")}</p>`
      : '<p class="muted">Registrazione non supportata da questo browser: esponi a voce senza audio, il resto della prova orale funziona normalmente.</p>'}
    </div>`;
    const record = $("#audio-record", area);
    if (record) record.addEventListener("click", startAudioRecording);
    const stop = $("#audio-stop", area);
    if (stop) stop.addEventListener("click", () => stopAudioRecording(false));
    const del = $("#audio-delete", area);
    if (del) del.addEventListener("click", () => {
      stopAudioRecording(true);
      renderOralAudio("Registrazione cancellata dal dispositivo.");
      showToast("Registrazione cancellata dal dispositivo.");
    });
  }

  async function startAudioRecording() {
    if (audioState.starting || audioState.recorder) return; // anti doppio avvio
    audioState.starting = true;
    audioState.discard = false;
    const token = ++audioState.token;
    renderOralAudio("Richiesta permesso microfono…");
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (token !== audioState.token || audioState.discard) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      audioState.stream = stream;
      audioState.chunks = [];
      audioState.bytes = 0;
      audioState.startedAt = Date.now();
      const recorder = new MediaRecorder(stream);
      audioState.recorder = recorder;
      recorder.addEventListener("dataavailable", (event) => {
        if (token !== audioState.token || audioState.discard || !event.data || !event.data.size) return;
        audioState.bytes += event.data.size;
        if (audioState.bytes > AUDIO_MAX_BYTES) {
          stopAudioRecording(true);
          renderOralAudio("Registrazione troppo grande: scartata per sicurezza. Riprova con un'esposizione più breve.");
          return;
        }
        audioState.chunks.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        clearTimeout(audioState.maxTimer);
        audioState.maxTimer = null;
        const discarded = audioState.discard || token !== audioState.token;
        const chunks = discarded ? [] : audioState.chunks;
        audioState.chunks = [];
        audioState.bytes = 0;
        audioState.recorder = null;
        if (audioState.stream) audioState.stream.getTracks().forEach((track) => track.stop());
        audioState.stream = null;
        if (discarded) {
          clearAudioUrlOnly();
          audioState.durationSeconds = null;
          renderOralAudio("Registrazione scartata: nessun audio conservato.");
          return;
        }
        if (chunks.length) {
          const type = recorder.mimeType && recorder.mimeType.startsWith("audio/") ? recorder.mimeType : "audio/webm";
          const blob = new Blob(chunks, { type });
          clearAudioUrlOnly();
          audioState.url = URL.createObjectURL(blob);
          audioState.durationSeconds = Math.max(1, Math.round((Date.now() - audioState.startedAt) / 1000));
          renderOralAudio("Registrazione pronta: riascoltati prima dell'autovalutazione.");
        } else {
          renderOralAudio("Nessun audio registrato.");
        }
      });
      recorder.addEventListener("error", () => {
        stopAudioRecording(true);
        renderOralAudio("Errore del registratore: audio scartato, continua senza registrazione.");
      });
      recorder.start(1000);
      audioState.maxTimer = setTimeout(() => {
        if (audioState.recorder === recorder) {
          stopAudioRecording(false);
          renderOralAudio(`Limite di ${Math.floor(AUDIO_MAX_SECONDS / 60)} minuti raggiunto: registrazione fermata e conservata per il riascolto.`);
        }
      }, AUDIO_MAX_SECONDS * 1000);
      renderOralAudio("Registrazione in corso…");
    } catch (error) {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      audioState.recorder = null;
      audioState.stream = null;
      renderOralAudio(error && error.name === "NotAllowedError"
        ? "Permesso microfono negato: puoi continuare senza audio o abilitarlo nelle impostazioni del browser."
        : `Registrazione non avviata: ${error.message}. Continua senza audio.`);
    } finally {
      audioState.starting = false;
      if (!audioState.recorder) renderOralAudio();
    }
  }

  function stopAudioRecording(discard) {
    if (discard) {
      audioState.discard = true;
      audioState.token += 1; // invalida chunk/eventi di eventuali recorder in volo
      audioState.chunks = [];
      audioState.bytes = 0;
      clearAudioUrlOnly();
      audioState.durationSeconds = null;
    }
    clearTimeout(audioState.maxTimer);
    audioState.maxTimer = null;
    if (audioState.recorder && audioState.recorder.state !== "inactive") {
      try { audioState.recorder.stop(); } catch (_) { /* già fermo */ }
      // Le tracce vengono fermate anche subito, senza aspettare l'evento stop.
      if (audioState.stream) audioState.stream.getTracks().forEach((track) => track.stop());
      if (discard) {
        audioState.recorder = null;
        audioState.stream = null;
      }
    } else if (audioState.stream) {
      audioState.stream.getTracks().forEach((track) => track.stop());
      audioState.stream = null;
      audioState.recorder = null;
    }
    if (discard) audioState.message = "";
  }
  function clearAudioUrlOnly() {
    if (audioState.url) URL.revokeObjectURL(audioState.url);
    audioState.url = null;
  }

  function clearAudioRecording() {
    stopAudioRecording(true);
  }
  function renderOralHome() {
    const history = $("#oral-history");
    const weak = $("#oral-weak");
    if (!history || !data.questions.length) return;
    const weakConcepts = Object.values(state.concepts || {}).filter((c) => c && (c.oralWeak || (c.oralDueDate && Core.diffDateKeys(c.oralDueDate, todayKey()) >= 0)));
    weak.innerHTML = weakConcepts.length
      ? `<p><strong>Da rinforzare per l’orale:</strong> ${weakConcepts.length} argomenti. Le prossime estrazioni li favoriranno.</p>`
      : '<p class="muted">Nessun argomento debole segnalato dall’orale.</p>';
    if ((state.activeOral || state.activeOralSimulation) && !oralSession) {
      weak.innerHTML += '<p><strong>Attività orale interrotta salvata.</strong> <button class="button" type="button" id="oral-resume">Riprendi</button></p>';
      const resume = $("#oral-resume", weak);
      if (resume) resume.addEventListener("click", resumeOral);
    }
    const sessions = [...(state.oralSessions || [])].slice(-8).reverse();
    const simulations = [...(state.oralSimulations || [])].slice(-4).reverse();
    history.innerHTML = `
      ${simulations.length ? `<h4>Prove orali complete</h4>${simulations.map((sim) => `<div class="history-item"><strong>${sim.result.mainReferenceScore30}/30</strong> materie+caso · inglese +${sim.result.increments.inglese}/1,5 · informatica +${sim.result.increments.informatica}/1,5 · ${escapeHtml(new Date(sim.completedAt).toLocaleString("it-IT"))}<br><span class="muted">${escapeHtml(sim.result.note)}</span></div>`).join("")}` : ""}
      ${sessions.length ? `<h4>Estrazioni</h4>${sessions.map((session) => `<div class="history-item"><strong>${Math.round(session.result.percent * 100)}%</strong> · ${escapeHtml(session.prompt.title || session.kind)} · ${escapeHtml(session.result.level)} · ripasso ${fmtDateKey(session.nextReviewDate)}<br><span class="muted">${escapeHtml(new Date(session.completedAt).toLocaleString("it-IT"))} · critici ${session.result.criticalCount}${session.selfNotes ? ` · nota: ${escapeHtml(session.selfNotes)}` : ""}</span></div>`).join("")}` : '<p class="muted">Nessuna estrazione orale registrata.</p>'}`;
  }

  function resumeOral() {
    if (state.activeOralSimulation) {
      const saved = state.activeOralSimulation;
      oralSimSession = {
        id: saved.id, sections: saved.sections, index: saved.index,
        results: saved.results || [], timers: saved.timers, startedAt: saved.startedAt
      };
      const section = oralSimSession.sections[oralSimSession.index];
      if (section && saved.currentPhase) {
        oralSession = {
          prompt: section.prompt,
          kind: section.sectionId,
          sectionId: section.sectionId,
          sectionLabel: section.label,
          timers: saved.timers,
          phase: saved.attemptedAt ? "done" : saved.currentPhase,
          phaseStartedAt: Date.now(),
          phaseDeadlineAt: saved.phaseDeadlineAt,
          attemptedAt: saved.attemptedAt,
          revealedAt: saved.revealedAt,
          startedAt: saved.startedAt,
          prepUsedSeconds: saved.prepUsedSeconds,
          exposureUsedSeconds: saved.exposureUsedSeconds,
          warned60: false,
          warned10: false
        };
        renderOralPrompt();
        oralForegroundCheck();
        return;
      }
      nextOralSimulationSection();
      return;
    }
    if (state.activeOral) {
      const saved = state.activeOral;
      oralSession = {
        prompt: saved.prompt,
        kind: saved.kind,
        timers: saved.timers,
        phase: saved.attemptedAt ? "done" : (saved.phase || "prep"),
        phaseStartedAt: Date.now(),
        phaseDeadlineAt: saved.phaseDeadlineAt,
        attemptedAt: saved.attemptedAt,
        revealedAt: saved.revealedAt,
        startedAt: saved.startedAt,
        prepUsedSeconds: saved.prepUsedSeconds,
        exposureUsedSeconds: saved.exposureUsedSeconds,
        warned60: false,
        warned10: false
      };
      renderOralPrompt();
      oralForegroundCheck();
    }
  }
  /* ---- Casi a bivi UI ---- */
  function startBranching(caseId) {
    const caseItem = data.cases.find((item) => item.id === caseId);
    if (!caseItem) return;
    try {
      if (state.activeBranchingCase && state.activeBranchingCase.caseId !== caseId
          && !confirm("C'è un altro caso con scelte in corso: sostituirlo? Le scelte già fatte non saranno registrate.")) return;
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
    if (!caseItem) { area.innerHTML = '<div class="card">Caso salvato non più presente.</div>'; return; }
    const normalized = Core.normalizeBranchingCase(caseItem, run.shuffleSeed);
    if (!normalized || !normalized.valid) {
      area.innerHTML = '<div class="card">Caso salvato non più utilizzabile.</div>';
      return;
    }
    const node = normalized.nodes.find((item) => item.id === run.currentNodeId);
    if (!node) return;
    area.innerHTML = `<section class="card" aria-labelledby="branching-title">
      <div class="meta-row"><span class="pill">Caso pratico con scelte</span><span class="pill">${escapeHtml(SUBJECT_LABELS[caseItem.subject] || caseItem.subject || "Operativo")}</span><span>Scelte fatte: ${run.steps.length}</span></div>
      <h3 id="branching-title" tabindex="-1">${escapeHtml(caseItem.title)}</h3>
      ${branchingFeedback && branchingFeedback.step ? `<div class="feedback ${branchingFeedback.step.criticalError ? "error" : "success"}" role="status"><strong>${branchingFeedback.step.criticalError ? "Errore critico" : "Scelta registrata"}:</strong> ${escapeHtml(branchingFeedback.step.feedback)}</div>` : ""}
      <h4>${escapeHtml(node.title)}</h4>
      <p class="question-text">${escapeHtml(node.prompt)}</p>
      <div>${node.choices.map((choice) => `<button class="button branch-choice" type="button" data-branch-choice="${escapeHtml(choice.id)}">${escapeHtml(choice.label)}</button>`).join("")}</div>
      <p class="muted">Punteggio finale per sicurezza, legalità, comunicazione e documentazione. La soluzione completa compare nel debrief.</p>
      <div class="action-row"><button class="button" type="button" id="branching-abandon">Abbandona il caso</button></div>
    </section>`;
    $$("[data-branch-choice]", area).forEach((button) => button.addEventListener("click", () => chooseBranching(button.dataset.branchChoice)));
    $("#branching-abandon").addEventListener("click", () => {
      if (!confirm("Abbandonare il caso in corso?")) return;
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
        const xp = awardAndCelebrate({
          type: "branching", sourceKey: caseItem.id,
          scorePercent: outcome.run.result.percent,
          durationMs: outcome.run.startedAt ? Date.now() - Date.parse(outcome.run.startedAt) : null,
          reason: `Caso con scelte: ${caseItem.title}`
        });
        const result = outcome.run.result;
        $("#branching-area").innerHTML = `<section class="card" aria-labelledby="branching-debrief-title">
          <p class="eyebrow">Risultato del caso</p>
          <h3 id="branching-debrief-title" tabindex="-1">${Math.round(result.percent * 100)}% · ${escapeHtml(result.level)}</h3>
          <p>Errori critici: ${result.criticalCount}</p>
          <div class="dimension-grid">${result.dimensions.map((dim) => `<div class="stat"><strong>${Math.round(dim.percent * 100)}%</strong><span>${escapeHtml(dim.label)} (${dim.score}/${dim.max})</span></div>`).join("")}</div>
          ${outcome.run.criticalErrors.length ? `<div class="feedback error"><strong>Errori critici commessi:</strong><ul>${outcome.run.criticalErrors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul></div>` : ""}
          <h4>Le tue scelte</h4>
          ${outcome.run.steps.map((step) => `<div class="history-item"><strong>${escapeHtml(step.nodeTitle)}:</strong> ${escapeHtml(step.label)}<br><span class="muted">${escapeHtml(step.feedback)}</span></div>`).join("")}
          <div class="feedback success"><h3>Soluzione ragionata</h3><p>${escapeHtml(outcome.run.debrief.solution)}</p></div>
          ${outcome.run.debrief.keyPoints.length ? `<div class="key-points"><strong>Punti indispensabili</strong><ul>${outcome.run.debrief.keyPoints.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${outcome.run.debrief.criticalErrors.length ? `<div class="key-points"><strong>Errori da evitare</strong><ul>${outcome.run.debrief.criticalErrors.map((pt) => `<li>${escapeHtml(pt)}</li>`).join("")}</ul></div>` : ""}
          ${sourceList(caseItem)}
          <p class="muted">${escapeHtml(outcome.run.debrief.note)}</p>
          <div class="action-row"><button class="button primary" type="button" id="branching-again">Ripeti il caso</button></div>
        </section>`;
        branchingFeedback = { completedHtml: true };
        $("#branching-again").addEventListener("click", () => startBranching(caseItem.id));
        const debriefTitle = $("#branching-debrief-title");
        if (debriefTitle) debriefTitle.focus({ preventScroll: true });
        announce(`Caso completato: ${Math.round(result.percent * 100)} per cento.`);
        renderDashboard(); renderGamification(); renderProgress();
        return;
      }
      state.activeBranchingCase = outcome.run;
      saveState();
      renderBranching();
      const title = $("#branching-title");
      if (title) title.focus({ preventScroll: true });
      announce(branchingFeedback.step.criticalError
        ? "Errore critico: leggi la spiegazione e scegli il prossimo passo."
        : "Scelta registrata: scegli il prossimo passo.");
    } catch (error) { showToast(error.message); }
  }


  /* ---- Laboratori P2.1: TTS inglese, informatica interattiva, azioni UI ---- */
  const TTS_PHRASES = [
    { en: "Good morning. Please show me your identification badge.", it: "Buongiorno. Mi mostri il badge di identificazione, per favore." },
    { en: "This area is restricted. Please wait here and I will call the office.", it: "Quest'area è riservata. Aspetti qui, chiamo l'ufficio." },
    { en: "Please put your bag on the table for a visual check.", it: "Metta la borsa sul tavolo per un controllo visivo, per favore." },
    { en: "The office is on the second floor, at the end of the corridor.", it: "L'ufficio è al secondo piano, in fondo al corridoio." },
    { en: "Please stay calm. Help is on the way.", it: "Resti calmo, per favore. I soccorsi stanno arrivando." },
    { en: "You cannot park here. The car park is behind the building.", it: "Qui non può parcheggiare. Il parcheggio è dietro l'edificio." },
    { en: "Please sign the visitors' register and take this pass.", it: "Firmi il registro dei visitatori e prenda questo pass, per favore." },
    { en: "Is anyone injured? Do you need an ambulance?", it: "Qualcuno è ferito? Ha bisogno di un'ambulanza?" },
    { en: "Please do not touch anything. The police have been informed.", it: "Non tocchi nulla, per favore. La polizia è stata avvisata." },
    { en: "The building closes at seven in the evening.", it: "L'edificio chiude alle sette di sera." },
    { en: "Please follow me to the information desk.", it: "Mi segua allo sportello informazioni, per favore." },
    { en: "I understand you are upset. Let us solve this together.", it: "Capisco che è arrabbiato. Risolviamo la cosa insieme." }
  ];
  const INFORMATICA_ORDERINGS = [
    {
      id: "postazione-sicura",
      title: "Postazione sicura a inizio turno",
      intro: "Metti in ordine le azioni per iniziare il turno in sicurezza.",
      steps: [
        { id: "s1", label: "Accedi con le tue credenziali personali, mai condivise" },
        { id: "s2", label: "Controlla che antivirus e aggiornamenti non segnalino problemi" },
        { id: "s3", label: "Apri solo le applicazioni di servizio necessarie" },
        { id: "s4", label: "Blocca lo schermo ogni volta che ti allontani" },
        { id: "s5", label: "A fine turno chiudi le applicazioni e disconnettiti" }
      ]
    },
    {
      id: "email-sospetta",
      title: "Email sospetta con allegato",
      intro: "Ordina la reazione corretta a un messaggio sospetto.",
      steps: [
        { id: "s1", label: "Non aprire allegati né link del messaggio" },
        { id: "s2", label: "Verifica mittente e contesto da un canale diverso" },
        { id: "s3", label: "Segnala il messaggio al responsabile o all'assistenza informatica" },
        { id: "s4", label: "Conserva il messaggio come evidenza, senza inoltrarlo ai colleghi" },
        { id: "s5", label: "Se hai già cliccato, avvisa subito e cambia la password da un dispositivo sicuro" }
      ]
    },
    {
      id: "documento-digitale",
      title: "Documento da inviare all'ufficio",
      intro: "Ordina i passi per preparare e inviare un documento in modo corretto.",
      steps: [
        { id: "s1", label: "Controlla contenuto, destinatario e dati personali presenti" },
        { id: "s2", label: "Salva il file con un nome chiaro nella cartella di servizio" },
        { id: "s3", label: "Converti in PDF se serve una copia non modificabile" },
        { id: "s4", label: "Invia dal canale ufficiale previsto (posta di servizio o PEC)" },
        { id: "s5", label: "Archivia la ricevuta di invio/consegna" }
      ]
    },
    {
      id: "immagini-videosorveglianza",
      title: "Richiesta di immagini di videosorveglianza",
      intro: "Un cittadino chiede le immagini di ieri. Ordina la condotta corretta.",
      steps: [
        { id: "s1", label: "Ascolta la richiesta senza promettere la consegna delle immagini" },
        { id: "s2", label: "Non mostrare né copiare i filmati sul posto" },
        { id: "s3", label: "Annota data, ora e luogo dell'evento riferito" },
        { id: "s4", label: "Informa subito il responsabile e segui la procedura dell'Ente" },
        { id: "s5", label: "Indirizza il cittadino all'ufficio competente per la richiesta formale" }
      ]
    }
  ];
  const INFORMATICA_SCENARIOS = [
    {
      id: "usb-sconosciuta",
      title: "Chiavetta USB trovata in corridoio",
      prompt: "Trovi una chiavetta USB senza etichetta vicino all'ingresso. Che cosa fai?",
      choices: [
        { label: "La collego al PC di servizio per vedere di chi è", correct: false, feedback: "Rischioso: un supporto sconosciuto può contenere malware. Non va mai collegato alla postazione di servizio." },
        { label: "La consegno al responsabile annotando luogo e ora del ritrovamento", correct: true, feedback: "Corretto: niente collegamenti, tracciabilità e passaggio al responsabile secondo procedura." },
        { label: "La butto nel cestino senza dire nulla", correct: false, feedback: "Meglio non distruggerla: potrebbe servire a un'indagine o contenere dati dell'Ente. Va consegnata e annotata." }
      ]
    },
    {
      id: "password-collega",
      title: "Il collega chiede la tua password",
      prompt: "Un collega deve urgentemente controllare un registro e ti chiede la password della postazione. Che cosa fai?",
      choices: [
        { label: "Gliela dico: è urgente e mi fido", correct: false, feedback: "Le credenziali sono personali: ogni azione risulterebbe fatta da te. Mai condividerle." },
        { label: "Accedo io e resto presente, oppure lo indirizzo al responsabile per un accesso suo", correct: true, feedback: "Corretto: accesso tracciabile e nessuna condivisione di credenziali." },
        { label: "Gli lascio la postazione già sbloccata e vado in pausa", correct: false, feedback: "Postazione sbloccata incustodita: azioni non attribuibili e dati esposti." }
      ]
    },
    {
      id: "schermo-bloccato",
      title: "Utente agitato allo sportello",
      prompt: "Devi allontanarti dalla postazione mentre un utente è agitato allo sportello e sullo schermo ci sono dati di altri cittadini. Prima azione?",
      choices: [
        { label: "Bloccare lo schermo e chiedere supporto al responsabile", correct: true, feedback: "Corretto: proteggi i dati e gestisci la situazione con supporto, senza lasciare la postazione esposta." },
        { label: "Lasciare tutto aperto per non perdere tempo", correct: false, feedback: "Dati personali visibili a terzi: violazione della riservatezza e rischio operativo." },
        { label: "Spegnere il PC strappando la spina", correct: false, feedback: "Spegnimento brutale: rischi perdita dati e non risolve la gestione dell'utente." }
      ]
    },
    {
      id: "link-pec",
      title: "Messaggio PEC inatteso",
      prompt: "Arriva un messaggio che sembra una PEC con un link per «sbloccare la casella». Che cosa fai?",
      choices: [
        { label: "Clicco il link e inserisco le credenziali", correct: false, feedback: "Classico phishing: le credenziali non si inseriscono da link ricevuti via messaggio." },
        { label: "Verifico accedendo dal portale ufficiale digitato a mano e segnalo il messaggio", correct: true, feedback: "Corretto: canale ufficiale indipendente e segnalazione all'assistenza/responsabile." },
        { label: "Inoltro il messaggio ai colleghi per chiedere se è vero", correct: false, feedback: "Inoltrare diffonde il rischio: segnala solo ai referenti informatici." }
      ]
    }
  ];
  let ttsIndex = 0;
  let ttsTranslationVisible = false;
  let informaticaOrdering = null;
  let informaticaOrderingIndex = 0;
  let informaticaScenarioIndex = 0;
  let informaticaScenarioAnswered = false;

  function ttsStatus(message) {
    const status = $("#tts-status");
    if (status) status.textContent = message;
  }
  function englishVoices() {
    if (!("speechSynthesis" in window)) return [];
    return window.speechSynthesis.getVoices().filter((voice) => /^en([-_]|$)/i.test(voice.lang || ""));
  }
  function speakText(text, lang = "en-GB") {
    if (state.settings.ttsEnabled === false) {
      showToast("Sintesi vocale disattivata nelle impostazioni.");
      return false;
    }
    if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
      ttsStatus("Sintesi vocale non disponibile su questo browser: leggi la frase ad alta voce e confronta la traduzione.");
      showToast("Sintesi vocale non disponibile su questo browser.");
      return false;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(String(text || ""));
    utterance.lang = lang;
    utterance.rate = Math.min(1.2, Math.max(0.6, Number(state.settings.ttsRate) || 0.9));
    const voices = englishVoices();
    const preferred = voices.find((voice) => voice.voiceURI === state.settings.ttsVoice) || voices[0];
    if (preferred) utterance.voice = preferred;
    utterance.onend = () => ttsStatus("Ascolto finito: ripeti la frase ad alta voce, poi controlla la traduzione.");
    utterance.onerror = () => ttsStatus("Lettura interrotta o non riuscita: riprova o leggi la frase ad alta voce.");
    window.speechSynthesis.speak(utterance);
    ttsStatus(preferred
      ? `Lettura in corso con voce inglese (${preferred.name}).`
      : "Nessuna voce inglese installata: il dispositivo potrebbe leggere con voce italiana. Controlla le voci nelle impostazioni del tablet.");
    return true;
  }
  function stopSpeech() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }
  function renderTtsLab() {
    const text = $("#tts-text");
    if (!text) return;
    const phrase = TTS_PHRASES[ttsIndex % TTS_PHRASES.length];
    text.textContent = phrase.en;
    const translation = $("#tts-translation");
    if (translation) {
      translation.textContent = phrase.it;
      translation.hidden = !ttsTranslationVisible;
    }
    const toggle = document.querySelector('[data-action="tts-toggle-translation"]');
    if (toggle) {
      toggle.setAttribute("aria-expanded", String(ttsTranslationVisible));
      toggle.textContent = ttsTranslationVisible ? "Nascondi traduzione" : "Mostra traduzione";
    }
    const voiceSelect = $("#tts-voice");
    if (voiceSelect) {
      const voices = englishVoices();
      const current = state.settings.ttsVoice || "";
      voiceSelect.innerHTML = '<option value="">Voce inglese predefinita del dispositivo</option>'
        + voices.map((voice) => `<option value="${escapeHtml(voice.voiceURI)}" ${voice.voiceURI === current ? "selected" : ""}>${escapeHtml(voice.name)} (${escapeHtml(voice.lang)})</option>`).join("");
      if (!("speechSynthesis" in window)) {
        ttsStatus("Sintesi vocale non disponibile su questo browser: leggi la frase ad alta voce e confronta la traduzione.");
      } else if (!voices.length) {
        ttsStatus("Nessuna voce inglese rilevata: la lettura potrebbe usare la voce italiana. Puoi installare una voce inglese dalle impostazioni del tablet.");
      }
    }
    const rate = $("#tts-rate");
    const rateValue = $("#tts-rate-value");
    if (rate) rate.value = String(state.settings.ttsRate || 0.9);
    if (rateValue) rateValue.textContent = `${(Number(state.settings.ttsRate) || 0.9).toFixed(2).replace(".", ",")}×`;
  }
  function informaticaStatus(message) {
    const status = $("#informatica-status");
    if (status) status.textContent = message;
  }
  function startInformaticaOrdering() {
    const definition = INFORMATICA_ORDERINGS[informaticaOrderingIndex % INFORMATICA_ORDERINGS.length];
    const activity = Core.createOrderingActivity(definition.steps);
    informaticaOrdering = {
      definition,
      activity,
      order: activity.steps.map((step) => step.id),
      startedAt: Date.now(),
      checked: false
    };
    informaticaDirty = false;
    renderInformaticaOrdering();
    informaticaStatus(`Ordinamento: ${definition.title}. Usa Su/Giù per riordinare, poi verifica.`);
  }
  function renderInformaticaOrdering() {
    const area = $("#informatica-ordering-area");
    if (!area || !informaticaOrdering) return;
    const { definition, activity, order } = informaticaOrdering;
    const labelOf = (id) => (activity.steps.find((step) => step.id === id) || {}).label || id;
    area.innerHTML = `<div class="preview-box">
      <h4>${escapeHtml(definition.title)}</h4>
      <p class="muted">${escapeHtml(definition.intro)}</p>
      <ol class="ordering-list">
        ${order.map((id, index) => `<li>
          <span>${escapeHtml(labelOf(id))}</span>
          <span class="ordering-controls">
            <button class="button" type="button" data-order-move="${escapeHtml(id)}:-1" ${index === 0 ? "disabled" : ""} aria-label="Sposta su: ${escapeHtml(labelOf(id))}">Su</button>
            <button class="button" type="button" data-order-move="${escapeHtml(id)}:1" ${index === order.length - 1 ? "disabled" : ""} aria-label="Sposta giù: ${escapeHtml(labelOf(id))}">Giù</button>
          </span>
        </li>`).join("")}
      </ol>
      <div class="action-row">
        <button class="button primary" type="button" id="informatica-verify">Verifica ordine</button>
        <button class="button" type="button" id="informatica-next-ordering">Altro ordinamento</button>
      </div>
      <div id="informatica-ordering-feedback" aria-live="polite"></div>
    </div>`;
    $$("[data-order-move]", area).forEach((button) => button.addEventListener("click", () => {
      const [id, deltaText] = button.dataset.orderMove.split(":");
      const delta = Number(deltaText);
      const index = informaticaOrdering.order.indexOf(id);
      const target = index + delta;
      if (index < 0 || target < 0 || target >= informaticaOrdering.order.length) return;
      [informaticaOrdering.order[index], informaticaOrdering.order[target]] =
        [informaticaOrdering.order[target], informaticaOrdering.order[index]];
      informaticaOrdering.checked = false;
      informaticaDirty = true;
      renderInformaticaOrdering();
    }));
    $("#informatica-next-ordering", area).addEventListener("click", () => {
      informaticaOrderingIndex += 1;
      startInformaticaOrdering();
    });
    $("#informatica-verify", area).addEventListener("click", () => {
      const result = Core.scoreOrderingActivity(informaticaOrdering.activity, informaticaOrdering.order);
      const feedback = $("#informatica-ordering-feedback", area);
      const correctLabels = informaticaOrdering.activity.correctOrder.map(labelOf);
      let xpText = "";
      if (result.complete && !informaticaOrdering.checked) {
        const xp = awardAndCelebrate({
          type: "case",
          sourceKey: `informatica-ordering-${definition.id}`,
          durationMs: Date.now() - informaticaOrdering.startedAt,
          reason: `Informatica interattiva: ${definition.title}`
        });
        xpText = "";
        renderDashboard();
        renderGamification();
      }
      informaticaOrdering.checked = true;
      if (result.complete) informaticaDirty = false;
      feedback.innerHTML = result.complete
        ? `<div class="feedback success"><strong>Ordine corretto.</strong>${escapeHtml(xpText)}</div>`
        : `<div class="feedback error"><strong>${result.exact}/${result.total} passi già al posto giusto.</strong>
           <p>Ordine corretto da studiare:</p><ol>${correctLabels.map((label) => `<li>${escapeHtml(label)}</li>`).join("")}</ol>
           <p class="muted">Riordina e verifica di nuovo: i punti arrivano solo con l'ordine completo corretto.</p></div>`;
      informaticaStatus(result.complete ? "Ordinamento completato correttamente." : "Ordine non ancora corretto: confronta con la sequenza giusta.");
    });
  }
  function startInformaticaScenario() {
    informaticaScenarioAnswered = false;
    renderInformaticaScenario();
  }
  function renderInformaticaScenario() {
    const area = $("#informatica-scenario-area");
    if (!area) return;
    const scenario = INFORMATICA_SCENARIOS[informaticaScenarioIndex % INFORMATICA_SCENARIOS.length];
    area.innerHTML = `<div class="preview-box">
      <h4>${escapeHtml(scenario.title)}</h4>
      <p>${escapeHtml(scenario.prompt)}</p>
      <div>${scenario.choices.map((choice, index) => `<button class="button branch-choice" type="button" data-scenario-choice="${index}">${escapeHtml(choice.label)}</button>`).join("")}</div>
      <div id="informatica-scenario-feedback" aria-live="polite"></div>
      <div class="action-row"><button class="button" type="button" id="informatica-next-scenario">Altro scenario</button></div>
    </div>`;
    $$("[data-scenario-choice]", area).forEach((button) => button.addEventListener("click", () => {
      if (informaticaScenarioAnswered) return;
      informaticaScenarioAnswered = true;
      const choice = scenario.choices[Number(button.dataset.scenarioChoice)];
      let xpText = "";
      if (choice.correct) {
        const xp = awardAndCelebrate({
          type: "case",
          sourceKey: `informatica-scenario-${scenario.id}`,
          durationMs: 6000,
          reason: `Informatica interattiva: ${scenario.title}`
        });
        xpText = "";
        renderDashboard();
        renderGamification();
      }
      $("#informatica-scenario-feedback", area).innerHTML = `<div class="feedback ${choice.correct ? "success" : "error"}">
        <strong>${choice.correct ? "Azione corretta." : "Azione da evitare."}</strong>
        <p>${escapeHtml(choice.feedback)}${escapeHtml(xpText)}</p></div>`;
      informaticaStatus(choice.correct ? "Scenario risolto correttamente." : "Scenario: leggi la conseguenza e prova il prossimo.");
    }));
    $("#informatica-next-scenario", area).addEventListener("click", () => {
      informaticaScenarioIndex += 1;
      startInformaticaScenario();
    });
  }
  function handleDataAction(action) {
    if (action && action.startsWith("tts-")) {
      const phrase = TTS_PHRASES[ttsIndex % TTS_PHRASES.length];
      if (action === "tts-play" || action === "tts-repeat") speakText(phrase.en, "en-GB");
      else if (action === "tts-pause") {
        if ("speechSynthesis" in window) window.speechSynthesis.pause();
        ttsStatus("Lettura in pausa.");
      } else if (action === "tts-resume") {
        if ("speechSynthesis" in window) window.speechSynthesis.resume();
        ttsStatus("Lettura ripresa.");
      } else if (action === "tts-stop") {
        stopSpeech();
        ttsStatus("Lettura fermata.");
      } else if (action === "tts-next") {
        stopSpeech();
        ttsIndex = (ttsIndex + 1) % TTS_PHRASES.length;
        ttsTranslationVisible = false;
        renderTtsLab();
        ttsStatus(`Frase ${ttsIndex + 1} di ${TTS_PHRASES.length}: ascolta e ripeti ad alta voce.`);
      } else if (action === "tts-toggle-translation") {
        ttsTranslationVisible = !ttsTranslationVisible;
        renderTtsLab();
      }
      return;
    }
    if (action === "informatica-new-ordering") {
      informaticaOrderingIndex += 1;
      startInformaticaOrdering();
      return;
    }
    if (action === "informatica-new-scenario") {
      informaticaScenarioIndex += 1;
      startInformaticaScenario();
    }
  }
  function initLabs() {
    renderTtsLab();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.addEventListener("voiceschanged", renderTtsLab);
    }
    const voiceSelect = $("#tts-voice");
    if (voiceSelect) voiceSelect.addEventListener("change", () => {
      state.settings.ttsVoice = voiceSelect.value;
      saveState(false);
    });
    const rate = $("#tts-rate");
    if (rate) {
      rate.addEventListener("input", () => {
        state.settings.ttsRate = Math.min(1.2, Math.max(0.6, Number(rate.value) || 0.9));
        const rateValue = $("#tts-rate-value");
        if (rateValue) rateValue.textContent = `${state.settings.ttsRate.toFixed(2).replace(".", ",")}×`;
      });
      rate.addEventListener("change", () => saveState(false));
    }
    if ($("#informatica-ordering-area")) startInformaticaOrdering();
    if ($("#informatica-scenario-area")) startInformaticaScenario();
  }

  /* ---- PWA UI ---- */
  function renderPwaStatus() {
    const area = $("#pwa-status");
    if (!area) return;
    const standalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone;
    const online = navigator.onLine;
    area.innerHTML = `<p>
      <span class="pill">${online ? "Online" : "Senza internet: puoi studiare lo stesso"}</span>
      <span class="pill">${standalone ? "App installata" : "Nel browser"}</span>
      ${waitingServiceWorker ? '<span class="pill warning">Aggiornamento pronto</span>' : ""}
    </p>`;
    const installButton = $("#pwa-install");
    if (installButton) installButton.hidden = !deferredInstallPrompt || standalone;
    const updateButton = $("#pwa-update");
    if (updateButton) updateButton.hidden = !waitingServiceWorker;
  }
  function maybeShowDeferredUpdate() {
    if (waitingServiceWorker && updateDeferred && !isSessionBusy()) {
      updateDeferred = false;
      showUpdateBanner();
    }
  }
  function showUpdateBanner() {
    const banner = $("#update-banner");
    if (!banner) return;
    if (isSessionBusy()) {
      // Mai interrompere una sessione attiva: l'aggiornamento aspetta la pausa o la fine.
      updateDeferred = true;
      banner.hidden = true;
      renderPwaStatus();
      return;
    }
    banner.innerHTML = `Aggiornamento pronto. I tuoi progressi restano salvati.
      <button class="button primary" type="button" id="update-now">Aggiorna ora</button>
      <button class="button" type="button" id="update-later">Più tardi</button>`;
    banner.hidden = false;
    $("#update-now").addEventListener("click", applyPwaUpdate);
    $("#update-later").addEventListener("click", () => { banner.hidden = true; });
    renderPwaStatus();
  }
  function applyPwaUpdate() {
    if (!waitingServiceWorker) return;
    if (isSessionBusy()) {
      updateDeferred = true;
      showToast("Aggiornamento rimandato a fine sessione: i progressi sono salvati.");
      return;
    }
    persistSessionProgress();
    if (!saveState(false)
        && !confirm("Salvataggio non riuscito: aggiornare ora potrebbe perdere le ultime modifiche. Continuare comunque?")) {
      return;
    }
    stopAudioRecording(false);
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
      showToast("CagliariGPG installata: usa la sua icona.");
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
      pwaRegistration = registration;
      setInterval(() => registration.update().catch(() => {}), 60 * 60 * 1000);
      if (registration.waiting && navigator.serviceWorker.controller) {
        waitingServiceWorker = registration.waiting;
        // Riapertura: nessuna sessione è in uso sullo schermo, quindi
        // l'aggiornamento si applica da solo. I progressi restano salvati
        // e la sessione interrotta si riprende con CONTINUA.
        if (!isSessionBusy()) applyPwaUpdate();
        else showUpdateBanner();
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
      console.warn("Funzionamento senza internet non attivo:", error);
      renderPwaStatus();
    });
  }


  document.addEventListener("DOMContentLoaded", init);
}
