// The membership API: one factory per Vercel function. Tests call the factories
// with an in-memory database and a fake sign-in; production uses deps().
import { adminEmails, clerkVerifier, requireAdmin, requireUser } from './auth.js';
import { ensureSchema, productionDb } from './db.js';
import { resendMailer } from './email.js';
import { HttpError, json, readBody, route } from './http.js';
import * as M from './membership.js';

let cached = null;

/** Production dependencies, built once per cold start. */
export async function productionDeps() {
  if (cached) return cached;
  const db = await productionDb();
  if (!db) return null;
  cached = {
    db,
    verify: clerkVerifier(),
    adminEmails: adminEmails(),
    send: resendMailer(),
    now: () => new Date(),
    siteUrl: process.env.SITE_URL || 'https://kamitron.com',
    cronSecret: process.env.CRON_SECRET || '',
  };
  return cached;
}

function withDeps(getDeps, fn) {
  return route(async (req, res) => {
    const deps = await getDeps();
    if (!deps) throw new HttpError(503, 'Membership is being set up. Please check back soon.');
    await ensureSchema(deps.db);
    await fn(req, res, deps);
  });
}

export function createApplyHandler(getDeps = productionDeps) {
  return withDeps(getDeps, async (req, res, deps) => {
    if (req.method !== 'POST') throw new HttpError(405, 'Use POST.');
    const user = await requireUser(req, deps);
    const application = await M.submitApplication(deps, user, readBody(req).answers);
    return json(res, 200, { ok: true, application });
  });
}

export function createMeHandler(getDeps = productionDeps) {
  return withDeps(getDeps, async (req, res, deps) => {
    const user = await requireUser(req, deps);
    if (req.method === 'GET') return json(res, 200, { ok: true, me: await M.getMe(deps, user) });
    if (req.method !== 'POST') throw new HttpError(405, 'Use GET or POST.');
    const body = readBody(req);
    const actions = {
      onboarding: () => M.saveOnboarding(deps, user, body),
      progress: () => M.syncProgress(deps, user, body.snapshot),
      review: () => M.requestReview(deps, user, body),
      task: () => M.setTaskDone(deps, user, body),
      'reminders-read': () => M.markRemindersRead(deps, user),
      settings: () => M.saveSettings(deps, user, body),
    };
    const run = actions[body.action];
    if (!run) throw new HttpError(400, 'Unknown action.');
    return json(res, 200, { ok: true, me: await run() });
  });
}

export function createAdminHandler(getDeps = productionDeps) {
  return withDeps(getDeps, async (req, res, deps) => {
    const admin = await requireAdmin(req, deps);
    if (req.method === 'GET') {
      const q = req.query ?? Object.fromEntries(new URL(req.url, 'http://x').searchParams);
      const views = {
        overview: () => M.overview(deps),
        applications: () => M.listApplications(deps, q.status || 'pending'),
        members: () => M.listMembers(deps),
        member: () => M.memberDetail(deps, String(q.id || '')),
      };
      const run = views[q.view];
      if (!run) throw new HttpError(400, 'Unknown view.');
      return json(res, 200, { ok: true, data: await run() });
    }
    if (req.method !== 'POST') throw new HttpError(405, 'Use GET or POST.');
    const body = readBody(req);
    const actions = {
      decide: () => M.decideApplication(deps, admin, body),
      task: () => M.addTask(deps, admin, body),
      review: () => M.decideReview(deps, admin, body),
      remind: () => M.sendNudge(deps, admin, body),
      note: () => M.addNote(deps, admin, body),
      membership: () => M.updateMembership(deps, admin, body),
    };
    const run = actions[body.action];
    if (!run) throw new HttpError(400, 'Unknown action.');
    return json(res, 200, { ok: true, data: await run() });
  });
}

export function createCronHandler(getDeps = productionDeps) {
  return withDeps(getDeps, async (req, res, deps) => {
    // Vercel Cron sends "Authorization: Bearer $CRON_SECRET". No secret, no run.
    const auth = req.headers?.authorization || '';
    if (!deps.cronSecret || auth !== `Bearer ${deps.cronSecret}`) throw new HttpError(401, 'Not authorized.');
    const result = await M.runReminders(deps);
    return json(res, 200, { ok: true, ...result });
  });
}
