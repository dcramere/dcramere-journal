// Maakt van de analyse (analysis.js) vertaalde secties: een kernzin, tabellen en toelichting.
// Scherm en 'kopieer als tekst' gebruiken dezelfde secties.
import { tr } from "../i18n.js";
import { dateOnlyLabel, fixed, money, pct, shortDate } from "./format.js";
import { WINDOW } from "./analysis.js";

const usd = (v) => (v == null ? "—" : money(v, { sign: true }));
const abs = (v) => (v == null ? "—" : money(Math.abs(v)));
const per = (v) => (v == null ? "—" : pct(v));
const num = (v, d = 1) => (v == null ? "—" : fixed(v, d));
const outOf = (a, b) => (b ? `${a}/${b} (${pct(a / b)})` : "0");
// Loopt het journal over meer dan een jaar, dan staat het jaartal erbij.
const dayLabelFor = (a) => (a.from.slice(0, 4) === a.to.slice(0, 4) ? shortDate : dateOnlyLabel);

function firstTwo(a) {
  const x = a.firstTwo;
  const names = { ww: tr("winst–winst"), wl: tr("winst–verlies"), lw: tr("verlies–winst"), ll: tr("verlies–verlies") };
  const rows = x.groups.map((g) => [names[g.key], g.days, usd(g.afterTwo), per(g.thirdShare), per(g.thirdWinRate), usd(g.thirdAvg), usd(g.fromThirdAvg), per(g.greenShare)]);
  const best = [...x.groups].filter((g) => g.days).sort((p, q) => (q.greenShare ?? 0) - (p.greenShare ?? 0))[0];
  return {
    id: "firstTwo",
    title: tr("1. Hoe vormen mijn eerste twee trades mijn dag?"),
    help: tr("De handelsdagen zijn gegroepeerd op de uitkomst van de eerste twee trades, in de volgorde waarin je ze opende. Gemiddelden vanaf trade 3 tellen alleen de dagen waarop je een derde trade nam."),
    lead: best ? tr("De meeste groene dagen volgen na {g}: {p} van die {n} dagen eindigde in de plus.", { g: names[best.key], p: per(best.greenShare), n: best.days }) : tr("Er zijn nog geen dagen met twee trades."),
    tables: [
      {
        head: [tr("Eerste twee"), tr("Dagen"), tr("Gem. na twee"), tr("Derde genomen"), tr("Win % trade 3"), tr("Gem. trade 3"), tr("Gem. vanaf trade 3"), tr("Groene dagen")],
        rows,
      },
    ],
    notes: [
      tr("Dagen met één trade: {n}, gemiddeld {v}, groen {p}.", { n: x.single.days, v: usd(x.single.avg), p: per(x.single.greenShare) }),
      tr("Dagen met een gelijkspel in de eerste twee trades: {n}, gemiddeld {v}, groen {p}.", { n: x.scratch.days, v: usd(x.scratch.avg), p: per(x.scratch.greenShare) }),
    ],
  };
}

function twoLosses(a) {
  const x = a.afterTwoLosses;
  return {
    id: "twoLosses",
    title: tr("2. Wat is mijn win % na twee verliezen op rij?"),
    help: tr("Telt elke keer dat je in dezelfde dag precies twee verliezen op rij had, en kijkt naar de eerstvolgende trade die je daarna opende."),
    lead: x.trades
      ? tr("Na twee verliezen op rij won je volgende trade {w} van de {n} keer ({p}), samen {v}.", { w: x.wins, n: x.trades, p: per(x.winRate), v: usd(x.net) })
      : tr("Je nam na twee verliezen op rij nog geen volgende trade."),
    tables: [
      {
        flat: true,
        head: [tr("Keer twee op rij verloren"), tr("Daarna gestopt voor de dag"), tr("Volgende trades"), tr("Gewonnen"), tr("Gem. winst"), tr("Gem. verlies"), tr("Netto")],
        rows: [[x.times, x.stopped, x.trades, outOf(x.wins, x.trades), usd(x.avgWin), usd(x.avgLoss), usd(x.net)]],
      },
    ],
    notes: [],
  };
}

