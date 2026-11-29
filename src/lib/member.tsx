import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { mergeSnapshots, normalizeSnapshot } from '@shared/progress.js';
import { api, ApiError } from './api';
import { useAuth } from './auth';
import { useProgress } from './store';
import { useManufacturing } from './manufacturingStore';

/* ------------------------------------------------------------------ */
/* Types mirroring /api/me                                              */
/* ------------------------------------------------------------------ */

export type Access = 'loading' | 'unavailable' | 'signed-out' | 'visitor' | 'pending' | 'denied' | 'onboarding' | 'member' | 'paused' | 'admin';

export interface Requirement {
  type: string;
  id?: string;
  label: string;
  done: boolean;
  progress: number;
  detail?: string;
  review?: 'none' | 'requested' | 'approved' | 'changes';
  note?: string | null;
  week?: number;
  prefix?: string;
}
export interface StageEval {
  id: string;
  title: string;
  summary: string;
  requirements: Requirement[];
  done: boolean;
  progress: number;
}
export interface PathEval {
  pathId: string;
  pathName: string;
  stages: StageEval[];
  currentIndex: number;
  complete: boolean;
  current: StageEval | null;
  percent: number;
}
export interface Pace {
  status: 'not-started' | 'ahead' | 'on-track' | 'behind' | 'complete';
  daysPerStage: number;
  expectedIndex: number;
  stagesBehind: number;
  currentDue: string | null;
  finishBy: string | null;
}
export interface Task {
  id: string;
  title: string;
  details: string | null;
  dueDate: string | null;
  status: 'open' | 'done';
  createdAt: string;
  completedAt: string | null;
}
export interface Reminder {
  id: string;
  kind: string;
  message: string;
  createdAt: string;
  read: boolean;
  emailed?: boolean;
}
export interface Me {
  user: { id: string; email: string; name: string | null; isAdmin: boolean };
  access: Exclude<Access, 'loading' | 'unavailable' | 'signed-out'>;
  application: { id: string; status: 'pending' | 'approved' | 'denied'; submittedAt: string; decidedAt: string | null; decisionNote: string | null; pathInterest: string | null } | null;
  membership: {
    status: 'approved' | 'active' | 'paused' | 'completed';
    pathId: string | null;
    goal: string | null;
    weeklyHours: number | null;
    experience: string | null;
    startDate: string | null;
    onboardedAt: string | null;
    emailReminders: boolean;
  } | null;
  progress?: {
    snapshot: ReturnType<typeof normalizeSnapshot>;
    evaluation: PathEval | null;
    pace: Pace | null;
    lastActivityAt: string | null;
    reviews: Record<string, { status: string; message?: string | null; note?: string | null; updatedAt?: string }>;
  };
  tasks?: Task[];
  reminders?: Reminder[];
}

interface MemberState {
  access: Access;
  me: Me | null;
  error: string | null;
  refresh: () => Promise<void>;
  act: (action: string, body?: Record<string, unknown>) => Promise<Me>;
  admin: <T>(opts: { query?: Record<string, string>; body?: Record<string, unknown> }) => Promise<T>;
  apply: (answers: Record<string, unknown>) => Promise<void>;
}

const MemberContext = createContext<MemberState | null>(null);
export function useMember(): MemberState {
  const v = useContext(MemberContext);
  if (!v) throw new Error('useMember must be used inside <MemberProvider>');
  return v;
}

/* ------------------------------------------------------------------ */
/* Progress: browser stores <-> account                                 */
/* ------------------------------------------------------------------ */

/** What the browser knows about this member's progress, in the shared snapshot shape. */
export function localSnapshot() {
  const p = useProgress.getState();
  const m = useManufacturing.getState();
  return normalizeSnapshot({
    completedLessons: p.completedLessons,
    scores: p.scores,
    bossScores: p.bossScores,
    labs: p.labs,
    savedProjects: p.savedProjects,
    totalCardsReviewed: p.totalCardsReviewed,
    xp: p.xp,
    streakCount: p.streakCount,
    lastStudyDay: p.lastStudyDay,
    mfg: { learned: m.learned, quizBest: m.quizBest, projects: m.projects.length },
  });
}

