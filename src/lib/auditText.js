// Het volledige journal-rapport: hoofdstukken met blokken (tekst, tegels, tabellen, staven, lijsten).
// Scherm en 'kopieer als tekst' gebruiken dezelfde blokken. Alle oordelen en adviezen volgen vaste regels uit de cijfers,
// dus de getallen kloppen altijd en er is geen externe dienst voor nodig.
import { tr } from "../i18n.js";
import { dateOnlyLabel, fixed, money, monthLong, pct, shortDate } from "./format.js";
import { WINDOW } from "./analysis.js";

const usd = (v) => (v == null ? "—" : money(v, { sign: true }));
const abs = (v) => (v == null ? "—" : money(Math.abs(v)));
const per = (v) => (v == null ? "—" : pct(v));
const dec = (v, d = 2) => (v == null || !Number.isFinite(v) ? "—" : fixed(v, d));
const SMALL = 30; // groepen kleiner dan dit zijn een kleine steekproef
const EPS = 0.005;

const p = (text) => ({ type: "text", text });
const note = (text) => ({ type: "note", text });
const sub = (text) => ({ type: "sub", text });
const list = (items) => ({ type: "list", items });
const callout = (label, text) => ({ type: "callout", label, text });
const table = (head, rows, extra = {}) => ({ type: "table", head, rows: rows.map((r) => r.map(String)), ...extra });
const metric = (rows, title) => table([tr("Cijfer"), tr("Resultaat")], rows, { title });
const tiles = (items) => ({ type: "tiles", items });
const bars = (title, rows) => ({ type: "bars", title, rows });
const tile = (label, value, subText, tone) => ({ label, value, sub: subText, tone });
const mine = (text) => callout(tr("Mijn interpretatie"), text);
const of = (x, n) => tr("{x} van {n}", { x, n });

const dayFor = (a) => (a.from.slice(0, 4) === a.to.slice(0, 4) ? shortDate : dateOnlyLabel);
function periodText(a) {
  const [y1, m1] = a.from.split("-").map(Number);
  const [y2, m2] = a.to.split("-").map(Number);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  if (y1 === y2 && m1 === m2) return `${cap(monthLong(m1 - 1))} ${y1}`;
  return `${dateOnlyLabel(a.from)} – ${dateOnlyLabel(a.to)}`;
}

function intro(a) {
  const o = a.overview;
  const families = a.instruments.families.filter((f) => f.trades).map((f) => f.key);
  const items = [
    o.symbols.length === 1 ? tr("Je journal bevat alleen {s}.", { s: o.symbols[0] }) : tr("Je journal bevat {n} markten: {s}.", { n: o.symbols.length, s: o.symbols.join(", ") }),
    tr("De dagen en tijden staan in New York-tijd (ET). Of dat klopt, hangt af van de tijdzone die bij het importeren is gekozen."),
    o.fees === 0 ? tr("Alle trades hebben $0 aan geboekte kosten.") : tr("Geboekte kosten: {v}.", { v: money(o.fees) }),
    tr("Elke regel is één gesloten trade, gegroepeerd op de dag van sluiten; binnen een dag telt de volgorde van openen."),
  ];
  if (families.length < 2) items.splice(1, 0, tr("Er is geen vergelijking tussen ES en NQ mogelijk: daarvoor zijn trades in allebei nodig."));
  return {
    id: "intro",
    title: tr("Wat je moet weten over deze gegevens"),
    blocks: [p(tr("Ik heb alle acht vragen uit DCRAMERE Performance Prompts op dit journal toegepast.")), list(items)],
  };
}

function overviewChapter(a) {
  const o = a.overview;
  const [long, short] = o.directions;
  const blocks = [
    tiles([
      tile(tr("Netto resultaat"), usd(o.net), null, o.net),
      tile(tr("Win %"), per(o.winRate), of(o.wins, o.trades)),
      tile(tr("Totaal trades"), String(o.trades), tr("{n} handelsdagen", { n: a.days })),
      tile(tr("Profit factor"), o.profitFactor == null ? "—" : fixed(o.profitFactor, 2), null, o.profitFactor == null ? 0 : o.profitFactor - 1),
    ]),
    {
      ...metric(
        [
          [tr("Winnende trades"), o.wins],
          [tr("Verliezende trades"), o.losses],
          [tr("Bruto winst"), usd(o.grossWin)],
          [tr("Bruto verlies"), usd(o.grossLoss)],
          [tr("Gemiddelde winnaar"), usd(o.avgWin)],
          [tr("Gemiddelde verliezer"), usd(o.avgLoss)],
          [tr("Grootste winnaar"), usd(o.largestWin)],
          [tr("Grootste verliezer"), usd(o.largestLoss)],
          [tr("Gemiddeld resultaat per trade"), usd(o.perTrade)],
        ],
        tr("Extra statistieken")
      ),
      collapsed: true,
    },
  ];
  if (long.trades && short.trades) {
    const better = long.net >= short.net ? long : short;
    const worse = better === long ? short : long;
    blocks.push(sub(tr("Long tegenover short")));
    blocks.push(bars(tr("Netto resultaat per richting"), o.directions.map((d) => ({ label: d.key, value: d.net, text: usd(d.net) }))));
    blocks.push(table([tr("Richting"), tr("Trades"), tr("Win %"), tr("Netto resultaat")], o.directions.map((d) => [d.key, d.trades, per(d.winRate), usd(d.net)])));
    blocks.push(
      callout(
        tr("Observatie"),
        better.net <= 0
          ? tr("Beide richtingen staan niet in de plus; {w} kost het meest ({wv}).", { w: worse.key, wv: usd(worse.net) })
          : worse.net < 0
          ? tr("Je {b}-trades verdienen geld ({bv}), je {w}-trades kosten geld ({wv}).", { b: better.key, bv: usd(better.net), w: worse.key, wv: usd(worse.net) })
          : tr("Je {b}-trades dragen duidelijk meer bij ({bv}) dan je {w}-trades ({wv}).", { b: better.key, bv: usd(better.net), w: worse.key, wv: usd(worse.net) })
      )
    );
  }
  return { id: "overview", title: tr("Je handelsresultaat"), blocks };
}