function afterThird(a) {
  const x = a.afterThird;
  const label = { 4: tr("Trade 4"), 5: tr("Trade 5"), "6+": tr("Trade 6 en later") };
  return {
    id: "afterThird",
    title: tr("3. Wat droegen de trades na de derde echt bij?"),
    help: tr("Vergelijkt je saldo met het saldo dat je had gehad als je elke dag alleen de eerste drie trades had genomen, op hun werkelijke grootte."),
    lead: tr("Met alleen de eerste drie trades per dag was je saldo {a} geweest. Nu is het {b}: de latere trades brachten {v}.", { a: money(x.firstThreeOnly), b: money(x.actual), v: usd(x.later.net) }),
    tables: [
      {
        head: [tr("Trade"), tr("Aantal"), tr("Win %"), tr("Gem. per trade"), tr("Netto")],
        rows: x.buckets.map((b) => [label[b.key], b.trades, per(b.winRate), usd(b.perTrade), usd(b.net)]),
      },
    ],
    notes: [],
  };
}

function givebackSection(a) {
  const x = a.giveback;
  return {
    id: "giveback",
    title: tr("4. Hoeveel van mijn winst tijdens de dag houd ik over?"),
    help: tr("Per dag het hoogste gerealiseerde resultaat na een gesloten trade, tegenover het resultaat bij het sluiten van de dag. Het verschil is wat je teruggaf."),
    lead: x.days
      ? tr("Op {n} dagen stond je minstens {t} in de plus. De mediaan van wat je daarna teruggaf is {v}.", { n: x.days, t: money(x.threshold, { dec: 0 }), v: abs(x.medianGiveback) })
      : tr("Er was nog geen dag waarop je minstens {t} in de plus stond. Kies een lagere drempel.", { t: money(x.threshold, { dec: 0 }) }),
    tables: x.days
      ? [
          {
            flat: true,
            head: [tr("Dagen"), tr("Mediaan teruggegeven"), tr("Gesloten op het hoogste punt"), tr("Geëindigd in verlies")],
            rows: [[x.days, abs(x.medianGiveback), outOf(x.atHighDays, x.days), outOf(x.redDays, x.days)]],
          },
          ...(x.largest.length
            ? [
                {
                  title: tr("Vijf grootste teruggaven"),
                  head: [tr("Dag"), tr("Hoogste punt"), tr("Slot"), tr("Teruggegeven")],
                  rows: x.largest.map((d) => [dayLabelFor(a)(d.date), usd(d.peak), usd(d.close), abs(d.giveback)]),
                },
              ]
            : []),
        ]
      : [],
    notes: [],
  };
}

function comebackSection(a) {
  const x = a.comeback;
  return {
    id: "comeback",
    title: tr("5. Wat kost een comeback mij?"),
    help: tr("Alle dagen waarop je eerste trade verloor. Herstel betekent dat je dagresultaat daarna weer op nul of hoger kwam."),
    lead: x.days
      ? tr("Op {n} dagen verloor je eerste trade. Je kwam {r} keer terug op nul en eindigde {g} keer groen. Al je trades daarna brachten samen {v}.", { n: x.days, r: x.recovered, g: x.green, v: usd(x.restNet) })
      : tr("Er was nog geen dag waarop je eerste trade verloor."),
    tables: x.days
      ? [
          {
            flat: true,
            head: [tr("Terug op nul"), tr("Groen geëindigd"), tr("Typisch eerste verlies"), tr("Extra trades bij herstel"), tr("Dagen zonder herstel"), tr("Gem. slot zonder herstel"), tr("Mediaan slot zonder herstel")],
            rows: [[outOf(x.recovered, x.days), outOf(x.green, x.days), usd(x.typicalFirstLoss), num(x.tradesNeeded), x.neverDays, usd(x.neverAvg), usd(x.neverMedian)]],
          },
        ]
      : [],
    notes: [],
  };
}

