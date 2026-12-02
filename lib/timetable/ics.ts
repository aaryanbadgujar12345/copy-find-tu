import type { Lecture } from "@/data/types";
import { CAMPUS_TIME_ZONE, addDays, campusTime } from "@/lib/campus-time";

/** Enough for a full academic year of lectures. */
const MAX_LECTURES = 1500;
const MAX_REPEATS = 120;

interface Property {
  params: Record<string, string>;
  value: string;
}

type RawEvent = Record<string, Property[]>;

interface LocalTime {
  date: string;
  minutes: number;
}

/** Read an iCalendar (.ics) file, as MyTimetable and most calendars export it. */
export function parseIcs(text: string): Lecture[] {
  const lectures: Lecture[] = [];
  for (const event of readEvents(text)) {
    if (first(event, "STATUS")?.value.toUpperCase() === "CANCELLED") continue;
    const start = readTime(first(event, "DTSTART"));
    if (!start) continue;
    const end = readTime(first(event, "DTEND")) ?? {
      date: start.date,
      minutes: start.minutes + durationMinutes(first(event, "DURATION")),
    };
    const title = unescape(first(event, "SUMMARY")?.value ?? "").trim();
    const location = unescape(first(event, "LOCATION")?.value ?? "").trim();
    const uid = first(event, "UID")?.value ?? `${title}-${start.date}`;
    const length =
      end.date === start.date
        ? Math.max(end.minutes - start.minutes, 0)
        : 1440 - start.minutes;
    const skip = new Set(
      (event.EXDATE ?? []).flatMap((p) =>
        p.value
          .split(",")
          .map((value) => readTime({ params: p.params, value })?.date)
          .filter((date): date is string => !!date),
      ),
    );

    for (const date of repeatDates(start.date, first(event, "RRULE"))) {
      if (skip.has(date)) continue;
      lectures.push({
        id: hash(`${uid}|${date}|${start.minutes}`),
        title: title || "Untitled",
        date,
        start: start.minutes,
        end: Math.min(start.minutes + length, 1440),
        location,
      });
      if (lectures.length >= MAX_LECTURES) return sortLectures(lectures);
    }
  }
  return sortLectures(lectures);
}

export function sortLectures(lectures: Lecture[]): Lecture[] {
  const unique = new Map(lectures.map((lecture) => [lecture.id, lecture]));
  return [...unique.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start - b.start,
  );
}

function readEvents(text: string): RawEvent[] {
  const lines = text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
  const events: RawEvent[] = [];
  let current: RawEvent | null = null;
  for (const line of lines) {
    const upper = line.toUpperCase();
    if (upper === "BEGIN:VEVENT") {
      current = {};
    } else if (upper === "END:VEVENT") {
      if (current) events.push(current);
      current = null;
    } else if (current) {
      const match = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
      if (!match) continue;
      const name = match[1].toUpperCase();
      const params: Record<string, string> = {};
      for (const part of match[2].split(";").filter(Boolean)) {
        const [key, ...rest] = part.split("=");
        params[key.toUpperCase()] = rest.join("=").replace(/^"|"$/g, "");
      }
      (current[name] ??= []).push({ params, value: match[3] });
    }
  }
  return events;
}

function first(event: RawEvent, name: string): Property | undefined {
  return event[name]?.[0];
}

function unescape(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_, c: string) =>
    c === "n" || c === "N" ? "\n" : c,
  );
}

/** A DTSTART-style value in campus time. All-day values return `null`. */
function readTime(property: Property | undefined): LocalTime | null {
  if (!property || property.params.VALUE === "DATE") return null;
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(
    property.value.trim(),
  );
  if (!match) return null;
  const [, y, mo, d, h, mi, s, utc] = match;
  const fields = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  const zone = property.params.TZID;
  if (!utc && (!zone || zone === CAMPUS_TIME_ZONE)) {
    return { date: `${y}-${mo}-${d}`, minutes: +h * 60 + +mi };
  }
  const instant = utc ? fields : fromZone(fields, zone);
  if (instant === null) {
    return { date: `${y}-${mo}-${d}`, minutes: +h * 60 + +mi };
  }
  const { date, minutes } = campusTime(instant);
  return { date, minutes };
}

/** Wall-clock time in a named zone to a timestamp. `null` for zones the browser doesn't know. */
function fromZone(fields: number, zone: string): number | null {
  try {
    const format = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const offsetAt = (instant: number) => {
      const parts: Record<string, number> = {};
      for (const { type, value } of format.formatToParts(instant)) {
        parts[type] = Number(value);
      }
      const asUtc = Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day,
        parts.hour,
        parts.minute,
        parts.second,
      );
      return asUtc - instant;
    };
    const guess = fields - offsetAt(fields);
    return fields - offsetAt(guess);
  } catch {
    return null;
  }
}

function durationMinutes(property: Property | undefined): number {
  const match = /P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(
    property?.value ?? "",
  );
  if (!match) return 60;
  const [, w = "0", d = "0", h = "0", m = "0"] = match;
  return (+w * 7 + +d) * 1440 + +h * 60 + +m || 60;
}

/** The days a lecture happens on. Handles the daily and weekly repeats timetables use. */
function repeatDates(date: string, rule: Property | undefined): string[] {
  if (!rule) return [date];
  const parts: Record<string, string> = {};
  for (const part of rule.value.split(";")) {
    const [key, value] = part.split("=");
    parts[key.toUpperCase()] = value ?? "";
  }
  const step = parts.FREQ === "WEEKLY" ? 7 : parts.FREQ === "DAILY" ? 1 : null;
  if (!step) return [date];
  const interval = Math.max(1, Number(parts.INTERVAL) || 1);
  const count = Math.min(Number(parts.COUNT) || MAX_REPEATS, MAX_REPEATS);
  const until = parts.UNTIL
    ? `${parts.UNTIL.slice(0, 4)}-${parts.UNTIL.slice(4, 6)}-${parts.UNTIL.slice(6, 8)}`
    : null;
  const dates: string[] = [];
  for (let i = 0; dates.length < count; i++) {
    const next = addDays(date, i * step * interval);
    if (until && next > until) break;
    dates.push(next);
  }
  return dates;
}

function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