function q1(a) {
  const x = a.firstTwo;
  const names = { ww: tr("winst–winst"), wl: tr("winst–verlies"), lw: tr("verlies–winst"), ll: tr("verlies–verlies") };
  const g = Object.fromEntries(x.groups.map((r) => [r.key, r]));
  const blocks = [
    table(
      [tr("Eerste twee"), tr("Dagen"), tr("Gem. na twee"), tr("Derde genomen"), tr("Win % trade 3"), tr("Gem. trade 3"), tr("Gem. vanaf trade 3"), tr("Groene dagen")],
      x.groups.map((r) => [names[r.key], r.days, usd(r.afterTwo), r.tookThird, per(r.thirdWinRate), usd(r.thirdAvg), usd(r.fromThirdAvg), per(r.greenShare)])
    ),
    sub(tr("Overige dagen")),
    list([
      tr("Dagen met één trade: {n}, gemiddeld {v}, groen {p}.", { n: x.single.days, v: usd(x.single.avg), p: per(x.single.greenShare) }),
      tr("Dagen met een gelijkspel in de eerste twee trades: {n}, gemiddeld {v}, groen {p}.", { n: x.scratch.days, v: usd(x.scratch.avg), p: per(x.scratch.greenShare) }),
    ]),
  ];
  const says = [];
  if (g.ll.days) says.push(tr("Na twee verliezen aan het begin eindigde je {g} van die {n} dagen toch groen.", { g: Math.round((g.ll.greenShare || 0) * g.ll.days), n: g.ll.days }));
  if (g.ll.days && g.ll.tookThird) says.push(tr("Op die dagen brachten je trades vanaf de derde gemiddeld {v} op.", { v: usd(g.ll.fromThirdAvg) }));
  if (g.ww.days) says.push(tr("Na twee winsten eindigde {p} van de dagen groen.", { p: per(g.ww.greenShare) }));
  if (says.length) blocks.push(sub(tr("Wat dit mij vertelt")), list(says));
  blocks.push(mine(tr("Je eerste twee trades zeggen iets, maar niet genoeg om alleen daarop te stoppen. Beslis over je volgende trade op de kwaliteit van de setup en je risicolimiet, niet alleen op de uitkomst van de eerste twee.")));
  return { id: "q1", title: tr("Hoe vormen je eerste twee trades de dag?"), blocks };
}

function q2(a) {
  const x = a.afterTwoLosses;
  const blocks = [p(tr("Ik telde {n} keer twee verliezen op rij binnen een dag, waarvan {m} keer met nog een trade erna.", { n: x.times, m: x.trades }))];
  if (x.overlapped) blocks.push(note(tr("{n} keer stond de volgende trade al open toen het tweede verlies sloot. Die telt niet mee, want je nam hem niet ná die twee verliezen.", { n: x.overlapped })));
  if (x.trades) {
    blocks.push(
      tiles([tile(tr("Win % van de volgende trade"), per(x.winRate), of(x.wins, x.trades)), tile(tr("Samen opgebracht door die trades"), usd(x.net), null, x.net)]),
      metric([
        [tr("Pogingen"), x.trades],
        [tr("Gewonnen"), x.wins],
        [tr("Verloren"), x.losses],
        [tr("Gemiddelde winnaar"), usd(x.avgWin)],
        [tr("Gemiddelde verliezer"), usd(x.avgLoss)],
        [tr("Netto resultaat"), usd(x.net)],
        [tr("Gestopt na twee verliezen"), x.stopped],
      ]),
      sub(tr("De uitkomsten van die volgende trades")),
      p(x.outcomes.slice(0, 60).map(usd).join(" · ") + (x.outcomes.length > 60 ? " …" : ""))
    );
    const biggest = Math.max(...x.outcomes);
    const without = x.net - biggest;
    blocks.push(
      callout(
        tr("Belangrijke bevinding"),
        x.net > 0
          ? without <= 0
            ? tr("Per saldo was je volgende trade winstgevend, maar dat komt volledig door één winst van {v}.", { v: usd(biggest) })
            : tr("Per saldo was je volgende trade na twee verliezen winstgevend.")
          : tr("Per saldo kostte de volgende trade na twee verliezen je geld.")
      )
    );
    if (x.trades < SMALL) blocks.push(p(tr("{n} waarnemingen is een kleine steekproef; zie dit niet als bewijs.", { n: x.trades })));
    blocks.push(mine(tr("Spreek een verplichte pauze af na twee verliezen op rij: beoordeel de markt opnieuw en neem alleen een nieuwe trade bij een verse, geldige setup.")));
  } else {
    blocks.push(metric([[tr("Gestopt na twee verliezen"), x.stopped]]));
  }
  return { id: "q2", title: tr("Wat is je win % na twee verliezen op rij?"), blocks };
}

