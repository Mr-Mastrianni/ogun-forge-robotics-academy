// End-to-end tests for the membership API against a real Postgres engine (PGlite).
// Sign-in is faked: the bearer token is "<userId>|<email>|<name>".
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { pgliteDb, resetSchemaCache } from '../server/db.js';
import { createAdminHandler, createApplyHandler, createCronHandler, createMeHandler } from '../server/handlers.js';
import { evaluatePath, mergeSnapshots, pace } from '../shared/progress.js';
import { PATHS } from '../shared/paths.js';

let deps;
let mail;
let clock;

beforeEach(async () => {
  resetSchemaCache();
  mail = [];
  clock = new Date('2026-12-01T15:00:00Z');
  deps = {
    db: pgliteDb(new PGlite()),
    verify: async (req) => {
      const h = req.headers?.authorization || '';
      const m = /^Bearer (.+)$/.exec(h);
      if (!m) return null;
      const [userId, email, name] = m[1].split('|');
      return { userId, email, name };
    },
    adminEmails: ['corey@kamitron.com'],
    send: async (msg) => {
      mail.push(msg);
      return { sent: true };
    },
    now: () => clock,
    siteUrl: 'https://kamitron.com',
    cronSecret: 'cron-test-secret',
  };
});

const handlers = {
  apply: () => createApplyHandler(async () => deps),
  me: () => createMeHandler(async () => deps),
  admin: () => createAdminHandler(async () => deps),
  cron: () => createCronHandler(async () => deps),
};

async function call(name, { method = 'GET', token, body, query } = {}) {
  const res = {
    code: 200,
    headers: {},
    data: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.code = c; return this; },
    json(d) { this.data = d; return this; },
  };
  await handlers[name]()({ method, headers: token ? { authorization: `Bearer ${token}` } : {}, body, query: query ?? {} }, res);
  return res;
}

const ADMIN = 'user_admin|corey@kamitron.com|Corey Mastrianni';
const AMA = 'user_ama|ama@example.com|Ama Owusu';
const TEEN = 'user_teen|kofi@example.com|Kofi Mensah';

const goodApplication = {
  fullName: 'Ama Owusu',
  ageBand: '25-34',
  location: 'Detroit, MI',
  pathInterest: 'robotics',
  experience: 'some',
  why: 'I build small robots at home and want a structured path into real robotics engineering.',
  weeklyHours: 6,
  agree: true,
};

async function approvedMember(token = AMA, answers = goodApplication) {
  const a = await call('apply', { method: 'POST', token, body: { answers } });
  assert.equal(a.code, 200, JSON.stringify(a.data));
  const d = await call('admin', { method: 'POST', token: ADMIN, body: { action: 'decide', applicationId: a.data.application.id, decision: 'approve' } });
  assert.equal(d.code, 200, JSON.stringify(d.data));
  return a.data.application.id;
}

test('signed-out visitors get 401 everywhere', async () => {
  for (const name of ['apply', 'me', 'admin']) assert.equal((await call(name, { method: name === 'apply' ? 'POST' : 'GET' })).code, 401);
});

test('a new visitor is a visitor until they apply, then pending', async () => {
  let me = await call('me', { token: AMA });
  assert.equal(me.data.me.access, 'visitor');
  const a = await call('apply', { method: 'POST', token: AMA, body: { answers: goodApplication } });
  assert.equal(a.data.application.status, 'pending');
  me = await call('me', { token: AMA });
  assert.equal(me.data.me.access, 'pending');
  assert.ok(mail.some((m) => m.to.includes('corey@kamitron.com') && /New Kamitron application/.test(m.subject)), 'admin is told');
});

test('applications are validated, with field-level errors', async () => {
  const r = await call('apply', { method: 'POST', token: AMA, body: { answers: { ...goodApplication, why: 'short', agree: false, weeklyHours: 3 } } });
  assert.equal(r.code, 400);
  assert.ok(r.data.fields.why && r.data.fields.agree && r.data.fields.weeklyHours);
});

