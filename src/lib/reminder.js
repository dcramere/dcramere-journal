// Wekelijkse herinnering in de agenda om het journal bij te werken.
// Zonder server: een .ics-bestand (Apple Agenda, Outlook, Google via importeren) en een kant-en-klare link voor Google Agenda.
// De tijd is 'zwevend' (zonder tijdzone), dus de agenda toont hem op de lokale tijd van de gebruiker.

export const DAYS = { SU: { index: 0, defaultTime: "19:00" }, MO: { index: 1, defaultTime: "08:00" } };
const DURATION_MIN = 15;

const pad = (n) => String(n).padStart(2, "0");

export function validTime(time) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time || ""));
}

// Eerstvolgende voorkomen van die weekdag en tijd, nooit in het verleden (zelfde dag maar al voorbij: volgende week).
export function nextOccurrence(day, time, now = new Date()) {
  const [h, m] = (validTime(time) ? time : DAYS[day].defaultTime).split(":").map(Number);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
  d.setDate(d.getDate() + ((DAYS[day].index - d.getDay() + 7) % 7));
  if (d <= now) d.setDate(d.getDate() + 7);
  return d;
}

// 20261213T190000 (zwevend, zonder Z)
export function icsStamp(d) {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}

const utcStamp = (d) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
const escapeText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// Regels van maximaal 75 tekens, vervolgregels beginnen met een spatie (RFC 5545).
function fold(line) {
  const out = [];
  let rest = line;
  while (rest.length > 75) {
    out.push(rest.slice(0, 75));
    rest = ` ${rest.slice(75)}`;
  }
  out.push(rest);
  return out;
}

const endOf = (start) => new Date(start.getTime() + DURATION_MIN * 60000);

export function buildIcs({ day, time, title, description, url, now = new Date() }) {
  const start = nextOccurrence(day, time, now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DCRAMERE//Journal//NL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    "UID:weekly-update@dcramere-journal", // vast, zodat opnieuw importeren dezelfde afspraak bijwerkt
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(endOf(start))}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${day}`,
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(`${description}\n${url}`)}`,
    `URL:${url}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(title)}`,
    "TRIGGER:PT0M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.flatMap(fold).join("\r\n")}\r\n`;
}

export function googleCalendarUrl({ day, time, title, description, url, now = new Date() }) {
  const start = nextOccurrence(day, time, now);
  const q = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    details: `${description}\n${url}`,
    dates: `${icsStamp(start)}/${icsStamp(endOf(start))}`,
    recur: `RRULE:FREQ=WEEKLY;BYDAY=${day}`,
  });
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}