function q3(a) {
  const x = a.afterThird;
  const label = (k) => (k === "6+" ? tr("Trade 6 en later") : tr("Trade {k}", { k }));
  const used = x.positions.filter((r) => r.trades);
  const later = x.later;
  const blocks = [
    bars(tr("Netto bijdrage per plek in de dag"), used.map((r) => ({ label: r.key === "6+" ? "#6+" : `#${r.key}`, value: r.net, text: usd(r.net) }))),
    table([tr("Plek in de dag"), tr("Aantal trades"), tr("Win %"), tr("Netto bijdrage")], used.map((r) => [label(r.key), r.trades, per(r.winRate), usd(r.net)])),
    sub(tr("Simulatie: maximaal drie trades per dag")),
    tiles([
      tile(tr("Werkelijk resultaat"), usd(x.actualPnl), null, x.actualPnl),
      tile(tr("Alleen eerste drie trades"), usd(x.firstThreePnl), null, x.firstThreePnl),
      tile(tr("Verschil door latere trades"), usd(later.net), null, later.net),
    ]),
    p(tr("Je saldo is nu {a}. Met alleen de eerste drie trades per dag was het {b} geweest.", { a: money(x.actual), b: money(x.firstThreeOnly) })),
  ];
  if (!later.trades) blocks.push(callout(tr("Interpretatie"), tr("Je nam nooit meer dan drie trades op een dag.")));
  else {
    const best = [...x.positions.slice(3)].filter((r) => r.trades).sort((p1, p2) => (later.net >= 0 ? p2.net - p1.net : p1.net - p2.net))[0];
    blocks.push(
      callout(
        tr("Interpretatie"),
        later.net > 0
          ? tr("Een limiet van drie trades per dag had in deze periode een flink deel van je winst weggenomen. Vooral {t} droeg bij.", { t: label(best.key).toLowerCase() })
          : tr("Je trades na de derde kostten per saldo geld; een limiet van drie trades per dag had je {v} bespaard. Vooral {t} deed schade.", { v: abs(later.net), t: label(best.key).toLowerCase() })
      )
    );
    blocks.push(
      p(
        later.net > 0
          ? tr("Dat is geen reden om vaker te handelen. De betere vraag is onder welke omstandigheden die latere trades wel werkten.")
          : tr("Tel je trades hardop mee en spreek vooraf af wanneer je stopt.")
      )
    );
  }
  return { id: "q3", title: tr("Wat droegen de trades na de derde echt bij?"), blocks };
}

function q4(a) {
  const x = a.giveback;
  const day = dayFor(a);
  const t = money(x.threshold, { dec: 0 });
  const blocks = [p(tr("Per dag vergelijk ik je hoogste gerealiseerde resultaat met het resultaat bij het sluiten van de dag."))];
  blocks.push(
    metric([
      [tr("Dagen met minstens {t}", { t }), x.days],
      [tr("Mediaan teruggegeven"), x.days ? abs(x.medianGiveback) : "—"],
      [tr("Gesloten op het hoogste punt"), x.days ? of(x.atHighDays, x.days) : "—"],
      [tr("Geëindigd in verlies"), x.days ? of(x.redDays, x.days) : "—"],
    ])
  );
  if (!x.days) blocks.push(callout(tr("Geen dagen boven {t}", { t }), tr("Je kwam op geen enkele dag aan {t} gerealiseerde winst. Kies hierboven een lagere drempel om deze vraag voor je account te beantwoorden.", { t })));
  else if (x.largest.length) blocks.push(sub(tr("Vijf grootste teruggaven")), table([tr("Dag"), tr("Hoogste punt"), tr("Slot"), tr("Teruggegeven")], x.largest.map((d) => [day(d.date), usd(d.peak), usd(d.close), abs(d.giveback)])));
  if (x.notable) {
    blocks.push(
      sub(tr("De dag die aandacht verdient: {d}", { d: day(x.notable.date) })),
      metric([
        [tr("Hoogste gerealiseerde resultaat"), usd(x.notable.peak)],
        [tr("Resultaat bij het sluiten"), usd(x.notable.close)],
        [tr("Teruggegeven"), abs(x.notable.giveback)],
      ]),
      p(tr("Dit was je grootste terugval vanaf een hoogste punt binnen een dag."))
    );
  }
  blocks.push(mine(tr("Spreek een dagdoel af waarbij je gaat letten op teruggeven, bijvoorbeeld: na {t} winst stop je zodra je de helft ervan weer kwijt bent.", { t })));
  return { id: "q4", title: tr("Hoeveel van je winst tijdens de dag houd je over?"), blocks, threshold: true };
}

