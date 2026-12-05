// Bouwt het doorlopende performance-rapport als hoofdstukken met blokken (tekst, tegels, tabellen, staven, lijsten).
// Scherm en 'kopieer als tekst' gebruiken dezelfde blokken. Alle oordelen volgen vaste regels uit de cijfers.
import { tr } from "../i18n.js";
import { dateOnlyLabel, fixed, money, pct, shortDate } from "./format.js";
import { analysisSections } from "./analysisText.js";

const usd = (v) => (v == null ? "—" : money(v, { sign: true }));
const plain = (v) => (v == null ? "—" : money(v));
const per = (v) => (v == null ? "—" : pct(v));
const SMALL = 100; // minder trades dan dit: conclusies voorzichtig formuleren

const p = (text) => ({ type: "text", text });
const strong = (label, text) => ({ type: "callout", label, text });
const h = (text) => ({ type: "sub", text });
const table = (head, rows, extra = {}) => ({ type: "table", head, rows, ...extra });

function performance(a) {
  const o = a.overview;
  return {
    title: tr("Je handelsresultaat"),
    blocks: [
      {
        type: "tiles",
        items: [
          { label: tr("Netto resultaat"), value: usd(o.net), tone: o.net },
          { label: tr("Win %"), value: per(o.winRate) },
          { label: tr("Totaal trades"), value: String(o.trades) },
          { label: tr("Profit factor"), value: o.profitFactor == null ? "—" : fixed(o.profitFactor, 2), tone: o.profitFactor == null ? 0 : o.profitFactor - 1 },
        ],
      },
      table(
        [tr("Cijfer"), tr("Resultaat")],
        [
          [tr("Winnende trades"), String(o.wins)],
          [tr("Verliezende trades"), String(o.losses)],
          [tr("Bruto winst"), usd(o.grossWin)],
          [tr("Bruto verlies"), usd(o.grossLoss)],
          [tr("Gemiddelde winnaar"), usd(o.avgWin)],
          [tr("Gemiddelde verliezer"), usd(o.avgLoss)],
          [tr("Grootste winnaar"), usd(o.largestWin)],
          [tr("Grootste verliezer"), usd(o.largestLoss)],
          [tr("Gemiddeld resultaat per trade"), usd(o.perTrade)],
        ],
        { collapsed: true, title: tr("Extra statistieken") }
      ),
    ],
  };
}

function direction(a) {
  const [long, short] = a.overview.directions;
  const names = { Long: "Long", Short: "Short" };
  let observation;
  if (!long.trades || !short.trades) observation = tr("Je handelde alleen {d}, dus er valt niets te vergelijken.", { d: long.trades ? "long" : "short" });
  else {
    const better = long.net >= short.net ? long : short;
    const worse = better === long ? short : long;
    observation =
      better.net <= 0
        ? tr("Beide richtingen staan niet in de plus; {w} kost het meest ({wv}).", { w: names[worse.key], wv: usd(worse.net) })
        : worse.net < 0
        ? tr("Je {b}-trades verdienen geld ({bv}), je {w}-trades kosten geld ({wv}).", { b: names[better.key], bv: usd(better.net), w: names[worse.key], wv: usd(worse.net) })
        : tr("Je {b}-trades dragen duidelijk meer bij ({bv}) dan je {w}-trades ({wv}).", { b: names[better.key], bv: usd(better.net), w: names[worse.key], wv: usd(worse.net) });
  }
  const blocks = [
    { type: "bars", rows: a.overview.directions.filter((d) => d.trades).map((d) => ({ label: d.key, value: d.net, text: usd(d.net) })) },
    table([tr("Richting"), tr("Trades"), tr("Win %"), tr("Netto resultaat")], a.overview.directions.map((d) => [d.key, String(d.trades), per(d.winRate), usd(d.net)])),
    strong(tr("Observatie"), observation),
  ];
  if (long.trades && short.trades) {
    blocks.push(p(tr("Kijk of je setups aan de sterke kant een betere instap, een duidelijker trend of meer doorloop hebben.")));
    if (a.overview.trades < SMALL) blocks.push(p(tr("Schrap de zwakke richting niet alleen op basis van deze steekproef van {n} trades.", { n: a.overview.trades })));
  }
  return { title: tr("Long tegenover short"), blocks };
}

