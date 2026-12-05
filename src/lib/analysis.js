// Diepe analyse van één account: de acht prestatievragen uit "DCRAMERE Performance Prompts".
// Zuiver rekenwerk zonder tekst. Dagen en tijden in New York (ET), resultaat is netto P&L.
// Binnen een dag is de volgorde die waarin de trades zijn geopend.
import { enrich } from "./model.js";
import { rootSymbol } from "./contracts.js";

export const ANALYSIS_TZ = "America/New_York";
export const WINDOW = 50; // vroegste tegenover laatste 50 trades
const WINDOW_FROM = 70; // vanaf zoveel trades vergelijken we twee keer 50 (met overlap onder de 100); daaronder twee helften
const EPS = 0.005;

const sum = (a) => a.reduce((s, x) => s + x, 0);
const mean = (a) => (a.length ? sum(a) / a.length : null);
const share = (n, d) => (d ? n / d : null);
export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const isWin = (t) => t.pnl > EPS;
const isLoss = (t) => t.pnl < -EPS;
const net = (list) => sum(list.map((t) => t.pnl));

function summary(list) {
  const w = list.filter(isWin);
  const l = list.filter(isLoss);
  return {
    trades: list.length,
    wins: w.length,
    losses: l.length,
    winRate: share(w.length, list.length),
    avgWin: mean(w.map((t) => t.pnl)),
    avgLoss: mean(l.map((t) => t.pnl)),
    median: median(list.map((t) => t.pnl)),
    net: net(list),
    perTrade: mean(list.map((t) => t.pnl)),
  };
}

// 1. Hoe vormen de eerste twee trades de dag?
function firstTwo(days) {
  const groups = { ww: [], wl: [], lw: [], ll: [] };
  const single = [];
  const scratch = [];
  for (const d of days) {
    if (d.trades.length === 1) single.push(d);
    else {
      const [a, b] = d.trades;
      if (!(isWin(a) || isLoss(a)) || !(isWin(b) || isLoss(b))) scratch.push(d);
      else groups[`${isWin(a) ? "w" : "l"}${isWin(b) ? "w" : "l"}`].push(d);
    }
  }
  const green = (list) => share(list.filter((d) => d.net > EPS).length, list.length);
  const row = (key, list) => {
    const third = list.filter((d) => d.trades.length >= 3);
    return {
      key,
      days: list.length,
      afterTwo: mean(list.map((d) => d.trades[0].pnl + d.trades[1].pnl)),
      tookThird: third.length,
      thirdShare: share(third.length, list.length),
      thirdWinRate: share(third.filter((d) => isWin(d.trades[2])).length, third.length),
      thirdAvg: mean(third.map((d) => d.trades[2].pnl)),
      fromThirdAvg: mean(third.map((d) => net(d.trades.slice(2)))),
      greenShare: green(list),
    };
  };
  const other = (list) => ({ days: list.length, avg: mean(list.map((d) => d.net)), greenShare: green(list) });
  return { groups: ["ww", "wl", "lw", "ll"].map((k) => row(k, groups[k])), single: other(single), scratch: other(scratch) };
}

// 2. Win % na precies twee verliezen op rij in dezelfde dag.
function afterTwoLosses(days) {
  const next = [];
  let stopped = 0;
  let times = 0;
  for (const d of days) {
    const t = d.trades;
    for (let i = 1; i < t.length; i += 1) {
      if (!(isLoss(t[i]) && isLoss(t[i - 1])) || (i >= 2 && isLoss(t[i - 2]))) continue;
      times += 1;
      if (i === t.length - 1) stopped += 1;
      else if (t[i + 1].openedAt >= t[i].closedAt) next.push(t[i + 1]);
    }
  }
  // Een trade die al openstond toen het tweede verlies sloot, is geen beslissing ná twee verliezen en telt niet mee.
  return { times, stopped, overlapped: times - stopped - next.length, outcomes: next.map((t) => t.pnl), ...summary(next) };
}