function q5(a) {
  const x = a.comeback;
  const day = dayFor(a);
  if (!x.days) return { id: "q5", title: tr("Wat kost een comeback echt?"), blocks: [p(tr("Er was nog geen dag waarop je eerste trade verloor."))] };
  const rows = x.rows.map((r) => [day(r.date), usd(r.first), r.tradesNeeded == null ? tr("Nooit") : r.tradesNeeded, usd(r.final)]);
  const never = x.rows.filter((r) => r.tradesNeeded == null).sort((p1, p2) => p1.final - p2.final)[0];
  const blocks = [
    p(tr("Op {n} dagen verloor je eerste trade.", { n: x.days })),
    tiles([tile(tr("Terug op nul"), per(x.recoveredShare), of(x.recovered, x.days)), tile(tr("Groen geëindigd"), per(x.greenShare), of(x.green, x.days))]),
    { ...table([tr("Dag"), tr("Eerste verlies"), tr("Extra trades tot herstel"), tr("Dagresultaat")], rows, { title: tr("Alle dagen met een eerste verlies") }), collapsed: rows.length > 10 },
    sub(tr("Verdere bevindingen")),
    list([
      tr("Mediaan eerste verlies: {v}", { v: usd(x.typicalFirstLoss) }),
      tr("Mediaan extra trades tot herstel: {n}", { n: x.tradesNeeded == null ? "—" : dec(x.tradesNeeded, 1) }),
      tr("Dagen zonder herstel: {n}", { n: x.neverDays }),
      tr("Gemiddeld resultaat op die dagen: {v} (mediaan {m})", { v: usd(x.neverAvg), m: usd(x.neverMedian) }),
      tr("Al je trades na dat eerste verlies samen: {v}", { v: usd(x.restNet) }),
    ]),
    callout(
      tr("Mijn interpretatie"),
      x.recoveredShare >= 0.5
        ? tr("Je kunt vaak herstellen van een eerste verlies. Dat is een kracht, maar geen vrijbrief om door te handelen als de markt niet meewerkt.")
        : tr("Je herstelt meestal niet van een eerste verlies. Doorhandelen om het terug te halen werkt vaker tegen je dan voor je.")
    ),
  ];
  if (never) blocks.push(p(tr("Waarschuwing: op {d} verloor je eerst {f}, handelde door en eindigde op {v}.", { d: day(never.date), f: abs(never.first), v: usd(never.final) })));
  blocks.push(p(tr("Spreek een herstelregel af met een vooraf vastgesteld maximaal verlies per dag.")));
  return { id: "q5", title: tr("Wat kost een comeback echt?"), blocks };
}

const productMetrics = (pr) => [
  [tr("Trades"), pr.trades],
  [tr("Win %"), per(pr.winRate)],
  [tr("Mediaan netto resultaat"), usd(pr.median)],
  [tr("Gemiddelde winnaar"), usd(pr.avgWin)],
  [tr("Gemiddelde verliezer"), usd(pr.avgLoss)],
  [tr("Gemiddeld resultaat per trade"), usd(pr.perTrade)],
  [tr("Totaal netto resultaat"), usd(pr.net)],
  [tr("Netto dollars per contract"), usd(pr.perContract)],
];
const sizeTable = (pr) =>
  table([tr("Contracten"), tr("Trades"), tr("Win %"), tr("Netto resultaat"), tr("Per contract")], pr.sizes.map((s) => [s.qty, s.trades, per(s.winRate), usd(s.net), usd(s.perContract)]), {
    title: tr("Resultaat per positiegrootte: {s}", { s: pr.symbol }),
  });

