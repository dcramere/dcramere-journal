import React from "react";
import { Wallet } from "lucide-react";
import { COLORS, MONO } from "../theme.js";
import { tr } from "../i18n.js";
import { money } from "../lib/format.js";
import { riskBase } from "../lib/model.js";

const sumAdj = (a) => (a.adjustments || []).reduce((s, x) => s + Number(x.amount || 0), 0);

function riskText(a) {
  const v = Number(a.riskValue) || 0;
  if (!v) return tr("geen gepland risico");
  if (a.riskUnit === "$") return tr("{v} per trade", { v: money(v) });
  if (a.riskMode === "COMPOUNDING") return tr("{p}% van je saldo", { p: v });
  const base = riskBase(a);
  return Number(a.startBalance) > 0
    ? tr("{p}% van je startsaldo (≈ {v})", { p: v, v: money((base * v) / 100) })
    : tr("{p}% van je stortingen (≈ {v})", { p: v, v: money((base * v) / 100) });
}

const Fact = ({ label, children }) => (
  <span className="whitespace-nowrap">
    <span className="uppercase tracking-widest text-[9px] mr-1" style={{ color: COLORS.textMuted, fontFamily: MONO }}>
      {label}
    </span>
    <span className="font-semibold" style={{ color: COLORS.text }}>
      {children}
    </span>
  </span>
);

const TypeBadge = ({ type }) => (
  <span className="text-[9px] tracking-widest rounded px-1.5 py-0.5" style={{ color: COLORS.gold, border: `1px solid ${COLORS.gold}`, fontFamily: MONO }}>
    {type}
  </span>
);

// Laat zien naar welk account je kijkt: naam, broker, soort, saldo, kapitaal en gepland risico.
// Bij "Alle accounts" staan alle accounts naast elkaar; klik er een aan om alleen dat account te zien.
export function AccountBanner({ accounts, accountId, balances, counts, onPick }) {
  if (!accounts.length) return null;
  const box = { background: COLORS.card, border: `1px solid ${COLORS.cardBorder}` };

  if (accountId === "all") {
    if (accounts.length < 2) return null;
    return (
      <div className="rounded-xl px-3 py-2.5 mb-4 flex flex-wrap items-center gap-2 text-xs" style={box}>
        <span className="flex items-center gap-1.5 font-semibold" style={{ color: COLORS.text }}>
          <Wallet size={14} color={COLORS.gold} />
          {tr("Alle accounts samen ({n})", { n: accounts.length })}
        </span>
        {accounts.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onPick(a.id)}
            title={tr("Alleen dit account bekijken")}
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1"
            style={{ background: COLORS.inputBg, border: `1px solid ${COLORS.cardBorder}`, color: COLORS.text }}
          >
            <span className="font-semibold">{a.name}</span>
            <TypeBadge type={a.type} />
            <span style={{ color: COLORS.textMuted, fontFamily: MONO }}>{money(balances.get(a.id) ?? 0)}</span>
          </button>
        ))}
      </div>
    );
  }

  const a = accounts.find((x) => x.id === accountId);
  if (!a) return null;
  const adj = sumAdj(a);
  const start = Number(a.startBalance) || 0;
  return (
    <div className="rounded-xl px-3 py-2.5 mb-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs" style={{ ...box, borderLeft: `3px solid ${COLORS.gold}` }}>
      <span className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: COLORS.text }}>
        <Wallet size={15} color={COLORS.gold} />
        {a.name}
        <TypeBadge type={a.type} />
      </span>
      {a.broker && <Fact label={tr("Broker")}>{a.broker}</Fact>}
      <Fact label={tr("Saldo")}>{money(balances.get(a.id) ?? start + adj)}</Fact>
      <Fact label={tr("Kapitaal")}>
        {start > 0 && adj !== 0
          ? tr("{s} start, {d} gestort/opgenomen", { s: money(start), d: money(adj, { sign: true }) })
          : start > 0
          ? tr("{s} start", { s: money(start) })
          : tr("{d} netto gestort", { d: money(adj) })}
      </Fact>
      <Fact label={tr("Risico")}>{riskText(a)}</Fact>
      <Fact label={tr("Trades")}>{counts.get(a.id) || 0}</Fact>
    </div>
  );
}
