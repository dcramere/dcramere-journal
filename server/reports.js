// Rapporten per klant bijhouden: afgeronde weken en maanden worden berekend zodra er trades in zitten
// en opnieuw berekend als er later nog trades bijkomen of verdwijnen.
import { REPORT_VERSION, buildReport, lastCompletedPeriods } from "../src/lib/report.js";
import { DEFAULT_TZ } from "../src/lib/model.js";
import { addDays, parseDate, todayInTz, wallToEpoch } from "../src/lib/tz.js";
import { query } from "./db.js";
import { loadJournal } from "./mappers.js";
import { loadAiFor } from "./ai.js";

const WEEKS = 4;
const MONTHS = 3;

function validTimezone(tz) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TZ;
  }
}

// [begin, einde) van een periode in milliseconden, in de tijdzone van de gebruiker.
function bounds(period, tz) {
  const a = parseDate(period.start);
  const b = parseDate(addDays(period.end, 1));
  return [wallToEpoch(a.y, a.mo, a.d, 0, 0, 0, tz), wallToEpoch(b.y, b.mo, b.d, 0, 0, 0, tz)];
}

const mapReport = (r) => ({
  id: r.id,
  accountId: r.account_id,
  kind: r.kind,
  periodKey: r.period_key,
  periodStart: r.period_start,
  periodEnd: r.period_end,
  data: r.data,
  createdAt: Number(r.created_at),
});

// Elk account krijgt zijn eigen rapporten: trades van verschillende accounts worden niet opgeteld.
export async function ensureReports(userId) {
  const [row] = await query(`SELECT settings->>'timezone' AS tz FROM user_settings WHERE user_id = $1::uuid`, [userId]);
  const tz = validTimezone(row?.tz || DEFAULT_TZ);
  const today = todayInTz(tz);
  const periods = [
    ...lastCompletedPeriods("week", WEEKS, today).map((p) => ({ kind: "week", ...p })),
    ...lastCompletedPeriods("month", MONTHS, today).map((p) => ({ kind: "month", ...p })),
  ];
  const ranges = periods.map((p) => bounds(p, tz));
  const from = Math.min(...ranges.map((r) => r[0]));
  const to = Math.max(...ranges.map((r) => r[1]));

  const accountIds = (await query(`SELECT id FROM accounts WHERE user_id = $1::uuid`, [userId])).map((r) => r.id);
  // Rapporten van accounts die niet meer bestaan, verdwijnen.
  await query(`DELETE FROM reports WHERE user_id = $1::uuid AND NOT (account_id = ANY($2::text[]))`, [userId, accountIds]);

  const closed = (
    await query(`SELECT account_id, closed_at FROM trades WHERE user_id = $1::uuid AND closed_at >= $2::bigint AND closed_at < $3::bigint`, [userId, from, to])
  ).map((r) => ({ account: r.account_id, ms: Number(r.closed_at) }));
  const existing = new Map(
    (
      await query(`SELECT account_id, kind, period_key, (data->'kpis'->>'trades')::int AS n, (data->>'version')::int AS v FROM reports WHERE user_id = $1::uuid`, [userId])
    ).map((r) => [`${r.account_id}:${r.kind}:${r.period_key}`, { n: Number(r.n), v: Number(r.v) }])
  );

  const rebuild = [];
  for (const accountId of accountIds) {
    periods.forEach((p, i) => {
      const [a, b] = ranges[i];
      const count = closed.filter((c) => c.account === accountId && c.ms >= a && c.ms < b).length;
      const known = existing.get(`${accountId}:${p.kind}:${p.key}`);
      if (count > 0 && (!known || known.n !== count || known.v !== REPORT_VERSION)) rebuild.push({ accountId, ...p });
      if (count === 0 && known) rebuild.push({ accountId, drop: true, ...p });
    });
  }
  for (const p of rebuild.filter((x) => x.drop)) {
    await query(`DELETE FROM reports WHERE user_id = $1::uuid AND account_id = $2 AND kind = $3 AND period_key = $4`, [userId, p.accountId, p.kind, p.key]);
  }
  const todo = rebuild.filter((x) => !x.drop);
  if (!todo.length) return;

  const { accounts, trades } = await loadJournal(query, userId);
  for (const p of todo) {
    const account = accounts.find((x) => x.id === p.accountId);
    if (!account) continue;
    const data = buildReport({ trades: trades.filter((t) => t.accountId === p.accountId), accounts: [account], tz, kind: p.kind, start: p.start, end: p.end });
    if (!data) continue;
    await query(
      `INSERT INTO reports (user_id, account_id, kind, period_key, period_start, period_end, data, created_at)
       VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::jsonb, $8::bigint)
       ON CONFLICT (user_id, account_id, kind, period_key) DO UPDATE SET data = EXCLUDED.data, created_at = EXCLUDED.created_at`,
      [userId, p.accountId, p.kind, p.key, p.start, p.end, JSON.stringify(data), Date.now()]
    );
  }
}

export async function listReports(userId) {
  const rows = await query(
    `SELECT id, account_id, kind, period_key, period_start, period_end, data, created_at FROM reports
     WHERE user_id = $1::uuid ORDER BY period_start DESC, kind, account_id LIMIT 200`,
    [userId]
  );
  const reports = rows.map(mapReport);
  const ai = await loadAiFor(userId, reports);
  return reports.map((r) => ({ ...r, ai: ai[`${r.accountId}:${r.kind}:${r.periodKey}`] || {} }));
}

export async function ensureAllReports() {
  const users = await query(`SELECT id FROM users WHERE status = 'active' AND role = 'client' ORDER BY created_at LIMIT 1000`);
  for (const u of users) await ensureReports(u.id);
  return users.length;
}

// Het nieuwste weekrapport per klant en per account, voor het beheerdersdashboard.
export async function latestWeekly() {
  await ensureAllReports();
  const rows = await query(
    `SELECT DISTINCT ON (r.user_id, r.account_id) r.user_id, u.name, u.email, a.name AS account_name, a.type AS account_type,
            r.id, r.account_id, r.kind, r.period_key, r.period_start, r.period_end, r.data, r.created_at
     FROM reports r JOIN users u ON u.id = r.user_id LEFT JOIN accounts a ON a.user_id = r.user_id AND a.id = r.account_id
     WHERE r.kind = 'week' AND u.status = 'active' AND u.role = 'client'
     ORDER BY r.user_id, r.account_id, r.period_start DESC`
  );
  return rows
    .map((r) => ({ user: { id: r.user_id, name: r.name, email: r.email }, account: { id: r.account_id, name: r.account_name || "", type: r.account_type || "" }, report: mapReport(r) }))
    .sort((a, b) =>
      a.report.periodStart < b.report.periodStart ? 1 : a.report.periodStart > b.report.periodStart ? -1 : a.user.name.localeCompare(b.user.name) || a.account.name.localeCompare(b.account.name)
    );
}
