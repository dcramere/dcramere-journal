import React, { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { COLORS, MONO, toneColor } from "../theme.js";
import { tr } from "../i18n.js";
import { money } from "../lib/format.js";
import { analyse } from "../lib/analysis.js";
import { auditReport, auditShareText, chapterTitle } from "../lib/auditText.js";
import { HBars } from "../ui/charts.jsx";
import { Button, Card, Empty, Select } from "../ui/primitives.jsx";

const THRESHOLDS = [25, 50, 100, 250, 500, 1000];
const BODY = "#CFC9B8";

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
          <div className="text-sm font-semibold mb-1" style={{ color: COLORS.text }}>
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
                    <td key={j} className={`py-2.5 pr-3 ${left(j) ? "text-left" : "text-right whitespace-nowrap"}`} style={{ color: j === 0 ? COLORS.text : BODY }}>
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

function Block({ b }) {
  if (b.type === "tiles")
    return (
      <div className="grid grid-cols-2 gap-2">
        {b.items.map((x) => (
          <div key={x.label} className="rounded-xl px-4 py-3" style={{ background: COLORS.inputBg, border: `1px solid ${COLORS.cardBorder}` }}>
            <div className="text-xs" style={{ color: COLORS.textMuted }}>
              {x.label}
            </div>
            <div className={`font-bold mt-1 ${b.small ? "text-lg" : "text-2xl sm:text-3xl"}`} style={{ color: x.tone ? toneColor(x.tone) : COLORS.text }}>
              {x.value}
            </div>
            {x.sub && (
              <div className="text-xs mt-1 leading-relaxed" style={{ color: COLORS.textMuted }}>
                {x.sub}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  if (b.type === "table") return <Table {...b} />;
  if (b.type === "bars")
    return (
      <figure className="rounded-xl p-3" style={{ border: `1px solid ${COLORS.cardBorder}` }}>
        <figcaption className="text-xs mb-2" style={{ color: COLORS.textMuted }}>
          {b.title}
        </figcaption>
        <HBars rows={b.rows.map((r, i) => ({ key: `${r.label}-${i}`, label: r.label, value: r.value, text: r.text }))} />
      </figure>
    );
  if (b.type === "sub")
    return (
      <h4 className="text-[15px] font-semibold pt-2" style={{ color: COLORS.text }}>
        {b.text}
      </h4>
    );
  if (b.type === "callout")
    return (
      <p className="text-sm leading-relaxed" style={{ color: COLORS.text }}>
        <strong style={{ color: COLORS.gold }}>{b.label}:</strong> <strong className="font-semibold">{b.text}</strong>
      </p>
    );
  if (b.type === "list")
    return (
      <ul className="list-disc pl-5 flex flex-col gap-1.5 text-sm leading-relaxed" style={{ color: BODY }}>
        {b.items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    );
  if (b.type === "steps")
    return (
      <ol className="flex flex-col gap-3">
        {b.items.map((x, i) => (
          <li key={x.title} className="text-sm leading-relaxed">
            <strong style={{ color: COLORS.text }}>
              {i + 1}. {x.title}
            </strong>
            <p style={{ color: BODY }}>{x.text}</p>
          </li>
        ))}
      </ol>
    );
  if (b.type === "question")
    return (
      <p className="text-base font-bold leading-relaxed rounded-xl px-4 py-3" style={{ color: COLORS.gold, background: COLORS.goldSoft, border: `1px solid ${COLORS.gold}` }}>
        {b.text}
      </p>
    );
  return (
    <p className={`leading-relaxed ${b.type === "note" ? "text-xs italic" : "text-sm"}`} style={{ color: b.type === "note" ? COLORS.textMuted : BODY }}>
      {b.text}
    </p>
  );
}

// Volledige audit van één account, over het hele journal van dat account.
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

  const report = auditReport(result);
  const heading = `DCRAMERE · ${account.name}${name ? ` · ${name}` : ""}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(auditShareText(report, heading));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Card className="w-full max-w-3xl mx-auto sm:px-8 sm:py-7">
      <header className="mb-7">
        <div className="text-[11px] uppercase tracking-widest" style={{ color: COLORS.gold, fontFamily: MONO }}>
          {heading}
        </div>
        <h2 className="text-2xl font-bold mt-1" style={{ color: COLORS.text }}>
          {report.title}
        </h2>
        <p className="text-sm mt-1" style={{ color: COLORS.textMuted }}>
          {report.subtitle}
        </p>
        <div className="mt-3">
          <Button onClick={copy}>{copied ? tr("Gekopieerd") : tr("Kopieer als tekst")}</Button>
        </div>
      </header>

      <div className="flex flex-col gap-10">
        {report.chapters.map((c) => (
          <section key={c.id} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-2 pb-2" style={{ borderBottom: `1px solid ${COLORS.cardBorder}` }}>
              <h3 className="text-lg font-bold" style={{ color: COLORS.text }}>
                {chapterTitle(c)}
              </h3>
              {c.threshold && (
                <Select label={tr("Drempel")} value={threshold} onChange={setThreshold} options={THRESHOLDS.map((v) => ({ value: String(v), label: `+${money(v, { dec: 0 })}`, raw: true }))} />
              )}
            </div>
            {c.blocks.map((b, k) => (
              <Block key={`${c.id}-${k}`} b={b} />
            ))}
          </section>
        ))}
      </div>
    </Card>
  );
}