// 3. Wat droegen de trades na #3 bij?
function afterThird(days, balance) {
  const pick = (from, to) => days.flatMap((d) => d.trades.slice(from, to));
  const later = pick(3);
  const position = (key, list) => ({ key, ...summary(list) });
  return {
    actual: balance,
    actualPnl: net(days.flatMap((d) => d.trades)),
    firstThreePnl: net(pick(0, 3)),
    positions: [position("1", pick(0, 1)), position("2", pick(1, 2)), position("3", pick(2, 3)), position("4", pick(3, 4)), position("5", pick(4, 5)), position("6+", pick(5))],
    firstThreeOnly: balance - net(later),
    later: summary(later),
    buckets: [
      { key: "4", ...summary(pick(3, 4)) },
      { key: "5", ...summary(pick(4, 5)) },
      { key: "6+", ...summary(pick(5)) },
    ],
  };
}

// 4. Hoeveel van de winst tijdens de dag blijft over?
function giveback(days, threshold) {
  const list = [];
  let notable = null; // de grootste teruggave van alle dagen, ook onder de drempel
  for (const d of days) {
    let cum = 0;
    let peak = -Infinity;
    for (const t of [...d.trades].sort((a, b) => a.closedAt - b.closedAt)) {
      cum += t.pnl;
      peak = Math.max(peak, cum);
    }
    const row = { date: d.date, peak, close: cum, giveback: peak - cum };
    if (row.giveback > EPS && (!notable || row.giveback > notable.giveback)) notable = row;
    if (peak >= threshold - EPS) list.push(row);
  }
  return {
    threshold,
    notable,
    days: list.length,
    medianGiveback: median(list.map((x) => x.giveback)),
    atHighShare: share(list.filter((x) => x.giveback < EPS).length, list.length),
    redShare: share(list.filter((x) => x.close < -EPS).length, list.length),
    redDays: list.filter((x) => x.close < -EPS).length,
    atHighDays: list.filter((x) => x.giveback < EPS).length,
    largest: [...list].filter((x) => x.giveback >= EPS).sort((a, b) => b.giveback - a.giveback).slice(0, 5),
  };
}

// 5. Wat kost een comeback?
function comeback(days) {
  const list = days.filter((d) => isLoss(d.trades[0]));
  const rows = list.map((d) => {
    let cum = d.trades[0].pnl;
    let tradesNeeded = null;
    for (let i = 1; i < d.trades.length; i += 1) {
      cum += d.trades[i].pnl;
      if (cum >= -EPS) {
        tradesNeeded = i;
        break;
      }
    }
    return { date: d.date, first: d.trades[0].pnl, tradesNeeded, final: d.net, rest: net(d.trades.slice(1)) };
  });
  const back = rows.filter((r) => r.tradesNeeded != null);
  const never = rows.filter((r) => r.tradesNeeded == null);
  return {
    rows,
    days: rows.length,
    recovered: back.length,
    recoveredShare: share(back.length, rows.length),
    green: rows.filter((r) => r.final > EPS).length,
    greenShare: share(rows.filter((r) => r.final > EPS).length, rows.length),
    typicalFirstLoss: median(rows.map((r) => r.first)),
    tradesNeeded: median(back.map((r) => r.tradesNeeded)),
    neverDays: never.length,
    neverAvg: mean(never.map((r) => r.final)),
    neverMedian: median(never.map((r) => r.final)),
    restNet: sum(rows.map((r) => r.rest)),
  };
}

// 6. ES of NQ? Micro's en de TradeNation-CFD's "US 500" en "US Tech 100" tellen bij hun familie.
export function familyOf(symbol) {
  const s = rootSymbol(symbol);
  if (s === "ES" || s === "MES" || s.startsWith("US 500")) return "ES";
  if (s === "NQ" || s === "MNQ" || s.startsWith("US TECH 100")) return "NQ";
  return null;
}

