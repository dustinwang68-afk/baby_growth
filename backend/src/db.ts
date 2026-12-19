import pg from "pg";

const { Pool, types } = pg;

// By default node-postgres parses the DATE type (OID 1082) into a JS Date
// object in the server's local timezone, which then serializes to a full
// ISO datetime string and silently shifts by a day depending on timezone.
// The frontend only ever wants the plain "YYYY-MM-DD" the column actually
// stores (baby's birthday), so keep it as the raw string.
types.setTypeParser(1082, (val: string) => val);

// Supabase (and most managed Postgres providers) require TLS but use a
// certificate that Node's default trust store won't always validate in
// every environment, so we relax verification unless the deployment opts
// into strict mode via PGSSL_REJECT_UNAUTHORIZED=true.
const useSsl = process.env.PGSSL !== "disable";
const strictSsl = process.env.PGSSL_REJECT_UNAUTHORIZED === "true";
const ssl = useSsl ? { rejectUnauthorized: strictSsl } : undefined;
const poolSize = Number(process.env.PG_POOL_MAX) || 5;

// Prefer discrete PGHOST/PGPORT/PGUSER/PGPASSWORD/PGDATABASE variables when
// present. Pasting a raw password into its own single-line field is far
// less error-prone than hand-assembling a postgresql:// URL (which also
// requires percent-encoding any special characters in the password) into a
// platform's env-var textbox — a mistake that silently produces an
// "authentication failed" error at runtime rather than a visible typo.
// DATABASE_URL remains supported for anyone who already has a full
// connection string (e.g. copied straight from Supabase).
const pgHost = process.env.PGHOST;
const connectionString = process.env.DATABASE_URL;

let poolConfig: pg.PoolConfig;
if (pgHost) {
  poolConfig = {
    host: pgHost,
    port: Number(process.env.PGPORT) || 5432,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    database: process.env.PGDATABASE || "postgres",
    ssl,
    max: poolSize,
  };
} else if (connectionString) {
  poolConfig = { connectionString, ssl, max: poolSize };
} else {
  throw new Error(
    "数据库连接未配置。请设置 PGHOST/PGUSER/PGPASSWORD/PGDATABASE（推荐），或设置 DATABASE_URL（例如 Supabase 的 Connection string）。"
  );
}

export const pool = new Pool(poolConfig);

// Every family using this app is assumed to live in China/Singapore
// (UTC+8, no DST). Used wherever the backend buckets or formats a
// timestamp by local calendar day/time — the timeline's month filter and
// day grouping, the sleep "HH:mm - HH:mm" summary, and the SET TIME ZONE
// below.
export const APP_TIMEZONE = "Asia/Shanghai";

// Without this, each new Postgres session defaults to UTC, so
// `to_char(ts, 'YYYY-MM')` and `ts::date` (used to filter "this month" /
// "this day") silently bucket by the UTC calendar day instead of the
// family's actual one: a log made right after midnight local time would
// appear to belong to the previous day/month. Setting the session
// timezone on every new connection fixes those queries at the source.
pool.on("connect", (client) => {
  client.query(`SET TIME ZONE '${APP_TIMEZONE}'`).catch(() => {
    // Non-fatal: worst case, date-bucketing queries fall back to UTC.
  });
});

export async function query<T = any>(text: string, params: any[] = []): Promise<T[]> {
  const res = await pool.query(text, params);
  return res.rows as T[];
}

export async function queryOne<T = any>(text: string, params: any[] = []): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

/**
 * Runs `fn` with a dedicated client inside a single transaction, committing
 * on success and rolling back if `fn` throws. `fn` receives a `run`
 * function scoped to that client/transaction.
 */
