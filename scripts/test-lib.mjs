// Tests voor de rekenlaag (statistieken, CSV, tijdzones, migratie).  npm run test:lib
import { makeAccount, enrich, migrateEntries, openingCapital, riskBase, splitNewTrades } from "../src/lib/model.js";
import { negativeBalances, riskBands, computeStats, balanceSeries, growthStats, daysToTarget, projectBalance, kelly, monteCarlo, riskOfRuin } from "../src/lib/metrics.js";
import { importCsv, exportCsv, parseMoney, decodeCsvBytes, parseCsv } from "../src/lib/csv.js";
import { wallToEpoch, partsInTz, marketDaysBetween } from "../src/lib/tz.js";
import { rootSymbol, pointValue } from "../src/lib/contracts.js";
import { buildReport, isoWeekKey, lastCompletedPeriods, previousPeriod } from "../src/lib/report.js";
import * as L from "../src/lib/layout.js";
import * as N from "../src/lib/news.js";
import { analyse, familyOf, median } from "../src/lib/analysis.js";
import { auditReport, auditShareText } from "../src/lib/auditText.js";
import { buildGamePlan, niceAmount } from "../src/lib/gameplan.js";
import { planShareText, ruleTexts } from "../src/lib/gameplanText.js";
import { buildIcs, googleCalendarUrl, nextOccurrence, icsStamp } from "../src/lib/reminder.js";
import { buildAiFacts } from "../server/ai.js";

let fails = 0;
const eq = (name, got, want, tol = 0.005) => {
  const pass = typeof want === "number" ? Math.abs(got - want) <= tol : got === want;
  if (!pass) fails += 1;
  console.log(pass ? "ok  " : "FAIL", name, pass ? "" : `got: ${got} want: ${want}`);
};
const TZ = "America/New_York";
import { addDays as addDaysT } from "../src/lib/tz.js";

const t1 = wallToEpoch(2026, 10, 6, 10, 31, 0, TZ);
const p1 = partsInTz(t1, TZ);
eq("tz roundtrip", `${p1.date} ${p1.h}:${p1.mi}`, "2026-10-06 10:31");
eq("tz after DST", partsInTz(wallToEpoch(2026, 3, 9, 9, 30, 0, TZ), TZ).h, 9);
eq("rootSymbol MNQZ6", rootSymbol("MNQZ6"), "MNQ");
eq("rootSymbol ESH26", rootSymbol("ESH26"), "ES");
eq("rootSymbol BTCUSDT", rootSymbol("BTCUSDT"), "BTCUSDT");
eq("pointValue MNQZ6", pointValue("MNQZ6"), 2);
eq("parseMoney paren", parseMoney("$(52.00)"), -52);
eq("parseMoney plain", parseMoney("$1,234.50"), 1234.5);
eq("market days Oct1->Oct6", marketDaysBetween("2026-10-01", "2026-10-06"), 3);

// Dataset met bekende totalen: 16 trades, 13 winst, +418, PF 1.68, expectancy 26.12.
const account = makeAccount({ name: "Test", type: "PROP", startBalance: 25000, riskUnit: "$", riskValue: 100 });
const rows = [
  ["2026-10-01", "10:35", 47], ["2026-10-02", "10:40", -249], ["2026-10-02", "10:43", -312], ["2026-10-02", "10:57", 702],
  ["2026-10-05", "09:23", 18], ["2026-10-05", "09:48", 11], ["2026-10-05", "10:10", 8], ["2026-10-05", "10:17", 16],
  ["2026-10-05", "10:35", 32], ["2026-10-05", "11:08", 35], ["2026-10-05", "12:24", -52], ["2026-10-05", "12:35", 12],
  ["2026-10-05", "12:50", 10], ["2026-10-06", "10:31", 96.5], ["2026-10-06", "11:08", 16.5], ["2026-10-06", "11:42", 27],
];
const trades = rows.map(([d, tm, pnl], i) => {
  const [y, m, dd] = d.split("-").map(Number);
  const [h, mi] = tm.split(":").map(Number);
  const open = wallToEpoch(y, m, dd, h, mi, 0, TZ);
  return { id: "t" + i, accountId: account.id, symbol: "MNQ", direction: "Long", qty: i % 3 === 0 ? 4 : 2, openedAt: open, closedAt: open + 60000, pnl, fees: 0, r: null, setup: "", mood: "", lesson: "" };
});
const en = enrich(trades, [account], TZ);
const s = computeStats(en, "$", { startBalance: 25000 });
eq("trades", s.trades, 16);
eq("net", s.net, 418);
eq("winRate", s.winRate, 13 / 16, 1e-9);
eq("avgWin", s.avgWin, 79.31);
eq("avgLoss", s.avgLoss, 204.33);
eq("ratio", s.ratio, 0.39);
eq("profitFactor", s.profitFactor, 1.68);
eq("expectancy", s.expectancy, 26.12);
eq("neededWinRate", s.neededWinRate, 0.72);
eq("largestWin", s.largestWin, 702);
eq("largestLoss", s.largestLoss, -312);
eq("tradingDays", s.tradingDays, 4);
eq("bestDay", s.bestDay.value, 141);
eq("avgDay", s.avgDay, 104.5);
eq("longestWinStreak", s.streaks.longestWin, 7);
eq("longestLossStreak", s.streaks.longestLoss, 2);
eq("max drawdown (daily)", s.drawdown.max, 0);
const bs = balanceSeries(en, [account]);
eq("balance end", bs.end, 25418);
const g = growthStats(en, [account], "2026-10-06");
eq("market days", g.days, 3);
eq("growth/day %", g.perDay * 100, 0.554, 0.002);
eq("days to $1M", daysToTarget(g, 1_000_000), 665, 1.5);
eq("1y projection", projectBalance(g, 1), 102343, 400);
eq("kelly positive", kelly(s.winRate, s.ratio) > 0 ? 1 : 0, 1);
eq("by weekday Monday trades", s.byWeekday.find((x) => x.key === 1).trades, 9);
eq("by hour 10 trades", s.byHour.find((x) => x.key === 10).trades, 8);
eq("R net = pnl/100", computeStats(en, "R", {}).net, 4.18);
eq("% net = pnl/startBalance", computeStats(en, "%", {}).net, (418 / 25000) * 100, 0.001);