function opportunity(a) {
  const o = a.overview;
  const loss = o.avgLoss == null ? null : -o.avgLoss;
  const ratio = loss && o.avgWin ? loss / o.avgWin : null;
  const blocks = [
    table(
      [tr("Cijfer"), tr("Resultaat")],
      [
        [tr("Win %"), per(o.winRate)],
        [tr("Win % nodig om quitte te spelen"), per(o.neededWinRate)],
        [tr("Gemiddelde winnaar"), usd(o.avgWin)],
        [tr("Gemiddelde verliezer"), usd(o.avgLoss)],
      ]
    ),
  ];
  let advice;
  if (ratio == null) advice = tr("Er zijn winnende en verliezende trades nodig voor een advies.");
  else if (ratio > 1.2) {
    blocks.push(p(tr("Je gemiddelde verliezende trade is ongeveer {x} keer zo groot als je gemiddelde winnaar. Je geeft dus veel terug wanneer een trade tegen je ingaat.", { x: fixed(ratio, 2) })));
    advice = tr("Maak eerst je gemiddelde verlies kleiner voordat je probeert je win % te verhogen.");
  } else if (o.neededWinRate != null && o.winRate < o.neededWinRate) {
    blocks.push(p(tr("Je winst en verlies zijn ongeveer in verhouding, maar je wint niet vaak genoeg om quitte te spelen.")));
    advice = tr("Werk eerst aan de keuze van je trades: neem alleen setups die je vooraf kunt benoemen.");
  } else {
    blocks.push(p(tr("Je verliezen zijn niet groter dan je winsten horen te zijn en je win % ligt boven wat je nodig hebt.")));
    advice = tr("Bescherm wat werkt: houd je positiegrootte en je maximale verlies per dag vast.");
  }
  blocks.push(strong(tr("Hoofdadvies"), advice));
  return { title: tr("Grootste kans op verbetering"), blocks };
}

function behaviour(a) {
  const o = a.overview;
  const crossYear = a.from.slice(0, 4) !== a.to.slice(0, 4);
  const day = crossYear ? dateOnlyLabel : shortDate;
  const blocks = [];
  if (o.biggestLosses.length) {
    blocks.push(h(tr("A. Grote verliezen wissen meerdere winnende trades uit")));
    blocks.push(table([tr("Dag"), tr("Markt"), tr("Richting"), tr("Resultaat")], o.biggestLosses.map((l) => [day(l.date), l.symbol, l.direction, usd(l.pnl)])));
    if (o.worstDays.length === 2) blocks.push(p(tr("{a} en {b} verdienen extra aandacht. Samen leverden die twee dagen {v} op.", { a: day(o.worstDays[0].date), b: day(o.worstDays[1].date), v: usd(o.worstDays[0].net + o.worstDays[1].net) })));
    else if (o.worstDays.length === 1) blocks.push(p(tr("Je zwaarste dag was {a}: {v}.", { a: day(o.worstDays[0].date), v: usd(o.worstDays[0].net) })));
  }
  const gaps = [
    ["setup", tr("Setup")],
    ["mood", tr("Emotie")],
    ["lesson", tr("Les")],
    ["r", tr("R (gepland risico)")],
  ].filter(([k]) => o.missing[k] > 0);
  if (gaps.length) {
    blocks.push(h(tr("B. Je journal heeft meer informatie nodig")));
    blocks.push({ type: "list", items: gaps.map(([k, name]) => tr("{f}: leeg bij {n} van de {t} trades", { f: name, n: o.missing[k], t: o.trades })) });
    blocks.push(p(tr("Daardoor is niet te zien of verliezen komen door zwakke setups, emotie, te vroege instap of te weinig risicobeheer.")));
  }
  if (o.fees === 0) {
    blocks.push(h(tr("C. Er staan geen kosten geboekt")));
    blocks.push(p(tr("Controleer of commissies en andere kosten in je resultaat zitten. Bij een CFD-broker zoals TradeNation zitten de kosten meestal al in de spread; bij futures moet je ze zelf instellen.")));
  }
  return { title: tr("Gedrag en risico"), blocks };
}