function instrumentsSection(a) {
  const x = a.instruments;
  const [es, nq] = x.families;
  const lead = x.verdict
    ? x.verdict.same
      ? tr("{w} heeft het hoogste win % en levert ook het meeste per trade op.", { w: x.verdict.higherWin })
      : tr("{w} heeft het hoogste win %, maar {p} levert het meeste per trade op.", { w: x.verdict.higherWin, p: x.verdict.higherProfit })
    : es.trades || nq.trades
    ? tr("Je hebt alleen trades in {f}, dus er valt nog niet te vergelijken.", { f: es.trades ? "ES" : "NQ" })
    : tr("Dit account heeft geen ES- of NQ-trades.");
  return {
    id: "instruments",
    title: tr("6. Wat betaalt mij beter per trade, ES of NQ?"),
    help: tr("ES telt ook MES en de CFD ‘US 500’ mee; NQ ook MNQ en ‘US Tech 100’. Dollars per contract en per positiegrootte staan per product apart, omdat contracten van verschillende producten niet even groot zijn."),
    lead,
    tables: [
      ...(es.trades || nq.trades
        ? [
            {
              head: [tr("Markt"), tr("Aantal"), tr("Win %"), tr("Mediaan"), tr("Gem. winst"), tr("Gem. verlies"), tr("Gem. per trade"), tr("Netto")],
              rows: x.families.filter((f) => f.trades).map((f) => [f.key, f.trades, per(f.winRate), usd(f.median), usd(f.avgWin), usd(f.avgLoss), usd(f.perTrade), usd(f.net)]),
            },
          ]
        : []),
      ...x.products.map((p) => ({
        title: tr("{s}: {v} per contract, per positiegrootte", { s: p.symbol, v: usd(p.perContract) }),
        head: [tr("Grootte"), tr("Aantal"), tr("Win %"), tr("Gem. per trade"), tr("Netto")],
        rows: p.sizes.map((s) => [`×${s.qty}`, s.trades, per(s.winRate), usd(s.perTrade), usd(s.net)]),
      })),
    ],
    notes: x.other ? [tr("{n} trades in andere markten staan niet in deze vergelijking.", { n: x.other })] : [],
  };
}

function lossCostSection(a) {
  const x = a.lossCost;
  const worst = x.losses[0];
  const open = x.losses.filter((l) => !l.recovered).length;
  return {
    id: "lossCost",
    title: tr("7. Hoeveel normale winsten wist één slecht verlies uit?"),
    help: tr("De mediaan van je winnende trades tegenover je vijf grootste verliezen. ‘Hersteld na’ telt de handelsdagen tot je totale resultaat weer op het niveau van vóór dat verlies stond (0 = dezelfde dag)."),
    lead:
      worst && x.medianWin
        ? tr("Je grootste verlies ({l}) wist {n} gewone winsten van {m} uit.", { l: usd(worst.loss), n: num(worst.winsErased), m: money(x.medianWin) })
        : tr("Er zijn winnende en verliezende trades nodig."),
    tables: x.losses.length
      ? [
          {
            head: [tr("Dag"), tr("Markt"), tr("Verlies"), tr("Gewone winsten"), tr("Hersteld na")],
            rows: x.losses.map((l) => [
              dayLabelFor(a)(l.date),
              l.symbol,
              usd(l.loss),
              num(l.winsErased),
              l.recovered ? tr("{n} handelsdagen", { n: l.daysToRecover }) : tr("Nog niet hersteld (nog {v})", { v: abs(l.stillBelow) }),
            ]),
          },
        ]
      : [],
    notes: open ? [tr("Let op: {n} van deze verliezen zijn aan het einde van je journal nog niet goedgemaakt.", { n: open })] : [],
  };
}