function instruments(trades) {
  const families = ["ES", "NQ"].map((f) => ({ key: f, ...summary(trades.filter((t) => familyOf(t.symbol) === f)) }));
  // Dollars per contract en per positiegrootte alleen binnen precies hetzelfde product, anders vergelijk je appels met peren.
  const bySymbol = new Map();
  for (const t of trades) {
    const key = rootSymbol(t.symbol);
    if (!bySymbol.has(key)) bySymbol.set(key, []);
    bySymbol.get(key).push(t);
  }
  const products = [...bySymbol.entries()]
    .map(([symbol, list]) => {
      const sizes = new Map();
      for (const t of list) {
        if (!sizes.has(t.qty)) sizes.set(t.qty, []);
        sizes.get(t.qty).push(t);
      }
      const contracts = sum(list.map((t) => t.qty));
      return {
        ...summary(list),
        symbol,
        family: familyOf(symbol),
        contracts,
        perContract: net(list) / (contracts || 1),
        sizes: [...sizes.entries()]
          .map(([qty, l]) => ({ qty, ...summary(l), perContract: net(l) / (sum(l.map((t) => t.qty)) || 1) }))
          .sort((a, b) => b.trades - a.trades)
          .slice(0, 6)
          .sort((a, b) => a.qty - b.qty),
      };
    })
    .sort((a, b) => b.trades - a.trades);
  const [es, nq] = families;
  let verdict = null;
  if (es.trades && nq.trades) {
    const higherWin = es.winRate >= nq.winRate ? "ES" : "NQ";
    const higherProfit = es.perTrade >= nq.perTrade ? "ES" : "NQ";
    verdict = { higherWin, higherProfit, same: higherWin === higherProfit };
  }
  const other = trades.filter((t) => !familyOf(t.symbol)).length;
  // ES- en NQ-producten voor de vergelijking; zonder die twee kijken we naar het meest verhandelde product.
  const compared = products.filter((p) => p.family);
  return { families, products: compared, all: products, main: compared[0] || products[0] || null, verdict, other };
}

// 7. Hoeveel gewone winsten wist één groot verlies uit?
function lossCost(trades, days) {
  const medianWin = median(trades.filter(isWin).map((t) => t.pnl));
  const dayIndex = new Map(days.map((d, i) => [d.date, i]));
  const before = [];
  let cum = 0;
  for (const t of trades) {
    before.push(cum);
    cum += t.pnl;
  }
  const losses = trades
    .map((t, i) => ({ t, i }))
    .filter((x) => isLoss(x.t))
    .sort((a, b) => a.t.pnl - b.t.pnl)
    .slice(0, 5)
    .map(({ t, i }) => {
      let running = before[i];
      let recoveredAt = null;
      for (let j = i; j < trades.length; j += 1) {
        running += trades[j].pnl;
        if (j > i && running >= before[i] - EPS) {
          recoveredAt = trades[j];
          break;
        }
      }
      return {
        date: t.day,
        symbol: t.symbol,
        loss: t.pnl,
        winsErased: medianWin ? Math.abs(t.pnl) / medianWin : null,
        recovered: recoveredAt != null,
        daysToRecover: recoveredAt ? dayIndex.get(recoveredAt.day) - dayIndex.get(t.day) : null,
        stillBelow: recoveredAt ? 0 : before[i] - cum,
      };
    });
  return { medianWin, losses };
}

// 8. Beter geworden of groter gaan handelen?
function progress(trades) {
  const k = trades.length >= WINDOW_FROM ? WINDOW : Math.floor(trades.length / 2);
  if (k < 1) return null;
  const windows = [trades.slice(0, k), trades.slice(-k)];
  const stat = (list) => {
    const contracts = sum(list.map((t) => t.qty));
    return { ...summary(list), contracts, qtyPerTrade: contracts / list.length, perContract: net(list) / (contracts || 1), from: list[0].day, to: list[list.length - 1].day };
  };
  const [early, late] = windows.map(stat);
  // Verschil in netto resultaat = effect van de positiegrootte + effect van het resultaat per contract.
  const sizeEffect = k * (late.qtyPerTrade - early.qtyPerTrade) * early.perContract;
  const edgeEffect = k * late.qtyPerTrade * (late.perContract - early.perContract);
  const perProduct = ["ES", "NQ"].flatMap((f) => {
    const symbols = [...new Set(windows.flat().filter((t) => familyOf(t.symbol) === f).map((t) => rootSymbol(t.symbol)))];
    return symbols.map((symbol) => {
      const [a, b] = windows.map((w) => {
        const l = w.filter((t) => rootSymbol(t.symbol) === symbol);
        const contracts = sum(l.map((t) => t.qty));
        return { trades: l.length, contracts, net: net(l), perContract: l.length ? net(l) / (contracts || 1) : null };
      });
      return { family: f, symbol, early: a, late: b };
    });
  });
  return { window: k, overlap: Math.max(0, 2 * k - trades.length), early, late, difference: late.net - early.net, sizeEffect, edgeEffect, perProduct };
}