test('13-17 applicants need a guardian who agrees', async () => {
  const teen = { ...goodApplication, fullName: 'Kofi Mensah', ageBand: '13-17' };
  const r = await call('apply', { method: 'POST', token: TEEN, body: { answers: teen } });
  assert.equal(r.code, 400);
  assert.ok(r.data.fields.guardianEmail && r.data.fields.guardianConsent);
  const ok = await call('apply', { method: 'POST', token: TEEN, body: { answers: { ...teen, guardianName: 'Efua Mensah', guardianEmail: 'efua@example.com', guardianConsent: true } } });
  assert.equal(ok.code, 200);
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'decide', applicationId: ok.data.application.id, decision: 'approve' } });
  const welcome = mail.find((m) => /Welcome/.test(m.subject));
  assert.deepEqual(welcome.to, ['kofi@example.com', 'efua@example.com'], 'the guardian hears the decision too');
});

test('one pending application at a time', async () => {
  await call('apply', { method: 'POST', token: AMA, body: { answers: goodApplication } });
  const again = await call('apply', { method: 'POST', token: AMA, body: { answers: goodApplication } });
  assert.equal(again.code, 409);
});

test('only admins reach the admin API', async () => {
  const r = await call('admin', { token: AMA, query: { view: 'overview' } });
  assert.equal(r.code, 403);
  const ok = await call('admin', { token: ADMIN, query: { view: 'overview' } });
  assert.equal(ok.code, 200);
  assert.equal(ok.data.data.pendingApplications, 0);
});

test('admins see pending applications and can deny with a note', async () => {
  const a = await call('apply', { method: 'POST', token: AMA, body: { answers: goodApplication } });
  const list = await call('admin', { token: ADMIN, query: { view: 'applications', status: 'pending' } });
  assert.equal(list.data.data.length, 1);
  assert.equal(list.data.data[0].answers.fullName, 'Ama Owusu');
  const d = await call('admin', { method: 'POST', token: ADMIN, body: { action: 'decide', applicationId: a.data.application.id, decision: 'deny', note: 'Please reapply in the spring cohort.' } });
  assert.equal(d.data.data.status, 'denied');
  const me = await call('me', { token: AMA });
  assert.equal(me.data.me.access, 'denied');
  assert.equal(me.data.me.application.decisionNote, 'Please reapply in the spring cohort.');
  assert.ok(mail.some((m) => m.to.includes('ama@example.com') && /application/i.test(m.subject)));
  const twice = await call('admin', { method: 'POST', token: ADMIN, body: { action: 'decide', applicationId: a.data.application.id, decision: 'approve' } });
  assert.equal(twice.code, 409, 'a decided application cannot be decided again');
  const reapply = await call('apply', { method: 'POST', token: AMA, body: { answers: goodApplication } });
  assert.equal(reapply.code, 200, 'denied applicants can apply again');
});

test('approval leads to onboarding, then an active member with a path', async () => {
  await approvedMember();
  let me = await call('me', { token: AMA });
  assert.equal(me.data.me.access, 'onboarding');
  assert.ok(mail.some((m) => m.to.includes('ama@example.com') && /Welcome/.test(m.subject)));
  const sync = await call('me', { method: 'POST', token: AMA, body: { action: 'progress', snapshot: {} } });
  assert.equal(sync.code, 403, 'progress is not saved before onboarding');
  const bad = await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'robotics', weeklyHours: 6, goal: 'x', startDate: '2026-12-01' } });
  assert.equal(bad.code, 400);
  const ob = await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'robotics', weeklyHours: 6, goal: 'Build a robot arm for my studio', experience: 'some', startDate: '2026-12-01' } });
  assert.equal(ob.code, 200, JSON.stringify(ob.data));
  me = ob.data.me;
  assert.equal(me.access, 'member');
  assert.equal(me.membership.pathId, 'robotics');
  assert.equal(me.progress.evaluation.currentIndex, 0);
  assert.equal(me.progress.evaluation.current.title, 'Week 1 · The Spark and the Frame');
  assert.equal(me.progress.pace.status, 'on-track');
});