/** Bring the account's progress into this browser, keeping the best of both. */
function applyToLocal(server: ReturnType<typeof normalizeSnapshot>) {
  const merged = mergeSnapshots(localSnapshot(), server);
  useProgress.setState((s) => {
    const scores = { ...s.scores };
    for (const [id, v] of Object.entries(merged.scores as Record<string, { best: number; total: number }>)) {
      const prev = scores[id];
      if (!prev) scores[id] = { correct: v.best, total: v.total, attempts: 1, best: v.best };
      else if (v.best > prev.best) scores[id] = { ...prev, best: v.best, total: v.total };
    }
    return {
      completedLessons: merged.completedLessons as Record<string, true>,
      scores,
      bossScores: merged.bossScores as Record<string, number>,
      labs: merged.labs as Record<string, number[]>,
      savedProjects: merged.savedProjects,
      totalCardsReviewed: merged.totalCardsReviewed,
      xp: merged.xp,
    };
  });
  useManufacturing.setState((s) => ({ learned: merged.mfg.learned, quizBest: { ...s.quizBest, ...(merged.mfg.quizBest as Record<string, number>) } }));
}

/* ------------------------------------------------------------------ */

export function MemberProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const getToken = auth.getToken;

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ me: Me }>('me', getToken);
      setMe(r.me);
      setError(null);
      setUnavailable(false);
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 503 || err.status === 404) setUnavailable(true);
      setError(err.message);
      setMe(null);
    } finally {
      setLoaded(true);
    }
  }, [getToken]);

  useEffect(() => {
    if (auth.status === 'signed-in') {
      setLoaded(false);
      void refresh();
    } else {
      setMe(null);
      setLoaded(auth.status !== 'loading');
    }
  }, [auth.status, refresh]);

  const act = useCallback(
    async (action: string, body: Record<string, unknown> = {}) => {
      const r = await api<{ me: Me }>('me', getToken, { method: 'POST', body: { action, ...body } });
      setMe(r.me);
      return r.me;
    },
    [getToken],
  );

  const admin = useCallback(
    async <T,>({ query, body }: { query?: Record<string, string>; body?: Record<string, unknown> }) => {
      const r = await api<{ data: T }>('admin', getToken, body ? { method: 'POST', body } : { query });
      return r.data;
    },
    [getToken],
  );

  const apply = useCallback(
    async (answers: Record<string, unknown>) => {
      await api('apply', getToken, { method: 'POST', body: { answers } });
      await refresh();
    },
    [getToken, refresh],
  );

  /* -------- progress sync for active members -------- */
  const syncing = !!me?.membership && ['active', 'completed'].includes(me.membership.status);
  const pulled = useRef(false);
  const lastSent = useRef('');
  useEffect(() => {
    if (!syncing || !me?.progress) return;
    if (!pulled.current) {
      pulled.current = true;
      applyToLocal(me.progress.snapshot);
      lastSent.current = JSON.stringify(me.progress.snapshot);
    }
    let timer: ReturnType<typeof setTimeout> | null = null;
    const push = async () => {
      const snap = localSnapshot();
      const key = JSON.stringify(snap);
      if (key === lastSent.current) return;
      lastSent.current = key;
      try {
        const r = await api<{ me: Me }>('me', getToken, { method: 'POST', body: { action: 'progress', snapshot: snap } });
        setMe(r.me);
      } catch {
        lastSent.current = '';
      }
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(push, 2500);
    };
    void push();
    const unsubA = useProgress.subscribe(schedule);
    const unsubB = useManufacturing.subscribe(schedule);
    const onHide = () => document.visibilityState === 'hidden' && void push();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      if (timer) clearTimeout(timer);
      unsubA();
      unsubB();
      document.removeEventListener('visibilitychange', onHide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncing, getToken]);

  const access: Access =
    auth.status === 'unavailable' || unavailable
      ? 'unavailable'
      : auth.status === 'loading' || (auth.status === 'signed-in' && !loaded)
        ? 'loading'
        : auth.status === 'signed-out'
          ? 'signed-out'
          : me?.access ?? (error ? 'unavailable' : 'loading');

  const value = useMemo(() => ({ access, me, error, refresh, act, admin, apply }), [access, me, error, refresh, act, admin, apply]);
  return <MemberContext.Provider value={value}>{children}</MemberContext.Provider>;
}

/** Can this person use the full academy? */
export const hasAcademyAccess = (a: Access) => a === 'member' || a === 'admin';

/** A fixed membership state, for server-rendered route tests. */
export function MemberStaticProvider({ access, me = null, children }: { access: Access; me?: Me | null; children: ReactNode }) {
  const noop = async () => { throw new Error('static'); };
  const value: MemberState = { access, me, error: null, refresh: async () => {}, act: noop, admin: noop as MemberState['admin'], apply: noop };
  return <MemberContext.Provider value={value}>{children}</MemberContext.Provider>;
}
