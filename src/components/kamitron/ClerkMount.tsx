import { useEffect, useRef } from 'react';
import { TEST_USERS, testSignIn, useAuth } from '@/lib/auth';

/**
 * Shows Clerk's sign-in or sign-up form. In the local test build it shows
 * test accounts instead; with sign-in not configured it says so.
 */
export function ClerkMount({ kind, redirectTo }: { kind: 'signIn' | 'signUp'; redirectTo: string }) {
  const auth = useAuth();
  const el = useRef<HTMLDivElement>(null);
  const mount = auth.mount;

  useEffect(() => {
    const node = el.current;
    if (!node || !mount) return;
    const opts =
      kind === 'signIn'
        ? { routing: 'hash', signUpUrl: '/apply', fallbackRedirectUrl: redirectTo, signUpFallbackRedirectUrl: '/apply' }
        : { routing: 'hash', signInUrl: '/sign-in', fallbackRedirectUrl: redirectTo, signInFallbackRedirectUrl: '/portal' };
    if (kind === 'signIn') mount.signIn(node, opts);
    else mount.signUp(node, opts);
    return () => mount.unmount(node, kind);
  }, [mount, kind, redirectTo]);

  if (auth.mode === 'test') {
    return (
      <div className="kp-card m-test-signin">
        <h2 className="kp-h">Test sign-in</h2>
        <p className="kp-note">This local test build uses sample accounts instead of Clerk.</p>
        <div className="kp-actions">
          {TEST_USERS.map((u) => (
            <button key={u.id} type="button" className="sg-secondary" onClick={() => { testSignIn(u); window.location.assign(redirectTo); }}>
              {u.name}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (auth.status === 'unavailable') {
    return (
      <div className="kp-card">
        <h2 className="kp-h">Sign-in is being set up</h2>
        <p>Membership accounts open soon. Email <a href="mailto:hello@kamitron.com">hello@kamitron.com</a> if you would like to hear when.</p>
      </div>
    );
  }
  return (
    <div className="m-clerk" aria-busy={!mount}>
      {!mount && <p className="kp-note" role="status">Loading sign-in…</p>}
      <div ref={el} />
    </div>
  );
}
