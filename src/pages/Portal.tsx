import { useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMember, type Requirement } from '@/lib/member';
import { useProgress } from '@/lib/store';
import { ApiError } from '@/lib/api';
import { PATH_BY_ID } from '@shared/paths.js';
import { Glyph, type GlyphKind } from '@/components/kamitron/Glyphs';
import { PaceBadge, RequirementRow, Ring, StageTimeline, fmtDate, relDays } from '@/components/kamitron/PathParts';

function ReviewRequest({ r }: { r: Requirement }) {
  const { act } = useMember();
  const [msg, setMsg] = useState('');
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: '' });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setState({ busy: true, error: '' });
    try {
      await act('review', { reviewId: r.id, message: msg });
      setMsg('');
      setState({ busy: false, error: '' });
    } catch (err) {
      setState({ busy: false, error: (err as ApiError).message });
    }
  }
  if (r.review === 'requested') {
    return (
      <li className="m-req m-review is-waiting">
        <span className="m-req-tick" aria-hidden="true">…</span>
        <span className="m-req-body">
          <span className="m-req-label">{r.label}</span>
          <span className="m-req-detail">Sent to Kamitron. You will hear back here and by email.</span>
        </span>
      </li>
    );
  }
  return (
    <li className="m-req m-review">
      <span className="m-req-tick" aria-hidden="true" />
      <form className="m-req-body" onSubmit={submit}>
        <span className="m-req-label">{r.label}</span>
        {r.review === 'changes' && <span className="m-review-note">Kamitron asked for changes{r.note ? `: ${r.note}` : '.'}</span>}
        <label className="sr-only" htmlFor={`review-${r.id}`}>What did you build?</label>
        <textarea id={`review-${r.id}`} rows={3} value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={1500} placeholder="Describe what you built and paste a link to photos, video or files." />
        {state.error && <span className="m-err">{state.error}</span>}
        <span><button type="submit" className="btn btn-primary !py-2 text-[13px]" disabled={state.busy || msg.trim().length < 10}>{state.busy ? 'Sending…' : 'Ask for review'}</button></span>
      </form>
    </li>
  );
}

