import spacesJson from "@/data/spaces.json";
import type { ScenePoint } from "@/data/types";

/** Every study space on TU Delft Spacefinder. Built by `pnpm build:spaces`. */
export type SpaceKind = "open" | "room" | "project" | "hall" | "food";
export type Noise = "silent" | "quiet" | "noisy";
export type Facility =
  | "power"
  | "daylight"
  | "whiteboard"
  | "screen"
  | "coffee"
  | "printer"
  | "toilet"
  | "group"
  | "computer"
  | "monitor"
  | "chairs";

export interface Space {
  id: string;
  building: string;
  buildingCode: string;
  buildingName: string;
  name: string;
  kind: SpaceKind;
  floor: string;
  room: string | null;
  seats: number;
  noise: Noise;
  has: Record<Facility, boolean>;
  note: string | null;
  at: ScenePoint;
  lat: number;
  lon: number;
  link: string;
}

export type Span = [number, number] | null;
interface SpacesFile {
  retrieved: string;
  hours: Record<string, { monThu: Span; fri: Span; weekend: Span }>;
  spaces: Space[];
}

export const file = spacesJson as unknown as SpacesFile;
export const spaces: Space[] = file.spaces;
export const spacesRetrieved = file.retrieved;

export function getSpace(id: string): Space | undefined {
  return spaces.find((s) => s.id === id);
}

/** Buildings with study spaces, by number, in the order students know them. */
export const spaceBuildings = [...new Set(spaces.map((s) => s.building))]
  .map((n) => {
    const s = spaces.find((x) => x.building === n)!;
    return { number: n, code: s.buildingCode, name: s.buildingName };
  })
  .sort((a, b) => a.code.localeCompare(b.code));

const hhmmTable = (m: number) =>
  m >= 24 * 60
    ? "midnight"
    : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function spaceHoursTable(
  space: Space,
): { days: string; hours: string }[] {
  const h = file.hours[space.building];
  const f = (s: Span) =>
    s ? `${hhmmTable(s[0])} – ${hhmmTable(s[1])}` : "Closed";
  if (!h) return [];
  return [
    { days: "Mon – Thu", hours: f(h.monThu) },
    { days: "Fri", hours: f(h.fri) },
    { days: "Sat – Sun", hours: f(h.weekend) },
  ];
}