function q6(a) {
  const x = a.instruments;
  const [es, nq] = x.families;
  const blocks = [];
  if (es.trades && nq.trades) {
    blocks.push(
      table(
        [tr("Cijfer"), "ES", "NQ"],
        [
          [tr("Trades"), es.trades, nq.trades],
          [tr("Win %"), per(es.winRate), per(nq.winRate)],
          [tr("Mediaan netto resultaat"), usd(es.median), usd(nq.median)],
          [tr("Gemiddelde winnaar"), usd(es.avgWin), usd(nq.avgWin)],
          [tr("Gemiddelde verliezer"), usd(es.avgLoss), usd(nq.avgLoss)],
          [tr("Gemiddeld resultaat per trade"), usd(es.perTrade), usd(nq.perTrade)],
          [tr("Totaal netto resultaat"), usd(es.net), usd(nq.net)],
        ]
      ),
      callout(
        tr("Antwoord"),
        x.verdict.same
          ? tr("{w} heeft het hoogste win % en levert ook het meeste per trade op.", { w: x.verdict.higherWin })
          : tr("{w} heeft het hoogste win %, maar {p} levert het meeste per trade op.", { w: x.verdict.higherWin, p: x.verdict.higherProfit })
      )
    );
    for (const pr of x.products) blocks.push(p(tr("{s}: {v} netto per contract.", { s: pr.symbol, v: usd(pr.perContract) })), sizeTable(pr));
  } else {
    blocks.push(sub(tr("Niet genoeg gegevens voor ES tegenover NQ")));
    blocks.push(p(es.trades || nq.trades ? tr("Je hebt alleen trades in de {f}-familie, dus een echte vergelijking kan nog niet.", { f: es.trades ? "ES" : "NQ" }) : tr("Dit account heeft geen ES- of NQ-trades.")));
    if (x.main) blocks.push(p(tr("Dit laten je gegevens zien voor je meest verhandelde product, {s}:", { s: x.main.symbol })), metric(productMetrics(x.main)), sizeTable(x.main));
  }
  if (x.main) {
    const top = [...x.main.sizes].sort((p1, p2) => p2.trades - p1.trades)[0];
    if (top) blocks.push(callout(tr("Belangrijk"), tr("{n} van je {t} trades in {s} waren met {q} contract(en). Dat is je meest representatieve grootte; groepen met weinig trades bewijzen niets.", { n: top.trades, t: x.main.trades, s: x.main.symbol, q: top.qty })));
  }
  blocks.push(p(tr("Houd ES en NQ in je journal apart, met hun eigen contractwaarde en kosten.")));
  return { id: "q6", title: tr("Wat betaalt je beter per trade, ES of NQ?"), blocks };
}

function q7(a) {
  const x = a.lossCost;
  const day = dayFor(a);
  if (!x.losses.length || !x.medianWin) return { id: "q7", title: tr("Hoeveel gewone winsten wist één slecht verlies uit?"), blocks: [p(tr("Er zijn winnende en verliezende trades nodig."))] };
  const erased = x.losses.map((l) => l.winsErased);
  const open = x.losses.filter((l) => !l.recovered).length;
  return {
    id: "q7",
    title: tr("Hoeveel gewone winsten wist één slecht verlies uit?"),
    blocks: [
      tiles([tile(tr("Je mediane winnende trade"), usd(x.medianWin))]),
      p(tr("De mediaan is een betere maat dan het gemiddelde, omdat je grootste winst hem niet vertekent.")),
      sub(tr("Je vijf grootste verliezen")),
      table(
        [tr("Dag"), tr("Markt"), tr("Verlies"), tr("Gewone winsten gewist"), tr("Handelsdagen tot herstel")],
        x.losses.map((l) => [day(l.date), l.symbol, usd(l.loss), dec(l.winsErased, 1), l.recovered ? l.daysToRecover : tr("Nog niet (nog {v})", { v: abs(l.stillBelow) })])
      ),
      note(tr("Herstel betekent dat je totale resultaat weer op of boven het niveau van vlak vóór dat verlies kwam. Nul betekent dezelfde dag.")),
      bars(tr("Aantal gewone winsten van {m} dat elk groot verlies wist", { m: money(x.medianWin) }), x.losses.map((l) => ({ label: abs(l.loss), value: l.winsErased, text: dec(l.winsErased, 1) }))),
      sub(open ? tr("{n} verlies(en) zijn aan het einde nog niet goedgemaakt", { n: open }) : tr("Alle vijf zijn vóór het einde van het journal goedgemaakt")),
      mine(tr("Dit is een grote kans in je risicobeheer. Je gewone winst is {m}, terwijl je grote verliezen tussen {a} en {b} liggen. Eén verlies wist zo {c} tot {d} gewone winsten. Verlies kleiner maken gaat vóór win % verhogen.", {
        m: money(x.medianWin),
        a: abs(x.losses[x.losses.length - 1].loss),
        b: abs(x.losses[0].loss),
        c: dec(Math.min(...erased), 0),
        d: dec(Math.max(...erased), 0),
      })),
    ],
  };
}

const change = (a, b) => (a ? (b - a) / Math.abs(a) : null);

