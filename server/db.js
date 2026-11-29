// Database access. Production uses Neon's serverless driver over HTTP; the
// tests pass in an in-memory Postgres (PGlite) with the same query() shape.

const MIGRATIONS = [
  // v1: membership, applications, progress, accountability
  `
  create table if not exists users (
    id text primary key,
    email text not null,
    name text,
    created_at timestamptz not null default now(),
    last_seen_at timestamptz,
    profile_checked_at timestamptz
  );
  create table if not exists applications (
    id bigserial primary key,
    user_id text not null references users(id) on delete cascade,
    status text not null check (status in ('pending', 'approved', 'denied')),
    answers jsonb not null,
    submitted_at timestamptz not null default now(),
    decided_at timestamptz,
    decided_by text,
    decision_note text
  );
  create index if not exists applications_status_idx on applications (status, submitted_at);
  create unique index if not exists applications_one_pending on applications (user_id) where status = 'pending';
  create table if not exists memberships (
    user_id text primary key references users(id) on delete cascade,
    status text not null default 'approved' check (status in ('approved', 'active', 'paused', 'completed')),
    path_id text,
    goal text,
    weekly_hours int,
    experience text,
    start_date date,
    onboarded_at timestamptz,
    email_reminders boolean not null default true,
    created_at timestamptz not null default now()
  );
  create table if not exists progress (
    user_id text primary key references users(id) on delete cascade,
    snapshot jsonb not null,
    stage_index int not null default 0,
    updated_at timestamptz not null default now(),
    last_activity_at timestamptz
  );
  create table if not exists reviews (
    user_id text not null references users(id) on delete cascade,
    review_id text not null,
    status text not null check (status in ('requested', 'approved', 'changes')),
    message text,
    note text,
    updated_at timestamptz not null default now(),
    primary key (user_id, review_id)
  );
  create table if not exists tasks (
    id bigserial primary key,
    user_id text not null references users(id) on delete cascade,
    title text not null,
    details text,
    due_date date,
    status text not null default 'open' check (status in ('open', 'done')),
    created_by text,
    created_at timestamptz not null default now(),
    completed_at timestamptz
  );
  create index if not exists tasks_user_idx on tasks (user_id, status);
  create table if not exists activity (
    id bigserial primary key,
    user_id text not null references users(id) on delete cascade,
    kind text not null,
    detail jsonb,
    private boolean not null default false,
    created_at timestamptz not null default now()
  );
  create index if not exists activity_user_idx on activity (user_id, created_at desc);
  create table if not exists reminders (
    id bigserial primary key,
    user_id text not null references users(id) on delete cascade,
    kind text not null,
    message text not null,
    emailed boolean not null default false,
    created_at timestamptz not null default now(),
    read_at timestamptz
  );
  create index if not exists reminders_user_idx on reminders (user_id, created_at desc);
  `,
];

/** Split a migration into statements (none of ours contain semicolons in strings). */
function statements(sql) {
  return sql.split(';').map((s) => s.trim()).filter(Boolean);
}

let migrated = null;

/** Apply any migrations this database has not seen. Safe to call on every cold start. */
export async function ensureSchema(db) {
  if (!migrated) {
    migrated = (async () => {
      await db.query('create table if not exists k_migrations (version int primary key, applied_at timestamptz not null default now())');
      const done = new Set((await db.query('select version from k_migrations')).map((r) => r.version));
      for (let i = 0; i < MIGRATIONS.length; i++) {
        const version = i + 1;
        if (done.has(version)) continue;
        for (const stmt of statements(MIGRATIONS[i])) await db.query(stmt);
        await db.query('insert into k_migrations (version) values ($1) on conflict do nothing', [version]);
      }
    })().catch((err) => {
      migrated = null;
      throw err;
    });
  }
  return migrated;
}

/** For tests: forget that the schema was applied (each test gets a fresh database). */
export function resetSchemaCache() {
  migrated = null;
}

let neonDb = null;

/** The production database, from the DATABASE_URL that Vercel's Neon integration sets. */
export async function productionDb() {
  if (neonDb) return neonDb;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) return null;
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(url);
  neonDb = { query: (text, params = []) => sql.query(text, params) };
  return neonDb;
}

/** Wrap a PGlite instance so it matches the production query() shape. */
export function pgliteDb(pg) {
  return { query: async (text, params = []) => (await pg.query(text, params)).rows };
}