eq("monteCarlo needs 100 trades", monteCarlo(en.map((t) => t.pnl)), null);
const many = Array.from({ length: 120 }, (_, i) => (i % 4 === 0 ? -100 : 60));
const mc = monteCarlo(many, { sims: 200 });
eq("monteCarlo end value constant", mc.bands[2].values.at(-1), many.reduce((a, b) => a + b, 0));
eq("risk of ruin returns a probability", riskOfRuin(many, 500, { sims: 300 }).probability >= 0, true);

const accDep = { ...account, adjustments: [{ id: "d", date: "2026-10-05", amount: 5000, note: "" }] };
const enDep = enrich(trades.map((t) => ({ ...t, accountId: accDep.id })), [accDep], TZ);
const gDep = growthStats(enDep, [accDep], "2026-10-06");
eq("deposit does not count as growth", gDep.perDay * 100 < g.perDay * 100 + 0.0001, true);
eq("balance includes deposit", gDep.balance, 30418);

const perf = `symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration
MNQZ6,-2,0,0.25,1,2,3,31544.67,31560.75,$96.50,10/06/2026 10:31:00,10/06/2026 11:01:00,30min
MNQZ6,-2,0,0.25,3,4,2,31010.75,31012.75,$(52.00),10/05/2026 10:10:00,10/05/2026 10:11:00,37sec
MNQZ6,-2,0,0.25,5,6,2,30998.50,30994.00,$18.00,10/05/2026 09:24:00,10/05/2026 09:23:00,15sec`;
const pr = importCsv(perf, { accountId: "a", tz: TZ, commission: 0 });
eq("performance csv count", pr.trades.length, 3);
eq("performance negative pnl", pr.trades[1].pnl, -52);
eq("performance short detected", pr.trades[2].direction, "Short");
eq("short entry = sell price", pr.trades[2].entryPrice, 30994.0);

const orders = `Order ID,Account,B/S,Contract,Product,avgPrice,filledQty,Fill Time,Status
1,ACC1,Buy,MNQZ6,MNQ,31544.50,1,10/06/2026 10:31:00,Filled
2,ACC1,Buy,MNQZ6,MNQ,31545.50,2,10/06/2026 10:32:00,Filled
3,ACC1,Sell,MNQZ6,MNQ,31560.00,3,10/06/2026 11:01:00,Filled
4,ACC1,Sell,MNQZ6,MNQ,31570.00,1,10/06/2026 11:10:00,Filled
5,ACC1,Buy,MNQZ6,MNQ,31560.00,1,10/06/2026 11:20:00,Filled
6,ACC1,Buy,MNQZ6,MNQ,31500.00,1,10/06/2026 11:30:00,Cancelled`;
const or = importCsv(orders, { accountId: "a", tz: TZ, commission: 0.5 });
eq("orders -> 2 trades", or.trades.length, 2);
eq("orders long pnl net of fees", or.trades[0].pnl, 89 - 1.5);
eq("orders long fills", or.trades[0].fills, 3);
eq("orders short pnl", or.trades[1].pnl, 20 - 0.5);

const back = importCsv(exportCsv(en.slice(0, 3), [account], TZ), { accountId: "a", tz: TZ, commission: 0 });
eq("csv export/import roundtrip", back.trades[1].pnl, en[1].pnl);
try {
  importCsv("a,b\n1,2", { accountId: "a", tz: TZ });
  eq("unknown format throws", false, true);
} catch {
  eq("unknown format throws", true, true);
}

const mig = migrateEntries(
  [
    { id: "x2", date: "2026-07-25", symbol: "ethusdt", direction: "Short", result: -1, setup: "Snelweg (200)", mood: "Rustig", lesson: "l", hasScreenshot: true },
    { id: "x1", date: "2026-07-24", symbol: "btcusdt", direction: "Long", result: 2 },
  ],
  makeAccount({ startBalance: 10000, riskValue: 1 }),
  TZ
);
eq("migration oldest first", mig[0].id, "x1");
eq("migration pnl = R * risk$", mig[0].pnl, 200);
eq("migration keeps mood", mig[1].mood, "Rustig");

// ---- rapporten
eq("iso week of 2026-10-05", isoWeekKey("2026-10-05"), "2026-W41");
eq("iso week 2026-01-01 (Thu) is week 1", isoWeekKey("2026-01-01"), "2026-W01");
eq("iso week of 2025-12-29", isoWeekKey("2025-12-29"), "2026-W01");
eq("iso week of 2021-01-03 belongs to 2020-W53", isoWeekKey("2021-01-03"), "2020-W53");
const wk = lastCompletedPeriods("week", 2, "2026-10-07"); // woensdag
eq("last completed week starts Monday 2026-09-28", wk[0].start, "2026-09-28");
eq("...and ends Sunday 2026-10-04", wk[0].end, "2026-10-04");
eq("previous week before that", wk[1].start, "2026-09-21");
const mo = lastCompletedPeriods("month", 2, "2026-01-15");
eq("last completed month across a year boundary", mo[0].key, "2025-12");
eq("...and the one before", mo[1].key, "2025-11");
eq("month range end", mo[0].end, "2025-12-31");
eq("previousPeriod month", previousPeriod("month", "2026-03-01").start, "2026-02-01");
eq("previousPeriod week", previousPeriod("week", "2026-09-28").end, "2026-09-27");

