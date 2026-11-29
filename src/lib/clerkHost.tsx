import { useEffect, useRef } from 'react';
import { ClerkProvider, useAuth as useClerkAuth, useClerk, useUser } from '@clerk/react';
import type { AuthState } from './auth';

/** Clerk's look, matched to Kamitron. */
export const clerkAppearance = {
  variables: {
    colorPrimary: '#efc47c',
    colorText: '#f6edda',
    colorTextSecondary: '#b8c7b6',
    colorBackground: '#0c1914',
    colorInputBackground: '#07110e',
    colorInputText: '#f6edda',
    colorNeutral: '#d6e0cf',
    colorDanger: '#ef5a4a',
    borderRadius: '4px',
    fontFamily: 'Outfit, system-ui, sans-serif',
  },
  elements: {
    card: { boxShadow: 'none', border: '1px solid rgba(140,170,132,.25)' },
    formButtonPrimary: { color: '#172017', fontWeight: 600 },
  },
} as const;

function Bridge({ onChange }: { onChange: (s: AuthState) => void }) {
  const { isLoaded, isSignedIn, getToken, signOut } = useClerkAuth();
  const { user } = useUser();
  const clerk = useClerk();
  const tokenRef = useRef(getToken);
  tokenRef.current = getToken;

  useEffect(() => {
    onChange({
      mode: 'clerk',
      status: !isLoaded ? 'loading' : isSignedIn ? 'signed-in' : 'signed-out',
      getToken: async () => {
        try {
          return (await tokenRef.current()) ?? null;
        } catch {
          return null;
        }
      },
      signOut: async () => {
        await signOut({ redirectUrl: '/' });
      },
      displayName: user?.firstName ?? user?.fullName ?? null,
      email: user?.primaryEmailAddress?.emailAddress ?? null,
      mount: {
        signIn: (el, opts) => clerk.mountSignIn(el, { appearance: clerkAppearance, ...opts } as never),
        signUp: (el, opts) => clerk.mountSignUp(el, { appearance: clerkAppearance, ...opts } as never),
        unmount: (el, kind) => (kind === 'signIn' ? clerk.unmountSignIn(el) : clerk.unmountSignUp(el)),
      },
    });
  }, [isLoaded, isSignedIn, user, clerk, signOut, onChange]);
  return null;
}

export default function ClerkHost({ publishableKey, onChange }: { publishableKey: string; onChange: (s: AuthState) => void }) {
  return (
    <ClerkProvider publishableKey={publishableKey} afterSignOutUrl="/" appearance={clerkAppearance as never}>
      <Bridge onChange={onChange} />
    </ClerkProvider>
  );
}