function q8(a) {
  const x = a.progress;
  const title = tr("Word je beter, of handel je groter?");
  if (!x) return { id: "q8", title, blocks: [p(tr("Er zijn minstens twee trades nodig."))] };
  const e = x.early;
  const l = x.late;
  const k = x.window;
  const first = tr("Eerste {k}", { k });
  const last = tr("Laatste {k}", { k });
  const qtyChange = change(e.qtyPerTrade, l.qtyPerTrade);
  const sameSize = qtyChange != null && Math.abs(qtyChange) < 0.1;
  const blocks = [p(tr("Ik vergelijk je eerste {k} trades met je laatste {k}.", { k }))];
  if (x.overlap) blocks.push(note(tr("Let op: de twee groepen overlappen met {n} trades, omdat je minder dan {m} trades hebt.", { n: x.overlap, m: WINDOW * 2 })));
  if (k < WINDOW) blocks.push(note(tr("Je hebt nog geen {n} trades, dus er worden twee keer {k} vergeleken.", { n: WINDOW * 2, k })));
  blocks.push(
    bars(tr("Win %: eerste tegenover laatste"), [
      { label: first, value: (e.winRate || 0) * 100, text: per(e.winRate) },
      { label: last, value: (l.winRate || 0) * 100, text: per(l.winRate) },
    ]),
    table(
      [tr("Cijfer"), first, last],
      [
        [tr("Periode"), `${dayFor(a)(e.from)} – ${dayFor(a)(e.to)}`, `${dayFor(a)(l.from)} – ${dayFor(a)(l.to)}`],
        [tr("Win %"), per(e.winRate), per(l.winRate)],
        [tr("Gemiddelde winnaar"), usd(e.avgWin), usd(l.avgWin)],
        [tr("Gemiddelde verliezer"), usd(e.avgLoss), usd(l.avgLoss)],
        [tr("Netto per trade"), usd(e.perTrade), usd(l.perTrade)],
        [tr("Contracten per trade"), dec(e.qtyPerTrade), dec(l.qtyPerTrade)],
        [tr("Totaal netto resultaat"), usd(e.net), usd(l.net)],
      ]
    ),
    sub(tr("Dollars per contract")),
    table(
      [tr("Cijfer"), first, last],
      [
        [tr("Contracten verhandeld"), dec(e.contracts, 1), dec(l.contracts, 1)],
        [tr("Netto resultaat"), usd(e.net), usd(l.net)],
        [tr("Netto per contract"), usd(e.perContract), usd(l.perContract)],
        ...x.perProduct.map((r) => [tr("Per contract in {s}", { s: r.symbol }), usd(r.early.perContract), usd(r.late.perContract)]),
      ]
    ),
    sub(tr("Wat is er veranderd?")),
    list([
      sameSize
        ? tr("Je gemiddelde positiegrootte bleef vrijwel gelijk ({a} tegenover {b}).", { a: dec(e.qtyPerTrade), b: dec(l.qtyPerTrade) })
        : tr("Je gemiddelde positiegrootte ging van {a} naar {b}.", { a: dec(e.qtyPerTrade), b: dec(l.qtyPerTrade) }),
      tr("Je win % ging van {a} naar {b}.", { a: per(e.winRate), b: per(l.winRate) }),
      tr("Je gemiddelde winnaar ging van {a} naar {b}.", { a: usd(e.avgWin), b: usd(l.avgWin) }),
      tr("Je gemiddelde verliezer ging van {a} naar {b}.", { a: usd(e.avgLoss), b: usd(l.avgLoss) }),
      tr("Je netto resultaat per trade ging van {a} naar {b}.", { a: usd(e.perTrade), b: usd(l.perTrade) }),
      tr("Van het verschil van {t} komt {s} door positiegrootte en {r} door resultaat per contract.", { t: usd(x.difference), s: usd(x.sizeEffect), r: usd(x.edgeEffect) }),
    ])
  );
  const bySize = Math.abs(x.sizeEffect) > Math.abs(x.edgeEffect);
  blocks.push(
    mine(
      x.difference > EPS
        ? bySize
          ? tr("Je betere resultaat hangt vooral samen met een andere positiegrootte, niet met beter handelen.")
          : tr("Je betere resultaat hangt vooral samen met een beter resultaat per contract, niet met groter handelen.")
        : x.difference < -EPS
        ? bySize
          ? tr("Je resultaat is gedaald, vooral door een andere positiegrootte.")
          : tr("Je resultaat is gedaald, vooral door een lager resultaat per contract.")
        : tr("Je resultaat is vrijwel gelijk gebleven.")
    )
  );
  if (e.avgLoss != null && l.avgLoss != null && Math.abs(l.avgLoss) > Math.abs(e.avgLoss) * 1.2) blocks.push(p(tr("Let wel: je gemiddelde verlies is duidelijk gegroeid. Houd dat goed in de gaten.")));
  return { id: "q8", title, blocks };
}

