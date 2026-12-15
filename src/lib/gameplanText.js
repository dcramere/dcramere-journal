// De zinnen van het weekplan, in het Nederlands en Engels (de rekenkern staat in gameplan.js).
import { tr } from "../i18n.js";
import { fixed, money, shortDate, weekdayLong } from "./format.js";
import { focusText, insightText, periodLabel } from "./reportText.js";
import { newsName } from "./news.js";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const rr = (v) => `${fixed(v, 2, { sign: true })}R`;

export const weekTitle = (plan) => periodLabel("week", plan.week.key, plan.week.start, plan.week.end);
export const dayName = (day) => cap(weekdayLong(day.dow));
export const newsLine = (n) => tr("{name} om {time} (ET)", { name: newsName(n.id), time: n.time });

// De spelregels: eerst de vaste limieten, dan de regels uit je cijfers.
export function ruleTexts(plan) {
  const out = [];
  const l = plan.limits;
  if (l) {
    out.push(tr("Maximaal {n} trades per dag. Daarna stop je.", { n: l.maxTrades }));
    out.push(
      l.stopUsd
        ? tr("Stop voor de dag na {n} verliezen op rij, of bij {usd} verlies.", { n: l.stopLosses, usd: money(l.stopUsd, { dec: 0 }) })
        : tr("Stop voor de dag na {n} verliezen op rij.", { n: l.stopLosses })
    );
    if (l.riskUsd) out.push(tr("Risico per trade: ongeveer {usd}. Houd dat gelijk, ook na een verlies.", { usd: money(l.riskUsd, { dec: 0 }) }));
  }
  for (const r of plan.rules) out.push(focusText(r, "week"));
  // Zwakke uren en dagen: alleen als de focus of een regel er niet al over gaat.
  const said = new Set([plan.focus?.id, ...plan.rules.map((r) => r.id)]);
  for (const p of plan.patterns) if (p.id.startsWith("worst_") && !said.has(p.id)) out.push(insightText(p, "week"));
  if (plan.newsEdge) out.push(tr("Op nieuwsdagen verlies je gemiddeld {avgR} over {n} trades. Wacht met je eerste trade tot de publicatie voorbij is.", { avgR: rr(plan.newsEdge.avgR), n: plan.newsEdge.trades }));
  return out;
}

// Sterke punten: eerst je beste uur en dag over 8 weken, daarna de goede punten van de laatste week (zonder dubbelen).
export function strengthTexts(plan) {
  const best = plan.patterns.filter((p) => p.id.startsWith("best_"));
  const own = new Set(best.map((p) => p.id));
  return [...best, ...plan.strengths.filter((i) => !own.has(i.id))].slice(0, 3).map((i) => insightText(i, "week"));
}

export const basisText = (plan) => tr("Gebaseerd op week {n} en je trades van de laatste 8 weken.", { n: Number(plan.basis.key.split("-W")[1]) });

// Een kant-en-klaar bericht voor WhatsApp.
export function planShareText(plan, { name, accountName }) {
  const head = tr("🎯 *Weekplan {week}*", { week: weekTitle(plan) });
  const lines = [name ? `${head} — ${name}${accountName ? ` · ${accountName}` : ""}` : head];
  if (plan.focus) lines.push("", tr("*Focus*: {focus}", { focus: focusText(plan.focus, "week") }));
  const rules = ruleTexts(plan);
  if (rules.length) lines.push("", tr("📋 *Mijn regels*"), ...rules.map((t) => `• ${t}`));
  const strengths = strengthTexts(plan);
  if (strengths.length) lines.push("", tr("✅ *Dit houd ik vast*"), ...strengths.map((t) => `• ${t}`));
  const news = plan.days.filter((d) => d.news.length);
  if (news.length) lines.push("", tr("📰 *Nieuws deze week*"), ...news.map((d) => `• ${dayName(d)} ${shortDate(d.date)}: ${d.news.map(newsLine).join(", ")}`));
  return lines.join("\n");
}
