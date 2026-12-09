import React, { useState } from "react";
import { CalendarPlus, Download } from "lucide-react";
import { COLORS } from "../theme.js";
import { tr } from "../i18n.js";
import { buildIcs, DAYS, googleCalendarUrl, validTime } from "../lib/reminder.js";
import { Button, Card, Segmented } from "../ui/primitives.jsx";

const KEY = "dcramere-journal-reminder";
const load = () => {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) || "null");
    if (v && DAYS[v.day] && validTime(v.time)) return v;
  } catch {
    // zonder opslag gelden de standaardwaarden
  }
  return { day: "SU", time: DAYS.SU.defaultTime };
};

// Laat de gebruiker een wekelijkse agenda-herinnering maken (zondag of maandag) om het journal bij te werken.
export function WeeklyReminder() {
  const [pref, setPref] = useState(load);
  const save = (next) => {
    setPref(next);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // niet erg: de keuze geldt dan alleen nu
    }
  };

  const details = {
    day: pref.day,
    time: pref.time,
    title: tr("DCRAMERE Journal bijwerken"),
    description: tr("Importeer je trades, vul je emoties in en bekijk je rapport."),
    url: `${window.location.origin}/#/import`,
  };

  function download() {
    const blob = new Blob([buildIcs(details)], { type: "text/calendar;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = "dcramere-journal-herinnering.ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }

  return (
    <Card>
      <h3 className="text-sm font-semibold mb-1 flex items-center gap-2" style={{ color: COLORS.text }}>
        <CalendarPlus size={15} color={COLORS.gold} />
        {tr("Wekelijkse herinnering")}
      </h3>
      <p className="text-xs mb-3" style={{ color: COLORS.textMuted }}>
        {tr("Zet elke week een herinnering in je agenda om je journal bij te werken: trades importeren en je emoties invullen. Kies je dag en tijd.")}
      </p>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <Segmented
          ariaLabel={tr("Dag van de herinnering")}
          value={pref.day}
          onChange={(day) => save({ day, time: pref.time === DAYS[pref.day].defaultTime ? DAYS[day].defaultTime : pref.time })}
          options={[
            { value: "SU", label: "Zondag" },
            { value: "MO", label: "Maandag" },
          ]}
        />
        <label className="flex items-center gap-2 text-xs" style={{ color: COLORS.textMuted }}>
          {tr("Tijd")}
          <input
            type="time"
            value={pref.time}
            onChange={(e) => validTime(e.target.value) && save({ ...pref, time: e.target.value })}
            className="rounded px-2 py-1.5 text-sm"
            style={{ background: COLORS.inputBg, border: `1px solid ${COLORS.cardBorder}`, color: COLORS.text }}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={googleCalendarUrl(details)}
          target="_blank"
          rel="noreferrer"
          className="rounded-lg px-3 py-1.5 text-xs font-semibold inline-flex items-center gap-1"
          style={{ background: COLORS.gold, color: "#0A0A0A" }}
        >
          <CalendarPlus size={13} /> {tr("Toevoegen aan Google Agenda")}
        </a>
        <Button onClick={download}>
          <span className="inline-flex items-center gap-1">
            <Download size={13} /> {tr("Download voor Apple Agenda of Outlook")}
          </span>
        </Button>
      </div>
      <p className="text-[11px] mt-2" style={{ color: COLORS.textMuted }}>
        {tr("De afspraak herhaalt elke week en opent dit tabblad. Aanpassen of verwijderen doe je in je agenda.")}
      </p>
    </Card>
  );
}
