// Membership: applications, onboarding, progress, accountability and reminders.
import { PATH_BY_ID, WEEKLY_HOURS } from '../shared/paths.js';
import { daysSince, evaluatePath, mergeSnapshots, normalizeSnapshot, pace } from '../shared/progress.js';
import { HttpError, text } from './http.js';
import { emailHtml } from './email.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const AGE_BANDS = ['13-17', '18-24', '25-34', '35-54', '55+'];
const INTERESTS = ['robotics', 'mycelium', 'manufacturing', 'unsure'];
const EXPERIENCE = ['new', 'some', 'experienced'];

const iso = (d) => (d ? new Date(d).toISOString() : null);
const dateOnly = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
/** "Dec 4" for messages people read. */
const humanDate = (d) => new Date(`${dateOnly(d)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/* ------------------------------------------------------------------ */
/* Applications                                                        */
/* ------------------------------------------------------------------ */

export function validateApplication(raw) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const out = {
    fullName: text(a.fullName, 100),
    ageBand: text(a.ageBand, 10),
    guardianName: text(a.guardianName, 100),
    guardianEmail: text(a.guardianEmail, 200).toLowerCase(),
    guardianConsent: a.guardianConsent === true,
    location: text(a.location, 100),
    pathInterest: text(a.pathInterest, 20),
    experience: text(a.experience, 20),
    why: text(a.why, 1500),
    weeklyHours: Number(a.weeklyHours),
    portfolio: text(a.portfolio, 300),
    howHeard: text(a.howHeard, 200),
    agree: a.agree === true,
  };
  const errors = {};
  if (out.fullName.length < 2) errors.fullName = 'Please enter your name.';
  if (!AGE_BANDS.includes(out.ageBand)) errors.ageBand = 'Please choose your age range.';
  if (out.ageBand === '13-17') {
    if (out.guardianName.length < 2) errors.guardianName = 'Please enter a parent or guardian’s name.';
    if (!EMAIL_RE.test(out.guardianEmail)) errors.guardianEmail = 'Please enter a parent or guardian’s email.';
    if (!out.guardianConsent) errors.guardianConsent = 'A parent or guardian needs to agree before you apply.';
  } else {
    out.guardianName = '';
    out.guardianEmail = '';
    out.guardianConsent = false;
  }
  if (!INTERESTS.includes(out.pathInterest)) errors.pathInterest = 'Please choose the path that interests you.';
  if (!EXPERIENCE.includes(out.experience)) errors.experience = 'Please choose your experience level.';
  if (out.why.length < 20) errors.why = 'Tell us a little more: at least a sentence or two.';
  if (!WEEKLY_HOURS.includes(out.weeklyHours)) errors.weeklyHours = 'Please choose how many hours a week you can give.';
  if (out.portfolio && !/^https?:\/\/\S+$/i.test(out.portfolio)) errors.portfolio = 'Links need to start with http:// or https://';
  if (!out.agree) errors.agree = 'Please agree to the community guidelines and privacy policy.';
  return { answers: out, errors };
}

export async function submitApplication(deps, user, raw) {
  const { answers, errors } = validateApplication(raw);
  if (Object.keys(errors).length) {
    const err = new HttpError(400, 'Please fix the highlighted answers.');
    err.fields = errors;
    throw err;
  }
  const latest = (await deps.db.query('select status from applications where user_id = $1 order by submitted_at desc limit 1', [user.id]))[0];
  if (latest?.status === 'pending') throw new HttpError(409, 'Your application is already being reviewed.');
  if (latest?.status === 'approved') throw new HttpError(409, 'You are already a member.');
  const row = (
    await deps.db.query(
      `insert into applications (user_id, status, answers) values ($1, 'pending', $2) returning id, submitted_at`,
      [user.id, JSON.stringify(answers)],
    )
  )[0];
  await deps.db.query('update users set name = coalesce(name, $2) where id = $1', [user.id, answers.fullName]);
  await logActivity(deps, user.id, 'application_submitted', { pathInterest: answers.pathInterest });
  if (deps.adminEmails.length) {
    await deps.send({
      to: deps.adminEmails,
      subject: `New Kamitron application: ${answers.fullName}`,
      html: emailHtml({
        heading: 'A new membership application is waiting',
        paragraphs: [`${answers.fullName} (${user.email}) applied for the ${answers.pathInterest} path.`, `“${answers.why.slice(0, 300)}”`],
        action: { label: 'Review applications', url: `${deps.siteUrl}/admin` },
      }),
    });
  }
  return { id: String(row.id), status: 'pending', submittedAt: iso(row.submitted_at) };
}

export async function decideApplication(deps, admin, { applicationId, decision, note }) {
  if (!['approve', 'deny'].includes(decision)) throw new HttpError(400, 'Choose approve or deny.');
  const app = (await deps.db.query('select a.*, u.email, u.name from applications a join users u on u.id = a.user_id where a.id = $1', [applicationId]))[0];
  if (!app) throw new HttpError(404, 'That application no longer exists.');
  if (app.status !== 'pending') throw new HttpError(409, `This application was already ${app.status}.`);
  const status = decision === 'approve' ? 'approved' : 'denied';
  const cleanNote = text(note, 1000) || null;
  await deps.db.query('update applications set status = $2, decided_at = now(), decided_by = $3, decision_note = $4 where id = $1', [applicationId, status, admin.email, cleanNote]);
  const answers = typeof app.answers === 'string' ? JSON.parse(app.answers) : app.answers;
  const first = (answers.fullName || app.name || '').split(' ')[0] || 'there';
  // Applicants under 18: their parent or guardian hears the decision too.
  const recipients = answers.ageBand === '13-17' && answers.guardianEmail ? [app.email, answers.guardianEmail] : app.email;
  if (status === 'approved') {
    await deps.db.query(
      `insert into memberships (user_id, status, path_id, weekly_hours, experience)
       values ($1, 'approved', $2, $3, $4)
       on conflict (user_id) do update set status = 'approved'`,
      [app.user_id, answers.pathInterest === 'unsure' ? null : answers.pathInterest, answers.weeklyHours, answers.experience],
    );
    await addReminder(deps, app.user_id, 'welcome', 'You are in. Start your onboarding to choose your path and set your pace.', false);
    await deps.send({
      to: recipients,
      subject: 'Welcome to the Ogun Forge Academy',
      html: emailHtml({
        heading: `You are in, ${first}.`,
        paragraphs: [
          'Your application to the Ogun Forge Academy by Kamitron has been approved.',
          ...(cleanNote ? [cleanNote] : []),
          'Sign in to start onboarding: you will choose your path, set your pace and see your first steps.',
        ],
        action: { label: 'Start onboarding', url: `${deps.siteUrl}/onboarding` },
      }),
    });
  } else {
    await deps.send({
      to: recipients,
      subject: 'Your Ogun Forge Academy application',
      html: emailHtml({
        heading: `Thank you for applying, ${first}.`,
        paragraphs: [
          'We are not able to offer you a place right now.',
          ...(cleanNote ? [cleanNote] : []),
          'You are welcome to apply again later. Lesson 1 and the Specimen Vault stay open to everyone in the meantime.',
        ],
        action: { label: 'Visit Kamitron', url: deps.siteUrl },
      }),
    });
  }
  await logActivity(deps, app.user_id, `application_${status}`, { by: admin.email, note: cleanNote });
  return { id: String(applicationId), status };
}

/* ------------------------------------------------------------------ */
/* The member's own view                                               */
/* ------------------------------------------------------------------ */

async function reviewMap(deps, userId) {
  const rows = await deps.db.query('select review_id, status, message, note, updated_at from reviews where user_id = $1', [userId]);
  return Object.fromEntries(rows.map((r) => [r.review_id, { status: r.status, message: r.message, note: r.note, updatedAt: iso(r.updated_at) }]));
}

function accessFor(user, application, membership) {
  if (user.isAdmin) return 'admin';
  if (membership?.status === 'active' || membership?.status === 'completed') return 'member';
  if (membership?.status === 'approved') return 'onboarding';
  if (membership?.status === 'paused') return 'paused';
  if (application?.status === 'pending') return 'pending';
  if (application?.status === 'denied') return 'denied';
  return 'visitor';
}

/** Everything about the member's standing in one place. */
async function standing(deps, userId, membership, now) {
  const prog = (await deps.db.query('select snapshot, stage_index, updated_at, last_activity_at from progress where user_id = $1', [userId]))[0];
  const snapshot = normalizeSnapshot(prog?.snapshot ? (typeof prog.snapshot === 'string' ? JSON.parse(prog.snapshot) : prog.snapshot) : {});
  const reviews = await reviewMap(deps, userId);
  if (!membership?.path_id) return { snapshot, reviews, evaluation: null, pace: null, lastActivityAt: iso(prog?.last_activity_at) };
  const evaluation = evaluatePath(membership.path_id, snapshot, reviews);
  const p = pace({
    pathId: membership.path_id,
    startDate: dateOnly(membership.start_date),
    weeklyHours: membership.weekly_hours,
    currentIndex: evaluation.currentIndex,
    stageCount: evaluation.stages.length,
    now: now.getTime(),
  });
  return { snapshot, reviews, evaluation, pace: p, lastActivityAt: iso(prog?.last_activity_at ?? membership.onboarded_at) };
}

function membershipView(m) {
  if (!m) return null;
  return {
    status: m.status,
    pathId: m.path_id,
    goal: m.goal,
    weeklyHours: m.weekly_hours,
    experience: m.experience,
    startDate: dateOnly(m.start_date),
    onboardedAt: iso(m.onboarded_at),
    emailReminders: m.email_reminders,
  };
}

export async function getMe(deps, user) {
  const now = deps.now();
  const application = (
    await deps.db.query('select id, status, answers, submitted_at, decided_at, decision_note from applications where user_id = $1 order by submitted_at desc limit 1', [user.id])
  )[0];
  const membership = (await deps.db.query('select * from memberships where user_id = $1', [user.id]))[0];
  const access = accessFor(user, application, membership);
  const out = {
    user: { id: user.id, email: user.email, name: user.name, isAdmin: user.isAdmin },
    access,
    application: application
      ? {
          id: String(application.id),
          status: application.status,
          submittedAt: iso(application.submitted_at),
          decidedAt: iso(application.decided_at),
          decisionNote: application.status === 'denied' ? application.decision_note : null,
          pathInterest: (typeof application.answers === 'string' ? JSON.parse(application.answers) : application.answers)?.pathInterest ?? null,
        }
      : null,
    membership: membershipView(membership),
  };
  if (membership && membership.status !== 'approved') {
    const s = await standing(deps, user.id, membership, now);
    const tasks = await deps.db.query(
      `select id, title, details, due_date, status, created_at, completed_at from tasks
       where user_id = $1 and (status = 'open' or completed_at > now() - interval '14 days') order by status, due_date nulls last, created_at`,
      [user.id],
    );
    const reminders = await deps.db.query('select id, kind, message, created_at, read_at from reminders where user_id = $1 order by created_at desc limit 20', [user.id]);
    Object.assign(out, {
      progress: { snapshot: s.snapshot, evaluation: s.evaluation, pace: s.pace, lastActivityAt: s.lastActivityAt, reviews: s.reviews },
      tasks: tasks.map(taskView),
      reminders: reminders.map((r) => ({ id: String(r.id), kind: r.kind, message: r.message, createdAt: iso(r.created_at), read: !!r.read_at })),
    });
  }
  return out;
}

function taskView(t) {
  return { id: String(t.id), title: t.title, details: t.details, dueDate: dateOnly(t.due_date), status: t.status, createdAt: iso(t.created_at), completedAt: iso(t.completed_at) };
}

export async function saveOnboarding(deps, user, raw) {
  const m = (await deps.db.query('select * from memberships where user_id = $1', [user.id]))[0];
  if (!m && !user.isAdmin) throw new HttpError(403, 'Onboarding opens once your application is approved.');
  const pathId = text(raw?.pathId, 30);
  if (!PATH_BY_ID[pathId]) throw new HttpError(400, 'Choose a path.');
  const weeklyHours = Number(raw?.weeklyHours);
  if (!WEEKLY_HOURS.includes(weeklyHours)) throw new HttpError(400, 'Choose your weekly hours.');
  const experience = EXPERIENCE.includes(raw?.experience) ? raw.experience : m?.experience ?? 'new';
  const goal = text(raw?.goal, 300);
  if (goal.length < 3) throw new HttpError(400, 'Tell us your goal in a few words.');
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(raw?.startDate ?? '') ? raw.startDate : dateOnly(deps.now());
  const today = dateOnly(deps.now());
  const maxStart = dateOnly(new Date(deps.now().getTime() + 60 * 86400000));
  if (startDate < today || startDate > maxStart) throw new HttpError(400, 'Choose a start date within the next 60 days.');
  await deps.db.query(
    `insert into memberships (user_id, status, path_id, goal, weekly_hours, experience, start_date, onboarded_at)
     values ($1, 'active', $2, $3, $4, $5, $6, now())
     on conflict (user_id) do update set status = case when memberships.status = 'completed' then 'completed' else 'active' end,
       path_id = $2, goal = $3, weekly_hours = $4, experience = $5, start_date = $6, onboarded_at = coalesce(memberships.onboarded_at, now())`,
    [user.id, pathId, goal, weeklyHours, experience, startDate],
  );
  await deps.db.query(
    `insert into progress (user_id, snapshot) values ($1, $2) on conflict (user_id) do nothing`,
    [user.id, JSON.stringify(normalizeSnapshot({}))],
  );
  await logActivity(deps, user.id, 'onboarded', { pathId, weeklyHours, startDate, goal });
  const path = PATH_BY_ID[pathId];
  await addReminder(deps, user.id, 'path_started', `Your ${path.name} path is set. First stage: ${path.stages[0].title}.`, false);
  return getMe(deps, user);
}

/** Merge the browser's progress into the account and react to finished stages. */
export async function syncProgress(deps, user, rawSnapshot) {
  const m = (await deps.db.query('select * from memberships where user_id = $1', [user.id]))[0];
  if (!m || !['active', 'completed'].includes(m.status)) throw new HttpError(403, 'Progress is saved once you are an active member.');
  const row = (await deps.db.query('select snapshot, stage_index from progress where user_id = $1', [user.id]))[0];
  const before = normalizeSnapshot(row ? (typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : row.snapshot) : {});
  const merged = mergeSnapshots(before, rawSnapshot);
  const changed = JSON.stringify(merged) !== JSON.stringify(before);
  const reviews = await reviewMap(deps, user.id);
  const evaluation = m.path_id ? evaluatePath(m.path_id, merged, reviews) : null;
  const prevStage = row?.stage_index ?? 0;
  const stage = evaluation?.currentIndex ?? 0;
  if (changed || !row) {
    await deps.db.query(
      `insert into progress (user_id, snapshot, stage_index, updated_at, last_activity_at) values ($1, $2, $3, now(), now())
       on conflict (user_id) do update set snapshot = $2, stage_index = $3, updated_at = now(), last_activity_at = now()`,
      [user.id, JSON.stringify(merged), stage],
    );
    const diff = describeDiff(before, merged);
    if (diff) await logActivity(deps, user.id, 'progress', diff);
  }
  if (evaluation) await afterStageChange(deps, user.id, m, evaluation, prevStage);
  return getMe(deps, user);
}

async function afterStageChange(deps, userId, membership, evaluation, prevStage) {
  const stage = evaluation.currentIndex;
  if (stage <= prevStage) return;
  await deps.db.query('update progress set stage_index = $2 where user_id = $1', [userId, stage]);
  for (let i = prevStage; i < stage; i++) await logActivity(deps, userId, 'stage_completed', { stage: evaluation.stages[i].title });
  if (evaluation.complete) {
    await deps.db.query(`update memberships set status = 'completed' where user_id = $1`, [userId]);
    await logActivity(deps, userId, 'path_completed', { path: evaluation.pathName });
    await addReminder(deps, userId, 'path_completed', `You finished the ${evaluation.pathName} path. Outstanding work.`, false);
  } else {
    await addReminder(deps, userId, 'stage', `You finished ${evaluation.stages[stage - 1].title}. Next: ${evaluation.stages[stage].title}.`, false);
  }
}

function describeDiff(a, b) {
  const lessons = Object.keys(b.completedLessons).filter((k) => !a.completedLessons[k]);
  const quizzes = Object.keys(b.scores).filter((k) => (a.scores[k]?.best ?? -1) < b.scores[k].best).map((k) => `${k} ${b.scores[k].best}/${b.scores[k].total}`);
  const bosses = Object.keys(b.bossScores).filter((k) => (a.bossScores[k] ?? -1) < b.bossScores[k]).map((k) => `${k} ${b.bossScores[k]}/10`);
  const labs = Object.keys(b.labs).filter((k) => (a.labs[k]?.length ?? 0) < b.labs[k].length);
  const modules = b.mfg.learned.filter((k) => !a.mfg.learned.includes(k));
  const cards = b.totalCardsReviewed - a.totalCardsReviewed;
  const saved = b.savedProjects.filter((p) => !a.savedProjects.includes(p));
  const out = {};
  if (lessons.length) out.lessons = lessons;
  if (quizzes.length) out.quizzes = quizzes;
  if (bosses.length) out.bosses = bosses;
  if (labs.length) out.labs = labs;
  if (modules.length) out.modules = modules;
  if (cards > 0) out.cards = cards;
  if (saved.length) out.saved = saved;
  return Object.keys(out).length ? out : null;
}

export async function requestReview(deps, user, { reviewId, message }) {
  const m = (await deps.db.query('select * from memberships where user_id = $1', [user.id]))[0];
  const path = m?.path_id && PATH_BY_ID[m.path_id];
  const req = path?.stages.flatMap((s) => s.requirements).find((r) => r.type === 'review' && r.id === reviewId);
  if (!req) throw new HttpError(400, 'That checkpoint is not part of your path.');
  const msg = text(message, 1500);
  if (msg.length < 10) throw new HttpError(400, 'Tell us what you built or link to it, in a sentence or two.');
  await deps.db.query(
    `insert into reviews (user_id, review_id, status, message, updated_at) values ($1, $2, 'requested', $3, now())
     on conflict (user_id, review_id) do update set status = case when reviews.status = 'approved' then 'approved' else 'requested' end, message = $3, updated_at = now()`,
    [user.id, reviewId, msg],
  );
  await logActivity(deps, user.id, 'review_requested', { reviewId, label: req.label });
  if (deps.adminEmails.length) {
    await deps.send({
      to: deps.adminEmails,
      subject: `Checkpoint ready for review: ${user.name ?? user.email}`,
      html: emailHtml({ heading: 'A member asked for a checkpoint review', paragraphs: [`${user.name ?? user.email}: ${req.label}.`, `“${msg.slice(0, 400)}”`], action: { label: 'Open the admin dashboard', url: `${deps.siteUrl}/admin` } }),
    });
  }
  return getMe(deps, user);
}

export async function setTaskDone(deps, user, { taskId, done }) {
  const rows = await deps.db.query(
    `update tasks set status = $3, completed_at = case when $3 = 'done' then now() else null end where id = $1 and user_id = $2 returning id, title`,
    [taskId, user.id, done ? 'done' : 'open'],
  );
  if (!rows.length) throw new HttpError(404, 'That task was not found.');
  if (done) await logActivity(deps, user.id, 'task_done', { title: rows[0].title });
  return getMe(deps, user);
}

export async function markRemindersRead(deps, user) {
  await deps.db.query('update reminders set read_at = now() where user_id = $1 and read_at is null', [user.id]);
  return getMe(deps, user);
}

export async function saveSettings(deps, user, { emailReminders }) {
  await deps.db.query('update memberships set email_reminders = $2 where user_id = $1', [user.id, !!emailReminders]);
  return getMe(deps, user);
}

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

export async function listApplications(deps, status = 'pending') {
  const where = ['pending', 'approved', 'denied'].includes(status) ? 'where a.status = $1' : 'where $1::text is not null';
  const rows = await deps.db.query(
    `select a.id, a.status, a.answers, a.submitted_at, a.decided_at, a.decided_by, a.decision_note, u.email, u.id as user_id
     from applications a join users u on u.id = a.user_id ${where} order by a.submitted_at ${status === 'pending' ? 'asc' : 'desc'} limit 200`,
    [status],
  );
  return rows.map((r) => ({
    id: String(r.id),
    userId: r.user_id,
    email: r.email,
    status: r.status,
    answers: typeof r.answers === 'string' ? JSON.parse(r.answers) : r.answers,
    submittedAt: iso(r.submitted_at),
    decidedAt: iso(r.decided_at),
    decidedBy: r.decided_by,
    decisionNote: r.decision_note,
  }));
}

/** One row per member with the signals that need a human. */
export async function listMembers(deps) {
  const now = deps.now();
  const rows = await deps.db.query(
    `select m.*, u.email, u.name, u.last_seen_at, p.snapshot, p.last_activity_at,
       (select count(*) from tasks t where t.user_id = m.user_id and t.status = 'open' and t.due_date < current_date) as overdue,
       (select count(*) from tasks t where t.user_id = m.user_id and t.status = 'open') as open_tasks
     from memberships m join users u on u.id = m.user_id left join progress p on p.user_id = m.user_id
     order by u.name nulls last, u.email`,
  );
  const reviewRows = await deps.db.query(`select user_id, review_id, status, message, note, updated_at from reviews`);
  const byUser = {};
  for (const r of reviewRows) (byUser[r.user_id] ??= {})[r.review_id] = { status: r.status, message: r.message, note: r.note, updatedAt: iso(r.updated_at) };
  return rows.map((m) => {
    const reviews = byUser[m.user_id] ?? {};
    const snapshot = m.snapshot ? (typeof m.snapshot === 'string' ? JSON.parse(m.snapshot) : m.snapshot) : {};
    const evaluation = m.path_id && m.status !== 'approved' ? evaluatePath(m.path_id, snapshot, reviews) : null;
    const p = evaluation
      ? pace({ pathId: m.path_id, startDate: dateOnly(m.start_date), weeklyHours: m.weekly_hours, currentIndex: evaluation.currentIndex, stageCount: evaluation.stages.length, now: now.getTime() })
      : null;
    const lastActivityAt = iso(m.last_activity_at ?? m.onboarded_at);
    const inactiveDays = daysSince(lastActivityAt, now.getTime());
    const reviewRequests = Object.values(reviews).filter((r) => r.status === 'requested').length;
    const flags = [];
    if (m.status === 'approved' && daysSince(iso(m.created_at), now.getTime()) >= 3) flags.push('not-onboarded');
    if (m.status === 'active' && p?.status === 'behind') flags.push('behind');
    if (m.status === 'active' && inactiveDays !== null && inactiveDays >= 7) flags.push('stalled');
    if (reviewRequests) flags.push('review');
    if (Number(m.overdue) > 0) flags.push('overdue');
    return {
      userId: m.user_id,
      email: m.email,
      name: m.name,
      status: m.status,
      pathId: m.path_id,
      pathName: PATH_BY_ID[m.path_id]?.name ?? null,
      weeklyHours: m.weekly_hours,
      startDate: dateOnly(m.start_date),
      stageIndex: evaluation?.currentIndex ?? null,
      stageCount: evaluation?.stages.length ?? null,
      stageTitle: evaluation?.current?.title ?? (evaluation?.complete ? 'Complete' : null),
      percent: evaluation?.percent ?? 0,
      pace: p,
      lastActivityAt,
      inactiveDays,
      openTasks: Number(m.open_tasks),
      overdueTasks: Number(m.overdue),
      reviewRequests,
      flags,
    };
  });
}

export async function memberDetail(deps, userId) {
  const user = (await deps.db.query('select id, email, name, created_at, last_seen_at from users where id = $1', [userId]))[0];
  if (!user) throw new HttpError(404, 'Member not found.');
  const membership = (await deps.db.query('select * from memberships where user_id = $1', [userId]))[0];
  const applications = (await listApplications(deps, 'all')).filter((a) => a.userId === userId);
  const s = membership ? await standing(deps, userId, membership, deps.now()) : null;
  const tasks = (await deps.db.query('select * from tasks where user_id = $1 order by status, due_date nulls last, created_at desc', [userId])).map(taskView);
  const activity = await deps.db.query('select id, kind, detail, private, created_at from activity where user_id = $1 order by created_at desc limit 80', [userId]);
  const reminders = await deps.db.query('select id, kind, message, emailed, created_at, read_at from reminders where user_id = $1 order by created_at desc limit 30', [userId]);
  return {
    user: { id: user.id, email: user.email, name: user.name, joinedAt: iso(user.created_at), lastSeenAt: iso(user.last_seen_at) },
    membership: membershipView(membership),
    application: applications[0] ?? null,
    progress: s ? { evaluation: s.evaluation, pace: s.pace, lastActivityAt: s.lastActivityAt, reviews: s.reviews, snapshot: s.snapshot } : null,
    tasks,
    activity: activity.map((a) => ({ id: String(a.id), kind: a.kind, detail: typeof a.detail === 'string' ? JSON.parse(a.detail) : a.detail, private: a.private, createdAt: iso(a.created_at) })),
    reminders: reminders.map((r) => ({ id: String(r.id), kind: r.kind, message: r.message, emailed: r.emailed, createdAt: iso(r.created_at), read: !!r.read_at })),
  };
}

export async function addTask(deps, admin, { userId, title, details, dueDate }) {
  const t = text(title, 160);
  if (t.length < 3) throw new HttpError(400, 'Give the task a short title.');
  const due = /^\d{4}-\d{2}-\d{2}$/.test(dueDate ?? '') ? dueDate : null;
  const exists = (await deps.db.query('select 1 from memberships where user_id = $1', [userId]))[0];
  if (!exists) throw new HttpError(404, 'Member not found.');
  await deps.db.query('insert into tasks (user_id, title, details, due_date, created_by) values ($1, $2, $3, $4, $5)', [userId, t, text(details, 1000) || null, due, admin.email]);
  await addReminder(deps, userId, 'task_added', `New task from Kamitron: ${t}${due ? ` (due ${humanDate(due)})` : ''}.`, true);
  return memberDetail(deps, userId);
}

export async function decideReview(deps, admin, { userId, reviewId, status, note }) {
  if (!['approved', 'changes'].includes(status)) throw new HttpError(400, 'Choose approve or ask for changes.');
  const m = (await deps.db.query('select * from memberships where user_id = $1', [userId]))[0];
  const req = m?.path_id && PATH_BY_ID[m.path_id]?.stages.flatMap((s) => s.requirements).find((r) => r.type === 'review' && r.id === reviewId);
  if (!req) throw new HttpError(400, 'That checkpoint is not part of this member’s path.');
  const cleanNote = text(note, 1000) || null;
  await deps.db.query(
    `insert into reviews (user_id, review_id, status, note, updated_at) values ($1, $2, $3, $4, now())
     on conflict (user_id, review_id) do update set status = $3, note = $4, updated_at = now()`,
    [userId, reviewId, status, cleanNote],
  );
  await logActivity(deps, userId, status === 'approved' ? 'review_approved' : 'review_changes', { reviewId, by: admin.email, note: cleanNote });
  await addReminder(
    deps,
    userId,
    'review',
    status === 'approved' ? `Checkpoint approved: ${req.label}.${cleanNote ? ` ${cleanNote}` : ''}` : `Kamitron asked for changes on “${req.label}”.${cleanNote ? ` ${cleanNote}` : ''}`,
    true,
  );
  const prog = (await deps.db.query('select snapshot, stage_index from progress where user_id = $1', [userId]))[0];
  if (prog && m.status !== 'approved') {
    const evaluation = evaluatePath(m.path_id, typeof prog.snapshot === 'string' ? JSON.parse(prog.snapshot) : prog.snapshot, await reviewMap(deps, userId));
    await afterStageChange(deps, userId, m, evaluation, prog.stage_index);
  }
  return memberDetail(deps, userId);
}

export async function sendNudge(deps, admin, { userId, message }) {
  const msg = text(message, 600);
  if (msg.length < 3) throw new HttpError(400, 'Write a short message.');
  await addReminder(deps, userId, 'admin', msg, true, admin.email);
  return memberDetail(deps, userId);
}

export async function addNote(deps, admin, { userId, note }) {
  const n = text(note, 1500);
  if (n.length < 2) throw new HttpError(400, 'Write a note.');
  await logActivity(deps, userId, 'admin_note', { by: admin.email, note: n }, true);
  return memberDetail(deps, userId);
}

export async function updateMembership(deps, admin, { userId, status, pathId }) {
  const m = (await deps.db.query('select * from memberships where user_id = $1', [userId]))[0];
  if (!m) throw new HttpError(404, 'Member not found.');
  if (status && !['active', 'paused'].includes(status)) throw new HttpError(400, 'Status must be active or paused.');
  if (pathId && !PATH_BY_ID[pathId]) throw new HttpError(400, 'Unknown path.');
  if (status === 'active' && !m.onboarded_at) throw new HttpError(409, 'This member has not finished onboarding yet.');
  await deps.db.query('update memberships set status = coalesce($2, status), path_id = coalesce($3, path_id) where user_id = $1', [userId, status || null, pathId || null]);
  await logActivity(deps, userId, 'membership_updated', { by: admin.email, status: status || undefined, pathId: pathId || undefined });
  if (pathId && pathId !== m.path_id) await addReminder(deps, userId, 'path_changed', `Your path is now ${PATH_BY_ID[pathId].name}.`, true);
  return memberDetail(deps, userId);
}

export async function overview(deps) {
  const members = await listMembers(deps);
  const pending = Number((await deps.db.query(`select count(*) as n from applications where status = 'pending'`))[0].n);
  const byPath = {};
  for (const m of members.filter((x) => x.pathId && x.status !== 'approved')) {
    const p = (byPath[m.pathId] ??= { pathId: m.pathId, name: m.pathName, members: 0, stages: {} });
    p.members++;
    const key = m.stageTitle ?? 'Not started';
    p.stages[key] = (p.stages[key] ?? 0) + 1;
  }
  return {
    pendingApplications: pending,
    members: members.length,
    active: members.filter((m) => m.status === 'active').length,
    completed: members.filter((m) => m.status === 'completed').length,
    awaitingOnboarding: members.filter((m) => m.status === 'approved').length,
    needsAttention: members.filter((m) => m.flags.length).length,
    reviewRequests: members.reduce((a, m) => a + m.reviewRequests, 0),
    byPath: Object.values(byPath),
  };
}

/* ------------------------------------------------------------------ */
/* Reminders                                                           */
/* ------------------------------------------------------------------ */

export async function logActivity(deps, userId, kind, detail, isPrivate = false) {
  await deps.db.query('insert into activity (user_id, kind, detail, private) values ($1, $2, $3, $4)', [userId, kind, detail ? JSON.stringify(detail) : null, isPrivate]);
}

/** Add an in-portal reminder, and email it when asked to and the member allows it. */
export async function addReminder(deps, userId, kind, message, email, from) {
  let emailed = false;
  if (email) {
    const who = (await deps.db.query('select u.email, u.name, m.email_reminders from users u left join memberships m on m.user_id = u.id where u.id = $1', [userId]))[0];
    if (who && who.email_reminders !== false) {
      const r = await deps.send({
        to: who.email,
        subject: kind === 'admin' ? 'A message from Kamitron' : 'Your Ogun Forge Academy path',
        html: emailHtml({
          heading: kind === 'admin' ? 'A message from Kamitron' : 'A note on your path',
          paragraphs: [message],
          action: { label: 'Open your portal', url: `${deps.siteUrl}/portal` },
          footer: 'You can turn reminder emails off in your portal settings.',
        }),
        replyTo: from,
      });
      emailed = !!r?.sent;
    }
  }
  await deps.db.query('insert into reminders (user_id, kind, message, emailed) values ($1, $2, $3, $4)', [userId, kind, message, emailed]);
  return emailed;
}

/** Was this member sent any of these kinds of reminder in the last few days? */
async function recentlyReminded(deps, userId, kinds, days) {
  const list = Array.isArray(kinds) ? kinds : [kinds];
  const r = await deps.db.query(`select 1 from reminders where user_id = $1 and kind = any($2::text[]) and created_at > now() - ($3 || ' days')::interval limit 1`, [userId, list, String(days)]);
  return r.length > 0;
}

/** The daily accountability check. Returns what it did. */
export async function runReminders(deps) {
  const members = await listMembers(deps);
  const sent = [];
  for (const m of members) {
    const first = (m.name || '').split(' ')[0] || 'there';
    if (m.status === 'approved' && m.flags.includes('not-onboarded') && !(await recentlyReminded(deps, m.userId, 'onboard', 7))) {
      await addReminder(deps, m.userId, 'onboard', `Hi ${first}, your place in the academy is ready. Onboarding takes about three minutes.`, true);
      sent.push([m.userId, 'onboard']);
      continue;
    }
    if (m.status !== 'active') continue;
    // One progress nudge a week at most, whether the member is stalled or behind.
    const nudgedThisWeek = await recentlyReminded(deps, m.userId, ['stalled', 'behind'], 7);
    if (nudgedThisWeek) {
      // fall through to task reminders
    } else if (m.flags.includes('stalled')) {
      await addReminder(deps, m.userId, 'stalled', `Hi ${first}, it has been ${m.inactiveDays} days since your last session. Your next step is waiting in ${m.stageTitle}.`, true);
      sent.push([m.userId, 'stalled']);
    } else if (m.flags.includes('behind')) {
      await addReminder(
        deps,
        m.userId,
        'behind',
        `Hi ${first}, you are ${m.pace.stagesBehind} stage${m.pace.stagesBehind > 1 ? 's' : ''} behind your plan. One focused session on ${m.stageTitle} gets you moving again, or change your weekly hours in the portal.`,
        true,
      );
      sent.push([m.userId, 'behind']);
    }
    const due = await deps.db.query(`select id, title, due_date from tasks where user_id = $1 and status = 'open' and due_date is not null and due_date <= current_date + 1`, [m.userId]);
    for (const t of due) {
      const kind = `task:${t.id}`;
      if (await recentlyReminded(deps, m.userId, kind, 3)) continue;
      const overdue = dateOnly(t.due_date) < dateOnly(deps.now());
      await addReminder(deps, m.userId, kind, `${overdue ? 'Overdue' : 'Due soon'}: ${t.title} (due ${humanDate(t.due_date)}).`, true);
      sent.push([m.userId, kind]);
    }
  }
  const o = await overview(deps);
  if (deps.adminEmails.length && (o.pendingApplications || o.reviewRequests || o.needsAttention)) {
    await deps.send({
      to: deps.adminEmails,
      subject: `Kamitron daily: ${o.pendingApplications} applications, ${o.needsAttention} members need attention`,
      html: emailHtml({
        heading: 'Your daily academy check',
        paragraphs: [
          `${o.pendingApplications} application${o.pendingApplications === 1 ? '' : 's'} waiting for a decision.`,
          `${o.reviewRequests} checkpoint review${o.reviewRequests === 1 ? '' : 's'} requested.`,
          `${o.needsAttention} member${o.needsAttention === 1 ? '' : 's'} behind, stalled or overdue. ${sent.length} reminder${sent.length === 1 ? '' : 's'} sent today.`,
        ],
        action: { label: 'Open the admin dashboard', url: `${deps.siteUrl}/admin` },
      }),
    });
  }
  return { reminders: sent.length, overview: o };
}
