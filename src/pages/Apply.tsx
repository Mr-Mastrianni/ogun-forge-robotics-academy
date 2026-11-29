import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { PageHero } from '@/components/kamitron/KamitronShell';
import { ClerkMount } from '@/components/kamitron/ClerkMount';
import { useMember } from '@/lib/member';
import { useAuth } from '@/lib/auth';
import { ApiError } from '@/lib/api';
import { setPageMeta } from '@/lib/pageMeta';
import { PATHS } from '@shared/paths.js';
import '@/styles/members.css';

const AGE_BANDS = [['13-17', '13–17'], ['18-24', '18–24'], ['25-34', '25–34'], ['35-54', '35–54'], ['55+', '55+']];
const INTERESTS = [...PATHS.map((p) => [p.id, p.name, p.tagline]), ['unsure', 'Not sure yet', 'We will help you choose during onboarding.']];
const EXPERIENCE = [['new', 'New to this', 'Curious and ready to start from zero.'], ['some', 'Some experience', 'You have built or coded a little.'], ['experienced', 'Experienced', 'You build things regularly.']];
const HOURS = [2, 4, 6, 10];

type Answers = {
  fullName: string; ageBand: string; guardianName: string; guardianEmail: string; guardianConsent: boolean; location: string;
  pathInterest: string; experience: string; why: string; weeklyHours: number | null; portfolio: string; howHeard: string; agree: boolean;
};

function Choices({ name, legend, options, value, onChange, error, wide }: {
  name: string; legend: string; options: (string[])[]; value: string; onChange: (v: string) => void; error?: string; wide?: boolean;
}) {
  return (
    <fieldset className="m-choices" aria-invalid={!!error} aria-describedby={error ? `${name}-err` : undefined}>
      <legend>{legend}</legend>
      <div className={wide ? 'm-choice-grid wide' : 'm-choice-grid'}>
        {options.map(([v, label, hint]) => (
          <label key={v} className={value === v ? 'm-choice is-on' : 'm-choice'}>
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
            <span className="m-choice-label">{label}</span>
            {hint && <span className="m-choice-hint">{hint}</span>}
          </label>
        ))}
      </div>
      {error && <p id={`${name}-err`} className="m-err">{error}</p>}
    </fieldset>
  );
}

function Field({ id, label, error, children, hint }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="kp-field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="kp-note" id={`${id}-hint`}>{hint}</p>}
      {children}
      {error && <p id={`${id}-err`} className="m-err">{error}</p>}
    </div>
  );
}

function check(a: Answers): Record<string, string> {
  const e: Record<string, string> = {};
  if (a.fullName.trim().length < 2) e.fullName = 'Please enter your name.';
  if (!a.ageBand) e.ageBand = 'Please choose your age range.';
  if (a.ageBand === '13-17') {
    if (a.guardianName.trim().length < 2) e.guardianName = 'Please enter a parent or guardian’s name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.guardianEmail.trim())) e.guardianEmail = 'Please enter a parent or guardian’s email.';
    if (!a.guardianConsent) e.guardianConsent = 'A parent or guardian needs to agree before you apply.';
  }
  if (!a.pathInterest) e.pathInterest = 'Please choose the path that interests you.';
  if (!a.experience) e.experience = 'Please choose your experience level.';
  if (a.why.trim().length < 20) e.why = 'Tell us a little more: at least a sentence or two.';
  if (!a.weeklyHours) e.weeklyHours = 'Please choose how many hours a week you can give.';
  if (a.portfolio && !/^https?:\/\/\S+$/i.test(a.portfolio.trim())) e.portfolio = 'Links need to start with http:// or https://';
  if (!a.agree) e.agree = 'Please agree to the community guidelines and privacy policy.';
  return e;
}