// Scorekaart en maximaal vijf veranderingen, rechtstreeks uit de cijfers.
function assessment(a) {
  const o = a.overview;
  const x = a.progress;
  const loss = o.avgLoss == null ? null : -o.avgLoss;
  const lossHeavy = loss != null && o.avgWin != null && loss > o.avgWin;
  const wr = x ? (x.late.winRate || 0) - (x.early.winRate || 0) : 0;
  const size = x ? change(x.early.qtyPerTrade, x.late.qtyPerTrade) : 0;
  const logged = o.trades ? 1 - o.missing.mood / o.trades : 0;
  const score = [
    tile(tr("Winstgevendheid"), o.net > 0 ? tr("Positief") : o.net < 0 ? tr("Negatief") : tr("Gelijk"), tr("{v} netto over {n} trades.", { v: usd(o.net), n: o.trades }), o.net),
    tile(
      tr("Ontwikkeling win %"),
      wr > 0.03 ? tr("Verbetert") : wr < -0.03 ? tr("Daalt") : tr("Stabiel"),
      x ? tr("{a} in de eerste {k} tegenover {b} in de laatste {k}.", { a: per(x.early.winRate), b: per(x.late.winRate), k: x.window }) : "—",
      wr > 0.03 ? 1 : wr < -0.03 ? -1 : 0
    ),
    tile(
      tr("Positiegrootte"),
      size == null || Math.abs(size) < 0.15 ? tr("Constant") : size > 0 ? tr("Groter geworden") : tr("Kleiner geworden"),
      x ? tr("Gemiddeld {a} tegenover {b} contracten per trade.", { a: dec(x.early.qtyPerTrade), b: dec(x.late.qtyPerTrade) }) : "—",
      size != null && size >= 0.15 ? -1 : 0
    ),
    tile(tr("Verliesbeheer"), lossHeavy ? tr("Vraagt aandacht") : tr("In verhouding"), lossHeavy ? tr("Je gemiddelde verlies is groter dan je gemiddelde winst.") : tr("Je gemiddelde verlies is niet groter dan je gemiddelde winst."), lossHeavy ? -1 : 1),
    tile(tr("Discipline"), logged >= 0.8 ? tr("Goed gelogd") : tr("Meer gegevens nodig"), tr("Emotie ingevuld bij {p} van je trades.", { p: pct(logged) }), logged >= 0.8 ? 1 : 0),
  ];

  const changes = [];
  const day = dayFor(a);
  if (o.worstDay) changes.push([tr("Stel een hard maximaal dagverlies in."), tr("{d} laat zien waarom: je dagverlies liep op tot {v}.", { d: day(o.worstDay.date), v: abs(o.worstDay.net) })]);
  if (lossHeavy) changes.push([tr("Stel een maximaal risico per trade vast."), tr("Je gemiddelde verliezer is {l} tegenover een gemiddelde winnaar van {w}. Maak dat gat kleiner.", { l: abs(loss), w: abs(o.avgWin) })]);
  const after = a.afterTwoLosses;
  if (after.times)
    changes.push([tr("Voer een beoordeling in na twee verliezen op rij."), tr("Niet automatisch stoppen of doorgaan: pauzeer, beoordeel de markt en eis een nieuwe geldige setup. De volgende trade bracht tot nu toe {v} over {n} keer.", { v: usd(after.net), n: after.trades })]);
  const fourFive = a.afterThird.positions.slice(3, 5).reduce((s, r) => s + r.net, 0);
  const lateTrades = a.afterThird.later;
  if (lateTrades.trades)
    changes.push(
      lateTrades.net > 0
        ? fourFive > 0
          ? [tr("Volg je vierde en vijfde trade apart."), tr("Die brachten samen {v}. Zoek uit wat die instappen winstgevend maakte.", { v: usd(fourFive) })]
          : [tr("Volg je latere trades apart."), tr("Je trades na de derde brachten samen {v}, maar je vierde en vijfde samen {f}. Zoek uit welke instappen het verschil maken.", { v: usd(lateTrades.net), f: usd(fourFive) })]
        : [tr("Begrens het aantal trades per dag."), tr("Je trades na de derde kostten samen {v}.", { v: abs(lateTrades.net) })]
    );
  if (logged < 0.8 || o.missing.setup > 0) changes.push([tr("Leg je setups en emoties vast."), tr("Zonder die gegevens is niet te onderscheiden of het aan je strategie of aan je uitvoering ligt.")]);
  if (changes.length < 5) changes.push([tr("Houd je positiegrootte vast."), tr("Verander je grootte alleen volgens een vooraf afgesproken regel, niet na een winst of verlies.")]);
  if (changes.length < 5 && o.missing.r > 0) changes.push([tr("Stel je geplande risico in."), tr("Dan krijg je R-cijfers en zie je per trade of je je aan je plan hield.")]);

  return {
    id: "final",
    title: tr("Eindbeoordeling"),
    blocks: [sub(tr("Je scorekaart")), { ...tiles(score), small: true }, sub(tr("Vijf veranderingen die ik aanraad")), { type: "steps", items: changes.slice(0, 5).map(([title, text]) => ({ title, text })) }],
  };
}

