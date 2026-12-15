// Weekplan (game plan): een vast plan voor de komende handelsweek, automatisch afgeleid uit je eigen trades.
// Zuiver rekenwerk zonder tekst (codes en getallen), net als report.js; gameplanText.js maakt er zinnen van.
import { summarize, groupStats } from "./metrics.js";
import { enrich } from "./model.js";
import { isoWeekKey, buildReport, weekStartOf } from "./report.js";
import { newsOn, NEWS_KINDS } from "./news.js";
import { addDays } from "./tz.js";

const BACK_WEEKS = 4; // zo ver terug zoeken we naar de laatste week met trades
const WINDOW_DAYS = 56; // het venster (8 weken) voor uren, weekdagen, limieten en nieuwsdagen
const MIN_WINDOW_TRADES = 8; // eerder zijn limieten niet betrouwbaar
const MIN_PATTERN_TRADES = 20; // eerder zeggen beste uur en beste dag niets
const MIN_GROUP = 3;
const STOP_LOSSES = 3;
const FOCUS_RULES = new Set(["worst_mood", "worst_setup", "worst_weekday", "worst_hour", "payoff_poor", "winrate_below_needed", "size_inconsistent", "size_up_after_loss", "overtrading", "loss_streak", "outlier_loss", "drawdown_deep"]);

const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Rond een bedrag af op een bruikbaar getal: 5, 10 of 50.
export function niceAmount(v) {
  const step = v < 100 ? 5 : v < 1000 ? 10 : 50;
  return Math.max(step, Math.round(v / step) * step);
}

function extremes(trades, keyFn) {
  const groups = groupStats(trades, keyFn, "R").filter((g) => g.trades >= MIN_GROUP);
  if (groups.length < 2) return { best: null, worst: null };
  const sorted = [...groups].sort((a, b) => b.expectancy - a.expectancy);
  const best = sorted[0].expectancy > 0.1 ? sorted[0] : null;
  const worst = sorted.at(-1).expectancy < -0.1 ? sorted.at(-1) : null;
  return { best, worst };
}

// today: 'YYYY-MM-DD' in de tijdzone van de gebruiker. In het weekend (za, zo) gaat het plan over de week die komt.
export function buildGamePlan({ trades, account, tz, today }) {
  const accounts = [account];
  const mine = trades.filter((t) => t.accountId === account.id);
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
  const upcoming = dow === 0 || dow === 6;
  const monday = addDays(weekStartOf(today), upcoming ? 7 : 0);
  const days = [0, 1, 2, 3, 4].map((i) => {
    const date = addDays(monday, i);
    return { date, dow: i + 1, news: newsOn(date).map((id) => ({ id, time: NEWS_KINDS[id].time })), tag: null };
  });

  // De laatste week (binnen 4 weken) met trades is de basis voor focus en regels.
  let basis = null;
  for (let i = 1; i <= BACK_WEEKS && !basis; i += 1) {
    const start = addDays(monday, -7 * i);
    const report = buildReport({ trades: mine, accounts, tz, kind: "week", start, end: addDays(start, 6) });
    if (report) basis = { start, end: addDays(start, 6), key: isoWeekKey(start), data: report };
  }

  const plan = { week: { key: isoWeekKey(monday), start: monday, end: addDays(monday, 4), upcoming }, days, basis: basis && { key: basis.key, start: basis.start, end: basis.end }, focus: null, rules: [], strengths: [], limits: null, patterns: [], newsEdge: null };
  if (!basis) return plan;

  const d = basis.data;
  plan.focus = d.focus;
  plan.strengths = d.good.slice(0, 2);
  plan.rules = [...d.improve.filter((i) => i.id !== d.focus.id && FOCUS_RULES.has(i.id)).slice(0, 2).map((i) => ({ id: i.id, p: i.p }))];
  if (d.habit && d.habit.tone === "improve" && d.focus.id !== "mood_missing") plan.rules.push({ id: "mood_missing", p: d.habit.p });

  const windowFrom = addDays(monday, -WINDOW_DAYS);
  const hist = enrich(mine, accounts, tz).filter((t) => t.day >= windowFrom && t.day < monday);
  plan.window = { trades: hist.length, from: windowFrom, to: addDays(monday, -1) };

  if (hist.length >= MIN_WINDOW_TRADES) {
    const perDay = [...hist.reduce((m, t) => m.set(t.day, (m.get(t.day) || 0) + 1), new Map()).values()];
    const sum$ = summarize(hist, "$");
    const risks = hist.map((t) => t.risk).filter((r) => r > 0);
    plan.limits = {
      maxTrades: Math.max(3, Math.ceil(median(perDay) * 1.5)),
      stopLosses: STOP_LOSSES,
      stopUsd: sum$.avgLoss ? niceAmount(sum$.avgLoss * STOP_LOSSES) : null,
      riskUsd: risks.length ? niceAmount(median(risks)) : null,
    };
  }

  if (hist.length >= MIN_PATTERN_TRADES) {
    const hours = extremes(hist, (t) => t.openHour);
    const weekdays = extremes(hist, (t) => t.dow);
    const item = (id, g, key) => ({ id, p: { [key]: g.key, n: g.trades, avgR: g.expectancy } });
    if (hours.best) plan.patterns.push(item("best_hour", hours.best, "hour"));
    if (hours.worst) plan.patterns.push(item("worst_hour", hours.worst, "hour"));
    if (weekdays.best) plan.patterns.push(item("best_weekday", weekdays.best, "dow"));
    if (weekdays.worst) plan.patterns.push(item("worst_weekday", weekdays.worst, "dow"));
    for (const day of days) day.tag = weekdays.best && weekdays.best.key === day.dow ? "best" : weekdays.worst && weekdays.worst.key === day.dow ? "worst" : null;

    const onNews = hist.filter((t) => newsOn(t.day).length);
    const sn = summarize(onNews, "R");
    if (sn.trades >= 5 && sn.expectancy < -0.1) plan.newsEdge = { trades: sn.trades, avgR: sn.expectancy };
  }
  return plan;
}
