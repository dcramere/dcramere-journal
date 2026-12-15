import React, { useMemo, useState } from "react";
import { CheckCircle2, ClipboardList, Newspaper, Target } from "lucide-react";
import { COLORS, MONO } from "../theme.js";
import { tr } from "../i18n.js";
import { shortDate } from "../lib/format.js";
import { buildGamePlan } from "../lib/gameplan.js";
import { basisText, dayName, newsLine, planShareText, ruleTexts, strengthTexts, weekTitle } from "../lib/gameplanText.js";
import { focusText } from "../lib/reportText.js";
import { todayInTz } from "../lib/tz.js";
import { Button, Card, Empty } from "../ui/primitives.jsx";

const Heading = ({ icon, children, color }) => (
  <div className="flex items-center gap-2 text-sm font-semibold mb-2" style={{ color }}>
    {icon}
    {children}
  </div>
);

const Bullet = ({ children, color }) => (
  <li className="text-xs leading-relaxed pl-3" style={{ color: COLORS.text, borderLeft: `2px solid ${color}` }}>
    {children}
  </li>
);

function DayCard({ day }) {
  const tone = day.tag === "best" ? COLORS.green : day.tag === "worst" ? COLORS.gold : COLORS.grid;
  return (
    <div className="rounded-lg px-3 py-2" style={{ background: COLORS.inputBg, border: `1px solid ${tone}` }}>
      <div className="text-[9px] uppercase tracking-widest" style={{ color: COLORS.textMuted, fontFamily: MONO }}>
        {shortDate(day.date)}
      </div>
      <div className="text-sm font-semibold" style={{ color: COLORS.text }}>
        {dayName(day)}
      </div>
      {day.tag && (
        <div className="text-[10px] mt-0.5" style={{ color: tone }}>
          {day.tag === "best" ? tr("Je sterkste dag") : tr("Je zwakste dag: selectiever")}
        </div>
      )}
      {day.news.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-0.5">
          {day.news.map((n) => (
            <li key={n.id} className="text-[11px]" style={{ color: COLORS.gold }}>
              {newsLine(n)}
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-[11px] mt-1" style={{ color: COLORS.textMuted }}>
          {tr("Geen nieuws")}
        </div>
      )}
    </div>
  );
}

// Het weekplan: wat je de komende week doet en laat, automatisch uit je cijfers. Alleen lezen, ook voor de coach.
export function GamePlanView({ trades, account, tz, name, accountName }) {
  const plan = useMemo(() => (account ? buildGamePlan({ trades, account, tz, today: todayInTz(tz) }) : null), [trades, account, tz]);
  const [copied, setCopied] = useState(false);
  if (!plan) return <Card><Empty>{tr("Kies eerst een account.")}</Empty></Card>;

  const text = () => planShareText(plan, { name, accountName });
  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  const rules = ruleTexts(plan);
  const strengths = strengthTexts(plan);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h3 className="text-base font-semibold" style={{ color: COLORS.text }}>
          {tr("Weekplan {label}", { label: weekTitle(plan) })}
          {accountName ? ` · ${accountName}` : ""}
        </h3>
        {plan.basis && (
          <div className="flex gap-2">
            <Button onClick={copy}>{copied ? tr("Gekopieerd") : tr("Kopieer als tekst")}</Button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(text())}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg px-3 py-1.5 text-xs font-semibold"
              style={{ background: COLORS.inputBg, border: `1px solid ${COLORS.cardBorder}`, color: COLORS.text }}
            >
              {tr("Deel via WhatsApp")}
            </a>
          </div>
        )}
      </div>
      <p className="text-xs mb-4" style={{ color: COLORS.textMuted }}>
        {plan.week.upcoming ? tr("Je plan voor de komende week.") : tr("Je plan voor deze week.")} {plan.basis ? basisText(plan) : ""}
      </p>

      <div className="flex flex-col gap-4">
        {plan.focus ? (
          <div className="rounded-lg px-3 py-3 flex items-start gap-2" style={{ background: COLORS.goldSoft, border: `1px solid ${COLORS.gold}` }}>
            <Target size={16} color={COLORS.gold} className="shrink-0 mt-0.5" />
            <div>
              <div className="text-[10px] uppercase tracking-widest" style={{ color: COLORS.gold, fontFamily: MONO }}>
                {tr("Jouw focus")}
              </div>
              <div className="text-sm font-semibold mt-0.5" style={{ color: COLORS.text }}>
                {focusText(plan.focus, "week")}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs" style={{ color: COLORS.textMuted }}>
            {tr("Er zijn de afgelopen 4 weken geen trades gelogd, dus er is nog geen persoonlijk plan. Hieronder zie je wel het nieuws van de week. Zodra je trades logt, verschijnen je focus en regels hier.")}
          </p>
        )}

        {rules.length > 0 && (
          <div>
            <Heading icon={<ClipboardList size={16} />} color={COLORS.gold}>
              {tr("Jouw spelregels")}
            </Heading>
            <ul className="flex flex-col gap-2">
              {rules.map((t, i) => (
                <Bullet key={i} color={COLORS.gold}>
                  {t}
                </Bullet>
              ))}
            </ul>
          </div>
        )}

        {strengths.length > 0 && (
          <div>
            <Heading icon={<CheckCircle2 size={16} />} color={COLORS.green}>
              {tr("Dit houd je vast")}
            </Heading>
            <ul className="flex flex-col gap-2">
              {strengths.map((t, i) => (
                <Bullet key={i} color={COLORS.green}>
                  {t}
                </Bullet>
              ))}
            </ul>
          </div>
        )}

        <div>
          <Heading icon={<Newspaper size={16} />} color={COLORS.text}>
            {tr("Je week")}
          </Heading>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {plan.days.map((d) => (
              <DayCard key={d.date} day={d} />
            ))}
          </div>
        </div>
      </div>
    </Card>
  );
}
