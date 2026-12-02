import type { ScenePoint } from "@/data/types";
import type { CampusTime } from "./campus-time";
import { clamp, curveAt, levelOf, type Occupancy } from "./occupancy";
import { seeded } from "./seeded";

export * from "./space-data";
import {
  file,
  spaces,
  type Facility,
  type Noise,
  type Space,
  type Span,
} from "./space-data";
// --- Hours

function spanOn(building: string, weekday: number): Span {
  const h = file.hours[building];
  if (!h) return null;
  return weekday >= 5 ? h.weekend : weekday === 4 ? h.fri : h.monThu;
}

export function spaceOpenAt(space: Space, time: CampusTime): boolean {
  const span = spanOn(space.building, time.weekday);
  return Boolean(span && time.minutes >= span[0] && time.minutes < span[1]);
}

const hhmm = (m: number) =>
  m >= 24 * 60
    ? "midnight"
    : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** "Open until 22:00", "Opens tomorrow at 08:00", "Closed today". */
export function spaceHoursLabel(space: Space, time: CampusTime): string {
  const today = spanOn(space.building, time.weekday);
  if (today && time.minutes >= today[0] && time.minutes < today[1])
    return `Open until ${hhmm(today[1])}`;
  if (today && time.minutes < today[0]) return `Opens at ${hhmm(today[0])}`;
  for (let d = 1; d <= 7; d++) {
    const span = spanOn(space.building, (time.weekday + d) % 7);
    if (span)
      return d === 1
        ? `Opens tomorrow at ${hhmm(span[0])}`
        : `Opens ${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][(time.weekday + d) % 7]} at ${hhmm(span[0])}`;
  }
  return "Closed";
}

// --- Busy estimate, the same model as the rest of the app

const NOISE_BIAS: Record<Noise, number> = {
  silent: 1.08,
  quiet: 0.95,
  noisy: 0.85,
};

export function spaceOccupancy(space: Space, time: CampusTime): Occupancy {
  if (!spaceOpenAt(space, time)) return { state: "closed" };
  if (!space.seats) return { state: "unknown" };
  const weekend = time.weekday >= 5 ? 0.45 : 1;
  const bias = (0.7 + seeded(space.id) * 0.5) * NOISE_BIAS[space.noise];
  const quarter = Math.floor(time.minutes / 15);
  const noise = (seeded(`${space.id}:${time.date}:${quarter}`) - 0.5) * 0.16;
  const ratio = clamp(curveAt(time.minutes) * weekend * bias + noise);
  const taken = Math.round(ratio * space.seats);
  return {
    state: "open",
    ratio: taken / space.seats,
    level: levelOf(taken / space.seats),
    taken,
    seats: space.seats,
  };
}

export const walkMinutes = (a: ScenePoint, b: ScenePoint) =>
  Math.max(1, Math.round((Math.hypot(a[0] - b[0], a[1] - b[1]) * 1.3) / 80));

// --- Filters

export interface SpaceFilters {
  noise: Noise | null;
  kind: "study" | "project" | "all";
  openNow: boolean;
  favouritesOnly: boolean;
  building: string | null;
  need: Facility[];
}

export const DEFAULT_FILTERS: SpaceFilters = {
  noise: null,
  kind: "study",
  openNow: true,
  favouritesOnly: false,
  building: null,
  need: [],
};

export function matches(
  space: Space,
  f: SpaceFilters,
  time: CampusTime | null,
  favs: Set<string>,
): boolean {
  if (f.noise && space.noise !== f.noise) return false;
  if (f.kind === "study" && !["open", "room"].includes(space.kind))
    return false;
  if (f.kind === "project" && space.kind !== "project") return false;
  if (f.building && space.building !== f.building) return false;
  if (f.favouritesOnly && !favs.has(space.id)) return false;
  if (f.need.some((n) => !space.has[n])) return false;
  if (f.openNow && time && !spaceOpenAt(space, time)) return false;
  return true;
}

export interface Pick {
  space: Space;
  occupancy: Occupancy;
  free: number;
  minutes: number | null;
  score: number;
}

/**
 * The best seats right now: open, likely free, close by, and as quiet as
 * asked. Favourites get a small nudge.
 */
export function findSeats(
  f: SpaceFilters,
  time: CampusTime,
  you: ScenePoint | null,
  favs: Set<string>,
  count = 3,
): Pick[] {
  const picks: Pick[] = [];
  for (const space of spaces) {
    if (!matches(space, { ...f, openNow: true }, time, favs)) continue;
    const occupancy = spaceOccupancy(space, time);
    if (occupancy.state !== "open") continue;
    const free = occupancy.seats - occupancy.taken;
    if (free < 1) continue;
    const minutes = you ? walkMinutes(you, space.at) : null;
    const room = Math.min(free, 40) / 40; // Plenty of free seats, capped.
    const calm = 1 - occupancy.ratio;
    let score = calm * 50 + room * 25;
    if (minutes !== null) score -= minutes * 3;
    if (!f.noise && space.noise === "noisy") score -= 6;
    if (favs.has(space.id)) score += 8;
    picks.push({ space, occupancy, free, minutes, score });
  }
  return picks.sort((a, b) => b.score - a.score).slice(0, count);
}