// Eén week met opzet gebouwde patronen: wraakzuchtig verliest, rustig wint, grote uitschieter-loss.
const racc = makeAccount({ name: "R", startBalance: 10000, riskUnit: "$", riskValue: 100, riskMode: "FIXED" });
const mk = (id, day, hh, mm, pnl, mood, setup, qty = 1) => {
  const [y, m, d] = day.split("-").map(Number);
  const open = wallToEpoch(y, m, d, hh, mm, 0, TZ);
  return { id, accountId: racc.id, symbol: "MNQ", direction: "Long", qty, openedAt: open, closedAt: open + 60000, pnl, fees: 0, r: null, setup, mood, lesson: "" };
};
const wkTrades = [
  mk("a1", "2026-09-28", 9, 35, 150, "Rustig", "Snelweg (200)"),
  mk("a2", "2026-09-28", 10, 5, 120, "Rustig", "Snelweg (200)"),
  mk("a3", "2026-09-29", 9, 40, 100, "Rustig", "Snelweg (200)"),
  mk("a4", "2026-09-29", 10, 10, -60, "Wraakzuchtig", "Vangrail (DC)"),
  mk("a5", "2026-09-30", 13, 0, -80, "Wraakzuchtig", "Vangrail (DC)"),
  mk("a6", "2026-09-30", 13, 20, -90, "Wraakzuchtig", "Vangrail (DC)"),
  mk("a7", "2026-10-01", 9, 50, -400, "Gefrustreerd", "Vangrail (DC)"),
  mk("a8", "2026-10-02", 10, 15, 90, "Rustig", "Snelweg (200)"),
];
const rep = buildReport({ trades: wkTrades, accounts: [racc], tz: TZ, kind: "week", start: "2026-09-28", end: "2026-10-04" });
eq("report: trades", rep.kpis.trades, 8);
eq("report: net", rep.kpis.net, -170);
eq("report: netR", rep.kpis.netR, -1.7);
eq("report: wins", rep.kpis.wins, 4);
const ids = (l) => l.map((i) => i.id);
eq("report: calm is the best mood", rep.good.find((i) => i.id === "best_mood")?.p.mood, "Rustig");
eq("report: revenge is the worst mood", rep.improve.find((i) => i.id === "worst_mood")?.p.mood, "Wraakzuchtig");
eq("report: a negative week gets a negative headline", rep.headline.id === "net_negative" && Math.abs(rep.headline.p.usd - -170) < 1e-9, true);
eq("report: the headline is not a ranked point", !ids(rep.improve).includes("net_negative") && !ids(rep.good).includes("net_positive"), true);
const outlierRep = buildReport({
  trades: [
    mk("o1", "2026-09-28", 9, 35, 50, "", ""), mk("o2", "2026-09-28", 10, 5, 50, "", ""), mk("o3", "2026-09-29", 9, 40, -40, "", ""),
    mk("o4", "2026-09-29", 10, 10, 50, "", ""), mk("o5", "2026-09-30", 13, 0, -40, "", ""), mk("o6", "2026-09-30", 13, 20, 50, "", ""),
    mk("o7", "2026-10-01", 9, 50, -400, "", ""), mk("o8", "2026-10-02", 10, 15, -40, "", ""),
  ],
  accounts: [racc], tz: TZ, kind: "week", start: "2026-09-28", end: "2026-10-04",
});
eq("report: a -400 outlier among small losses is flagged", ids(outlierRep.improve).includes("outlier_loss"), true, JSON.stringify(ids(outlierRep.improve)));
eq("report: outlier multiple is large", outlierRep.improve.find((i) => i.id === "outlier_loss").p.multiple > 5, true);
eq("report: best setup is Snelweg", rep.good.find((i) => i.id === "best_setup")?.p.setup, "Snelweg (200)");
eq("report: at most 3 per list", rep.good.length <= 3 && rep.improve.length <= 3, true);
eq("report: focus follows the biggest improvement", rep.focus.id, rep.improve[0].id);
eq("report: mood logging is praised as a habit", rep.habit?.id === "mood_logged" && rep.habit.tone === "good", true);
eq("report: missing moods are flagged as a habit", outlierRep.habit?.id === "mood_missing" && outlierRep.habit.tone === "improve", true);
eq("report: an empty period gives no report", buildReport({ trades: wkTrades, accounts: [racc], tz: TZ, kind: "week", start: "2026-10-05", end: "2026-10-11" }), null);
eq("report: previous week is null when it has no trades", rep.prev, null);
const rep2 = buildReport({ trades: [...wkTrades, mk("p1", "2026-09-22", 10, 0, -300, "Rustig", "Snelweg (200)")], accounts: [racc], tz: TZ, kind: "week", start: "2026-09-28", end: "2026-10-04" });
eq("report: previous week net is compared", rep2.prev.net, -300);
eq("report: the headline carries the change versus last week", Math.abs(rep2.headline.p.delta - 130) < 1e-9, true);
const tiny = buildReport({ trades: wkTrades.slice(0, 2), accounts: [racc], tz: TZ, kind: "week", start: "2026-09-28", end: "2026-10-04" });
eq("report: a tiny sample is flagged as such", tiny.neutral.some((i) => i.id === "low_sample"), true);
const winWeek = buildReport({ trades: wkTrades.filter((t) => ["a1", "a2", "a3", "a8"].includes(t.id)), accounts: [racc], tz: TZ, kind: "week", start: "2026-09-28", end: "2026-10-04" });
eq("report: a good week has no improvement but a keep-going focus", winWeek.improve.length === 0 && winWeek.focus.id === "keep_going", true, JSON.stringify(winWeek.improve.map((i) => i.id)));

// Dashboard-indeling
const K = L.JOURNAL_LAYOUTS;
eq("layout: default shows every widget", K.orderFor(L.emptyState()).length, K.ids.length);
eq("layout: moving down swaps with the next one", K.moveWidget(["a", "b", "c"], "a", 1).join(), "b,a,c");
eq("layout: moving past the end changes nothing", K.moveWidget(["a", "b"], "b", 1).join(), "a,b");
eq("layout: hiding removes a widget and lists it as hidden", K.hiddenOf(K.hideWidget(K.defaultOrder, "cumulative")).join(), "cumulative");
eq("layout: adding appends once", K.addWidget(K.hideWidget(K.defaultOrder, "mood"), "mood").at(-1), "mood");
eq("layout: stats has its own widget set", L.STATS_LAYOUTS.ids.includes("monteCarlo") && !K.ids.includes("monteCarlo"), true);
eq("layout: unknown widget ids are dropped", K.cleanOrder(["balance", "nope", "balance", "year"]).join(), "balance,year");
const ls = K.saveAs(L.emptyState(), "  Rustig   dag ", ["year", "balance", "x"]);
eq("layout: saving makes it active with a cleaned name", ls.active, "Rustig dag");
eq("layout: saved order is kept and cleaned", K.orderFor(ls).join(), "year,balance");
eq("layout: the Default name cannot be overwritten", K.saveAs(L.emptyState(), "Default", ["year"]).active, "Default");
eq("layout: deleting the active layout falls back to Default", K.removeLayout(ls, "Rustig dag").active, "Default");
eq("layout: broken storage gives a safe default", K.normalize({ active: 5, saved: { "": ["year"], a: "oops" } }).active, "Default");