export default function Portal() {
  const { me, act } = useMember();
  const location = useLocation();
  const cards = useProgress((s) => s.cards);
  const streak = useProgress((s) => s.streakCount);
  const xp = useProgress((s) => s.xp);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const dueCards = useMemo(() => Object.values(cards).filter((c) => c.due <= Date.now()).length, [cards]);

  const m = me?.membership;
  const p = me?.progress;
  const ev = p?.evaluation;

  if (!me || !m || !m.pathId || !ev) {
    return (
      <section className="mx-auto max-w-2xl py-10">
        <h1 className="font-heading text-3xl font-semibold text-k-paper">Your portal</h1>
        <p className="mt-3 text-k-text">{me?.user.isAdmin ? 'You are signed in as an admin without a path of your own.' : 'Your portal appears once you finish onboarding.'}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          {me?.user.isAdmin && <Link className="btn btn-primary" to="/admin">Open the admin dashboard</Link>}
          <Link className="btn btn-ghost" to="/onboarding">{me?.user.isAdmin ? 'Try onboarding yourself' : 'Start onboarding'}</Link>
        </div>
      </section>
    );
  }

  const path = PATH_BY_ID[m.pathId];
  const first = (me.user.name || '').split(' ')[0] || 'there';
  const welcome = (location.state as { welcome?: boolean } | null)?.welcome;
  const openTasks = (me.tasks ?? []).filter((t) => t.status === 'open');
  const doneTasks = (me.tasks ?? []).filter((t) => t.status === 'done');
  const todo = ev.current?.requirements.filter((r) => !r.done) ?? [];
  const unread = (me.reminders ?? []).filter((r) => !r.read).length;
  const per = p?.pace?.daysPerStage ?? 7;
  const dueFor = (i: number) => (m.startDate ? new Date(Date.parse(`${m.startDate}T12:00:00Z`) + (i + 1) * per * 86400000).toISOString().slice(0, 10) : null);
  const today = new Date().toISOString().slice(0, 10);

  async function toggleTask(id: string, done: boolean) {
    setBusyTask(id);
    try {
      await act('task', { taskId: id, done });
    } finally {
      setBusyTask(null);
    }
  }

  return (
    <div className="m-portal space-y-8">
      <section className="m-portal-hero">
        <div className="m-portal-hero-copy">
          <p className="holo-kicker">{path.name} · your portal</p>
          <h1 className="mt-2 font-heading text-3xl font-semibold leading-tight tracking-tight text-k-paper md:text-[2.6rem]">
            {welcome ? `Your path is set, ${first}.` : ev.complete ? `You finished the path, ${first}.` : `Welcome back, ${first}.`}
          </h1>
          {m.goal && <p className="mt-2 text-[15px] text-k-text">Your goal: “{m.goal}”</p>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <PaceBadge pace={p?.pace} />
            <span className="m-badge">{m.weeklyHours} hours a week</span>
            {p?.pace?.finishBy && !ev.complete && <span className="m-badge">Finish by {fmtDate(p.pace.finishBy, { month: 'long', day: 'numeric' })}</span>}
          </div>
        </div>
        <div className="m-portal-hero-stats">
          <Ring value={ev.percent / 100} label={`${ev.percent}% of your path complete`} />
          <div>
            <div className="text-[13px] text-k-muted">{ev.complete ? 'All stages complete' : `Stage ${ev.currentIndex + 1} of ${ev.stages.length}`}</div>
            <div className="font-heading text-lg font-semibold text-k-paper">{ev.current?.title ?? path.name}</div>
            <div className="mt-1 text-[13px] text-k-dim">Streak {streak} · {xp} XP · last session {relDays(p?.lastActivityAt)}</div>
          </div>
        </div>
      </section>

      {p?.pace?.status === 'behind' && (
        <div className="m-alert" role="note">
          <Glyph kind="signal" lit className="h-8 w-8 flex-none text-k-ember" />
          <p>You are {p.pace.stagesBehind} stage{p.pace.stagesBehind > 1 ? 's' : ''} behind the plan you set. One focused session on the steps below gets you moving, or <Link to="/onboarding">adjust your weekly hours</Link>.</p>
        </div>
      )}

      <div className="m-portal-grid">
        <div className="space-y-8">
          <section aria-labelledby="needed">
            <h2 id="needed" className="m-h2">What is needed from you</h2>
            {ev.complete && openTasks.length === 0 ? (
              <div className="m-done-card">
                <Glyph kind={path.glyph as GlyphKind} lit className="h-14 w-14 text-k-gold" />
                <p>Every stage is complete. Kamitron will be in touch about what comes next.</p>
              </div>
            ) : (
              <ul className="m-reqs">
                {openTasks.map((t) => {
                  const overdue = t.dueDate && t.dueDate < today;
                  return (
                    <li key={t.id} className="m-req m-task">
                      <label className="m-task-check">
                        <input type="checkbox" checked={false} disabled={busyTask === t.id} onChange={() => void toggleTask(t.id, true)} />
                        <span className="sr-only">Mark “{t.title}” done</span>
                      </label>
                      <span className="m-req-body">
                        <span className="m-req-label">{t.title}</span>
                        {t.details && <span className="m-req-detail">{t.details}</span>}
                        <span className="m-req-detail">From Kamitron{t.dueDate ? ` · due ${fmtDate(t.dueDate)}` : ''}{overdue ? ' · overdue' : ''}</span>
                      </span>
                      {overdue && <span className="m-badge m-pace-behind">Overdue</span>}
                    </li>
                  );
                })}
                {todo.map((r) => (r.type === 'review' ? <ReviewRequest key={r.label} r={r} /> : <RequirementRow key={r.label} r={r} />))}
              </ul>
            )}
            {doneTasks.length > 0 && (
              <details className="m-details">
                <summary>Recently completed tasks ({doneTasks.length})</summary>
                <ul className="m-reqs">
                  {doneTasks.map((t) => (
                    <li key={t.id} className="m-req is-done">
                      <span className="m-req-tick" aria-hidden="true">✓</span>
                      <span className="m-req-body"><span className="m-req-label">{t.title}</span></span>
                      <button type="button" className="m-link-btn" onClick={() => void toggleTask(t.id, false)} disabled={busyTask === t.id}>Undo</button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <section aria-labelledby="path">
            <h2 id="path" className="m-h2">Your path</h2>
            <StageTimeline stages={ev.stages} currentIndex={ev.currentIndex} dueFor={dueFor} />
          </section>
        </div>

        <aside className="space-y-8">
          <section aria-labelledby="messages">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="messages" className="m-h2">Messages {unread > 0 && <span className="m-count">{unread}</span>}</h2>
              {unread > 0 && <button type="button" className="m-link-btn" onClick={() => void act('reminders-read')}>Mark all read</button>}
            </div>
            <ul className="m-messages">
              {(me.reminders ?? []).slice(0, 8).map((r) => (
                <li key={r.id} className={r.read ? '' : 'is-unread'}>
                  <p>{r.message}</p>
                  <span>{relDays(r.createdAt)}</span>
                </li>
              ))}
              {!me.reminders?.length && <li><p>Messages from Kamitron and reminders about your path appear here.</p></li>}
            </ul>
          </section>

          <section aria-labelledby="study">
            <h2 id="study" className="m-h2">Study</h2>
            <div className="m-study">
              <Link to="/flashcards"><strong>Flashcards</strong><span>{dueCards ? `${dueCards} due now` : 'Spaced repetition'}</span></Link>
              <Link to="/quiz"><strong>Quiz Arena</strong><span>Quizzes and boss trials</span></Link>
              <Link to="/labs"><strong>3D Labs</strong><span>Ten simulators</span></Link>
              <Link to="/course"><strong>Course</strong><span>Every lesson</span></Link>
            </div>
          </section>

          <section aria-labelledby="settings">
            <h2 id="settings" className="m-h2">Your plan</h2>
            <dl className="m-plan">
              <div><dt>Path</dt><dd>{path.name}</dd></div>
              <div><dt>Started</dt><dd>{fmtDate(m.startDate, { month: 'long', day: 'numeric', year: 'numeric' })}</dd></div>
              <div><dt>Pace</dt><dd>{m.weeklyHours} hours a week · about {per} days a stage</dd></div>
            </dl>
            <label className="m-toggle">
              <input type="checkbox" checked={m.emailReminders} onChange={(e) => void act('settings', { emailReminders: e.target.checked })} />
              <span>Email me reminders and messages</span>
            </label>
            <Link className="btn btn-ghost mt-4 w-full" to="/onboarding">Adjust your plan</Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
