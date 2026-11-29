import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { NebulaField } from '@/components/onboarding/NebulaField';
import { GalaxyText } from '@/components/onboarding/GalaxyText';
import { Glyph, type GlyphKind } from '@/components/kamitron/Glyphs';
import { useMember } from '@/lib/member';
import { useUi } from '@/lib/uiStore';
import { setPageMeta } from '@/lib/pageMeta';
import { ApiError } from '@/lib/api';
import { PATHS, PATH_BY_ID, WEEKLY_HOURS } from '@shared/paths.js';
import { daysPerStage } from '@shared/progress.js';
import '@/styles/onboarding.css';

const STEPS = ['welcome', 'path', 'goal', 'experience', 'time', 'start', 'plan'] as const;
type Step = (typeof STEPS)[number];

const GOALS: Record<string, string[]> = {
  robotics: ['Build a robot arm that can pick things up', 'Understand how robots really work', 'Build a drone that holds its position', 'Start a career in robotics'],
  mycelium: ['Grow my first mycelium material', 'Build a sensor that listens to fungi', 'Make a living-material product', 'Set up a safe home grow lab'],
  manufacturing: ['Take my product to a first production run', 'Find a manufacturer I can trust', 'Know my real cost per unit', 'Plan a first batch of 100 units'],
};

const EXPERIENCE = [
  { id: 'new', title: 'Brand new', sub: 'Curious, and starting from zero.', glyph: 'seed' },
  { id: 'some', title: 'I have tinkered', sub: 'A few builds or a little code.', glyph: 'life' },
  { id: 'experienced', title: 'I build things', sub: 'Regular projects, ready to go deeper.', glyph: 'forge' },
] as const;

const iso = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
const addDays = (s: string, n: number) => iso(new Date(Date.parse(`${s}T12:00:00Z`) + n * 86400000));
const pretty = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
function nextMonday() {
  const d = new Date();
  const add = ((8 - d.getDay()) % 7) || 7;
  d.setDate(d.getDate() + add);
  return iso(d);
}

/** A huge, liquid button. */
function Orb({ on, onClick, children, className = '', style, label }: { on?: boolean; onClick: () => void; children: ReactNode; className?: string; style?: CSSProperties; label?: string }) {
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  return (
    <button
      type="button"
      className={`ob-orb ${on ? 'is-on' : ''} ${className}`}
      aria-pressed={on === undefined ? undefined : on}
      aria-label={label}
      style={style}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const id = Date.now();
        setRipples((x) => [...x, { id, x: e.clientX - r.left, y: e.clientY - r.top }]);
        setTimeout(() => setRipples((x) => x.filter((p) => p.id !== id)), 900);
        onClick();
      }}
    >
      <span className="ob-orb-liquid" aria-hidden="true" />
      {ripples.map((p) => <span key={p.id} className="ob-ripple" style={{ left: p.x, top: p.y }} aria-hidden="true" />)}
      <span className="ob-orb-body">{children}</span>
    </button>
  );
}