// Nieuwskalender: oktober 2026 moet overeenkomen met wat trade1348 toont.
const octNews = Object.fromEntries(N.newsBetween("2026-10-01", "2026-10-31").reduce((m, e) => (m.set(e.date, [...(m.get(e.date) || []), e.id]), m), new Map()));
eq("news: ISM Manufacturing on the first business day", octNews["2026-10-01"].join(), "ismMfg");
eq("news: jobs report", octNews["2026-10-02"].join(), "jobs");
eq("news: ISM Services on the third business day", octNews["2026-10-05"].join(), "ismSvc");
eq("news: Fed minutes three weeks after the decision", octNews["2026-10-07"].join(), "minutes");
eq("news: CPI", octNews["2026-10-14"].join(), "cpi");
eq("news: PPI and retail sales share a day", octNews["2026-10-15"].join(), "ppi,retail");
eq("news: Fed decision", octNews["2026-10-28"].join(), "fomc");
eq("news: GDP and PCE share a day", octNews["2026-10-29"].join(), "gdpAdv,pce");
eq("news: a quiet day has nothing", N.newsOn("2026-10-12").length, 0);
eq("news: ISM skips a holiday", N.newsOn("2027-01-04").join(), "ismMfg");
eq("news: range is ordered by date then time", N.newsBetween("2026-10-28", "2026-10-29").map((e) => e.id).join(), "fomc,gdpAdv,pce");

const newsTrades = ["2026-10-14", "2026-10-15", "2026-10-15", "2026-10-13"].map((day, i) => ({ id: "n" + i, day, v: { $: i === 1 ? -50 : 100, "%": 0, R: 0 }, openedAt: 0, closedAt: 0, qty: 1 }));
const newsRows = N.newsDayStats(newsTrades, "$");
eq("news stats: a trade counts for every release of its day", newsRows.filter((r) => ["ppi", "retail"].includes(r.key)).map((r) => r.trades).join(), "2,2");
eq("news stats: trades on quiet days are left out", newsRows.reduce((m, r) => m + r.trades, 0), 5);

// Risicogroottekaart
const rt = (r, usd) => ({ v: { R: r, $: usd, "%": null } });
const rb = riskBands([rt(-1.5, -150), rt(-0.3, -30), rt(0.2, 20), rt(0.8, 80), rt(2.4, 240), rt(null, 99)], "$", 1);
eq("risk bands: trades without planned risk sit out", rb.n, 5);
eq("risk bands: bands run from worst to best, empty ones kept", rb.rows.map((r) => r.from).join(), "-2,-1,0,1,2");
eq("risk bands: counts per band", rb.rows.map((r) => r.trades).join(), "1,1,2,0,1");
eq("risk bands: net per band in the chosen unit", rb.rows[2].net, 100);
eq("risk bands: shares add up to 1", rb.rows.reduce((s, r) => s + r.share, 0), 1, 1e-9);
eq("risk bands: half-R bands", riskBands([rt(0.3, 1), rt(0.7, 1)], "$", 0.5).rows.map((r) => r.trades).join(), "1,1");
const wide = riskBands([rt(-9, -9), rt(-3.5, -3), rt(0, 0), rt(12, 12), rt(7.5, 7)], "$", 1);
eq("risk bands: the outer bands are open and keep far outliers", wide.rows[0].openLow && wide.rows.at(-1).openHigh && wide.rows[0].trades === 2 && wide.rows.at(-1).trades === 2, true);
eq("risk bands: a boundary value belongs to the upper band", riskBands([rt(1, 1)], "$", 1).rows[0].from, 1);
eq("risk bands: nothing in, nothing out", riskBands([], "$", 1).rows.length, 0);

// TradeNation: verzonnen voorbeeld in hetzelfde formaat (UTF-16 met BOM, dag/maand/jaar, negatief aantal = short).
const tnText = [
  "Transaction Date,Serial,Action,Description,Amount,Open date,Opening,Closing,P/L,Status,Balance,Currency",
  "09/11/2026 18:00:00,1003,Trade Payable,US Tech 100,-1.00,09/11/2026 17:00:00,27000.000000,27020.000000,-20.00,,500.00,USD",
  "09/11/2026 16:30:00,1002,Trade Receivable,US Tech 100,0.50,09/11/2026 16:00:00,27000.000000,27040.000000,20.00,,520.00,USD",
  "21/10/2026 04:22:44,1001,Fund receivable,Online Transfer Cash In,,21/10/2026 04:22:44,0.000000,0.000000,500.00,,500.00,USD",
  "",
].join("\r\n");
const tnBytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(tnText, "utf16le")]);
const tn = importCsv(decodeCsvBytes(tnBytes), { accountId: "a", tz: "UTC" });
eq("tradenation: UTF-16 file is decoded", tn.format, "TradeNation");
eq("tradenation: two trades, the deposit is not a trade", tn.trades.length, 2);
const tnShort = tn.trades.find((t) => t.direction === "Short");
eq("tradenation: negative amount is a short", tnShort.qty, 1);
eq("tradenation: result is taken as given", tnShort.pnl, -20);
eq("tradenation: entry and exit prices", `${tnShort.entryPrice}->${tnShort.exitPrice}`, "27000->27020");
eq("tradenation: dates are day first (9 Nov, not 11 Sep)", new Date(tnShort.closedAt).toISOString(), "2026-11-09T18:00:00.000Z");
eq("tradenation: another chosen time zone does not move the moment", new Date(importCsv(tnText, { accountId: "a", tz: "America/New_York" }).trades[0].closedAt).toISOString(), "2026-11-09T18:00:00.000Z");
eq("tradenation: the deposit becomes an adjustment", `${tn.adjustments[0].date} ${tn.adjustments[0].amount}`, "2026-10-21 500");
eq("tradenation: net of the trades", tn.trades.reduce((s, t) => s + t.pnl, 0), 0);
eq("decode: a plain UTF-8 file still works", decodeCsvBytes(Buffer.from("\uFEFFa,b\n1,2")), "a,b\n1,2");