function progressSection(a) {
  const x = a.progress;
  if (!x) return { id: "progress", title: tr("8. Word ik beter, of handel ik groter?"), help: "", lead: tr("Er zijn minstens twee trades nodig."), tables: [], notes: [] };
  const cols = (w) => [per(w.winRate), usd(w.avgWin), usd(w.avgLoss), usd(w.perTrade), num(w.qtyPerTrade, 2), usd(w.perContract), usd(w.net)];
  const bySize = Math.abs(x.sizeEffect);
  const byEdge = Math.abs(x.edgeEffect);
  const lead =
    Math.abs(x.difference) < 0.005
      ? tr("Je laatste {k} trades leverden evenveel op als je eerste {k}.", { k: x.window })
      : tr(x.difference > 0 ? "Je laatste {k} trades leverden {v} meer op dan je eerste {k}. Het grootste effect komt door {why}." : "Je laatste {k} trades leverden {v} minder op dan je eerste {k}. Het grootste effect komt door {why}.", {
          k: x.window,
          v: abs(x.difference),
          why: bySize > byEdge ? tr("een andere positiegrootte") : tr("een ander resultaat per contract"),
        });
  return {
    id: "progress",
    title: tr("8. Word ik beter, of handel ik groter?"),
    help: tr("Vergelijkt je vroegste trades met je laatste. Het verschil in netto resultaat is opgesplitst in het effect van je positiegrootte en het effect van je resultaat per contract."),
    lead,
    tables: [
      {
        head: [tr("Periode"), tr("Win %"), tr("Gem. winst"), tr("Gem. verlies"), tr("Netto per trade"), tr("Contracten per trade"), tr("Per contract"), tr("Netto")],
        rows: [
          [tr("Eerste {k} ({a} – {b})", { k: x.window, a: dayLabelFor(a)(x.early.from), b: dayLabelFor(a)(x.early.to) }), ...cols(x.early)],
          [tr("Laatste {k} ({a} – {b})", { k: x.window, a: dayLabelFor(a)(x.late.from), b: dayLabelFor(a)(x.late.to) }), ...cols(x.late)],
        ],
      },
      {
        title: tr("Waardoor het verschil komt"),
        head: [tr("Oorzaak"), tr("Effect")],
        rows: [
          [tr("Positiegrootte"), usd(x.sizeEffect)],
          [tr("Resultaat per contract"), usd(x.edgeEffect)],
          [tr("Totaal verschil"), usd(x.difference)],
        ],
      },
      ...(x.perProduct.length
        ? [
            {
              title: tr("Dollars per contract per product"),
              head: [tr("Product"), tr("Eerste: trades"), tr("Eerste: per contract"), tr("Laatste: trades"), tr("Laatste: per contract")],
              rows: x.perProduct.map((p) => [p.symbol, p.early.trades, usd(p.early.perContract), p.late.trades, usd(p.late.perContract)]),
            },
          ]
        : []),
    ],
    notes: [
      ...(x.window < WINDOW ? [tr("Je hebt nog geen {n} trades, dus er worden twee keer {k} vergeleken.", { n: WINDOW * 2, k: x.window })] : []),
      ...(x.perProduct.length > 1 ? [tr("Je handelt meer dan één product; de splitsing hierboven telt hun contracten bij elkaar op, dus kijk ook per product.")] : []),
    ],
  };
}

export function analysisSections(a) {
  return [firstTwo(a), twoLosses(a), afterThird(a), givebackSection(a), comebackSection(a), instrumentsSection(a), lossCostSection(a), progressSection(a)];
}

export function analysisShareText(sections, heading) {
  const out = [heading, ""];
  for (const s of sections) {
    out.push(`*${s.title}*`, s.lead);
    for (const t of s.tables) {
      if (t.title) out.push(t.title);
      // Bij 'platte' tabellen (alleen cijfers) krijgt ook de eerste kolom zijn kop mee.
      for (const r of t.rows) out.push(`• ${r.map((c, i) => (i === 0 && !t.flat ? c : `${t.head[i]}: ${c}`)).join(" · ")}`);
    }
    out.push(...s.notes, "");
  }
  return out.join("\n").trim();
}