export default function Onboarding() {
  const { access, me, act } = useMember();
  const motion = useUi((s) => s.motion);
  const navigate = useNavigate();
  const returning = !!me?.membership?.onboardedAt;
  const first = (me?.user.name || '').split(' ')[0] || 'friend';

  const [step, setStep] = useState(0);
  const [pathId, setPathId] = useState<string>('');
  const [goal, setGoal] = useState('');
  const [experience, setExperience] = useState<string>('');
  const [hours, setHours] = useState<number>(0);
  const [startDate, setStartDate] = useState(iso(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seeded = useRef(false);
  const goalRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPageMeta({ title: 'Onboarding · Ogun Forge Academy', description: 'Choose your path and set your pace.', path: '/onboarding', noindex: true });
  }, []);

  useEffect(() => {
    if (seeded.current || !me) return;
    seeded.current = true;
    const m = me.membership;
    const interest = me.application?.pathInterest;
    setPathId(m?.pathId ?? (interest && PATH_BY_ID[interest] ? interest : ''));
    setGoal(m?.goal ?? '');
    setExperience(m?.experience ?? '');
    setHours(m?.weeklyHours ?? 0);
    if (m?.startDate && m.startDate >= iso(new Date())) setStartDate(m.startDate);
  }, [me]);

  const name: Step = STEPS[step];
  const valid = useMemo(() => {
    switch (name) {
      case 'path': return !!PATH_BY_ID[pathId];
      case 'goal': return goal.trim().length >= 3;
      case 'experience': return !!experience;
      case 'time': return WEEKLY_HOURS.includes(hours);
      default: return true;
    }
  }, [name, pathId, goal, experience, hours]);

  const go = useCallback((n: number) => {
    setError('');
    setStep((s) => Math.max(0, Math.min(STEPS.length - 1, s + n)));
  }, []);

  useEffect(() => {
    if (name === 'goal') setTimeout(() => goalRef.current?.focus(), 450);
    window.scrollTo(0, 0);
  }, [name]);

  const finish = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      await act('onboarding', { pathId, goal: goal.trim(), weeklyHours: hours, experience, startDate });
      navigate('/portal', { state: { welcome: true } });
    } catch (e) {
      setError((e as ApiError).message);
      setBusy(false);
    }
  }, [act, pathId, goal, hours, experience, startDate, navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || (e.target as HTMLElement)?.tagName === 'BUTTON') return;
      if (name === 'plan') void finish();
      else if (valid) go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [name, valid, go, finish]);

  if (access === 'loading') return <div className="ob ob-loading" role="status"><NebulaField step={0} animate={motion} /><p>Opening the Forge…</p></div>;
  if (access === 'signed-out' || access === 'unavailable') return <Navigate to="/sign-in" replace />;
  if (access === 'visitor' || access === 'pending' || access === 'denied') return <Navigate to="/apply" replace />;
  if (access === 'paused') return <Navigate to="/portal" replace />;

  const path = PATH_BY_ID[pathId];
  const per = path ? daysPerStage(pathId, hours || 6) : 7;
  const totalWeeks = path ? Math.ceil((path.stages.length * per) / 7) : 0;

  return (
    <div className="ob" data-motion={motion ? 'on' : 'off'}>
      <NebulaField step={step} animate={motion} />
      <header className="ob-top">
        <Link to="/" className="ob-brand" aria-label="Kamitron home"><Glyph kind="sun" lit className="ob-brand-mark" /> <span className="ob-brand-word">KAMITRON</span></Link>
        <ol className="ob-dots" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((s, i) => <li key={s} className={i < step ? 'is-done' : i === step ? 'is-now' : ''} aria-current={i === step ? 'step' : undefined} />)}
        </ol>
        <Link to={returning ? '/portal' : '/'} className="ob-exit">{returning ? 'Back to portal' : 'Finish later'}</Link>
      </header>

      <main className="ob-stage" key={name}>
        {name === 'welcome' && (
          <section className="ob-step ob-welcome">
            <p className="ob-kicker">{returning ? 'Adjust your plan' : 'Application approved'}</p>
            <GalaxyText text={returning ? `Let's tune your path, ${first}.` : `Welcome to the Forge, ${first}.`} className="ob-title ob-title-xl" />
            <p className="ob-lead">{returning ? 'Change your path, your goal or your pace. Your progress stays exactly where it is.' : 'You are in. In the next three minutes you will choose your path, set your pace and see your plan, stage by stage.'}</p>
            <Orb onClick={() => go(1)} className="ob-orb-cta"><span className="ob-orb-title">{returning ? 'Adjust my plan' : 'Begin'}</span></Orb>
          </section>
        )}

        {name === 'path' && (
          <section className="ob-step">
            <p className="ob-kicker">Step 1 · Your path</p>
            <GalaxyText text="Which path calls you?" className="ob-title" />
            <div className="ob-grid ob-grid-3">
              {PATHS.map((p, i) => (
                <Orb key={p.id} on={pathId === p.id} onClick={() => setPathId(p.id)} className="ob-orb-card" style={{ ['--k' as string]: i }}>
                  <Glyph kind={p.glyph as GlyphKind} lit className="ob-orb-glyph" />
                  <span className="ob-orb-title">{p.name}</span>
                  <span className="ob-orb-sub">{p.tagline}</span>
                  <span className="ob-orb-meta">{p.stages.length} stages</span>
                </Orb>
              ))}
            </div>
          </section>
        )}

        {name === 'goal' && path && (
          <section className="ob-step">
            <p className="ob-kicker">Step 2 · Your why</p>
            <GalaxyText text="What will you build?" className="ob-title" />
            <label className="ob-input-wrap">
              <span className="sr-only">Your goal</span>
              <input ref={goalRef} className="ob-input" value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={300} placeholder="Say it in your own words" />
            </label>
            <div className="ob-chips" role="group" aria-label="Ideas">
              {(GOALS[pathId] ?? []).map((g) => (
                <button key={g} type="button" className={goal === g ? 'ob-chip is-on' : 'ob-chip'} aria-pressed={goal === g} onClick={() => setGoal(g)}>{g}</button>
              ))}
            </div>
          </section>
        )}

        {name === 'experience' && (
          <section className="ob-step">
            <p className="ob-kicker">Step 3 · Where you start</p>
            <GalaxyText text="Where are you starting from?" className="ob-title" />
            <div className="ob-grid ob-grid-3">
              {EXPERIENCE.map((x, i) => (
                <Orb key={x.id} on={experience === x.id} onClick={() => setExperience(x.id)} className="ob-orb-card" style={{ ['--k' as string]: i }}>
                  <Glyph kind={x.glyph} lit className="ob-orb-glyph" />
                  <span className="ob-orb-title">{x.title}</span>
                  <span className="ob-orb-sub">{x.sub}</span>
                </Orb>
              ))}
            </div>
          </section>
        )}

        {name === 'time' && path && (
          <section className="ob-step">
            <p className="ob-kicker">Step 4 · Your pace</p>
            <GalaxyText text="How many hours a week?" className="ob-title" />
            <div className="ob-grid ob-grid-4">
              {WEEKLY_HOURS.map((h, i) => (
                <Orb key={h} on={hours === h} onClick={() => setHours(h)} className="ob-orb-round" style={{ ['--k' as string]: i }} label={`${h} hours a week`}>
                  <span className="ob-orb-num">{h}</span>
                  <span className="ob-orb-sub">hours</span>
                </Orb>
              ))}
            </div>
            <p className="ob-lead ob-estimate" aria-live="polite">
              {hours ? `At ${hours} hours a week, each stage takes about ${per} days. You would finish ${path.name} in roughly ${totalWeeks} weeks.` : 'Pick what you can really keep up. You can change it any time.'}
            </p>
          </section>
        )}

        {name === 'start' && (
          <section className="ob-step">
            <p className="ob-kicker">Step 5 · Your start</p>
            <GalaxyText text="When do you begin?" className="ob-title" />
            <div className="ob-grid ob-grid-3">
              {[
                ['Today', iso(new Date())],
                ['Tomorrow', addDays(iso(new Date()), 1)],
                ['Next Monday', nextMonday()],
              ].map(([label, d], i) => (
                <Orb key={label} on={startDate === d} onClick={() => setStartDate(d)} className="ob-orb-card ob-orb-short" style={{ ['--k' as string]: i }}>
                  <span className="ob-orb-title">{label}</span>
                  <span className="ob-orb-sub">{pretty(d)}</span>
                </Orb>
              ))}
            </div>
            <label className="ob-date">
              <span>Or pick a date</span>
              <input type="date" value={startDate} min={iso(new Date())} max={addDays(iso(new Date()), 60)} onChange={(e) => e.target.value && setStartDate(e.target.value)} />
            </label>
          </section>
        )}

        {name === 'plan' && path && (
          <section className="ob-step ob-plan">
            <p className="ob-kicker">Your plan</p>
            <GalaxyText text={`${path.name}, starting ${pretty(startDate)}.`} className="ob-title" />
            <p className="ob-lead">“{goal.trim()}” · {hours} hours a week · finish by about {pretty(addDays(startDate, path.stages.length * per))}</p>
            <ol className="ob-timeline">
              {path.stages.map((s, i) => (
                <li key={s.id} style={{ ['--k' as string]: i }}>
                  <span className="ob-tl-dot" aria-hidden="true" />
                  <span className="ob-tl-title">{s.title}</span>
                  <span className="ob-tl-date">by {pretty(addDays(startDate, (i + 1) * per))}</span>
                </li>
              ))}
            </ol>
            <div className="ob-first">
              <h2>Your first steps</h2>
              <ul>{path.stages[0].requirements.slice(0, 4).map((r) => <li key={r.label}>{r.label}</li>)}</ul>
              <p>Your portal tracks every step. If you stall or fall behind, Kamitron checks in.</p>
            </div>
            {error && <p className="ob-error" role="alert">{error}</p>}
            <Orb onClick={() => void finish()} className="ob-orb-cta"><span className="ob-orb-title">{busy ? 'Opening your portal…' : returning ? 'Save my plan' : 'Enter my portal'}</span></Orb>
          </section>
        )}
      </main>

      {name !== 'welcome' && name !== 'plan' && (
        <footer className="ob-nav">
          <button type="button" className="ob-back" onClick={() => go(-1)}>Back</button>
          <button type="button" className="ob-next" onClick={() => go(1)} disabled={!valid}>Continue</button>
        </footer>
      )}
      {name === 'plan' && (
        <footer className="ob-nav">
          <button type="button" className="ob-back" onClick={() => go(-1)}>Back</button>
        </footer>
      )}
    </div>
  );
}
