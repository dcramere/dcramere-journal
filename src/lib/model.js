import { detectLang, tr } from "../i18n.js";
import { partsInTz, wallToEpoch } from "./tz.js";

export const SCHEMA_VERSION = 2;
export const DEFAULT_TZ = "America/New_York";
export const ACCOUNT_TYPES = ["LIVE", "PROP", "PAPER", "BACKTEST"];
export const UNITS = ["$", "%", "R"];

export function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function makeAccount(partial = {}) {
  return {
    id: newId(),
    name: tr("Mijn journal"),
    broker: tr("Handmatig"),
    type: "LIVE",
    startBalance: 10000,
    riskMode: "FIXED", // FIXED | COMPOUNDING
    riskUnit: "%", // % | $
    riskValue: 1,
    commission: 0, // per contract, round turn
    adjustments: [], // { id, date, amount, note } — stortingen (+) en opnames (−)
    ...partial,
  };
}

export function defaultSettings() {
  return { timezone: DEFAULT_TZ, unit: "$", period: "all", accountId: "all", lang: detectLang(), imports: [] };
}

function adjustmentsUpTo(account, date) {
  return (account.adjustments || []).filter((a) => !date || a.date <= date).reduce((s, a) => s + Number(a.amount || 0), 0);
}

// Het kapitaal waarop een vast percentage risico wordt gebaseerd: het startsaldo. Bestaat het account alleen uit
// stortingen (startsaldo 0, bijvoorbeeld na een TradeNation-import), dan is dat wat er op die dag netto is gestort.
export function riskBase(account, date) {
  const start = Number(account.startBalance) || 0;
  return start > 0 ? start : Math.max(0, adjustmentsUpTo(account, date));
}

// Het kapitaal waarmee een account begon te handelen: startsaldo plus de stortingen en opnames tot en met de dag van de eerste trade.
// Daarop rekenen we de terugval in procenten, zodat die ook klopt als het geld uit stortingen komt.
export function openingCapital(accounts, trades, tz) {
  let total = 0;
  for (const a of accounts) {
    const own = trades.filter((t) => t.accountId === a.id);
    const first = own.length ? Math.min(...own.map((t) => t.closedAt)) : null;
    total += (Number(a.startBalance) || 0) + (first == null ? 0 : adjustmentsUpTo(a, partsInTz(first, tz).date));
  }
  return total;
}

// Welk account er getoond wordt. Elk account heeft zijn eigen journal; er wordt nooit over accounts heen opgeteld.
// Is de bewaarde keuze er niet (meer), dan het account met de laatste trade, anders het eerste.
export function resolveAccountId(accounts, trades, wanted) {
  if (accounts.some((a) => a.id === wanted)) return wanted;
  const known = new Set(accounts.map((a) => a.id));
  let best = null;
  let bestAt = -Infinity;
  for (const t of trades) {
    if (known.has(t.accountId) && t.closedAt > bestAt) {
      bestAt = t.closedAt;
      best = t.accountId;
    }
  }
  return best || accounts[0]?.id || "all";
}

// Geplande risico per trade in dollars, op het moment dat de trade wordt genomen.
export function riskDollars(account, balanceBefore, date) {
  const base = account.riskMode === "COMPOUNDING" ? balanceBefore : riskBase(account, date);
  const value = Number(account.riskValue) || 0;
  return account.riskUnit === "$" ? value : (base * value) / 100;
}

// Verrijkt trades met afgeleide waarden: dag, uur, saldo en de waarde in $, % en R.
// Geeft een lijst terug die oplopend op sluitmoment is gesorteerd.
export function enrich(trades, accounts, tz) {
  const byAccount = new Map(accounts.map((a) => [a.id, a]));
  const grouped = new Map();
  for (const t of trades) {
    if (!byAccount.has(t.accountId)) continue;
    if (!grouped.has(t.accountId)) grouped.set(t.accountId, []);
    grouped.get(t.accountId).push(t);
  }

  const out = [];
  for (const [accountId, list] of grouped) {
    const account = byAccount.get(accountId);
    list.sort((a, b) => a.closedAt - b.closedAt || a.openedAt - b.openedAt);
    let cum = 0;
    for (const t of list) {
      const closeParts = partsInTz(t.closedAt, tz);
      const openParts = partsInTz(t.openedAt, tz);
      const balBefore = account.startBalance + adjustmentsUpTo(account, closeParts.date) + cum;
      const pnl = Number(t.pnl) || 0;
      const risk = riskDollars(account, balBefore, closeParts.date);
      const base = account.riskMode === "COMPOUNDING" ? balBefore : riskBase(account, closeParts.date);
      const r = t.r != null && t.r !== "" ? Number(t.r) : risk > 0 ? pnl / risk : null;
      cum += pnl;
      out.push({
        ...t,
        qty: Number(t.qty) || 1,
        day: closeParts.date,
        month: closeParts.month,
        dow: closeParts.dow,
        openHour: openParts.h,
        openHourFrac: openParts.hourFrac,
        balBefore,
        balAfter: balBefore + pnl,
        risk,
        v: { $: pnl, "%": base > 0 ? (pnl / base) * 100 : null, R: r },
      });
    }
  }
  out.sort((a, b) => a.closedAt - b.closedAt || a.openedAt - b.openedAt);
  return out;
}

