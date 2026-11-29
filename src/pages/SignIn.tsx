import { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { PageHero } from '@/components/kamitron/KamitronShell';
import { ClerkMount } from '@/components/kamitron/ClerkMount';
import { useMember } from '@/lib/member';
import { setPageMeta } from '@/lib/pageMeta';
import '@/styles/members.css';

export default function SignIn() {
  const { access } = useMember();
  useEffect(() => {
    setPageMeta({ title: 'Sign in · Kamitron', description: 'Sign in to your Ogun Forge Academy portal.', path: '/sign-in', noindex: true });
  }, []);
  if (access === 'member' || access === 'admin' || access === 'paused') return <Navigate to="/portal" replace />;
  if (access === 'onboarding') return <Navigate to="/onboarding" replace />;
  if (access === 'visitor' || access === 'pending' || access === 'denied') return <Navigate to="/apply" replace />;
  return (
    <div className="m-auth">
      <PageHero glyph="eye" kicker="Members" title="Welcome back to the Forge." lead="Sign in to see your path, your stage and what is needed from you next.">
        <Link className="sg-secondary" to="/apply">New here? Apply for membership</Link>
      </PageHero>
      <div className="kp m-auth-form">
        <ClerkMount kind="signIn" redirectTo="/portal" />
      </div>
    </div>
  );
}
