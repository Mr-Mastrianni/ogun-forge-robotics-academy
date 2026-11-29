import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMember, type Pace, type PathEval, type Reminder, type Task } from '@/lib/member';
import { ApiError } from '@/lib/api';
import { setPageMeta } from '@/lib/pageMeta';
import { LAB_NAMES, LESSONS, PATHS, PATH_BY_ID } from '@shared/paths.js';
import { Bar, PaceBadge, RequirementRow, fmtDate, relDays } from '@/components/kamitron/PathParts';
import '@/styles/members.css';

/* ------------------------------- types ------------------------------- */

interface Application {
  id: string;
  userId: string;
  email: string;
  status: 'pending' | 'approved' | 'denied';
  answers: Record<string, any>;
  submittedAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
}
interface MemberRow {
  userId: string; email: string; name: string | null; status: string; pathId: string | null; pathName: string | null;
  weeklyHours: number | null; startDate: string | null; stageIndex: number | null; stageCount: number | null; stageTitle: string | null;
  percent: number; pace: Pace | null; lastActivityAt: string | null; inactiveDays: number | null; openTasks: number; overdueTasks: number;
  reviewRequests: number; flags: string[];
}
interface Overview {
  pendingApplications: number; members: number; active: number; completed: number; awaitingOnboarding: number; needsAttention: number; reviewRequests: number;
  byPath: { pathId: string; name: string; members: number; stages: Record<string, number> }[];
}
interface Detail {
  user: { id: string; email: string; name: string | null; joinedAt: string; lastSeenAt: string | null };
  membership: { status: string; pathId: string | null; goal: string | null; weeklyHours: number | null; experience: string | null; startDate: string | null; onboardedAt: string | null; emailReminders: boolean } | null;
  application: Application | null;
  progress: { evaluation: PathEval | null; pace: Pace | null; lastActivityAt: string | null; reviews: Record<string, { status: string; message?: string | null; note?: string | null; updatedAt?: string }> } | null;
  tasks: Task[];
  activity: { id: string; kind: string; detail: any; private: boolean; createdAt: string }[];
  reminders: Reminder[];
}

const FLAG_TEXT: Record<string, string> = { behind: 'Behind', stalled: 'Stalled', review: 'Review requested', overdue: 'Overdue task', 'not-onboarded': 'Not onboarded' };
const AGE = (a: string) => (a === '13-17' ? 'Teen (13–17)' : a);
const INTEREST = (id: string) => (PATH_BY_ID[id]?.name ?? (id === 'unsure' ? 'Not sure yet' : id));

function useAdminData<T>(query: Record<string, string> | null) {
  const { admin } = useMember();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const key = JSON.stringify(query);
  const load = useCallback(async () => {
    if (!query) return;
    try {
      setData(await admin<T>({ query }));
      setError('');
    } catch (e) {
      setError((e as ApiError).message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin, key]);
  useEffect(() => { void load(); }, [load]);
  return { data, setData, error, reload: load };
}

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="m-admin-section">
      <div className="m-admin-section-head"><h2>{title}</h2>{aside}</div>
      {children}
    </section>
  );
}

/* ---------------------------- applications ---------------------------- */

