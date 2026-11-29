import { Link } from 'react-router-dom';
import type { Pace, Requirement, StageEval } from '@/lib/member';

/** Shared pieces for the member portal and the admin dashboard. */

export const fmtDate = (s: string | null | undefined, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  s ? new Date(s.length === 10 ? `${s}T12:00:00Z` : s).toLocaleDateString(undefined, opts) : '';

export function relDays(iso: string | null | undefined) {
  if (!iso) return 'never';
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return 'yesterday';
  if (d < 30) return `${d} days ago`;
  return fmtDate(iso);
}

/** Where a requirement's "do it" button goes. */
export function requirementLink(r: Requirement): { to: string; label: string } | null {
  switch (r.type) {
    case 'lesson': return { to: `/lesson/${r.id}`, label: 'Read' };
    case 'quiz': return { to: `/quiz/${r.id}`, label: 'Take quiz' };
    case 'boss': return { to: `/boss/${r.week}`, label: 'Start trial' };
    case 'lab': return { to: `/labs/${r.id}`, label: 'Open lab' };
    case 'cards': return { to: '/flashcards', label: 'Review cards' };
    case 'blueprints': return { to: '/ideas', label: 'Browse blueprints' };
    case 'module': return { to: `/manufacturing/learn/${r.id}`, label: 'Open lesson' };
    case 'production': return { to: '/manufacturing', label: 'Open the Forge' };
    default: return null;
  }
}

const PACE_TEXT: Record<Pace['status'], string> = {
  'not-started': 'Starts soon',
  ahead: 'Ahead of plan',
  'on-track': 'On track',
  behind: 'Behind plan',
  complete: 'Path complete',
};

export function PaceBadge({ pace, compact = false }: { pace: Pace | null | undefined; compact?: boolean }) {
  if (!pace) return <span className="m-badge">No plan yet</span>;
  const extra =
    pace.status === 'behind' ? ` · ${pace.stagesBehind} stage${pace.stagesBehind > 1 ? 's' : ''}`
    : pace.status === 'on-track' && pace.currentDue && !compact ? ` · stage due ${fmtDate(pace.currentDue)}`
    : '';
  return <span className={`m-badge m-pace-${pace.status}`}>{PACE_TEXT[pace.status]}{extra}</span>;
}

export function Ring({ value, size = 120, label }: { value: number; size?: number; label: string }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  return (
    <svg className="m-ring" width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={label}>
      <circle cx="50" cy="50" r={r} className="m-ring-track" />
      <circle cx="50" cy="50" r={r} className="m-ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))} />
      <text x="50" y="54" textAnchor="middle" className="m-ring-text">{Math.round(value * 100)}%</text>
    </svg>
  );
}

export function Bar({ value, label }: { value: number; label?: string }) {
  return (
    <span className="m-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={label}>
      <span style={{ width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` }} />
    </span>
  );
}

/** One requirement: tick, label, how close, and the button that does it. */
export function RequirementRow({ r, showAction = true }: { r: Requirement; showAction?: boolean }) {
  const link = showAction && !r.done ? requirementLink(r) : null;
  return (
    <li className={r.done ? 'm-req is-done' : 'm-req'}>
      <span className="m-req-tick" aria-hidden="true">{r.done ? '✓' : ''}</span>
      <span className="m-req-body">
        <span className="m-req-label">{r.label}</span>
        {!r.done && r.detail && <span className="m-req-detail">{r.detail}</span>}
        {!r.done && r.progress > 0 && r.progress < 1 && <Bar value={r.progress} label={`${r.label} progress`} />}
        {r.done && <span className="sr-only">Done</span>}
      </span>
      {link && <Link className="m-req-go" to={link.to}>{link.label}</Link>}
    </li>
  );
}

/** Every stage in order, with the current one highlighted. */
export function StageTimeline({ stages, currentIndex, dueFor }: { stages: StageEval[]; currentIndex: number; dueFor?: (i: number) => string | null }) {
  return (
    <ol className="m-timeline">
      {stages.map((s, i) => {
        const state = s.done ? 'done' : i === currentIndex ? 'now' : 'next';
        const due = dueFor?.(i);
        return (
          <li key={s.id} className={`m-tl m-tl-${state}`} aria-current={state === 'now' ? 'step' : undefined}>
            <span className="m-tl-dot" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
            <span className="m-tl-body">
              <span className="m-tl-title">{s.title}</span>
              <span className="m-tl-meta">
                {s.done ? 'Complete' : state === 'now' ? `In progress · ${Math.round(s.progress * 100)}%` : s.summary}
                {due && !s.done ? ` · target ${fmtDate(due)}` : ''}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