test('progress sync merges devices, advances stages and logs activity', async () => {
  await approvedMember();
  await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'robotics', weeklyHours: 6, goal: 'Build a robot arm', startDate: '2026-12-01' } });
  // device A: both lessons and one quiz
  await call('me', { method: 'POST', token: AMA, body: { action: 'progress', snapshot: { completedLessons: { w1l1: true, w1l2: true }, scores: { w1l1: { best: 6, total: 7 } } } } });
  // device B: the other quiz, a lab challenge and the boss; it knows nothing about device A
  const r = await call('me', { method: 'POST', token: AMA, body: { action: 'progress', snapshot: { scores: { w1l2: { best: 5, total: 7 } }, labs: { 'robot-arm': [0] }, bossScores: { 'boss-w1': 8 } } } });
  const me = r.data.me;
  assert.ok(me.progress.snapshot.completedLessons.w1l1, 'device A progress kept');
  assert.equal(me.progress.evaluation.currentIndex, 1, 'week 1 complete');
  assert.equal(me.progress.evaluation.current.title, 'Week 2 · Giving the Machine Senses');
  assert.ok(me.reminders.some((x) => x.kind === 'stage' && /Week 1/.test(x.message)));
  const detail = await call('admin', { token: ADMIN, query: { view: 'member', id: 'user_ama' } });
  assert.ok(detail.data.data.activity.some((a) => a.kind === 'stage_completed'));
  assert.ok(detail.data.data.activity.some((a) => a.kind === 'progress' && a.detail.lessons));
  // a lower score later never lowers the best
  const lower = await call('me', { method: 'POST', token: AMA, body: { action: 'progress', snapshot: { bossScores: { 'boss-w1': 2 } } } });
  assert.equal(lower.data.me.progress.snapshot.bossScores['boss-w1'], 8);
});

test('garbage in the snapshot is ignored, not stored', async () => {
  await approvedMember();
  await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'mycelium', weeklyHours: 4, goal: 'Grow a mycelium skin', startDate: '2026-12-01' } });
  const r = await call('me', { method: 'POST', token: AMA, body: { action: 'progress', snapshot: { completedLessons: { 'bad id with spaces': true, w8l16: true }, xp: 'lots', scores: 'nope', labs: { mycelium: [0, 1, 2, 999] } } } });
  const s = r.data.me.progress.snapshot;
  assert.deepEqual(Object.keys(s.completedLessons), ['w8l16']);
  assert.equal(s.xp, 0);
  assert.deepEqual(s.labs.mycelium, [0, 1, 2, 50]);
});

test('review checkpoints: request, ask for changes, approve, path completes', async () => {
  await approvedMember();
  await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'manufacturing', weeklyHours: 10, goal: 'Launch my product', startDate: '2026-12-01' } });
  const all = {
    completedLessons: { w8l15: true },
    mfg: { learned: ['validate', 'economics', 'suppliers', 'samples', 'quality', 'scale'], quizBest: { validate: 3, economics: 2, suppliers: 3, samples: 3, quality: 2, scale: 3 }, projects: 1 },
  };
  let me = (await call('me', { method: 'POST', token: AMA, body: { action: 'progress', snapshot: all } })).data.me;
  assert.equal(me.progress.evaluation.current.id, 'plan-review');
  const wrong = await call('me', { method: 'POST', token: AMA, body: { action: 'review', reviewId: 'capstone-build', message: 'Not my path at all' } });
  assert.equal(wrong.code, 400, 'cannot request a checkpoint from another path');
  me = (await call('me', { method: 'POST', token: AMA, body: { action: 'review', reviewId: 'production-plan', message: 'Plan and supplier quotes: https://example.com/plan' } })).data.me;
  assert.equal(me.progress.reviews['production-plan'].status, 'requested');
  const members = (await call('admin', { token: ADMIN, query: { view: 'members' } })).data.data;
  assert.ok(members[0].flags.includes('review'));
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'review', userId: 'user_ama', reviewId: 'production-plan', status: 'changes', note: 'Add a second supplier quote.' } });
  me = (await call('me', { token: AMA })).data.me;
  assert.equal(me.progress.evaluation.complete, false);
  assert.ok(me.reminders.some((r) => /changes/.test(r.message)));
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'review', userId: 'user_ama', reviewId: 'production-plan', status: 'approved', note: 'Great plan.' } });
  me = (await call('me', { token: AMA })).data.me;
  assert.equal(me.progress.evaluation.complete, true);
  assert.equal(me.membership.status, 'completed');
});