function ApplicationCard({ a, onDecided }: { a: Application; onDecided: () => void }) {
  const { admin } = useMember();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'' | 'approve' | 'deny'>('');
  const [error, setError] = useState('');
  const x = a.answers;
  async function decide(decision: 'approve' | 'deny') {
    setBusy(decision);
    setError('');
    try {
      await admin({ body: { action: 'decide', applicationId: a.id, decision, note } });
      onDecided();
    } catch (e) {
      setError((e as ApiError).message);
      setBusy('');
    }
  }
  return (
    <article className="m-app">
      <header className="m-app-head">
        <div>
          <h3>{x.fullName}</h3>
          <a href={`mailto:${a.email}`}>{a.email}</a>
        </div>
        <div className="m-app-meta">
          <span className={`m-badge m-status-${a.status}`}>{a.status}</span>
          <span>Applied {fmtDate(a.submittedAt, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
        </div>
      </header>
      <dl className="m-app-grid">
        <div><dt>Path interest</dt><dd>{INTEREST(x.pathInterest)}</dd></div>
        <div><dt>Experience</dt><dd>{x.experience}</dd></div>
        <div><dt>Hours a week</dt><dd>{x.weeklyHours}</dd></div>
        <div><dt>Age</dt><dd>{AGE(x.ageBand)}</dd></div>
        {x.location && <div><dt>Location</dt><dd>{x.location}</dd></div>}
        {x.howHeard && <div><dt>Heard about us</dt><dd>{x.howHeard}</dd></div>}
        {x.ageBand === '13-17' && <div className="m-app-wide"><dt>Guardian</dt><dd>{x.guardianName} · <a href={`mailto:${x.guardianEmail}`}>{x.guardianEmail}</a> · {x.guardianConsent ? 'agreed' : 'not confirmed'}</dd></div>}
      </dl>
      <blockquote className="m-app-why">{x.why}</blockquote>
      {x.portfolio && <p className="m-app-link">Work: <a href={x.portfolio} target="_blank" rel="noopener noreferrer">{x.portfolio}</a></p>}
      {a.status === 'pending' ? (
        <div className="m-app-decide">
          <label htmlFor={`note-${a.id}`}>Note to the applicant (optional, included in the email)</label>
          <textarea id={`note-${a.id}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          {error && <p className="m-err">{error}</p>}
          <div className="kp-actions">
            <button type="button" className="sg-cta" disabled={!!busy} onClick={() => void decide('approve')}>{busy === 'approve' ? 'Approving…' : 'Approve and email'}</button>
            <button type="button" className="sg-secondary" disabled={!!busy} onClick={() => void decide('deny')}>{busy === 'deny' ? 'Denying…' : 'Deny and email'}</button>
          </div>
        </div>
      ) : (
        <p className="kp-note">{a.status === 'approved' ? 'Approved' : 'Denied'} {fmtDate(a.decidedAt)} by {a.decidedBy}{a.decisionNote ? ` · “${a.decisionNote}”` : ''}</p>
      )}
    </article>
  );
}

function Applications({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('pending');
  const { data, error, reload } = useAdminData<Application[]>({ view: 'applications', status });
  return (
    <Section
      title="Applications"
      aside={
        <div className="m-seg" role="group" aria-label="Filter applications">
          {['pending', 'approved', 'denied', 'all'].map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)}>{s[0].toUpperCase() + s.slice(1)}</button>
          ))}
        </div>
      }
    >
      {error && <p className="m-err">{error}</p>}
      {!data && !error && <p className="kp-note" role="status">Loading…</p>}
      {data?.length === 0 && <p className="m-empty">{status === 'pending' ? 'No applications waiting. You are all caught up.' : 'Nothing here yet.'}</p>}
      <div className="m-apps">{data?.map((a) => <ApplicationCard key={a.id} a={a} onDecided={() => { void reload(); onChange(); }} />)}</div>
    </Section>
  );
}

/* ------------------------------- members ------------------------------- */

const FILTERS: [string, string, (m: MemberRow) => boolean][] = [
  ['all', 'All', () => true],
  ['attention', 'Needs attention', (m) => m.flags.length > 0],
  ['behind', 'Behind', (m) => m.flags.includes('behind')],
  ['stalled', 'Stalled', (m) => m.flags.includes('stalled')],
  ['review', 'Reviews', (m) => m.flags.includes('review')],
  ['not-onboarded', 'Not onboarded', (m) => m.status === 'approved'],
];

function Members({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error } = useAdminData<MemberRow[]>({ view: 'members' });
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const f = FILTERS.find((x) => x[0] === filter)![2];
    const needle = q.trim().toLowerCase();
    return (data ?? []).filter(f).filter((m) => !needle || `${m.name} ${m.email}`.toLowerCase().includes(needle));
  }, [data, filter, q]);
  return (
    <Section
      title="Members"
      aside={<input className="m-search" type="search" placeholder="Search name or email" aria-label="Search members" value={q} onChange={(e) => setQ(e.target.value)} />}
    >
      <div className="m-seg m-seg-wrap" role="group" aria-label="Filter members">
        {FILTERS.map(([id, label, f]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label} <span className="m-seg-n">{(data ?? []).filter(f).length}</span>
          </button>
        ))}
      </div>
      {error && <p className="m-err">{error}</p>}
      {!data && !error && <p className="kp-note" role="status">Loading…</p>}
      {data && rows.length === 0 && <p className="m-empty">{data.length ? 'No members match.' : 'No members yet. Approved applicants appear here.'}</p>}
      {rows.length > 0 && (
        <div className="m-table-wrap">
          <table className="m-table">
            <thead>
              <tr><th scope="col">Member</th><th scope="col">Path and stage</th><th scope="col">Progress</th><th scope="col">Pace</th><th scope="col">Last active</th><th scope="col">Needs</th></tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.userId}>
                  <td data-label="Member">
                    <button type="button" className="m-row-open" onClick={() => onOpen(m.userId)}>{m.name || m.email}</button>
                    <span className="m-sub">{m.email}</span>
                  </td>
                  <td data-label="Path and stage">
                    {m.status === 'approved' ? <span className="m-sub">Approved, not onboarded</span> : (
                      <>
                        <span>{m.pathName}</span>
                        <span className="m-sub">{m.stageIndex !== null && m.stageCount ? `${Math.min(m.stageIndex + 1, m.stageCount)}/${m.stageCount} · ${m.stageTitle}` : ''}</span>
                      </>
                    )}
                  </td>
                  <td data-label="Progress"><Bar value={m.percent / 100} label={`${m.percent}%`} /> <span className="m-sub">{m.percent}%</span></td>
                  <td data-label="Pace">{m.status === 'paused' ? <span className="m-badge">Paused</span> : <PaceBadge pace={m.pace} compact />}</td>
                  <td data-label="Last active">{relDays(m.lastActivityAt)}</td>
                  <td data-label="Needs"><span className="m-flags">{m.flags.map((f) => <span key={f} className={`m-flag m-flag-${f}`}>{FLAG_TEXT[f]}</span>)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ---------------------------- member detail ---------------------------- */

function activityText(a: Detail['activity'][number]) {
  const d = a.detail ?? {};
  switch (a.kind) {
    case 'application_submitted': return 'Submitted an application';
    case 'application_approved': return `Application approved by ${d.by}`;
    case 'application_denied': return `Application denied by ${d.by}`;
    case 'onboarded': return `Onboarded: ${PATH_BY_ID[d.pathId]?.name ?? d.pathId}, ${d.weeklyHours} h/week, starting ${fmtDate(d.startDate)}`;
    case 'progress': {
      const parts = [];
      const lesson = (id: string) => (LESSONS as Record<string, string>)[id] ?? id;
      if (d.lessons) parts.push(`read ${d.lessons.map(lesson).join(', ')}`);
      if (d.quizzes) parts.push(`quiz ${d.quizzes.map((q: string) => { const [id, score] = q.split(' '); return `${lesson(id)} ${score}`; }).join(', ')}`);
      if (d.bosses) parts.push(`boss ${d.bosses.join(', ')}`);
      if (d.labs) parts.push(`lab work in ${d.labs.map((l: string) => (LAB_NAMES as Record<string, string>)[l] ?? l).join(', ')}`);
      if (d.modules) parts.push(`manufacturing ${d.modules.join(', ')}`);
      if (d.cards) parts.push(`${d.cards} flashcards`);
      if (d.saved) parts.push(`saved ${d.saved.length} blueprint${d.saved.length > 1 ? 's' : ''}`);
      return `Studied: ${parts.join('; ')}`;
    }
    case 'stage_completed': return `Completed ${d.stage}`;
    case 'path_completed': return `Completed the ${d.path} path`;
    case 'review_requested': return `Asked for review: ${d.label}`;
    case 'review_approved': return `Checkpoint approved by ${d.by}`;
    case 'review_changes': return `Changes requested by ${d.by}${d.note ? `: ${d.note}` : ''}`;
    case 'task_done': return `Finished task: ${d.title}`;
    case 'admin_note': return `Note (${d.by}): ${d.note}`;
    case 'membership_updated': return `Membership updated by ${d.by}${d.status ? `: ${d.status}` : ''}${d.pathId ? `, path ${PATH_BY_ID[d.pathId]?.name}` : ''}`;
    default: return a.kind;
  }
}

function ActionForm({ label, button, onSubmit, rows = 2, children }: { label: string; button: string; rows?: number; onSubmit: (text: string) => Promise<void>; children?: ReactNode }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = label.replace(/\W+/g, '-').toLowerCase();
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(text);
      setText('');
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="m-action-form" onSubmit={submit}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={rows} value={text} onChange={(e) => setText(e.target.value)} maxLength={1500} />
      {children}
      {error && <p className="m-err">{error}</p>}
      <div><button type="submit" className="sg-secondary" disabled={busy || text.trim().length < 2}>{busy ? 'Saving…' : button}</button></div>
    </form>
  );
}

function MemberDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { admin } = useMember();
  const { data, setData, error } = useAdminData<Detail>({ view: 'member', id });
  const [due, setDue] = useState('');
  const [path, setPath] = useState('');
  const [reviewNote, setReviewNote] = useState<Record<string, string>>({});
  const post = async (body: Record<string, unknown>) => setData(await admin<Detail>({ body: { userId: id, ...body } }));

  if (error) return <div className="m-admin-detail"><button type="button" className="m-link-btn" onClick={onBack}>← All members</button><p className="m-err">{error}</p></div>;
  if (!data) return <p className="kp-note" role="status">Loading…</p>;
  const m = data.membership;
  const ev = data.progress?.evaluation;
  const reviews = ev ? ev.stages.flatMap((s) => s.requirements).filter((r) => r.type === 'review' && (r.review === 'requested' || r.review === 'changes' || r.review === 'approved')) : [];
  const x = data.application?.answers;

  return (
    <div className="m-admin-detail">
      <button type="button" className="m-link-btn" onClick={onBack}>← All members</button>
      <header className="m-detail-head">
        <div>
          <h2>{data.user.name || data.user.email}</h2>
          <p><a href={`mailto:${data.user.email}`}>{data.user.email}</a> · joined {fmtDate(data.user.joinedAt, { month: 'short', day: 'numeric', year: 'numeric' })} · last seen {relDays(data.user.lastSeenAt)}</p>
        </div>
        <div className="m-detail-badges">
          {m && <span className={`m-badge m-status-${m.status}`}>{m.status}</span>}
          {m?.status !== 'approved' && <PaceBadge pace={data.progress?.pace} />}
        </div>
      </header>

      <div className="m-detail-grid">
        <div className="space-y-6">
          {m && m.status !== 'approved' && ev && (
            <Section title={`${ev.pathName} · ${ev.complete ? 'complete' : `stage ${ev.currentIndex + 1} of ${ev.stages.length}`}`} aside={<span className="m-sub">{ev.percent}% done</span>}>
              {m.goal && <p className="m-goal">Goal: “{m.goal}”</p>}
              <ol className="m-stage-list">
                {ev.stages.map((s, i) => (
                  <li key={s.id} className={s.done ? 'is-done' : i === ev.currentIndex ? 'is-now' : ''}>
                    <details open={i === ev.currentIndex}>
                      <summary><span>{s.done ? '✓' : i + 1}</span> {s.title} <em>{Math.round(s.progress * 100)}%</em></summary>
                      <ul className="m-reqs">{s.requirements.map((r) => <RequirementRow key={r.label} r={r} showAction={false} />)}</ul>
                    </details>
                  </li>
                ))}
              </ol>
            </Section>
          )}
          {m?.status === 'approved' && <p className="m-empty">Approved {fmtDate(data.application?.decidedAt)}. Waiting for them to finish onboarding.</p>}

          {reviews.length > 0 && (
            <Section title="Checkpoint reviews">
              {reviews.map((r) => {
                const rv = data.progress?.reviews[r.id!];
                return (
                  <div key={r.id} className="m-review-card">
                    <p><strong>{r.label}</strong> · <span className={`m-badge m-review-${r.review}`}>{r.review === 'requested' ? 'waiting for you' : r.review === 'changes' ? 'changes requested' : 'approved'}</span></p>
                    {rv?.message && <blockquote className="m-app-why">{rv.message}</blockquote>}
                    {r.review !== 'approved' && (
                      <>
                        <label htmlFor={`rn-${r.id}`}>Feedback (shown to the member)</label>
                        <textarea id={`rn-${r.id}`} rows={2} value={reviewNote[r.id!] ?? ''} onChange={(e) => setReviewNote({ ...reviewNote, [r.id!]: e.target.value })} />
                        <div className="kp-actions">
                          <button type="button" className="sg-cta" onClick={() => void post({ action: 'review', reviewId: r.id, status: 'approved', note: reviewNote[r.id!] })}>Approve checkpoint</button>
                          <button type="button" className="sg-secondary" onClick={() => void post({ action: 'review', reviewId: r.id, status: 'changes', note: reviewNote[r.id!] })}>Ask for changes</button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </Section>
          )}

          <Section title="Activity">
            <ul className="m-activity">
              {data.activity.map((a) => (
                <li key={a.id} className={a.private ? 'is-private' : ''}>
                  <span>{activityText(a)}</span>
                  <time dateTime={a.createdAt}>{fmtDate(a.createdAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <div className="space-y-6">
          <Section title="Tasks">
            <ul className="m-admin-tasks">
              {data.tasks.map((t) => (
                <li key={t.id} className={t.status === 'done' ? 'is-done' : ''}>
                  <span>{t.status === 'done' ? '✓ ' : ''}{t.title}</span>
                  <span className="m-sub">{t.dueDate ? `due ${fmtDate(t.dueDate)}` : 'no due date'}{t.status === 'done' ? ` · done ${fmtDate(t.completedAt)}` : ''}</span>
                </li>
              ))}
              {!data.tasks.length && <li className="m-sub">No tasks yet.</li>}
            </ul>
            <ActionForm label="New task for this member" button="Add task" rows={2} onSubmit={async (title) => { await post({ action: 'task', title, dueDate: due }); setDue(''); }}>
              <label className="m-inline">Due date <input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
            </ActionForm>
          </Section>

          <Section title="Send a message">
            <ActionForm label="Message (appears in their portal and by email)" button="Send message" rows={3} onSubmit={(message) => post({ action: 'remind', message })} />
            <ul className="m-activity">
              {data.reminders.slice(0, 5).map((r) => (
                <li key={r.id}><span>{r.message}</span><time dateTime={r.createdAt}>{relDays(r.createdAt)}{r.emailed ? ' · emailed' : ''}</time></li>
              ))}
            </ul>
          </Section>

          <Section title="Private notes">
            <ActionForm label="Note only admins can see" button="Add note" onSubmit={(note) => post({ action: 'note', note })} />
          </Section>

          {m && (
            <Section title="Membership">
              <dl className="m-plan">
                <div><dt>Hours a week</dt><dd>{m.weeklyHours ?? '—'}</dd></div>
                <div><dt>Started</dt><dd>{fmtDate(m.startDate) || '—'}</dd></div>
                <div><dt>Experience</dt><dd>{m.experience ?? '—'}</dd></div>
                <div><dt>Email reminders</dt><dd>{m.emailReminders ? 'on' : 'off'}</dd></div>
              </dl>
              <div className="m-inline-row">
                <label className="m-inline">Path
                  <select value={path || m.pathId || ''} onChange={(e) => setPath(e.target.value)}>
                    {PATHS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <button type="button" className="sg-secondary" disabled={!path || path === m.pathId} onClick={() => void post({ action: 'membership', pathId: path })}>Change path</button>
              </div>
              {m.status === 'active' && <button type="button" className="sg-secondary" onClick={() => void post({ action: 'membership', status: 'paused' })}>Pause membership</button>}
              {m.status === 'paused' && <button type="button" className="sg-cta" onClick={() => void post({ action: 'membership', status: 'active' })}>Resume membership</button>}
            </Section>
          )}

          {x && (
            <Section title="Application">
              <dl className="m-plan">
                <div><dt>Interest</dt><dd>{INTEREST(x.pathInterest)}</dd></div>
                <div><dt>Age</dt><dd>{AGE(x.ageBand)}</dd></div>
                {x.location && <div><dt>Location</dt><dd>{x.location}</dd></div>}
                {x.ageBand === '13-17' && <div><dt>Guardian</dt><dd>{x.guardianName} · {x.guardianEmail}</dd></div>}
              </dl>
              <blockquote className="m-app-why">{x.why}</blockquote>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------- paths ------------------------------- */

function PathsView({ overview }: { overview: Overview | null }) {
  if (!overview) return null;
  return (
    <Section title="Members by path and stage">
      <div className="m-paths">
        {PATHS.map((p) => {
          const o = overview.byPath.find((b) => b.pathId === p.id);
          const max = Math.max(1, ...Object.values(o?.stages ?? {}));
          return (
            <article key={p.id} className="m-path-card">
              <h3>{p.name} <span className="m-sub">{o?.members ?? 0} member{o?.members === 1 ? '' : 's'}</span></h3>
              <ul>
                {[...p.stages.map((s) => s.title), 'Complete'].map((title) => {
                  const n = o?.stages[title] ?? 0;
                  return (
                    <li key={title}>
                      <span className="m-path-stage">{title}</span>
                      <span className="m-path-bar"><span style={{ width: `${(n / max) * 100}%` }} /></span>
                      <span className="m-path-n">{n}</span>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </div>
    </Section>
  );
}

/* -------------------------------- page -------------------------------- */

export default function Admin() {
  const { access } = useMember();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'applications';
  const memberId = params.get('member');
  const { data: overview, reload } = useAdminData<Overview>(access === 'admin' ? { view: 'overview' } : null);

  useEffect(() => {
    setPageMeta({ title: 'Admin · Kamitron', description: 'Kamitron academy admin.', path: '/admin', noindex: true });
  }, []);

  if (access === 'loading') return <div className="kp kp-sec"><p className="kp-note" role="status">Loading…</p></div>;
  if (access !== 'admin') {
    return (
      <div className="kp kp-sec m-admin-denied">
        <h1>Admins only</h1>
        <p>This dashboard is for Kamitron admins.{access === 'signed-out' ? ' Sign in with an admin account.' : ''}</p>
        <div className="kp-actions">{access === 'signed-out' ? <Link className="sg-cta" to="/sign-in">Sign in</Link> : <Link className="sg-secondary" to="/portal">Go to your portal</Link>}</div>
      </div>
    );
  }

  const setTab = (t: string) => setParams({ tab: t });
  const kpis: [string, number | undefined, string][] = [
    ['Applications waiting', overview?.pendingApplications, 'applications'],
    ['Need attention', overview?.needsAttention, 'members'],
    ['Reviews requested', overview?.reviewRequests, 'members'],
    ['Active members', overview?.active, 'members'],
    ['Awaiting onboarding', overview?.awaitingOnboarding, 'members'],
    ['Completed a path', overview?.completed, 'paths'],
  ];

  return (
    <div className="kp m-admin">
      <div className="m-admin-top">
        <div>
          <p className="sg-kicker"><span /> Kamitron admin</p>
          <h1>Academy dashboard</h1>
        </div>
      </div>
      <div className="m-kpis">
        {kpis.map(([label, n, t]) => (
          <button key={label} type="button" className="m-kpi" onClick={() => setTab(t)}>
            <span className="m-kpi-n">{n ?? '–'}</span>
            <span className="m-kpi-label">{label}</span>
          </button>
        ))}
      </div>
      <div className="m-tabs" role="tablist" aria-label="Admin sections">
        {[['applications', 'Applications'], ['members', 'Members'], ['paths', 'Paths']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id && !memberId} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <div className="m-admin-body">
        {memberId ? (
          <MemberDetail id={memberId} onBack={() => { setParams({ tab: 'members' }); void reload(); }} />
        ) : tab === 'members' ? (
          <Members onOpen={(id) => setParams({ tab: 'members', member: id })} />
        ) : tab === 'paths' ? (
          <PathsView overview={overview} />
        ) : (
          <Applications onChange={() => void reload()} />
        )}
      </div>
    </div>
  );
}