// Het algemene beeld voor het begin van het rapport: kerncijfers, long tegenover short, grootste verliezen en wat er in het journal ontbreekt.
function overview(list, days) {
  const all = summary(list);
  const wins = list.filter(isWin);
  const losses = list.filter(isLoss);
  const grossWin = net(wins);
  const grossLoss = net(losses);
  const missing = (fn) => list.filter(fn).length;
  const worstDays = [...days].filter((d) => d.net < -EPS).sort((a, b) => a.net - b.net).slice(0, 2);
  return {
    ...all,
    grossWin,
    grossLoss,
    profitFactor: grossLoss < -EPS ? grossWin / -grossLoss : null,
    neededWinRate: all.avgWin != null && all.avgLoss != null ? -all.avgLoss / (all.avgWin - all.avgLoss) : null,
    largestWin: wins.length ? Math.max(...wins.map((t) => t.pnl)) : null,
    largestLoss: losses.length ? Math.min(...losses.map((t) => t.pnl)) : null,
    directions: ["Long", "Short"].map((d) => ({ key: d, ...summary(list.filter((t) => t.direction === d)) })),
    biggestLosses: [...losses].sort((a, b) => a.pnl - b.pnl).slice(0, 5).map((t) => ({ date: t.day, symbol: t.symbol, direction: t.direction, pnl: t.pnl })),
    worstDays: worstDays.map((d) => ({ date: d.date, net: d.net, trades: d.trades.length })),
    missing: {
      setup: missing((t) => !t.setup),
      mood: missing((t) => !t.mood),
      lesson: missing((t) => !t.lesson),
      r: missing((t) => t.v.R == null),
      screenshot: missing((t) => !t.hasScreenshot),
    },
    fees: sum(list.map((t) => Number(t.fees) || 0)),
    symbols: [...new Set(list.map((t) => rootSymbol(t.symbol)))],
    maxPerDay: Math.max(0, ...days.map((d) => d.trades.length)),
    worstDay: worstDays[0] ? { date: worstDays[0].date, net: worstDays[0].net } : null,
  };
}

export function analyse(trades, account, { threshold = 500 } = {}) {
  const list = enrich(
    trades.filter((t) => t.accountId === account.id),
    [account],
    ANALYSIS_TZ
  ).map((t) => ({ ...t, pnl: t.v.$ }));
  if (!list.length) return null;
  const map = new Map();
  for (const t of list) {
    if (!map.has(t.day)) map.set(t.day, []);
    map.get(t.day).push(t);
  }
  const days = [...map.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, l]) => ({ date, trades: [...l].sort((a, b) => a.openedAt - b.openedAt || a.closedAt - b.closedAt), net: net(l) }));
  const balance = (Number(account.startBalance) || 0) + sum((account.adjustments || []).map((a) => Number(a.amount) || 0)) + net(list);
  return {
    trades: list.length,
    days: days.length,
    from: days[0].date,
    to: days[days.length - 1].date,
    overview: overview(list, days),
    firstTwo: firstTwo(days),
    afterTwoLosses: afterTwoLosses(days),
    afterThird: afterThird(days, balance),
    giveback: giveback(days, threshold),
    comeback: comeback(days),
    instruments: instruments(list),
    lossCost: lossCost(list, days),
    progress: progress(list),
  };
}
