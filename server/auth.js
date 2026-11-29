// Who is calling? Verifies the Clerk session token sent by the browser and
// keeps a local users row with their email and name.
import { HttpError } from './http.js';

/** Admins are listed by email in ADMIN_EMAILS (comma separated). */
export function adminEmails(env = process.env) {
  return (env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function bearer(req) {
  const h = req.headers?.authorization || req.headers?.Authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : null;
}

/**
 * The production verifier. Returns { userId, email, name } for a valid Clerk
 * session token, or null. Profile details are fetched from Clerk at most once
 * a day per user.
 */
export function clerkVerifier(env = process.env) {
  let clerk = null;
  const parties = env.VERCEL_ENV === 'production' ? ['https://kamitron.com', 'https://www.kamitron.com'] : undefined;
  return async function verify(req, db) {
    const token = bearer(req);
    if (!token || !env.CLERK_SECRET_KEY) return null;
    const { verifyToken, createClerkClient } = await import('@clerk/backend');
    let payload;
    try {
      const out = await verifyToken(token, { secretKey: env.CLERK_SECRET_KEY, authorizedParties: parties });
      payload = out && 'data' in out ? out.data : out;
      if (out && out.errors) return null;
    } catch {
      return null;
    }
    const userId = payload?.sub;
    if (!userId) return null;
    const known = (await db.query('select email, name, profile_checked_at from users where id = $1', [userId]))[0];
    const fresh = known && known.profile_checked_at && Date.now() - new Date(known.profile_checked_at).getTime() < 86400000;
    if (fresh) return { userId, email: known.email, name: known.name };
    clerk ??= createClerkClient({ secretKey: env.CLERK_SECRET_KEY });
    const u = await clerk.users.getUser(userId);
    const primary = u.emailAddresses?.find((e) => e.id === u.primaryEmailAddressId) ?? u.emailAddresses?.[0];
    if (!primary || primary.verification?.status !== 'verified') return null;
    const name = [u.firstName, u.lastName].filter(Boolean).join(' ') || null;
    return { userId, email: primary.emailAddress, name, checked: true };
  };
}

/**
 * Resolve the caller and record them. Throws 401 when signed out.
 * deps.verify(req, db) -> { userId, email, name, checked? } | null
 */
export async function requireUser(req, deps) {
  const who = await deps.verify(req, deps.db);
  if (!who) throw new HttpError(401, 'Please sign in.');
  const email = String(who.email).toLowerCase();
  await deps.db.query(
    `insert into users (id, email, name, last_seen_at, profile_checked_at)
     values ($1, $2, $3, now(), case when $4 then now() else null end)
     on conflict (id) do update set
       email = excluded.email,
       name = coalesce(excluded.name, users.name),
       last_seen_at = now(),
       profile_checked_at = case when $4 then now() else users.profile_checked_at end`,
    [who.userId, email, who.name ?? null, !!who.checked],
  );
  return { id: who.userId, email, name: who.name ?? null, isAdmin: deps.adminEmails.includes(email) };
}

export async function requireAdmin(req, deps) {
  const user = await requireUser(req, deps);
  if (!user.isAdmin) throw new HttpError(403, 'This area is for Kamitron admins.');
  return user;
}