test('admin tasks, nudges and notes', async () => {
  await approvedMember();
  await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'robotics', weeklyHours: 6, goal: 'Build a robot arm', startDate: '2026-12-01' } });
  let d = (await call('admin', { method: 'POST', token: ADMIN, body: { action: 'task', userId: 'user_ama', title: 'Order your servo kit', dueDate: '2026-12-05' } })).data.data;
  assert.equal(d.tasks.length, 1);
  d = (await call('admin', { method: 'POST', token: ADMIN, body: { action: 'note', userId: 'user_ama', note: 'Strong applicant, check in after week 2.' } })).data.data;
  let me = (await call('me', { token: AMA })).data.me;
  assert.equal(me.tasks[0].title, 'Order your servo kit');
  assert.ok(!JSON.stringify(me).includes('Strong applicant'), 'private notes never reach the member');
  me = (await call('me', { method: 'POST', token: AMA, body: { action: 'task', taskId: me.tasks[0].id, done: true } })).data.me;
  assert.equal(me.tasks[0].status, 'done');
  const notMine = await call('me', { method: 'POST', token: TEEN, body: { action: 'task', taskId: me.tasks[0].id, done: false } });
  assert.equal(notMine.code, 404, 'members cannot touch each other’s tasks');
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'remind', userId: 'user_ama', message: 'Proud of your progress. Keep going!' } });
  me = (await call('me', { token: AMA })).data.me;
  assert.ok(me.reminders.some((r) => r.kind === 'admin'));
  assert.ok(mail.some((m) => m.to.includes('ama@example.com') && /message from Kamitron/.test(m.subject)));
});

test('turning off reminder emails keeps in-portal reminders', async () => {
  await approvedMember();
  await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'robotics', weeklyHours: 6, goal: 'Build a robot arm', startDate: '2026-12-01' } });
  await call('me', { method: 'POST', token: AMA, body: { action: 'settings', emailReminders: false } });
  mail = [];
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'remind', userId: 'user_ama', message: 'Checking in on week 1.' } });
  assert.equal(mail.filter((m) => m.to.includes('ama@example.com')).length, 0);
  const me = (await call('me', { token: AMA })).data.me;
  assert.ok(me.reminders.some((r) => r.message === 'Checking in on week 1.'));
});

test('the daily check reminds stalled, behind and overdue members once', async () => {
  await approvedMember();
  await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'robotics', weeklyHours: 6, goal: 'Build a robot arm', startDate: '2026-12-01' } });
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'task', userId: 'user_ama', title: 'Order your servo kit', dueDate: '2026-12-05' } });
  const denied = await call('cron', { token: 'wrong' });
  assert.equal(denied.code, 401, 'cron needs the secret');
  // Three weeks later, with no activity, the database clock is real time, so
  // make the activity look old directly.
  await deps.db.query(`update progress set last_activity_at = now() - interval '20 days'`);
  await deps.db.query(`update memberships set start_date = current_date - 21`);
  await deps.db.query(`update tasks set due_date = current_date - 1`);
  clock = new Date();
  const cronReq = { method: 'GET', headers: { authorization: 'Bearer cron-test-secret' }, query: {} };
  const res1 = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, json(d) { this.data = d; return this; } };
  await handlers.cron()(cronReq, res1);
  assert.equal(res1.code, 200, JSON.stringify(res1.data));
  const kinds = (await call('me', { token: AMA })).data.me.reminders.map((r) => r.kind);
  assert.ok(kinds.includes('stalled'), 'stalled reminder');
  assert.ok(kinds.some((k) => k.startsWith('task:')), 'overdue task reminder');
  assert.ok(mail.some((m) => m.to.includes('corey@kamitron.com') && /Kamitron daily/.test(m.subject)), 'admin digest');
  const before = (await call('me', { token: AMA })).data.me.reminders.length;
  const res2 = { code: 200, setHeader() {}, status(c) { this.code = c; return this; }, json(d) { this.data = d; return this; } };
  await handlers.cron()(cronReq, res2);
  assert.equal((await call('me', { token: AMA })).data.me.reminders.length, before, 'no duplicate reminders the next day');
  const members = (await call('admin', { token: ADMIN, query: { view: 'members' } })).data.data;
  assert.ok(members[0].flags.includes('behind') && members[0].flags.includes('stalled') && members[0].flags.includes('overdue'));
});

