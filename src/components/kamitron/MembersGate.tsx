import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { hasAcademyAccess, useMember, type Access } from '@/lib/member';
import { PATHS } from '@shared/paths.js';
import { Glyph, type GlyphKind } from './Glyphs';

/** Pages anyone can use, so visitors can try the academy before applying. */
export const FREE_PATHS = new Set(['/course', '/lesson/w1l1', '/quiz/w1l1', '/labs/robot-arm']);

const FREE_LINKS = [
  { to: '/lesson/w1l1', label: 'Read Lesson 1', hint: 'What a robot actually is' },
  { to: '/labs/robot-arm', label: 'Try the Kinematics Bench', hint: 'A 3D robot arm you can drive' },
  { to: '/course', label: 'See the course outline', hint: '16 lessons across eight weeks' },
  { to: '/vault', label: 'Explore the Specimen Vault', hint: '35 builds in 3D' },
];

function Loading() {
  return (
    <div className="grid min-h-[50vh] place-items-center" role="status">
      <div className="text-center text-sm text-k-muted">
        <Glyph kind="sun" lit className="mx-auto mb-3 h-12 w-12 text-k-gold" />
        Checking your membership…
      </div>
    </div>
  );
}

function FreeTaste() {
  return (
    <div className="mt-8">
      <h2 className="font-heading text-lg font-semibold text-k-paper">Free to try right now</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {FREE_LINKS.map((l) => (
          <Link key={l.to} to={l.to} className="m-free-link">
            <span className="font-heading text-[15px] text-k-paper">{l.label}</span>
            <span className="text-[13px] text-k-muted">{l.hint}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

const COPY: Record<Exclude<Access, 'member' | 'admin' | 'loading'>, { glyph: GlyphKind; title: string; body: string; cta?: { to: string; label: string }; alt?: { to: string; label: string } }> = {
  unavailable: {
    glyph: 'sun',
    title: 'Memberships open soon',
    body: 'The full academy is for members, and applications are opening shortly. Until then, everything below is free to explore.',
    cta: { to: '/contact', label: 'Ask about joining' },
  },
  'signed-out': {
    glyph: 'pillar',
    title: 'This part of the academy is for members',
    body: 'Members get every lesson, lab, quiz and flashcard, a path with clear stages, and a portal that tracks their progress. Apply in a few minutes; we review every application personally.',
    cta: { to: '/apply', label: 'Apply for membership' },
    alt: { to: '/sign-in', label: 'Sign in' },
  },
  visitor: {
    glyph: 'pillar',
    title: 'Apply to unlock the full academy',
    body: 'You are signed in, and one step away. Tell us about yourself and the path you want to take.',
    cta: { to: '/apply', label: 'Start your application' },
  },
  pending: {
    glyph: 'eye',
    title: 'Your application is being reviewed',
    body: 'We read every application personally and usually reply within a few days. You will get an email as soon as there is a decision.',
    cta: { to: '/apply', label: 'View your application' },
  },
  denied: {
    glyph: 'seed',
    title: 'Your application was not accepted this time',
    body: 'You are welcome to apply again. Everything below stays free in the meantime.',
    cta: { to: '/apply', label: 'See the note and reapply' },
  },
  onboarding: {
    glyph: 'sun',
    title: 'You are in. Finish onboarding to begin.',
    body: 'Choose your path, set your pace and see your first steps. It takes about three minutes.',
    cta: { to: '/onboarding', label: 'Start onboarding' },
  },
  paused: {
    glyph: 'memory',
    title: 'Your membership is paused',
    body: 'Your progress is safe. Contact Kamitron to pick up where you left off.',
    cta: { to: '/contact', label: 'Contact Kamitron' },
  },
};

export function LockedPanel({ access }: { access: Access }) {
  if (access === 'loading') return <Loading />;
  if (access === 'onboarding') return <Navigate to="/onboarding" replace />;
  const c = COPY[access as keyof typeof COPY];
  if (!c) return null;
  return (
    <section className="m-locked mx-auto max-w-3xl py-6">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
        <Glyph kind={c.glyph} lit className="h-20 w-20 flex-none text-k-gold" />
        <div>
          <h1 className="font-heading text-3xl font-semibold leading-tight tracking-tight text-k-paper md:text-4xl">{c.title}</h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-k-text">{c.body}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            {c.cta && <Link className="btn btn-primary" to={c.cta.to}>{c.cta.label}</Link>}
            {c.alt && <Link className="btn btn-ghost" to={c.alt.to}>{c.alt.label}</Link>}
          </div>
        </div>
      </div>
      <FreeTaste />
    </section>
  );
}

function FreeBanner({ access }: { access: Access }) {
  if (access === 'loading') return null;
  const to = access === 'pending' ? '/apply' : access === 'onboarding' ? '/onboarding' : '/apply';
  const label = access === 'pending' ? 'Your application is in review' : access === 'onboarding' ? 'Finish onboarding' : 'Apply for full access';
  return (
    <div className="m-free-banner mb-5" role="note">
      <span>You are using a free part of the academy.</span>
      <Link to={to}>{label}</Link>
    </div>
  );
}

/** The academy's public front door for anyone who is not a member yet. */
export function AcademyLanding({ access }: { access: Access }) {
  const cta =
    access === 'pending' ? { to: '/apply', label: 'View your application' }
    : access === 'onboarding' ? { to: '/onboarding', label: 'Start onboarding' }
    : { to: '/apply', label: 'Apply for membership' };
  return (
    <div className="space-y-12">
      <section className="m-landing relative overflow-hidden rounded-3xl border border-k-light/25 p-6 md:p-10">
        <p className="holo-kicker">Ogun Forge Academy · by Kamitron</p>
        <h1 className="mt-3 max-w-3xl font-display text-[8vw] leading-[0.95] tracking-tight sm:text-5xl lg:text-6xl">
          <span className="text-vibranium">Learn to build</span> <span className="text-afro">real machines.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-[15.5px] leading-relaxed text-k-text md:text-base">
          A members-only academy with three guided paths, 3D labs you can break, quizzes, flashcards and a personal portal
          that shows exactly what to do next. Kamitron reviews every application and walks each member through their path.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to={cta.to} className="btn btn-primary">{cta.label}</Link>
          {access === 'signed-out' && <Link to="/sign-in" className="btn btn-ghost">Sign in</Link>}
          <Link to="/lesson/w1l1" className="btn btn-ghost">Try Lesson 1 free</Link>
        </div>
      </section>

      <section>
        <h2 className="font-heading text-2xl font-bold text-white md:text-3xl">Three paths</h2>
        <p className="mt-1 max-w-2xl text-sm text-k-muted">You choose one during onboarding. Each has clear stages, and your portal tracks every requirement.</p>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          {PATHS.map((p) => (
            <article key={p.id} className="glass panel-edge p-5">
              <Glyph kind={p.glyph as GlyphKind} lit className="h-12 w-12 text-k-gold" />
              <h3 className="mt-3 font-heading text-lg font-semibold text-k-paper">{p.name}</h3>
              <p className="mt-1 text-[13.5px] text-k-text">{p.tagline}</p>
              <p className="mt-3 text-[12px] text-k-dim">{p.stages.length} stages</p>
            </article>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-heading text-2xl font-bold text-white md:text-3xl">How membership works</h2>
        <ol className="m-steps mt-5">
          {[
            ['Apply', 'Create an account and tell us about yourself. It takes about five minutes.'],
            ['We review', 'Kamitron reads every application and replies by email.'],
            ['Onboard', 'Choose your path, set your weekly hours and see your plan.'],
            ['Learn and build', 'Your portal shows your stage, what is needed next and when it is due. We check in if you stall.'],
          ].map(([t, d], i) => (
            <li key={t}>
              <span className="m-step-n">{i + 1}</span>
              <div>
                <h3 className="font-heading text-[16px] font-semibold text-k-paper">{t}</h3>
                <p className="text-[13.5px] text-k-text">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <FreeTaste />
    </div>
  );
}

/** Wraps every academy page: members see it, everyone else sees the right next step. */
export function MembersGate({ children }: { children: ReactNode }) {
  const { access } = useMember();
  const { pathname } = useLocation();
  if (hasAcademyAccess(access)) return <>{children}</>;
  if (pathname === '/academy') return access === 'loading' ? <Loading /> : <AcademyLanding access={access} />;
  if (FREE_PATHS.has(pathname)) {
    return (
      <>
        <FreeBanner access={access} />
        {children}
      </>
    );
  }
  return <LockedPanel access={access} />;
}
