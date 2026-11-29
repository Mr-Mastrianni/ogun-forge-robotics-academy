import { createContext, lazy, Suspense, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { TokenGetter } from './api';

/**
 * Sign-in for the whole site, without loading Clerk on the critical path.
 *
 * Clerk's SDK is imported lazily by <ClerkHost>, which sits beside the app and
 * reports the session up into this context. Pages mount Clerk's sign-in and
 * sign-up forms through `mount`, so nothing in the app needs to sit inside
 * ClerkProvider. With no publishable key configured, sign-in reports
 * "unavailable" and every members-only page stays locked.
 */

export type AuthStatus = 'loading' | 'signed-out' | 'signed-in' | 'unavailable';

export interface MountApi {
  signIn: (el: HTMLDivElement, opts: Record<string, unknown>) => void;
  signUp: (el: HTMLDivElement, opts: Record<string, unknown>) => void;
  unmount: (el: HTMLDivElement, kind: 'signIn' | 'signUp') => void;
}

export interface AuthState {
  mode: 'clerk' | 'test' | 'none';
  status: AuthStatus;
  getToken: TokenGetter;
  signOut: () => Promise<void>;
  displayName: string | null;
  email: string | null;
  mount: MountApi | null;
}

const noToken: TokenGetter = async () => null;
const UNAVAILABLE: AuthState = { mode: 'none', status: 'unavailable', getToken: noToken, signOut: async () => {}, displayName: null, email: null, mount: null };

const AuthContext = createContext<AuthState>(UNAVAILABLE);
export const useAuth = () => useContext(AuthContext);

const ClerkHost = lazy(() => import('./clerkHost'));

const PUBLISHABLE_KEY: string | undefined =
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY || import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

/* ---------------- test sign-in (only in `vite build --mode ui-test`) ---------------- */

const TEST_KEY = 'k-test-user';
export const TEST_USERS = [
  { id: 'user_ama', email: 'ama@example.com', name: 'Ama Owusu' },
  { id: 'user_kofi', email: 'kofi@example.com', name: 'Kofi Mensah' },
  { id: 'user_admin', email: 'corey@kamitron.com', name: 'Corey Mastrianni' },
];

function readTestUser(): { id: string; email: string; name: string } | null {
  try {
    return JSON.parse(localStorage.getItem(TEST_KEY) || 'null');
  } catch {
    return null;
  }
}

export function testSignIn(u: { id: string; email: string; name: string }) {
  try {
    localStorage.setItem(TEST_KEY, JSON.stringify(u));
  } catch {
    /* storage unavailable */
  }
}

function TestAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState(readTestUser);
  const value = useMemo<AuthState>(
    () => ({
      mode: 'test',
      status: user ? 'signed-in' : 'signed-out',
      getToken: async () => (user ? `${user.id}|${user.email}|${user.name}` : null),
      signOut: async () => {
        try {
          localStorage.removeItem(TEST_KEY);
        } catch {
          /* ignore */
        }
        setUser(null);
        window.location.assign('/');
      },
      displayName: user?.name ?? null,
      email: user?.email ?? null,
      mount: null,
    }),
    [user],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/* ---------------------------------- provider ---------------------------------- */

function ClerkAuthProvider({ children, publishableKey }: { children: ReactNode; publishableKey: string }) {
  const [state, setState] = useState<AuthState>({ ...UNAVAILABLE, mode: 'clerk', status: 'loading' });
  const report = useCallback((next: AuthState) => setState(next), []);
  return (
    <AuthContext.Provider value={state}>
      {children}
      <Suspense fallback={null}>
        <ClerkHost publishableKey={publishableKey} onChange={report} />
      </Suspense>
    </AuthContext.Provider>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  if (import.meta.env.MODE === 'ui-test') return <TestAuthProvider>{children}</TestAuthProvider>;
  if (!PUBLISHABLE_KEY) return <AuthContext.Provider value={UNAVAILABLE}>{children}</AuthContext.Provider>;
  return <ClerkAuthProvider publishableKey={PUBLISHABLE_KEY}>{children}</ClerkAuthProvider>;
}