// Zet oude "entries" (alleen resultaat in R) om naar het trade-model.
export function migrateEntries(entries, account, tz) {
  const ordered = [...entries].reverse(); // oude lijst staat nieuwste-eerst
  return ordered.map((e, i) => {
    const [y, mo, d] = String(e.date || "").split("-").map(Number);
    const ok = y && mo && d;
    const closedAt = ok ? wallToEpoch(y, mo, d, 12, 0, i % 60, tz) : Date.now();
    const r = Number(e.result);
    const price = (x) => (x === "" || x == null || Number.isNaN(Number(x)) ? null : Number(x));
    return {
      id: e.id,
      accountId: account.id,
      symbol: String(e.symbol || "").toUpperCase(),
      direction: e.direction === "Short" ? "Short" : "Long",
      qty: 1,
      entryPrice: price(e.entryPrice),
      exitPrice: price(e.exitPrice),
      openedAt: closedAt,
      closedAt,
      pnl: Number.isFinite(r) ? r * riskDollars(account, riskBase(account)) : 0,
      fees: 0,
      r: Number.isFinite(r) ? r : null,
      setup: e.setup || "",
      mood: e.mood || "",
      lesson: e.lesson || "",
      positionSize: e.positionSize || "",
      hasScreenshot: !!e.hasScreenshot,
      source: "legacy",
    };
  });
}

// De server bewaart symbolen in hoofdletters ("US TECH 100"), een bestand kan "US Tech 100" schrijven: vergelijk zonder hoofdletters.
export function tradeKey(t) {
  return [t.accountId, String(t.symbol).toUpperCase(), t.direction, t.qty, t.openedAt, t.closedAt, Number(t.pnl).toFixed(2)].join("|");
}

// Sleutel op de minuut van sluiten, voor trades waarvan de seconden ontbreken (handmatig ingevoerd of eerder bewerkt).
const minuteKey = (t) => [t.accountId, String(t.symbol).toUpperCase(), t.direction, t.qty, Math.floor(t.closedAt / 60000), Number(t.pnl).toFixed(2)].join("|");
const wholeMinutes = (t) => t.openedAt % 60000 === 0 && t.closedAt % 60000 === 0;

// Sleutel zonder tijdstip (wel de duur), alleen voor trades met in- en uitstapprijs.
const fillKey = (t) =>
  t.entryPrice == null || t.exitPrice == null
    ? null
    : [t.accountId, String(t.symbol).toUpperCase(), t.direction, t.qty, Number(t.pnl).toFixed(2), t.entryPrice, t.exitPrice, t.closedAt - t.openedAt].join("|");
const isZoneShift = (ms) => ms !== 0 && Math.abs(ms) <= 14 * 3600000 && ms % 900000 === 0;

// Welke trades uit een import zijn nieuw? Bestaande trades (met hun emotie, setup en notities) blijven onaangeraakt.
export function splitNewTrades(existing, incoming) {
  const exact = new Map();
  for (const t of existing) {
    const k = tradeKey(t);
    if (!exact.has(k)) exact.set(k, []);
    exact.get(k).push(t);
  }
  const used = new Set();
  const inFile = new Set();
  const rest = [];
  let skipped = 0;
  for (const t of incoming) {
    const k = tradeKey(t);
    const hit = exact.get(k)?.find((x) => !used.has(x));
    if (hit) used.add(hit);
    if (hit || inFile.has(k)) skipped += 1;
    else rest.push(t);
    inFile.add(k);
  }
  const byMinute = new Map();
  for (const t of existing) {
    if (used.has(t) || !wholeMinutes(t)) continue;
    const k = minuteKey(t);
    if (!byMinute.has(k)) byMinute.set(k, []);
    byMinute.get(k).push(t);
  }
  const unmatched = [];
  for (const t of rest) {
    const hit = byMinute.get(minuteKey(t))?.pop();
    if (hit) {
      used.add(hit);
      skipped += 1;
    } else unmatched.push(t);
  }
  // Eerder in een andere tijdzone ingelezen: zelfde prijzen, resultaat en duur, met een verschil in hele kwartieren.
  const byFill = new Map();
  for (const t of existing) {
    const k = !used.has(t) && fillKey(t);
    if (!k) continue;
    if (!byFill.has(k)) byFill.set(k, []);
    byFill.get(k).push(t);
  }
  const fresh = [];
  for (const t of unmatched) {
    const list = byFill.get(fillKey(t));
    const i = list ? list.findIndex((x) => isZoneShift(x.openedAt - t.openedAt)) : -1;
    if (i >= 0) {
      list.splice(i, 1);
      skipped += 1;
    } else fresh.push(t);
  }
  return { fresh, skipped };
}
