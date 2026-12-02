import type { PlaceId, ScenePoint } from "@/data/types";
import {
  buildingByNumber,
  campusIndex,
  normalize,
  parseRoomCode,
  spotSlug,
  type IndexBuilding,
  type IndexUnit,
} from "@/lib/campus-index";

export interface LectureLocation {
  /** The TU Delft building, when the timetable names one we know. */
  building: IndexBuilding | null;
  /** A place with its own page and directions on the map. */
  placeId: PlaceId | null;
  /** A named hall or a room code inside the building. */
  spot: { name: string; slug: string; at: ScenePoint } | null;
  /** The app's page for this building or room, with directions. */
  href: string | null;
  /** Short label for lists: "Echo", "Building 34", "EEMCS · Lecture hall Chip". */
  label: string | null;
}

const NONE: LectureLocation = {
  building: null,
  placeId: null,
  spot: null,
  href: null,
  label: null,
};

const cache = new Map<string, LectureLocation>();

/** Where a lecture is, from the location text a timetable gives. */
export function locateLecture(location: string): LectureLocation {
  const hit = cache.get(location);
  if (hit) return hit;
  const found = find(location);
  cache.set(location, found);
  return found;
}

function find(location: string): LectureLocation {
  if (!location.trim()) return NONE;
  const code = roomCodeIn(location);
  const building = code?.building ?? buildingIn(location);
  if (!building) return NONE;

  const unit = code ? undefined : hallIn(location, building);
  const spot = code
    ? {
        name: code.code,
        slug: code.code,
        at: code.room?.at ?? building.at,
      }
    : unit
      ? { name: unit.name, slug: spotSlug(unit), at: unit.at }
      : null;
  const base = `/buildings/${building.number}`;
  const href = building.place
    ? spot
      ? `${base}/${encodeURIComponent(spot.slug)}`
      : `/places/${building.place}`
    : spot
      ? `${base}/${encodeURIComponent(spot.slug)}`
      : base;
  return {
    building,
    placeId: building.place,
    spot,
    href,
    label: spot ? `${building.short} · ${spot.name}` : building.short,
  };
}

/** A room code anywhere in the text, like "36.HB01.010" or "08.01.02.110". */
function roomCodeIn(location: string) {
  const candidates = location.match(
    /\b\d{1,3}[A-Z]?(?:[.\s-][A-Z0-9]{1,4}){2,4}\b/gi,
  );
  for (const candidate of candidates ?? []) {
    const parsed = parseRoomCode(candidate);
    if (parsed) return parsed;
  }
  return null;
}

/** "Building 36", "Gebouw 36", a building name, or a nickname like "EWI". */
function buildingIn(location: string): IndexBuilding | undefined {
  const numbered = /\b(?:building|gebouw|bldg\.?)\s*(\d{1,3}[a-z]?)\b/i.exec(
    location,
  );
  if (numbered) {
    const building = buildingByNumber(numbered[1]);
    if (building) return building;
  }
  const words = ` ${normalize(location)} `;
  // Prefer buildings with their own page, then longer names, so "Echo" beats "E".
  const ranked = [...campusIndex.buildings].sort(
    (a, b) => Number(!a.place) - Number(!b.place),
  );
  let best: { building: IndexBuilding; length: number } | null = null;
  for (const building of ranked) {
    for (const name of [
      building.name,
      building.nl,
      building.short,
      ...building.nicknames,
    ]) {
      const term = normalize(name);
      if (term.length < 2 || !words.includes(` ${term} `)) continue;
      if (!best || term.length > best.length)
        best = { building, length: term.length };
    }
  }
  return best?.building;
}

/** A named hall in the building whose name appears in the text. */
function hallIn(
  location: string,
  building: IndexBuilding,
): IndexUnit | undefined {
  const words = ` ${normalize(location)} `;
  return campusIndex.units
    .filter((unit) => unit.building === building.number && unit.named)
    .filter((unit) =>
      [unit.name, unit.nl, ...unit.nicknames].some((name) => {
        const term = normalize(name);
        return term.length > 2 && words.includes(` ${term} `);
      }),
    )
    .sort((a, b) => b.name.length - a.name.length)[0];
}