export async function withTransaction<T>(
  fn: (run: <R = any>(text: string, params?: any[]) => Promise<R[]>) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const run = async <R = any>(text: string, params: any[] = []) => {
      const res = await client.query(text, params);
      return res.rows as R[];
    };
    const result = await fn(run);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// ---- Migration system -------------------------------------------------
// Each migration is a plain SQL string. They run in order, once, tracked
// in the `_migrations` table, so `npm run migrate` / server boot always
// leaves the schema up to date without ever dropping data.

const migrations: { name: string; sql: string }[] = [
  {
    name: "0001_init",
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE families (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        invite_code TEXT NOT NULL UNIQUE,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE family_members (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'member',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE(family_id, user_id)
      );

      CREATE TABLE babies (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT '',
        birthday DATE,
        gender TEXT NOT NULL DEFAULT 'unknown',
        avatar_media_id TEXT,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE media (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        url TEXT NOT NULL,
        thumb_url TEXT NOT NULL,
        storage_path TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE daily_logs (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        baby_id TEXT NOT NULL REFERENCES babies(id) ON DELETE CASCADE,
        type TEXT NOT NULL, -- feeding | sleep | diaper | vaccine | medical | other
        occurred_at TIMESTAMPTZ NOT NULL,
        ended_at TIMESTAMPTZ,
        value_number DOUBLE PRECISION,
        value_text TEXT,
        note TEXT,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_daily_logs_family_time ON daily_logs(family_id, occurred_at);
      CREATE INDEX idx_daily_logs_type ON daily_logs(family_id, type);

      CREATE TABLE diaries (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        baby_id TEXT NOT NULL REFERENCES babies(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        occurred_at TIMESTAMPTZ NOT NULL,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_diaries_family_time ON diaries(family_id, occurred_at);

      CREATE TABLE diary_media (
        diary_id TEXT NOT NULL REFERENCES diaries(id) ON DELETE CASCADE,
        media_id TEXT NOT NULL REFERENCES media(id) ON DELETE CASCADE,
        PRIMARY KEY (diary_id, media_id)
      );

      CREATE TABLE comments (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        diary_id TEXT NOT NULL REFERENCES diaries(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_comments_diary ON comments(diary_id);
    `,
  },
  {
    name: "0002_milestones",
    sql: `
      CREATE TABLE milestones (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        baby_id TEXT NOT NULL REFERENCES babies(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        note TEXT,
        occurred_at TIMESTAMPTZ NOT NULL,
        media_id TEXT REFERENCES media(id) ON DELETE SET NULL,
        created_by TEXT NOT NULL REFERENCES users(id),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_milestones_family_time ON milestones(family_id, occurred_at);
    `,
  },
  {
    name: "0003_push_subscriptions",
    sql: `
      CREATE TABLE push_subscriptions (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT NOT NULL UNIQUE,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX idx_push_subscriptions_family ON push_subscriptions(family_id);
    `,
  },
  {
    name: "0004_recipe_plans",
    sql: `
      -- Distinguishes parents (who can edit the daily 辅食 recommendation)
      -- from other family members (who can only view/confirm it). The
      -- family's creator starts out as a parent by default — a sensible
      -- default for the common case, and they can grant it to others
      -- (e.g. a second parent who joined via invite code) from Settings.
      ALTER TABLE family_members ADD COLUMN is_parent BOOLEAN NOT NULL DEFAULT false;
      UPDATE family_members SET is_parent = true WHERE role = 'owner';

      -- One row per family per calendar day: a parent's override of that
      -- day's 辅食 recommendation. A day with no row here just uses the
      -- age-based default computed in code (see recipeDefaults.ts) —
      -- there's deliberately no table of the defaults themselves, since
      -- they're static reference data, not per-family state.
      CREATE TABLE recipe_plans (
        id TEXT PRIMARY KEY,
        family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
        plan_date DATE NOT NULL,
        recipe_text TEXT NOT NULL,
        updated_by TEXT NOT NULL REFERENCES users(id),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE(family_id, plan_date)
      );
    `,
  },
];

export async function runMigrations() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const { rows } = await pool.query("SELECT name FROM _migrations");
  const applied = new Set(rows.map((r: any) => r.name));

  for (const m of migrations) {
    if (applied.has(m.name)) continue;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(m.sql);
      await client.query("INSERT INTO _migrations (name) VALUES ($1)", [m.name]);
      await client.query("COMMIT");
      // eslint-disable-next-line no-console
      console.log(`[migrate] applied ${m.name}`);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
}