// AI-invoer: alleen cijfers
const aiTrades = trades.map((t, i) => ({ ...t, mood: i % 2 ? "Rustig" : "Mijn eigen gevoel", setup: i % 3 ? "Snelweg (200)" : "Mijn eigen setup", lesson: "GEHEIM-NOTITIE" }));
const aiData = buildReport({ trades: aiTrades, accounts: [account], tz: TZ, kind: "month", start: "2026-10-01", end: "2026-10-31" });
const aiFacts = buildAiFacts({ data: aiData, trades: aiTrades, accounts: [account], tz: TZ });
const aiJson = JSON.stringify(aiFacts);
eq("ai facts: the figures match the report", `${aiFacts.figures.trades}|${aiFacts.figures.netUsd}`, "16|418");
eq("ai facts: notes never appear", /GEHEIM-NOTITIE|lesson/.test(aiJson), false);
eq("ai facts: a custom emotion or setup becomes a generic label", /Mijn eigen/.test(aiJson), false);
eq("ai facts: known emotions and setups stay", aiFacts.patterns.byEmotion.some((g) => g.label === "Rustig") && aiFacts.patterns.bySetup.some((g) => g.label === "Snelweg (200)"), true);
eq("ai facts: weekdays are named", aiFacts.patterns.byWeekday.every((g) => /day$/.test(g.label)), true);
eq("ai facts: no account ids, symbols or emails", /@|accountId|userId|symbol|email/i.test(aiJson), false);

// Account dat alleen uit stortingen bestaat (startsaldo 0): risico, % en R rekenen op wat er is gestort
const depAcc = makeAccount({
  name: "Stortingen",
  startBalance: 0,
  riskUnit: "%",
  riskValue: 1,
  adjustments: [
    { id: "d1", date: "2026-10-01", amount: 1000, note: "" },
    { id: "d2", date: "2026-10-20", amount: -400, note: "" },
  ],
});
const depTrade = (id, day, h, pnl) => {
  const [y, m, dd] = day.split("-").map(Number);
  const ms = wallToEpoch(y, m, dd, h, 0, 0, TZ);
  return { id, accountId: depAcc.id, symbol: "US TECH 100", direction: "Long", qty: 1, openedAt: ms - 60000, closedAt: ms, pnl, fees: 0, r: null, setup: "", mood: "", lesson: "" };
};
const depTrades = [depTrade("p1", "2026-10-05", 10, 50), depTrade("p2", "2026-10-21", 10, 30), depTrade("p3", "2026-10-22", 10, -100)];
const depEn = enrich(depTrades, [depAcc], TZ);
eq("deposit account: 1% of the deposited $1000 is $10 risk, so +$50 is 5R", depEn[0].v.R, 5);
eq("deposit account: percent is of the deposited money", depEn[0].v["%"], 5);
eq("deposit account: after a withdrawal the base follows ($600)", depEn[1].v.R, 5);
eq("deposit account: percent after the withdrawal", depEn[1].v["%"], 5);
eq("deposit account: a loss is -R as well", depEn[2].v.R, -100 / 6, 1e-9);
eq("risk base: a normal account keeps its starting balance", riskBase(makeAccount({ startBalance: 25000, adjustments: [{ id: "x", date: "2026-10-01", amount: 5000, note: "" }] }), "2026-10-05"), 25000);
eq("risk base: no money yet gives 0", riskBase(depAcc, "2026-09-01"), 0);
eq("opening capital: deposits up to the first trade count", openingCapital([depAcc], depTrades, TZ), 1000);
eq("opening capital: a later withdrawal does not", openingCapital([depAcc], depTrades.slice(0, 1), TZ), 1000);
eq("opening capital: a normal account is just its starting balance", openingCapital([account], trades, TZ), 25000);
const depStats = computeStats(depEn.filter((t) => t.id === "p3"), "$", { startBalance: openingCapital([depAcc], depTrades, TZ) });
eq("drawdown percent is of the money in the account, not of zero", depStats.drawdown.maxPct, 0.1, 1e-9);
const depReport = buildReport({ trades: depTrades, accounts: [depAcc], tz: TZ, kind: "month", start: "2026-10-01", end: "2026-10-31" });
eq("a report on a deposit account has R figures", Math.abs(depReport.kpis.netR - (5 + 5 - 100 / 6)) < 1e-9, true, JSON.stringify(depReport.kpis.netR));

// Waarschuwing: saldo onder nul
const lowAcc = makeAccount({ name: "Laag", type: "LIVE", startBalance: 0, adjustments: [{ id: "l1", date: "2026-10-01", amount: 100, note: "" }] });
const lowTrade = (id, day, pnl, acc) => ({ ...depTrade(id, day, 10, pnl), accountId: acc.id });
const lowEn = enrich([lowTrade("n1", "2026-10-05", 40, lowAcc), lowTrade("n2", "2026-10-06", -190, lowAcc), lowTrade("n3", "2026-10-07", 100, lowAcc)], [lowAcc], TZ);
const lowWarn = negativeBalances(lowEn, [lowAcc]);
eq("balance warning: a balance below zero is reported", lowWarn.length, 1);
eq("balance warning: the lowest point and day", `${lowWarn[0].balance}|${lowWarn[0].day}`, "-50|2026-10-06");
const okAcc = { ...lowAcc, id: "ok1", adjustments: [{ id: "l2", date: "2026-10-01", amount: 300, note: "" }] };
eq("balance warning: enough money gives none", negativeBalances(enrich([lowTrade("n1", "2026-10-05", 40, okAcc), lowTrade("n2", "2026-10-06", -190, okAcc)], [okAcc], TZ), [okAcc]).length, 0);
const paper = { ...lowAcc, id: "pp1", type: "PAPER" };
eq("balance warning: paper accounts are skipped", negativeBalances(enrich([lowTrade("n2", "2026-10-06", -190, paper)], [paper], TZ), [paper]).length, 0);
eq("balance warning: no trades, no warning", negativeBalances([], [lowAcc]).length, 0);