function ApplicationForm({ denied }: { denied?: string | null }) {
  const { apply, me } = useMember();
  const auth = useAuth();
  const [a, setA] = useState<Answers>({
    fullName: me?.user.name ?? auth.displayName ?? '', ageBand: '', guardianName: '', guardianEmail: '', guardianConsent: false, location: '',
    pathInterest: '', experience: '', why: '', weeklyHours: null, portfolio: '', howHeard: '', agree: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((x) => ({ ...x, [k]: v }));
  const minor = a.ageBand === '13-17';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = check(a);
    setErrors(found);
    if (Object.keys(found).length) {
      setMessage('Please fix the highlighted answers.');
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.scrollIntoView({ block: 'center' }));
      return;
    }
    setBusy(true);
    setMessage('Sending your application…');
    try {
      await apply({ ...a, weeklyHours: a.weeklyHours });
      window.scrollTo(0, 0);
    } catch (err) {
      const ex = err as ApiError;
      setErrors(ex.fields ?? {});
      setMessage(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="kp-form m-apply" onSubmit={submit} noValidate>
      {denied !== undefined && (
        <div className="kp-callout m-note-callout">
          <h2 className="kp-h">Applying again</h2>
          <p>{denied || 'Your last application was not accepted. You are welcome to apply again.'}</p>
        </div>
      )}
      <section>
        <h2 className="m-form-h">About you</h2>
        <div className="kp-row2">
          <Field id="fullName" label="Your name *" error={errors.fullName}>
            <input id="fullName" value={a.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="name" maxLength={100} aria-invalid={!!errors.fullName} />
          </Field>
          <Field id="location" label="Where you are based" hint="City and country is enough.">
            <input id="location" value={a.location} onChange={(e) => set('location', e.target.value)} autoComplete="address-level2" maxLength={100} />
          </Field>
        </div>
        <Choices name="ageBand" legend="Your age *" options={AGE_BANDS} value={a.ageBand} onChange={(v) => set('ageBand', v)} error={errors.ageBand} />
        <p className="kp-note">The academy is for ages 13 and up. Under 13? Ask a parent or guardian to email hello@kamitron.com.</p>
        {minor && (
          <div className="m-guardian">
            <h3 className="kp-h">Parent or guardian</h3>
            <p className="kp-note">Members under 18 need a parent or guardian’s agreement. We will email them when your application is decided.</p>
            <div className="kp-row2">
              <Field id="guardianName" label="Their name *" error={errors.guardianName}>
                <input id="guardianName" value={a.guardianName} onChange={(e) => set('guardianName', e.target.value)} maxLength={100} aria-invalid={!!errors.guardianName} />
              </Field>
              <Field id="guardianEmail" label="Their email *" error={errors.guardianEmail}>
                <input id="guardianEmail" type="email" value={a.guardianEmail} onChange={(e) => set('guardianEmail', e.target.value)} maxLength={200} aria-invalid={!!errors.guardianEmail} />
              </Field>
            </div>
            <label className="m-check" aria-invalid={!!errors.guardianConsent}>
              <input type="checkbox" checked={a.guardianConsent} onChange={(e) => set('guardianConsent', e.target.checked)} />
              <span>My parent or guardian has read about the academy and agrees to me applying.</span>
            </label>
            {errors.guardianConsent && <p className="m-err">{errors.guardianConsent}</p>}
          </div>
        )}
      </section>

      <section>
        <h2 className="m-form-h">Your path</h2>
        <Choices name="pathInterest" legend="Which path interests you most? *" options={INTERESTS} value={a.pathInterest} onChange={(v) => set('pathInterest', v)} error={errors.pathInterest} wide />
        <Choices name="experience" legend="Your experience *" options={EXPERIENCE} value={a.experience} onChange={(v) => set('experience', v)} error={errors.experience} wide />
        <Choices
          name="weeklyHours"
          legend="Hours a week you can give *"
          options={HOURS.map((h) => [String(h), `${h} hours`])}
          value={a.weeklyHours ? String(a.weeklyHours) : ''}
          onChange={(v) => set('weeklyHours', Number(v))}
          error={errors.weeklyHours}
        />
        <Field id="why" label="Why do you want to join, and what do you want to build? *" error={errors.why} hint="A few honest sentences are perfect.">
          <textarea id="why" rows={6} value={a.why} onChange={(e) => set('why', e.target.value)} maxLength={1500} aria-invalid={!!errors.why} />
        </Field>
        <div className="kp-row2">
          <Field id="portfolio" label="A link to something you made" hint="Optional: a portfolio, GitHub, video or photo." error={errors.portfolio}>
            <input id="portfolio" type="url" value={a.portfolio} onChange={(e) => set('portfolio', e.target.value)} placeholder="https://" maxLength={300} aria-invalid={!!errors.portfolio} />
          </Field>
          <Field id="howHeard" label="How did you hear about Kamitron?">
            <input id="howHeard" value={a.howHeard} onChange={(e) => set('howHeard', e.target.value)} maxLength={200} />
          </Field>
        </div>
      </section>

      <label className="m-check" aria-invalid={!!errors.agree}>
        <input type="checkbox" checked={a.agree} onChange={(e) => set('agree', e.target.checked)} />
        <span>I will treat other members with respect, and I have read the <Link to="/privacy">privacy policy</Link>.</span>
      </label>
      {errors.agree && <p className="m-err">{errors.agree}</p>}
      <div className="kp-actions">
        <button type="submit" className="sg-cta" disabled={busy}>{busy ? 'Sending…' : 'Submit application'}</button>
      </div>
      <p className="status" role="status" aria-live="polite">{message}</p>
    </form>
  );
}

function Pending() {
  const { me } = useMember();
  const when = me?.application?.submittedAt ? new Date(me.application.submittedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' }) : null;
  return (
    <div className="kp-callout m-pending">
      <h2>Your application is in.</h2>
      <p>{when ? `We received it on ${when}. ` : ''}Kamitron reads every application personally and usually replies within a few days. You will get an email at {me?.user.email} as soon as there is a decision.</p>
      <ol className="m-timeline-mini">
        <li className="is-done">Account created</li>
        <li className="is-done">Application submitted</li>
        <li className="is-now">Review by Kamitron</li>
        <li>Onboarding</li>
      </ol>
      <div className="kp-actions">
        <Link className="sg-cta" to="/lesson/w1l1">Read Lesson 1 while you wait</Link>
        <Link className="sg-secondary" to="/labs/robot-arm">Try the Kinematics Bench</Link>
      </div>
    </div>
  );
}

export default function Apply() {
  const { access, me } = useMember();
  useEffect(() => {
    setPageMeta({ title: 'Apply for membership · Kamitron', description: 'Apply to the Ogun Forge Academy by Kamitron: three guided paths, 3D labs and a personal portal.', path: '/apply' });
  }, []);
  const hero = useMemo(() => {
    if (access === 'pending') return { title: 'Thank you for applying.', lead: 'Here is where your application stands.' };
    if (access === 'visitor' || access === 'denied') return { title: 'Tell us about yourself.', lead: 'Five minutes, a few honest answers. We read every application personally.' };
    return { title: 'Apply to the Ogun Forge Academy.', lead: 'Members get every lesson, lab, quiz and flashcard, a guided path with clear stages, and a portal that keeps you on track.' };
  }, [access]);

  if (access === 'member' || access === 'admin' || access === 'paused') return <Navigate to="/portal" replace />;
  if (access === 'onboarding') return <Navigate to="/onboarding" replace />;

  return (
    <div className="m-auth">
      <PageHero glyph="pillar" kicker="Membership" title={hero.title} lead={hero.lead} />
      <div className="kp m-auth-form">
        {access === 'loading' && <p className="kp-sec kp-note" role="status">Loading…</p>}
        {access === 'pending' && <section className="kp-sec"><Pending /></section>}
        {(access === 'visitor' || access === 'denied') && (
          <section className="kp-sec"><ApplicationForm denied={access === 'denied' ? me?.application?.decisionNote ?? null : undefined} /></section>
        )}
        {(access === 'signed-out' || access === 'unavailable') && (
          <section className="kp-sec m-apply-start">
            <ol className="m-steps">
              {[
                ['Create your account', 'Use your email or Google. It only takes a moment.'],
                ['Apply', 'Tell us about yourself and the path you want.'],
                ['We review', 'Kamitron replies by email, usually within a few days.'],
                ['Onboard', 'Choose your path and pace, then start learning.'],
              ].map(([t, d], i) => (
                <li key={t}><span className="m-step-n">{i + 1}</span><div><h3 className="kp-h">{t}</h3><p>{d}</p></div></li>
              ))}
            </ol>
            <div>
              <ClerkMount kind="signUp" redirectTo="/apply" />
              {access === 'signed-out' && <p className="kp-note m-have-account">Already have an account? <Link to="/sign-in">Sign in</Link></p>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
