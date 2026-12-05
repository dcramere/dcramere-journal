import React, { useMemo, useState } from "react";
import { COLORS, MONO } from "../theme.js";
import { tr } from "../i18n.js";
import { dateOnlyLabel, money } from "../lib/format.js";
import { analyse } from "../lib/analysis.js";
import { analysisSections, analysisShareText } from "../lib/analysisText.js";
import { Button, Card, Empty, HelpTip, Select } from "../ui/primitives.jsx";

const THRESHOLDS = [25, 50, 100, 250, 500, 1000];

function Table({ title, head, rows }) {
  return (
    <div className="overflow-x-auto">
      {title && (
        <div className="text-[10px] uppercase tracking-widest mb-1" style={{ color: COLORS.gold, fontFamily: MONO }}>
          {title}
        </div>
      )}
      <table className="w-full text-xs" style={{ fontFamily: MONO }}>
        <thead>
          <tr style={{ color: COLORS.textMuted }}>
            {head.map((h, i) => (
              <th key={i} className={`font-normal py-1 pr-3 align-bottom ${i === 0 ? "text-left" : "text-right"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} style={{ borderTop: `1px solid ${COLORS.grid}`, color: COLORS.text }}>
              {r.map((c, j) => (
                <td key={j} className={`py-1.5 pr-3 ${j === 0 ? "text-left font-semibold" : "text-right whitespace-nowrap"}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// De acht prestatievragen voor één account, over het hele journal van dat account.
export function AnalysisView({ trades, account, name }) {
  const [threshold, setThreshold] = useState("500");
  const [copied, setCopied] = useState(false);
  const result = useMemo(() => (account ? analyse(trades, account, { threshold: Number(threshold) }) : null), [trades, account, threshold]);
  const sections = result ? analysisSections(result) : [];

  if (!result) {
    return (
      <Card>
        <Empty>{tr("Nog geen trades in dit account om te analyseren.")}</Empty>
      </Card>
    );
  }

  const heading = `${tr("Prestatie-analyse")} · ${account.name}${name ? ` · ${name}` : ""}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(analysisShareText(sections, heading));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs" style={{ color: COLORS.textMuted }}>
          {tr("{a} · {n} trades op {d} handelsdagen, {f} t/m {t} · tijden in New York (ET) · netto resultaat", {
            a: account.name,
            n: result.trades,
            d: result.days,
            f: dateOnlyLabel(result.from),
            t: dateOnlyLabel(result.to),
          })}
        </p>
        <Button onClick={copy}>{copied ? tr("Gekopieerd") : tr("Kopieer als tekst")}</Button>
      </div>

      {sections.map((s) => (
        <Card key={s.id}>
          <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
            <h3 className="text-sm font-semibold flex items-center gap-2" style={{ color: COLORS.text }}>
              {s.title}
              {s.help && <HelpTip text={s.help} />}
            </h3>
            {s.id === "giveback" && (
              <Select
                label={tr("Drempel")}
                value={threshold}
                onChange={setThreshold}
                options={THRESHOLDS.map((v) => ({ value: String(v), label: `+${money(v, { dec: 0 })}`, raw: true }))}
              />
            )}
          </div>
          <p className="text-sm mb-3 leading-relaxed" style={{ color: COLORS.gold }}>
            {s.lead}
          </p>
          <div className="flex flex-col gap-4">
            {s.tables.map((t, i) => (
              <Table key={i} {...t} />
            ))}
          </div>
          {s.notes.map((n) => (
            <p key={n} className="text-xs mt-2" style={{ color: COLORS.textMuted }}>
              {n}
            </p>
          ))}
        </Card>
      ))}
    </div>
  );
}
