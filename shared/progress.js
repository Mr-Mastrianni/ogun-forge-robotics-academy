// Progress snapshots, stage evaluation and pacing, shared by the browser and the API.
import { PATH_BY_ID, BASELINE_WEEKLY_HOURS } from './paths.js';

const DAY = 86400000;

/** Turn whatever the browser sends into a clean, bounded snapshot. */
export function normalizeSnapshot(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const arr = (v) => (Array.isArray(v) ? v : []);
  const num = (v, max = 1e9) => (Number.isFinite(+v) ? Math.max(0, Math.min(max, Math.floor(+v))) : 0);
  const id = (v) => typeof v === 'string' && /^[\w:.-]{1,80}$/.test(v);

  const completedLessons = {};
  for (const k of Object.keys(obj(s.completedLessons))) if (id(k)) completedLessons[k] = true;
  const scores = {};
  for (const [k, v] of Object.entries(obj(s.scores))) if (id(k)) scores[k] = { best: num(v?.best, 100), total: num(v?.total, 100) };
  const bossScores = {};
  for (const [k, v] of Object.entries(obj(s.bossScores))) if (id(k)) bossScores[k] = num(v, 100);
  const labs = {};
  for (const [k, v] of Object.entries(obj(s.labs))) if (id(k)) labs[k] = [...new Set(arr(v).map((x) => num(x, 50)))].slice(0, 50);
  const mfg = obj(s.mfg);
  const quizBest = {};
  for (const [k, v] of Object.entries(obj(mfg.quizBest))) if (id(k)) quizBest[k] = num(v, 100);

  return {
    completedLessons,
    scores,
    bossScores,
    labs,
    savedProjects: [...new Set(arr(s.savedProjects).filter(id))].slice(0, 500),
    totalCardsReviewed: num(s.totalCardsReviewed),
    xp: num(s.xp),
    streakCount: num(s.streakCount, 10000),
    lastStudyDay: typeof s.lastStudyDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.lastStudyDay) ? s.lastStudyDay : null,
    mfg: { learned: [...new Set(arr(mfg.learned).filter(id))].slice(0, 50), quizBest, projects: num(mfg.projects, 1000) },
  };
}

/** Combine two snapshots, keeping the best of each (so no device ever loses progress). */
export function mergeSnapshots(a, b) {
  const x = normalizeSnapshot(a);
  const y = normalizeSnapshot(b);
  const scores = { ...x.scores };
  for (const [k, v] of Object.entries(y.scores)) if (!scores[k] || v.best > scores[k].best) scores[k] = v;
  const bossScores = { ...x.bossScores };
  for (const [k, v] of Object.entries(y.bossScores)) bossScores[k] = Math.max(bossScores[k] ?? 0, v);
  const labs = { ...x.labs };
  for (const [k, v] of Object.entries(y.labs)) labs[k] = [...new Set([...(labs[k] ?? []), ...v])];
  const quizBest = { ...x.mfg.quizBest };
  for (const [k, v] of Object.entries(y.mfg.quizBest)) quizBest[k] = Math.max(quizBest[k] ?? 0, v);
  const newer = (x.lastStudyDay ?? '') >= (y.lastStudyDay ?? '') ? x : y;
  return {
    completedLessons: { ...x.completedLessons, ...y.completedLessons },
    scores,
    bossScores,
    labs,
    savedProjects: [...new Set([...x.savedProjects, ...y.savedProjects])],
    totalCardsReviewed: Math.max(x.totalCardsReviewed, y.totalCardsReviewed),
    xp: Math.max(x.xp, y.xp),
    streakCount: newer.streakCount,
    lastStudyDay: newer.lastStudyDay,
    mfg: {
      learned: [...new Set([...x.mfg.learned, ...y.mfg.learned])],
      quizBest,
      projects: Math.max(x.mfg.projects, y.mfg.projects),
    },
  };
}

