// Migraties draaien tijdens de build (scripts/migrate.mjs) en in dev/tests.
// Voeg nieuwe migraties onderaan toe; pas bestaande nooit aan.
// Accounts waarin alleen TradeNation-bestanden zijn geïmporteerd, met de tijdzone van dat journal.
const TRADENATION_ACCOUNTS = `tn AS (
  SELECT s.user_id, i->>'accountId' AS account_id, COALESCE(NULLIF(s.settings->>'timezone', ''), 'America/New_York') AS tz
  FROM user_settings s, jsonb_array_elements(COALESCE(s.settings->'imports', '[]'::jsonb)) AS i
  GROUP BY 1, 2, 3
  HAVING bool_and(i->>'format' = 'TradeNation')
)`;

export const MIGRATIONS = [
  {
    id: "001_init",
    statements: [
      `CREATE TABLE IF NOT EXISTS users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL UNIQUE,
        name text NOT NULL,
        password_hash text NOT NULL,
        role text NOT NULL DEFAULT 'client' CHECK (role IN ('client','admin')),
        status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
        consent_at bigint,
        created_at bigint NOT NULL,
        last_login_at bigint
      )`,
      `CREATE TABLE IF NOT EXISTS sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash text NOT NULL UNIQUE,
        user_agent text,
        created_at bigint NOT NULL,
        expires_at bigint NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id)`,
      `CREATE TABLE IF NOT EXISTS accounts (
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id text NOT NULL,
        name text NOT NULL,
        broker text NOT NULL DEFAULT '',
        type text NOT NULL,
        start_balance double precision NOT NULL DEFAULT 0,
        risk_mode text NOT NULL,
        risk_unit text NOT NULL,
        risk_value double precision NOT NULL DEFAULT 0,
        commission double precision NOT NULL DEFAULT 0,
        adjustments jsonb NOT NULL DEFAULT '[]',
        created_at bigint NOT NULL,
        PRIMARY KEY (user_id, id)
      )`,
      `CREATE TABLE IF NOT EXISTS trades (
        user_id uuid NOT NULL,
        id text NOT NULL,
        account_id text NOT NULL,
        symbol text NOT NULL,
        direction text NOT NULL,
        qty double precision NOT NULL,
        entry_price double precision,
        exit_price double precision,
        opened_at bigint NOT NULL,
        closed_at bigint NOT NULL,
        pnl double precision NOT NULL,
        fees double precision NOT NULL DEFAULT 0,
        r double precision,
        setup text NOT NULL DEFAULT '',
        mood text NOT NULL DEFAULT '',
        lesson text NOT NULL DEFAULT '',
        has_screenshot boolean NOT NULL DEFAULT false,
        source text NOT NULL DEFAULT 'manual',
        fills integer,
        position_size text NOT NULL DEFAULT '',
        created_at bigint NOT NULL,
        updated_at bigint NOT NULL,
        PRIMARY KEY (user_id, id),
        FOREIGN KEY (user_id, account_id) REFERENCES accounts(user_id, id) ON DELETE CASCADE
      )`,
      `CREATE INDEX IF NOT EXISTS trades_user_closed_idx ON trades(user_id, closed_at)`,
      `CREATE TABLE IF NOT EXISTS screenshots (
        user_id uuid NOT NULL,
        trade_id text NOT NULL,
        data text NOT NULL,
        PRIMARY KEY (user_id, trade_id),
        FOREIGN KEY (user_id, trade_id) REFERENCES trades(user_id, id) ON DELETE CASCADE
      )`,
      `CREATE TABLE IF NOT EXISTS user_settings (
        user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        settings jsonb NOT NULL DEFAULT '{}',
        updated_at bigint NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS audit_log (
        id bigserial PRIMARY KEY,
        actor_id uuid REFERENCES users(id) ON DELETE SET NULL,
        target_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        action text NOT NULL,
        created_at bigint NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS audit_target_idx ON audit_log(target_user_id, created_at DESC)`,
      `CREATE TABLE IF NOT EXISTS rate_limits (
        key text PRIMARY KEY,
        window_start bigint NOT NULL,
        count integer NOT NULL
      )`,
    ],
  },
  {
    id: "002_password_resets",
    statements: [
      `CREATE TABLE IF NOT EXISTS password_resets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        token_hash text NOT NULL UNIQUE,
        created_at bigint NOT NULL,
        expires_at bigint NOT NULL,
        used_at bigint
      )`,
      `CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets(user_id)`,
    ],
  },
  {
    id: "003_reports",
    statements: [
      `CREATE TABLE IF NOT EXISTS reports (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind text NOT NULL CHECK (kind IN ('week','month')),
        period_key text NOT NULL,
        period_start text NOT NULL,
        period_end text NOT NULL,
        data jsonb NOT NULL,
        created_at bigint NOT NULL,
        UNIQUE (user_id, kind, period_key)
      )`,
      `CREATE INDEX IF NOT EXISTS reports_user_idx ON reports(user_id, period_start DESC)`,
    ],
  },
  {
    id: "004_report_ai",
    statements: [
      `CREATE TABLE IF NOT EXISTS report_ai (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind text NOT NULL CHECK (kind IN ('week','month')),
        period_key text NOT NULL,
        lang text NOT NULL CHECK (lang IN ('nl','en')),
        content jsonb NOT NULL,
        input_hash text NOT NULL,
        model text NOT NULL,
        created_at bigint NOT NULL,
        UNIQUE (user_id, kind, period_key, lang)
      )`,
    ],
  },
  {
    // Rapporten en AI-uitleg per account in plaats van over alle accounts samen. Oude rapporten worden opnieuw berekend.
    id: "005_reports_per_account",
    statements: [
      `DELETE FROM report_ai`,
      `DELETE FROM reports`,
      `ALTER TABLE reports ADD COLUMN IF NOT EXISTS account_id text NOT NULL DEFAULT ''`,
      `ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_user_id_kind_period_key_key`,
      `CREATE UNIQUE INDEX IF NOT EXISTS reports_account_period_idx ON reports(user_id, account_id, kind, period_key)`,
      `ALTER TABLE report_ai ADD COLUMN IF NOT EXISTS account_id text NOT NULL DEFAULT ''`,
      `ALTER TABLE report_ai DROP CONSTRAINT IF EXISTS report_ai_user_id_kind_period_key_lang_key`,
      `CREATE UNIQUE INDEX IF NOT EXISTS report_ai_account_period_idx ON report_ai(user_id, account_id, kind, period_key, lang)`,
    ],
  },
  {
    // Wanneer iemand de app het laatst gebruikte (niet alleen inlogde: een sessie blijft 30 dagen geldig).
    id: "006_last_seen",
    statements: [
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at bigint`,
      `UPDATE users SET last_seen_at = last_login_at WHERE last_seen_at IS NULL`,
    ],
  },
  {
    // TradeNation-bestanden staan in Londense tijd, maar werden in de gekozen journaltijdzone gelezen. Verschuif de al
    // geïmporteerde trades. De oude rij blijft in trade_fix_backup staan; emoties en notities veranderen niet.
    id: "007_tradenation_london",
    statements: [
      `CREATE TABLE IF NOT EXISTS trade_fix_backup (
         user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
         id text NOT NULL,
         fix text NOT NULL,
         row jsonb NOT NULL,
         saved_at bigint NOT NULL,
         PRIMARY KEY (user_id, id, fix)
       )`,
      // Eén statement (back-up en verschuiven samen), zodat opnieuw draaien nooit dubbel verschuift.
      `WITH ${TRADENATION_ACCOUNTS},
       saved AS (
         INSERT INTO trade_fix_backup (user_id, id, fix, row, saved_at)
         SELECT t.user_id, t.id, 'timezone', to_jsonb(t), (extract(epoch FROM now()) * 1000)::bigint
         FROM trades t JOIN tn ON tn.user_id = t.user_id AND tn.account_id = t.account_id
         WHERE t.source = 'csv'
         ON CONFLICT DO NOTHING
         RETURNING user_id, id
       )
       UPDATE trades t SET
         opened_at = round(extract(epoch FROM ((to_timestamp(t.opened_at / 1000.0) AT TIME ZONE tn.tz) AT TIME ZONE 'Europe/London')) * 1000)::bigint,
         closed_at = round(extract(epoch FROM ((to_timestamp(t.closed_at / 1000.0) AT TIME ZONE tn.tz) AT TIME ZONE 'Europe/London')) * 1000)::bigint
       FROM saved, tn
       WHERE t.user_id = saved.user_id AND t.id = saved.id AND tn.user_id = t.user_id AND tn.account_id = t.account_id`,
      // Opgeslagen rapporten zijn op de oude tijden berekend; ze worden bij het volgende bezoek opnieuw gemaakt.
      `DELETE FROM report_ai WHERE user_id IN (SELECT user_id FROM trade_fix_backup)`,
      `DELETE FROM reports WHERE user_id IN (SELECT user_id FROM trade_fix_backup)`,
    ],
  },
  {
    // Door de oude dubbelcontrole konden TradeNation-trades bij opnieuw importeren twee of drie keer binnenkomen.
    // Van identieke kopieën blijft er één (liefst die met emotie of notitie); de rest gaat naar trade_fix_backup.
    id: "008_tradenation_duplicates",
    statements: [
      `WITH ${TRADENATION_ACCOUNTS},
       ranked AS (
         SELECT t.user_id, t.id, row_number() OVER (
           PARTITION BY t.user_id, t.account_id, upper(t.symbol), t.direction, t.qty, t.opened_at, t.closed_at, t.pnl, t.entry_price, t.exit_price
           ORDER BY (t.mood <> '' OR t.setup <> '' OR t.lesson <> '' OR t.has_screenshot) DESC, t.created_at, t.id
         ) AS n
         FROM trades t JOIN tn ON tn.user_id = t.user_id AND tn.account_id = t.account_id
         WHERE t.source = 'csv'
       ),
       saved AS (
         INSERT INTO trade_fix_backup (user_id, id, fix, row, saved_at)
         SELECT t.user_id, t.id, 'duplicate', to_jsonb(t), (extract(epoch FROM now()) * 1000)::bigint
         FROM trades t JOIN ranked r ON r.user_id = t.user_id AND r.id = t.id
         WHERE r.n > 1
         ON CONFLICT DO NOTHING
         RETURNING user_id, id
       )
       DELETE FROM trades t USING saved WHERE t.user_id = saved.user_id AND t.id = saved.id`,
      `DELETE FROM report_ai WHERE user_id IN (SELECT user_id FROM trade_fix_backup)`,
      `DELETE FROM reports WHERE user_id IN (SELECT user_id FROM trade_fix_backup)`,
    ],
  },
];

// `run(text, params)` voert één statement uit en geeft rijen terug.
export async function migrate(run, log = () => {}) {
  await run(`CREATE TABLE IF NOT EXISTS _migrations (id text PRIMARY KEY, applied_at bigint NOT NULL)`, []);
  const done = new Set((await run(`SELECT id FROM _migrations`, [])).map((r) => r.id));
  let applied = 0;
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    for (const sql of m.statements) await run(sql, []);
    await run(`INSERT INTO _migrations (id, applied_at) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING`, [m.id, Date.now()]);
    log(`applied ${m.id}`);
    applied += 1;
  }
  return applied;
}