test('admins can pause a member, which removes academy access', async () => {
  await approvedMember();
  await call('me', { method: 'POST', token: AMA, body: { action: 'onboarding', pathId: 'robotics', weeklyHours: 6, goal: 'Build a robot arm', startDate: '2026-12-01' } });
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'membership', userId: 'user_ama', status: 'paused' } });
  assert.equal((await call('me', { token: AMA })).data.me.access, 'paused');
  await call('admin', { method: 'POST', token: ADMIN, body: { action: 'membership', userId: 'user_ama', status: 'active', pathId: 'mycelium' } });
  const me = (await call('me', { token: AMA })).data.me;
  assert.equal(me.access, 'member');
  assert.equal(me.membership.pathId, 'mycelium');
});

test('pace: hours set the rhythm, and falling behind is measured in stages', () => {
  assert.equal(pace({ pathId: 'robotics', startDate: '2026-12-01', weeklyHours: 6, currentIndex: 0, stageCount: 9, now: Date.parse('2026-12-03T00:00:00Z') }).status, 'on-track');
  const late = pace({ pathId: 'robotics', startDate: '2026-12-01', weeklyHours: 6, currentIndex: 0, stageCount: 9, now: Date.parse('2026-12-16T00:00:00Z') });
  assert.equal(late.status, 'behind');
  assert.equal(late.stagesBehind, 2);
  assert.equal(pace({ pathId: 'robotics', startDate: '2026-12-01', weeklyHours: 2, currentIndex: 0, stageCount: 9, now: Date.parse('2026-12-16T00:00:00Z') }).status, 'on-track', 'two hours a week gets three weeks per stage');
  assert.equal(pace({ pathId: 'robotics', startDate: '2027-01-10', weeklyHours: 6, currentIndex: 0, stageCount: 9, now: Date.parse('2026-12-16T00:00:00Z') }).status, 'not-started');
});

test('every path is well formed and every stage can be finished', () => {
  for (const p of PATHS) {
    assert.ok(p.stages.length >= 5, p.id);
    const everything = { completedLessons: {}, scores: {}, bossScores: {}, labs: {}, savedProjects: [], mfg: { learned: [], quizBest: {}, projects: 5 } };
    const reviews = {};
    for (const s of p.stages) for (const r of s.requirements) {
      if (r.type === 'lesson') everything.completedLessons[r.id] = true;
      if (r.type === 'quiz') everything.scores[r.id] = { best: 7, total: 7 };
      if (r.type === 'boss') everything.bossScores[r.id] = 10;
      if (r.type === 'lab') everything.labs[r.id] = [0, 1, 2];
      if (r.type === 'blueprints') everything.savedProjects.push(...Array.from({ length: r.n }, (_, i) => `${r.prefix}-x${i}`));
      if (r.type === 'module') { everything.mfg.learned.push(r.id); everything.mfg.quizBest[r.id] = r.of; }
      if (r.type === 'review') reviews[r.id] = { status: 'approved' };
    }
    const e = evaluatePath(p.id, mergeSnapshots({}, everything), reviews);
    assert.equal(e.complete, true, `${p.id} can be completed`);
    assert.equal(e.percent, 100);
  }
});