/** Where one requirement stands: done, and a 0..1 measure of how close. */
export function checkRequirement(req, snap, reviews = {}) {
  switch (req.type) {
    case 'lesson': {
      const done = !!snap.completedLessons[req.id];
      return { done, progress: done ? 1 : 0 };
    }
    case 'quiz': {
      const s = snap.scores[req.id];
      const ratio = s && s.total ? s.best / s.total : 0;
      return { done: ratio >= req.min, progress: Math.min(1, ratio / req.min), detail: s ? `best ${s.best}/${s.total}` : 'not attempted' };
    }
    case 'boss': {
      const best = snap.bossScores[req.id] ?? 0;
      return { done: best >= req.min, progress: Math.min(1, best / req.min), detail: best ? `best ${best}/10` : 'not attempted' };
    }
    case 'lab': {
      const n = snap.labs[req.id]?.length ?? 0;
      return { done: n >= req.n, progress: Math.min(1, n / req.n), detail: `${Math.min(n, req.n)}/${req.n}` };
    }
    case 'cards': {
      const n = snap.totalCardsReviewed;
      return { done: n >= req.n, progress: Math.min(1, n / req.n), detail: `${Math.min(n, req.n)}/${req.n}` };
    }
    case 'blueprints': {
      const n = snap.savedProjects.filter((p) => p.startsWith(req.prefix)).length;
      return { done: n >= req.n, progress: Math.min(1, n / req.n), detail: `${Math.min(n, req.n)}/${req.n}` };
    }
    case 'module': {
      const read = snap.mfg.learned.includes(req.id);
      const best = snap.mfg.quizBest[req.id] ?? 0;
      const passed = best >= req.min;
      return { done: read && passed, progress: (read ? 0.5 : 0) + (passed ? 0.5 : 0), detail: `${read ? 'read' : 'not read'} · check ${best}/${req.of}` };
    }
    case 'production': {
      const n = snap.mfg.projects;
      return { done: n >= req.n, progress: Math.min(1, n / req.n) };
    }
    case 'review': {
      const r = reviews[req.id];
      const status = r?.status ?? 'none';
      return { done: status === 'approved', progress: status === 'approved' ? 1 : status === 'requested' ? 0.5 : 0, review: status, note: r?.note ?? null };
    }
    default:
      return { done: false, progress: 0 };
  }
}

/**
 * Evaluate a member's whole path: every stage and requirement, the current
 * stage (the first one not finished) and overall completion.
 */
export function evaluatePath(pathId, snapshot, reviews = {}) {
  const path = PATH_BY_ID[pathId];
  if (!path) return null;
  const snap = normalizeSnapshot(snapshot);
  const stages = path.stages.map((stage) => {
    const requirements = stage.requirements.map((req) => ({ ...req, ...checkRequirement(req, snap, reviews) }));
    const done = requirements.every((r) => r.done);
    const progress = requirements.reduce((a, r) => a + r.progress, 0) / requirements.length;
    return { id: stage.id, title: stage.title, summary: stage.summary, requirements, done, progress };
  });
  const firstOpen = stages.findIndex((s) => !s.done);
  const currentIndex = firstOpen === -1 ? stages.length : firstOpen;
  const totalReqs = stages.reduce((a, s) => a + s.requirements.length, 0);
  const doneReqs = stages.reduce((a, s) => a + s.requirements.filter((r) => r.done).length, 0);
  return {
    pathId: path.id,
    pathName: path.name,
    stages,
    currentIndex,
    complete: currentIndex >= stages.length,
    current: stages[currentIndex] ?? null,
    percent: totalReqs ? Math.round((doneReqs / totalReqs) * 100) : 0,
  };
}

/** Days each stage should take at this member's weekly hours. */
export function daysPerStage(pathId, weeklyHours) {
  const path = PATH_BY_ID[pathId];
  const base = path?.baselineDaysPerStage ?? 7;
  const hours = Math.max(1, Number(weeklyHours) || BASELINE_WEEKLY_HOURS);
  return Math.max(3, Math.min(21, Math.round((base * BASELINE_WEEKLY_HOURS) / hours)));
}

/**
 * Compare where a member is with where their own plan says they should be.
 * status: 'not-started' | 'ahead' | 'on-track' | 'behind' | 'complete'
 */
export function pace({ pathId, startDate, weeklyHours, currentIndex, stageCount, now = Date.now() }) {
  const per = daysPerStage(pathId, weeklyHours);
  const start = startDate ? Date.parse(`${startDate}T00:00:00Z`) : now;
  const elapsedDays = Math.floor((now - start) / DAY);
  const stageDue = (i) => new Date(start + (i + 1) * per * DAY).toISOString().slice(0, 10);
  if (currentIndex >= stageCount) {
    return { status: 'complete', daysPerStage: per, expectedIndex: stageCount, stagesBehind: 0, currentDue: null, finishBy: stageDue(stageCount - 1) };
  }
  if (elapsedDays < 0) {
    return { status: 'not-started', daysPerStage: per, expectedIndex: 0, stagesBehind: 0, currentDue: stageDue(currentIndex), finishBy: stageDue(stageCount - 1) };
  }
  const expectedIndex = Math.min(stageCount, Math.floor(elapsedDays / per));
  const stagesBehind = expectedIndex - currentIndex;
  const status = stagesBehind >= 1 ? 'behind' : stagesBehind < 0 ? 'ahead' : 'on-track';
  return { status, daysPerStage: per, expectedIndex, stagesBehind: Math.max(0, stagesBehind), currentDue: stageDue(currentIndex), finishBy: stageDue(stageCount - 1) };
}

/** Whole days since an ISO timestamp (or null). */
export function daysSince(iso, now = Date.now()) {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.floor((now - t) / DAY) : null;
}
