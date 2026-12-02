import indexJson from "@/data/campus-index.json";
import type { PlaceId, ScenePoint } from "@/data/types";

/**
 * Every campus building, the named spaces inside them and BK City's rooms.
 * Built by `pnpm build:index` from the Inclusive 3D Campus Map of TU Delft
 * (MIT licence).
 */
export interface IndexBuilding {
  number: string;
  name: string;
  nl: string;
  short: string;
  nicknames: string[];
  address: string | null;
  /** Monday to Sunday, `null` per day when not listed. */
  hours: (string | null)[] | null;
  at: ScenePoint;
  lat: number;
  lon: number;
  /** The app's own page for this building, when there is one. */
  place: PlaceId | null;
  /** Whether rooms inside are mapped. */
  indoor: boolean;
}

export interface IndexUnit {
  building: string;
  name: string;
  nl: string;
  type: string;
  typeName: string;
  typeNl: string;
  nicknames: string[];
  floor: string | null;
  at: ScenePoint;
  /** Has a real name, like "Lecture hall A", not just its kind. */
  named: boolean;
  /** A room code inside it, for indoor routes. */
  room: string | null;
}

export interface IndexRoom {
  code: string;
  building: string;
  wing: string | null;
  floor: string;
  floorName: string;
  /** The named space this room is part of. */
  in: string | null;
  seats: number | null;
  at: ScenePoint;
}

interface CampusIndex {
  source: string;
  buildings: IndexBuilding[];
  units: IndexUnit[];
  rooms: IndexRoom[];
}

export const campusIndex = indexJson as unknown as CampusIndex;

export function buildingByNumber(number: string): IndexBuilding | undefined {
  const n = number.replace(/^0+(?=\d)/, "");
  return campusIndex.buildings.find(
    (b) => b.number.replace(/^0+(?=\d)/, "") === n,
  );
}

export function buildingOfPlace(place: PlaceId): IndexBuilding | undefined {
  return campusIndex.buildings.find((b) => b.place === place);
}

export function roomByCode(code: string): IndexRoom | undefined {
  return campusIndex.rooms.find((r) => r.code === code);
}

/** "00" → "Ground floor", "02" → "2nd floor", "K1" → "Basement". */
export function floorName(code: string): string {
  const named: Record<string, string> = {
    K1: "Basement",
    K2: "2nd basement",
    "00": "Ground floor",
    "0": "Ground floor",
    T0: "Ground floor mezzanine",
    T1: "1st floor mezzanine",
  };
  if (named[code.toUpperCase()]) return named[code.toUpperCase()];
  const n = Number(code);
  if (!Number.isInteger(n) || n < 0) return `Floor ${code}`;
  const suffix =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix} floor`;
}

export interface ParsedCode {
  building: IndexBuilding;
  /** The code as typed, tidied: "36.01.240". */
  code: string;
  floor: string | null;
  /** Exact match in the room data, when the building is mapped. */
  room: IndexRoom | null;
}

/**
 * Reads a room code like "08.01.02.110", "36.HB.01.230", "36 01 230" or
 * "EWI 01.230". The building comes first, the floor is the first part that
 * looks like one.
 */
export function parseRoomCode(input: string): ParsedCode | null {
  const raw = input.trim().toUpperCase();
  const parts = raw.split(/[\s.\-_/]+/).filter(Boolean);
  if (parts.length < 2) return null;
  let building = /^\d{1,3}[A-Z]?$/.test(parts[0])
    ? buildingByNumber(parts[0].toLowerCase())
    : undefined;
  if (!building) {
    const word = parts[0].toLowerCase();
    // Prefer the building the app knows, so "EWI" is the high-rise.
    building = [...campusIndex.buildings]
      .sort((a, b) => Number(!a.place) - Number(!b.place))
      .find(
        (b) =>
          b.short.toLowerCase() === word ||
          b.nicknames.some((n) => n.toLowerCase() === word),
      );
  }
  if (!building) return null;
  const rest = parts.slice(1);
  // A code needs a number after the building, or it's just a name.
  if (!rest.some((p) => /\d/.test(p))) return null;
  const code = [building.number, ...rest].join(".");
  const room =
    campusIndex.rooms.find((r) => r.code === code) ??
    (rest.length === 2
      ? // "08.02.110" without a wing: match on floor and number.
        campusIndex.rooms.find(
          (r) =>
            r.building === building.number &&
            r.floor === rest[0] &&
            r.code.endsWith(`.${rest[1]}`),
        )
      : undefined) ??
    null;
  // Codes end with the room; the part before it is the floor.
  const guess = rest.length >= 2 ? rest[rest.length - 2] : null;
  const floor =
    room?.floor ?? (guess && /^(K\d|T\d|\d{1,2})$/.test(guess) ? guess : null);
  return { building, code: room?.code ?? code, floor, room };
}

/** Lowercase, no accents, words split on anything that isn't a letter or digit. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9+&]+/g, " ")
    .trim();
}

/** URL part for a named space: "lecture-hall-a-01". */
export function spotSlug(unit: IndexUnit): string {
  return normalize(`${unit.name} ${unit.floor ?? ""}`).replace(/ /g, "-");
}

/** Buildings with indoor floor plans in public/campus/indoor-<number>.json. */
export const INDOOR_BUILDINGS = new Set(["08"]);
