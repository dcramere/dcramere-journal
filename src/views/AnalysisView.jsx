import React, { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { COLORS, MONO, toneColor } from "../theme.js";
import { tr } from "../i18n.js";
import { dateOnlyLabel, money } from "../lib/format.js";
import { analyse } from "../lib/analysis.js";
import { auditChapters, auditShareText } from "../lib/auditText.js";
import { HBars } from "../ui/charts.jsx";
import { Button, Card, Empty, HelpTip, Select } from "../ui/primitives.jsx";

const THRESHOLDS = [25, 50, 100, 250, 500, 1000];

function Table({ head, rows, title, collapsed = false, wide }) {
  const [open, setOpen] = useState(!collapsed);
  const left = (j) => j === 0 || j === wide;
  return (
    <div>
      {collapsed ? (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-1 text-sm font-semibold py-1" style={{ color: COLORS.text }}>
          <ChevronDown size={15} style={{ transform: open ? "none" : "rotate(-90deg)" }} />
          {title}
        </button>
      ) : (
        title && (
          <div className="text-xs font-semibold mb-1" style={{ color: COLORS.text }}>
            {title}
          </div>
        )
      )}
      {open && (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr>
                {head.map((x, j) => (
                  <th key={j} className={`py-2 pr-3 align-bottom font-semibold ${left(j) ? "text-left" : "text-right"}`} style={{ color: COLORS.text, borderBottom: `1px solid ${COLORS.cardBorder}` }}>
                    {x}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${COLORS.grid}` }}>
                  {r.map((c, j) => (
                    <td key={j} className={`py-2.5 pr-3 ${left(j) ? "text-left" : "text-right whitespace-nowrap"}`} style={{ color: j === 0 ? COLORS.text : "#CFC9B8" }}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Block({ b, extra }) {
  if (b.type === "tiles")
    return (
      <div className="grid grid-cols-2 gap-2">
        {b.items.map((x) => (
          <div key={x.label} className="rounded-xl px-4 py-3" style={{ background: COLORS.inputBg, border: `1px solid ${COLORS.cardBorder}` }}>
            <div className="text-xs" style={{ color: COLORS.textMuted }}>
              {x.label}
            </div>
            <div className="text-2xl sm:text-3xl font-bold mt-1" style={{ color: x.tone ? toneColor(x.tone) : COLORS.text }}>
              {x.value}
            </div>
          </div>
        ))}
      </div>
    );
  if (b.type === "table") return <Table {...b} />;
  if (b.type === "bars") return <HBars rows={b.rows.map((r) => ({ key: r.label, label: r.label, value: r.value, text: r.text }))} />;
  if (b.type === "sub")
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
        <h4 className="text-[15px] font-semibold flex items-center gap-2" style={{ color: COLORS.text }}>
          {b.text}
          {b.help && <HelpTip text={b.help} />}
        </h4>
        {b.id === "giveback" && extra}
      </div>
    );
  if (b.type === "callout")
    return (
      <p className="text-sm leading-relaxed" style={{ color: COLORS.text }}>
        <strong style={{ color: COLORS.gold }}>{b.label}:</strong> <strong>{b.text}</strong>
      </p>
    );
  if (b.type === "list")
    return (
      <ul className="list-disc pl-5 flex flex-col gap-1 text-sm leading-relaxed" style={{ color: COLORS.text }}>
        {b.items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    );
  return (
    <p className={`leading-relaxed ${b.type === "note" ? "text-xs italic" : "text-sm"}`} style={{ color: b.type === "note" ? COLORS.textMuted : "#CFC9B8" }}>
      {b.text}
    </p>
  );
}

// Doorlopend performance-rapport voor één account, over het hele journal van dat account.
export function AnalysisView({ trades, account, name }) {
  const [threshold, setThreshold] = useState("500");
  const [copied, setCopied] = useState(false);
  const result = useMemo(() => (account ? analyse(trades, account, { threshold: Number(threshold) }) : null), [trades, account, threshold]);

  if (!result) {
    return (
      <Card>
        <Empty>{tr("Nog geen trades in dit account om te analyseren.")}</Empty>
      </Card>
    );
  }

  const chapters = auditChapters(result);
  const heading = `${tr("Prestatie-analyse")} · ${account.name}${name ? ` · ${name}` : ""}`;
  const pickThreshold = (
    <Select label={tr("Drempel")} value={threshold} onChange={setThreshold} options={THRESHOLDS.map((v) => ({ value: String(v), label: `+${money(v, { dec: 0 })}`, raw: true }))} />
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(auditShareText(chapters, heading));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Card className="w-full max-w-3xl mx-auto sm:px-8 sm:py-7">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h2 className="text-xl font-bold" style={{ color: COLORS.text }}>
            {heading}
          </h2>
          <p className="text-xs mt-1" style={{ color: COLORS.textMuted, fontFamily: MONO }}>
            {tr("{a} · {n} trades op {d} handelsdagen, {f} t/m {t} · tijden in New York (ET) · netto resultaat", {
              a: account.name,
              n: result.trades,
              d: result.days,
              f: dateOnlyLabel(result.from),
              t: dateOnlyLabel(result.to),
            })}
          </p>
        </div>
        <Button onClick={copy}>{copied ? tr("Gekopieerd") : tr("Kopieer als tekst")}</Button>
      </div>

      <div className="flex flex-col gap-9">
        {chapters.map((c, i) => (
          <section key={c.title} className="flex flex-col gap-3">
            <h3 className="text-lg font-bold pb-2" style={{ color: COLORS.text, borderBottom: `1px solid ${COLORS.cardBorder}` }}>
              {i + 1}. {c.title}
            </h3>
            {c.blocks.map((b, k) => (
              <Block key={k} b={b} extra={pickThreshold} />
            ))}
          </section>
        ))}
      </div>
    </Card>
  );
}