// TradeNation met tabs en Excel-tekstcellen (="..."), plus financiering en dividend
const tnTab = [
  ["Transaction Date", "Serial", "Action", "Description", "Amount", "Open date", "Opening", "Closing", "P/L", "Status", "Balance", "Currency"].map((h) => `="${h}"`).join("\t"),
  ['="01/12/2026 15:46:07"', "3", '="Trade Receivable"', '="US Tech 100"', "0.30", '="01/12/2026 15:44:24"', "27330.200000", "27348.800000", "5.58", '=""', "105.32", '="USD"'].join("\t"),
  ['="30/11/2026 22:01:06"', "2", '="Funding Charges"', '="US 500 (Per 1.0)"', "", '="30/11/2026 22:01:06"', "0.000000", "0.000000", "-1.22", '=""', "99.74", '="USD"'].join("\t"),
  ['="29/11/2026 22:39:24"', "1", '="Trading Adjustment(Div)"', '="US 500 (Per 1.0)"', "", '="29/11/2026 22:39:24"', "0.000000", "0.000000", "0.96", '=""', "100.96", '="USD"'].join("\t"),
  ['="29/11/2026 10:00:00"', "0", '="Fund receivable"', '="Online Transfer Cash In"', "", '="29/11/2026 10:00:00"', "0.000000", "0.000000", "100.00", '=""', "100.00", '="USD"'].join("\t"),
].join("\r\n");
const tnT = importCsv(decodeCsvBytes(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(tnTab, "utf16le")])), { accountId: "a", tz: "UTC" });
eq("tradenation tabs: recognised", tnT.format, "TradeNation");
eq("tradenation tabs: the trade is read without the = signs", `${tnT.trades.length}|${tnT.trades[0].symbol}|${tnT.trades[0].pnl}|${tnT.trades[0].entryPrice}`, "1|US Tech 100|5.58|27330.2");
eq("tradenation tabs: deposit, funding and dividend are all booked", tnT.adjustments.map((a) => a.amount).join(","), "-1.22,0.96,100");
eq("tradenation tabs: the balance matches the file", Math.round((tnT.trades[0].pnl + tnT.adjustments.reduce((s, a) => s + a.amount, 0)) * 100) / 100, 105.32);
eq("tradenation tabs: funding is labelled", /Funding Charges \(US 500/.test(tnT.adjustments[0].note), true);
eq("csv: a normal comma file still works", parseCsv("a,b\n1,2")[1].join("|"), "1|2");
eq("csv: a value that only starts with = and no quote is kept", parseCsv("a\n=x")[1][0], "=x");

// Diepe analyse (de acht prestatievragen), met een klein bedacht account
const anAcc = makeAccount({ name: "An", startBalance: 1000, riskUnit: "$", riskValue: 100 });
let anN = 0;
const anT = (day, h, pnl, symbol = "MNQ", qty = 1) => {
  const [y, m, d] = day.split("-").map(Number);
  const open = wallToEpoch(y, m, d, h, 0, 0, TZ);
  anN += 1;
  return { id: "an" + anN, accountId: anAcc.id, symbol, direction: "Long", qty, openedAt: open, closedAt: open + 60000, pnl, fees: 0, r: null, setup: "", mood: "", lesson: "" };
};
const anTrades = [
  // dag 1: win, win, verlies, winst
  anT("2026-10-05", 9, 400), anT("2026-10-05", 10, 200), anT("2026-10-05", 11, -150), anT("2026-10-05", 12, 50, "MES", 2),
  // dag 2: verlies, verlies, winst, verlies, verlies, verlies
  anT("2026-10-06", 9, -100), anT("2026-10-06", 10, -100), anT("2026-10-06", 11, 250), anT("2026-10-06", 12, -50), anT("2026-10-06", 13, -50), anT("2026-10-06", 14, -400),
  // dag 3: verlies, verlies (en stoppen)
  anT("2026-10-07", 9, -30), anT("2026-10-07", 10, -30),
  // dag 4: een trade
  anT("2026-10-08", 9, 100, "ES"),
  // dag 5: scratch eerst
  anT("2026-10-09", 9, 0), anT("2026-10-09", 10, 700),
];
const an = analyse(anTrades, anAcc);
const anG = (k) => an.firstTwo.groups.find((x) => x.key === k);
eq("analysis 1: win-win day", `${anG("ww").days}|${anG("ww").afterTwo}|${anG("ww").tookThird}|${anG("ww").thirdWinRate}|${anG("ww").fromThirdAvg}`, "1|600|1|0|-100");
eq("analysis 1: loss-loss days", `${anG("ll").days}|${anG("ll").tookThird}|${anG("ll").thirdAvg}|${anG("ll").greenShare}`, "2|1|250|0");
eq("analysis 1: single and scratch days are separate", `${an.firstTwo.single.days}|${an.firstTwo.scratch.days}`, "1|1");
eq("analysis 2: next trade after exactly two losses", `${an.afterTwoLosses.times}|${an.afterTwoLosses.trades}|${an.afterTwoLosses.wins}|${an.afterTwoLosses.stopped}`, "3|2|1|1");
eq("analysis 3: balance with only the first three trades", `${an.afterThird.actual}|${an.afterThird.firstThreeOnly}`, `${1000 + 790}|${1000 + 790 - (50 - 500)}`);
eq("analysis 3: trade 4, 5 and 6+", an.afterThird.buckets.map((b) => `${b.trades}:${b.net}`).join(" "), "2:0 1:-50 1:-400");
eq("analysis 4: only days that reached the threshold", `${an.giveback.days}|${an.giveback.medianGiveback}|${an.giveback.atHighDays}`, "2|50|1");
eq("analysis 4: a lower threshold finds more days", analyse(anTrades, anAcc, { threshold: 40 }).giveback.days, 4);
eq("analysis 5: first-loss days and comebacks", `${an.comeback.days}|${an.comeback.recovered}|${an.comeback.tradesNeeded}|${an.comeback.neverDays}|${an.comeback.restNet}`, "2|1|2|1|-380");
eq("analysis 6: micros and CFDs join their family", [familyOf("MNQZ6"), familyOf("MES"), familyOf("US TECH 100"), familyOf("US 500 (Per 1.0)"), familyOf("EUR/USD")].join(), "NQ,ES,NQ,ES,");
eq("analysis 6: ES and NQ are counted", an.instruments.families.map((f) => f.trades).join(), "2,13");
eq("analysis 7: median win", an.lossCost.medianWin, 225);
eq("analysis 7: the biggest loss in median wins, and its recovery", `${an.lossCost.losses[0].loss}|${(an.lossCost.losses[0].winsErased).toFixed(2)}|${an.lossCost.losses[0].recovered}|${an.lossCost.losses[0].daysToRecover}`, "-400|1.78|true|3");
eq("analysis 8: windows are half of a short record", `${an.progress.window}|${an.progress.early.trades}|${an.progress.late.trades}`, "7|7|7");
eq("analysis 8: size and edge explain the whole difference", Math.abs(an.progress.sizeEffect + an.progress.edgeEffect - an.progress.difference) < 1e-9, true);
eq("analysis: no trades gives nothing", analyse([], anAcc), null);
eq("median of an even list", median([1, 3, 2, 10]), 2.5);

// Doorlopend rapport
eq("overview: gross profit, gross loss and profit factor", `${an.overview.grossWin}|${an.overview.grossLoss}|${(an.overview.profitFactor).toFixed(3)}`, "1700|-910|1.868");
eq("overview: five biggest losses, worst first", `${an.overview.biggestLosses.length}|${an.overview.biggestLosses[0].pnl}`, "5|-400");
eq("overview: empty journal fields are counted", `${an.overview.missing.mood}|${an.overview.missing.setup}|${an.overview.missing.r}`, "15|15|0");
const rep8 = auditReport(an);
eq("audit: eight numbered questions plus the dashboard as 9", rep8.chapters.filter((c) => c.number).map((c) => c.number).join(), "1,2,3,4,5,6,7,8,9");
eq("audit: opens with the data notes and ends with the conclusion", `${rep8.chapters[0].id}|${rep8.chapters.at(-1).id}`, "intro|conclusion");
const steps = rep8.chapters.find((c) => c.id === "final").blocks.find((x) => x.type === "steps");
eq("audit: at most five recommended changes", steps.items.length >= 3 && steps.items.length <= 5, true);
const auditTxt = auditShareText(rep8, "Test");
const clean = (t) => !/\{[a-z]+\}|undefined|NaN|Infinity/.test(t);
eq("audit: copy text carries every chapter and no raw placeholders", rep8.chapters.every((c) => auditTxt.includes(c.title)) && clean(auditTxt), true);
eq("audit: only losers still gives a report without errors", clean(auditShareText(auditReport(analyse([anT("2026-10-12", 9, -50), anT("2026-10-12", 10, -20)], anAcc)), "x")), true);
eq("audit: a single trade still gives a report", clean(auditShareText(auditReport(analyse([anT("2026-10-12", 9, 40)], anAcc)), "x")), true);
const anMany = Array.from({ length: 79 }, (_, i) => anT(`2026-10-${String(1 + (i % 20)).padStart(2, "0")}`, 9 + (i % 5), i % 3 ? 40 : -60));
eq("progress: 79 trades compare two overlapping sets of 50", `${analyse(anMany, anAcc).progress.window}|${analyse(anMany, anAcc).progress.overlap}`, "50|21");
eq("audit: ES against NQ when both are traded", auditReport(an).chapters.find((c) => c.id === "q6").blocks.some((x) => x.type === "table" && x.head.join() === "Cijfer,ES,NQ"), true);

const ovBase = anT("2026-10-13", 10, -20);
const ov = analyse([anT("2026-10-13", 9, -10), ovBase, { ...anT("2026-10-13", 10, -30), openedAt: ovBase.openedAt }], anAcc).afterTwoLosses;
eq("after two losses: a trade already open does not count as the next one", `${ov.times}|${ov.trades}|${ov.overlapped}`, "1|0|1");

const lateMix = [
  ...[1, 2, 3].map((h) => anT("2026-10-14", 8 + h, -10)),
  anT("2026-10-14", 12, -60), anT("2026-10-14", 13, -40), anT("2026-10-14", 14, 300),
];
const mixStep = auditReport(analyse(lateMix, anAcc)).chapters.find((c) => c.id === "final").blocks.find((x) => x.type === "steps").items;
eq("audit: a losing 4th and 5th trade is never called profitable", mixStep.some((x) => /winstgevend maakte/.test(x.text)), false);

// Wekelijkse agenda-herinnering
const wed = new Date(2026, 11, 9, 12, 0, 0); // woensdag 9 december 2026, 12:00 lokaal
eq("reminder: next Sunday", icsStamp(nextOccurrence("SU", "19:00", wed)), "20261213T190000");
eq("reminder: next Monday", icsStamp(nextOccurrence("MO", "08:00", wed)), "20261214T080000");
eq("reminder: on the day itself but already past goes to next week", icsStamp(nextOccurrence("SU", "09:00", new Date(2026, 11, 13, 10, 0, 0))), "20261220T090000");
eq("reminder: on the day itself and still to come stays today", icsStamp(nextOccurrence("SU", "19:00", new Date(2026, 11, 13, 10, 0, 0))), "20261213T190000");
eq("reminder: an invalid time falls back to the default", icsStamp(nextOccurrence("MO", "25:99", wed)), "20261214T080000");
const ics = buildIcs({ day: "SU", time: "19:00", title: "Journal; bijwerken, nu", description: "Regel een\nregel twee " + "x".repeat(120), url: "https://dcramere-journal.vercel.app/#/import", now: wed });
eq("reminder ics: weekly rule for the chosen day", /RRULE:FREQ=WEEKLY;BYDAY=SU\r\n/.test(ics), true);
eq("reminder ics: starts on the next Sunday at the chosen time", /DTSTART:20261213T190000\r\n/.test(ics), true);
eq("reminder ics: a pop-up alarm at the start", /BEGIN:VALARM[\s\S]*TRIGGER:PT0M[\s\S]*END:VALARM/.test(ics), true);
eq("reminder ics: text is escaped", /SUMMARY:Journal\\; bijwerken\\, nu\r\n/.test(ics), true);
eq("reminder ics: no line over 75 characters, CRLF endings", ics.split("\r\n").every((l) => l.length <= 75) && ics.endsWith("END:VCALENDAR\r\n"), true);
eq("reminder ics: a fixed UID so re-importing updates the same event", /UID:weekly-update@dcramere-journal\r\n/.test(ics), true);
const gUrl = new URL(googleCalendarUrl({ day: "MO", time: "08:00", title: "T", description: "D", url: "https://x.test/#/import", now: wed }));
eq("reminder google: recurring on the chosen day", gUrl.searchParams.get("recur"), "RRULE:FREQ=WEEKLY;BYDAY=MO");
eq("reminder google: dates run 15 minutes from the next Monday", gUrl.searchParams.get("dates"), "20261214T080000/20261214T081500");

// Weekplan (game plan)
eq("gameplan: nice amounts", JSON.stringify([niceAmount(472.5), niceAmount(52), niceAmount(1234), niceAmount(3)]), JSON.stringify([470, 50, 1250, 5]));
const gp = buildGamePlan({ trades: wkTrades, account: racc, tz: TZ, today: "2026-10-07" });
eq("gameplan: midweek the plan is for this week", JSON.stringify([gp.week.start, gp.week.end, gp.week.upcoming]), JSON.stringify(["2026-10-05", "2026-10-09", false]));
eq("gameplan: the last week with trades is the basis", gp.basis.start, "2026-09-28");
eq("gameplan: focus comes from that week's report", gp.focus.id, rep.focus.id);
eq("gameplan: limits from the last 8 weeks", JSON.stringify(gp.limits), JSON.stringify({ maxTrades: 3, stopLosses: 3, stopUsd: 470, riskUsd: 100 }));
const gpSat = buildGamePlan({ trades: wkTrades, account: racc, tz: TZ, today: "2026-10-10" });
eq("gameplan: on Saturday the plan is for next week", JSON.stringify([gpSat.week.start, gpSat.week.upcoming]), JSON.stringify(["2026-10-12", true]));
eq("gameplan: skips empty weeks back to the last one with trades", gpSat.basis.start, "2026-09-28");
const gpSun = buildGamePlan({ trades: wkTrades, account: racc, tz: TZ, today: "2026-10-11" });
eq("gameplan: Sunday is also next week", gpSun.week.start, "2026-10-12");
const gpEmpty = buildGamePlan({ trades: wkTrades, account: racc, tz: TZ, today: "2026-12-02" });
eq("gameplan: no trades in 4 weeks gives no personal plan", JSON.stringify([gpEmpty.basis, gpEmpty.focus, gpEmpty.limits]), JSON.stringify([null, null, null]));
eq("gameplan: the calendar still shows the news (jobs report on Fri 4 Dec)", JSON.stringify(gpEmpty.days[4].news), JSON.stringify([{ id: "jobs", time: "08:30" }]));
eq("gameplan: only this account's trades count", JSON.stringify(buildGamePlan({ trades: wkTrades, account: makeAccount({ name: "Ander" }), tz: TZ, today: "2026-10-07" }).basis), JSON.stringify(null));
const pat = [];
for (const wk of ["2026-09-07", "2026-09-14", "2026-09-21"])
  for (let i = 0; i < 5; i += 1) {
    const day = addDaysT(wk, i);
    pat.push(mk(`p${wk}${i}a`, day, 9, 35, 100, "Rustig", "Snelweg (200)"), mk(`p${wk}${i}b`, day, 14, 5, -100, "Rustig", "Snelweg (200)"));
    if (i === 4) pat.push(mk(`p${wk}${i}c`, day, 14, 35, -100, "Rustig", "Snelweg (200)"));
  }
const gpPat = buildGamePlan({ trades: pat, account: racc, tz: TZ, today: "2026-10-03" });
eq("gameplan: best and worst hour from enough trades", JSON.stringify(gpPat.patterns.filter((x) => x.id.endsWith("_hour")).map((x) => [x.id, x.p.hour])), JSON.stringify([["best_hour", 9], ["worst_hour", 14]]));
eq("gameplan: the weakest weekday is marked in the week", JSON.stringify(gpPat.days.map((d) => d.tag)), JSON.stringify([null, null, null, null, "worst"]));
eq("gameplan: no hour patterns from too few trades", JSON.stringify(gp.patterns), JSON.stringify([]));
const planText = planShareText(gpPat, { name: "Test", accountName: null });
eq("gameplan: share text has focus, rules and news", /Weekplan/.test(planText) && /Focus/.test(planText) && ruleTexts(gpPat).length >= 4, true);

// Dubbele trades herkennen bij opnieuw importeren
const inc = { id: "n1", accountId: "a", symbol: "US Tech 100", direction: "Short", qty: 0.8, openedAt: 1797314586000 + 3000, closedAt: 1797315221000 + 50000, pnl: 5.6, mood: "" };
const fromServer = { ...inc, id: "s1", symbol: "US TECH 100", mood: "Rustig" };
eq("dedupe: a symbol saved in capitals still counts as the same trade", splitNewTrades([fromServer], [inc]).skipped, 1);
const edited = { ...fromServer, openedAt: Math.floor(fromServer.openedAt / 60000) * 60000, closedAt: Math.floor(fromServer.closedAt / 60000) * 60000 };
eq("dedupe: a trade edited earlier (seconds cut off) is still recognised", splitNewTrades([edited], [inc]).skipped, 1);
eq("dedupe: an edited trade is matched only once", splitNewTrades([edited], [inc, { ...inc, id: "n2", closedAt: inc.closedAt + 1000 }]).fresh.length, 1);
eq("dedupe: two real trades in the same minute both come in", splitNewTrades([], [inc, { ...inc, id: "n2", closedAt: inc.closedAt + 1000 }]).fresh.length, 2);
eq("dedupe: a different result is a new trade", splitNewTrades([fromServer], [{ ...inc, pnl: 6 }]).fresh.length, 1);
eq("dedupe: identical rows inside one file are added once", splitNewTrades([], [inc, { ...inc, id: "n2" }]).fresh.length, 1);

// TradeNation: tijden zijn Londense tijd, ongeacht de gekozen tijdzone
const tnCsv = "Transaction Date,Serial,Action,Description,Amount,Open date,Opening,Closing,P/L,Status,Balance,Currency\n16/12/2026 17:58:50,1,Trade Payable,US Tech 100,0.20,16/12/2026 17:48:03,26075.0,26034.6,-8.08,,16.15,USD";
const tnA = importCsv(tnCsv, { accountId: "a", tz: "America/New_York" }).trades[0];
const tnB = importCsv(tnCsv, { accountId: "a", tz: "America/Paramaribo" }).trades[0];
eq("tradenation: read as London time", new Date(tnA.closedAt).toISOString(), "2026-12-16T17:58:50.000Z");
eq("tradenation: the chosen file timezone makes no difference", tnA.openedAt, tnB.openedAt);
const wasNy = { ...tnA, id: "old", symbol: "US TECH 100", openedAt: tnA.openedAt + 5 * 3600000, closedAt: tnA.closedAt + 5 * 3600000 };
eq("dedupe: a trade read earlier in another timezone is recognised", splitNewTrades([wasNy], [tnA]).skipped, 1);
eq("dedupe: same prices a day apart is a different trade", splitNewTrades([{ ...tnA, id: "x", openedAt: tnA.openedAt - 86400000, closedAt: tnA.closedAt - 86400000 }], [tnA]).fresh.length, 1);

console.log(fails ? `\n${fails} FAILED` : "\nALL PASSED");
process.exit(fails ? 1 : 0);