function dashboard() {
  return {
    id: "dashboard",
    title: tr("Je verbeterde DCRAMERE journal"),
    blocks: [
      p(tr("Deze onderdelen maken van je journal een dashboard. Zo vind je ze:")),
      table(
        [tr("Onderdeel"), tr("Waar in de app")],
        [
          [tr("Dagresultaat en saldoverloop"), "Journal · Stats"],
          [tr("De eerste twee trades"), tr("Dit rapport, vraag 1")],
          [tr("Verliezen op rij"), tr("Dit rapport, vraag 2")],
          [tr("Plek van de trade in de dag"), tr("Dit rapport, vraag 3")],
          [tr("Hoogste punt en teruggeven"), tr("Dit rapport, vraag 4")],
          [tr("Long tegenover short"), "Stats"],
          [tr("ES tegenover NQ"), tr("Dit rapport, vraag 6")],
          [tr("Resultaat per positiegrootte"), tr("Dit rapport, vraag 6")],
          [tr("Vroeger tegenover recent"), tr("Dit rapport, vraag 8")],
          [tr("Emotie en uitvoering"), tr("Stats en bij elke trade")],
        ],
        { wide: 1 }
      ),
      p(tr("Het belangrijkste is dat je gedrag na elke sessie zichtbaar is: open dit rapport na je handelsdag.")),
    ],
  };
}

function conclusion(a) {
  const o = a.overview;
  const x = a.progress;
  const loss = o.avgLoss == null ? null : -o.avgLoss;
  const lossHeavy = loss != null && o.avgWin != null && loss > o.avgWin;
  const improving = x && x.difference > EPS;
  const sameSize = x && Math.abs(change(x.early.qtyPerTrade, x.late.qtyPerTrade) || 0) < 0.15;
  const opening = improving
    ? sameSize
      ? tr("Je resultaat verbetert zonder dat je gemiddelde positie groter werd. Dat is bemoedigend.")
      : tr("Je resultaat verbetert, maar je positiegrootte veranderde ook. Kijk welk deel echt beter handelen is.")
    : tr("Je resultaat verbetert nog niet. Dat maakt de volgende stap des te duidelijker.");
  const main = lossHeavy
    ? tr("Je grootste kans is niet vaker winnen, maar je verliezen beheersen en de setups behouden die het meest opleveren.")
    : tr("Je grootste kans is vasthouden wat werkt en alleen trades nemen die in je plan passen.");
  const question = lossHeavy
    ? tr("Kun je een win % van {w} vasthouden terwijl je je gemiddelde verlies verlaagt?", { w: per(o.winRate) })
    : tr("Kun je dit resultaat herhalen over de volgende {n} trades?", { n: WINDOW });
  return {
    id: "conclusion",
    title: tr("Mijn eindconclusie"),
    blocks: [p(opening), p(main), p(tr("Je volgende journal moet één vraag beantwoorden:")), { type: "question", text: question }, note(tr("Bron: de trades in dit DCRAMERE journal. Alle berekeningen volgen de geregistreerde trades en resultaten; het zijn geen door de broker bevestigde afschriften en geen financieel advies."))],
  };
}

export function auditReport(a) {
  const questions = [q1(a), q2(a), q3(a), q4(a), q5(a), q6(a), q7(a), q8(a)].map((c, i) => ({ ...c, number: i + 1 }));
  return {
    title: tr("Volledige audit van je trading journal"),
    subtitle: tr("8 vragen geanalyseerd · {n} trades · {d} handelsdagen · {p}", { n: a.trades, d: a.days, p: periodText(a) }),
    chapters: [intro(a), overviewChapter(a), ...questions, assessment(a), { ...dashboard(), number: 9 }, conclusion(a)],
  };
}

export const chapterTitle = (c) => (c.number ? `${c.number}. ${c.title}` : c.title);

export function auditShareText(report, heading) {
  const out = [`*${heading}*`, report.title, report.subtitle, ""];
  for (const c of report.chapters) {
    out.push(`*${chapterTitle(c)}*`);
    for (const b of c.blocks) {
      if (b.type === "text" || b.type === "note" || b.type === "question") out.push(b.text);
      else if (b.type === "sub") out.push("", `_${b.text}_`);
      else if (b.type === "callout") out.push(`${b.label}: ${b.text}`);
      else if (b.type === "tiles") out.push(...b.items.map((x) => `• ${x.label}: ${x.value}${x.sub ? ` (${x.sub})` : ""}`));
      else if (b.type === "list") out.push(...b.items.map((x) => `• ${x}`));
      else if (b.type === "steps") out.push(...b.items.map((x, i) => `${i + 1}. ${x.title} ${x.text}`));
      else if (b.type === "bars") continue; // dezelfde cijfers staan in de tabellen
      else if (b.type === "table") {
        if (b.title) out.push(b.title);
        for (const r of b.rows.slice(0, 40)) out.push(`• ${r.map((cell, k) => (k === 0 ? cell : `${b.head[k]}: ${cell}`)).join(" · ")}`);
      }
    }
    out.push("");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