function improveJournal(a) {
  const o = a.overview;
  const filled = (k) => pct(1 - o.missing[k] / o.trades);
  return {
    title: tr("Zo maak je je journal sterker"),
    blocks: [
      table(
        [tr("Veld"), tr("Waarvoor"), tr("Nu ingevuld")],
        [
          [tr("Setup"), tr("Welke strategie je echt handelde"), filled("setup")],
          [tr("Emotie"), tr("Rustig, ongeduldig, wraakzuchtig: zo zie je patronen"), filled("mood")],
          [tr("Les"), tr("Wat je volgende keer anders doet"), filled("lesson")],
          [tr("Gepland risico"), tr("Geeft je R-cijfers: verlies tegenover wat je van plan was"), filled("r")],
          [tr("Screenshot"), tr("Hoe de markt eruitzag bij je instap en uitstap"), filled("screenshot")],
        ],
        { wide: 1 }
      ),
      p(tr("Zo zie je het verschil tussen een winstgevende strategie en een winstgevende uitvoering.")),
    ],
  };
}

function questions(a) {
  const blocks = [];
  for (const s of analysisSections(a)) {
    blocks.push({ type: "sub", text: s.title, help: s.help, id: s.id });
    blocks.push(p(s.lead));
    for (const t of s.tables) blocks.push(table(t.head, t.rows.map((r) => r.map(String)), { title: t.title, flat: t.flat }));
    for (const n of s.notes) blocks.push({ type: "note", text: n });
  }
  return { title: tr("De acht prestatievragen"), blocks };
}

// Eindoordeel en hooguit drie regels die direct uit de cijfers volgen.
function verdict(a) {
  const o = a.overview;
  const rules = [];
  const later = a.afterThird.later;
  if (later.trades >= 5 && later.net < 0) rules.push(tr("Maximaal drie trades per dag: je latere trades brachten samen {v}.", { v: usd(later.net) }));
  const after = a.afterTwoLosses;
  if (after.trades >= 5 && after.net < 0) rules.push(tr("Stop na twee verliezen op rij: de trades daarna brachten samen {v}.", { v: usd(after.net) }));
  const loss = o.avgLoss == null ? null : -o.avgLoss;
  if (loss && o.avgWin && loss > o.avgWin * 1.2) rules.push(tr("Zet bij elke trade vooraf een stop rond {v}, ongeveer je gemiddelde winst, en schuif hem niet verder weg.", { v: plain(o.avgWin) }));
  if (o.missing.mood > o.trades / 2) rules.push(tr("Vul bij elke trade je emotie in."));

  const big = loss && o.avgWin && loss > o.avgWin * 1.2;
  const head =
    o.net > 0
      ? big
        ? tr("Je hebt een winstgevende steekproef, maar het beheren van verliezen is het belangrijkste om te onderzoeken.")
        : tr("Je hebt een winstgevende steekproef. Het gaat er nu om die vast te houden.")
      : big
      ? tr("Deze periode staat in verlies, en vooral je verliezende trades doen de schade.")
      : tr("Deze periode staat in verlies. Kijk eerst naar welke trades je beter niet had genomen.");
  const blocks = [strong(tr("Mijn beoordeling"), head)];
  if (rules.length) blocks.push({ type: "list", items: rules.slice(0, 3) });
  if (o.trades < SMALL) blocks.push(p(tr("Het gaat om {n} trades. Zie de conclusies als een eerste indruk.", { n: o.trades })));
  blocks.push({ type: "note", text: tr("Alle cijfers komen uit de trades in dit journal; het zijn geen door de broker bevestigde afschriften. Dit is geen financieel advies.") });
  return { title: tr("Eindoordeel"), blocks };
}

export function auditChapters(a) {
  return [performance(a), direction(a), opportunity(a), behaviour(a), improveJournal(a), questions(a), verdict(a)];
}

export function auditShareText(chapters, heading) {
  const out = [`*${heading}*`, ""];
  chapters.forEach((c, i) => {
    out.push(`*${i + 1}. ${c.title}*`);
    for (const b of c.blocks) {
      if (b.type === "text" || b.type === "note") out.push(b.text);
      else if (b.type === "sub") out.push("", `_${b.text}_`);
      else if (b.type === "callout") out.push(`${b.label}: ${b.text}`);
      else if (b.type === "tiles") out.push(b.items.map((x) => `${x.label}: ${x.value}`).join(" · "));
      else if (b.type === "list") out.push(...b.items.map((x) => `• ${x}`));
      else if (b.type === "table") {
        if (b.title) out.push(b.title);
        for (const r of b.rows) out.push(`• ${r.map((cell, k) => (k === 0 && !b.flat ? cell : `${b.head[k]}: ${cell}`)).join(" · ")}`);
      }
    }
    out.push("");
  });
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
