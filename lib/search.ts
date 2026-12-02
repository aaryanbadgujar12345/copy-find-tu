import type { Place, PlaceId, Room, ScenePoint } from "@/data/types";
import {
  campusIndex,
  floorName,
  normalize,
  parseRoomCode,
  spotSlug,
  type IndexBuilding,
} from "./campus-index";
import { placeOf, places, rooms } from "./data/catalog";
import { campusGeo } from "./geo";

export type HitKind = "place" | "room" | "building" | "space" | "code";

export interface Hit {
  key: string;
  kind: HitKind;
  title: string;
  subtitle: string;
  href: string;
  /** Icon to show: a place's own icon, or a generic one per kind. */
  placeId: PlaceId | null;
  at: ScenePoint | null;
  score: number;
  /** Metres from the student or from the "near …" place, when sorting by distance. */
  metres?: number;
}

export interface SearchResults {
  hits: Hit[];
  /** Sorted by distance from here. `null` when it's a plain search. */
  near: { label: string; at: ScenePoint } | null;
  /** The student asked for "near me" but there's no location yet. */
  needsLocation: boolean;
  /** "Did you mean": shown when the query only matched through typo tolerance. */
  corrected: boolean;
}

// --- Text

export { normalize, spotSlug };

const words = (text: string) => normalize(text).split(" ").filter(Boolean);

/** Dutch and everyday words students type, mapped to the words the data uses. */
const SYNONYMS: Record<string, string[]> = {
  bieb: ["library"],
  bibliotheek: ["library"],
  bibliotheck: ["library"],
  lib: ["library"],
  koffie: ["coffee", "cafe"],
  coffee: ["cafe", "food"],
  cafe: ["coffee", "bar"],
  eten: ["food", "restaurant", "cafeteria"],
  lunch: ["food", "restaurant", "cafeteria"],
  kantine: ["cafeteria", "food"],
  mensa: ["cafeteria", "food"],
  food: ["restaurant", "cafeteria"],
  wc: ["toilet", "restroom"],
  toilet: ["restroom"],
  toiletten: ["toilet", "restroom"],
  bathroom: ["restroom", "toilet"],
  washroom: ["restroom", "toilet"],
  restroom: ["toilet"],
  lift: ["elevator"],
  elevator: ["lift"],
  trap: ["stairs"],
  stairs: ["stairs"],
  fiets: ["bike", "bicycle"],
  fietsenstalling: ["bike", "parking"],
  stalling: ["bike", "parking"],
  bike: ["bicycle"],
  studeren: ["study"],
  studieplek: ["study"],
  stilte: ["silent", "quiet"],
  stil: ["silent", "quiet"],
  quiet: ["silent"],
  silent: ["quiet"],
  collegezaal: ["lecture"],
  zaal: ["hall", "lecture"],
  lecture: ["lecture"],
  gebouw: ["building"],
  ingang: ["entrance"],
  uitgang: ["exit"],
  printer: ["print", "copy"],
  printen: ["print", "copy"],
  sport: ["sports", "gym", "x"],
  gym: ["sports", "x"],
  station: ["centraal", "train"],
  trein: ["train", "station"],
  ov: ["tram", "bus", "train"],
  pray: ["contemplation"],
  prayer: ["contemplation"],
  gebedsruimte: ["contemplation"],
  stilteruimte: ["contemplation"],
  baby: ["lactation"],
  helpdesk: ["service", "desk"],
  servicedesk: ["service", "desk"],
  accessible: ["accessible", "wheelchair"],
  rolstoel: ["accessible", "wheelchair"],
  ewi: ["eemcs"],
  eemcs: ["ewi"],
  bk: ["bouwkunde", "architecture"],
  bouwkunde: ["bk", "architecture"],
  tbm: ["tpm"],
  io: ["ide"],
  lr: ["ae", "aerospace"],
  citg: ["ceg"],
  tnw: ["applied"],
  wb: ["me", "mechanical"],
  "3me": ["me", "mechanical"],
};

/** Typo distance, with a swap of two letters counting once. Stops early above `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[] = new Array(rows * cols);
  for (let i = 0; i < rows; i++) d[i * cols] = i;
  for (let j = 0; j < cols; j++) d[j] = j;
  for (let i = 1; i < rows; i++) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(
        d[(i - 1) * cols + j] + 1,
        d[i * cols + j - 1] + 1,
        d[(i - 1) * cols + j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        v = Math.min(v, d[(i - 2) * cols + j - 2] + 1);
      d[i * cols + j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
  }
  return d[rows * cols - 1];
}

const typoBudget = (token: string) =>
  token.length >= 8 ? 2 : token.length >= 4 ? 1 : 0;

/** How well one typed word fits one word of a name. 0 means not at all. */
function wordScore(
  token: string,
  word: string,
): { score: number; typo: boolean } {
  if (word === token) return { score: 10, typo: false };
  if (word.startsWith(token))
    return { score: token.length >= 2 ? 7 : 3, typo: false };
  if (token.length >= 3 && word.includes(token))
    return { score: 4, typo: false };
  const budget = typoBudget(token);
  if (budget > 0) {
    if (editDistance(token, word, budget) <= budget)
      return { score: 5, typo: true };
    // Still typing: "libary" against "library" counts as a prefix with a typo.
    if (
      word.length > token.length &&
      editDistance(token, word.slice(0, token.length), budget) <= budget
    )
      return { score: 3, typo: true };
  }
  return { score: 0, typo: false };
}

interface Field {
  words: string[];
  weight: number;
}

interface Entry {
  hit: Omit<Hit, "score" | "metres">;
  fields: Field[];
  /** Whole names for exact and starts-with bonuses. */
  names: string[];
}

function field(text: string | string[], weight: number): Field {
  return {
    words: (Array.isArray(text) ? text : [text]).flatMap(words),
    weight,
  };
}

function scoreEntry(
  tokens: string[],
  query: string,
  entry: Entry,
): { score: number; base: number; typo: boolean } {
  let total = 0;
  let typo = false;
  for (const token of tokens) {
    const alternatives = [token, ...(SYNONYMS[token] ?? [])];
    let best = 0;
    let bestTypo = false;
    for (const [i, alt] of alternatives.entries()) {
      const factor = i === 0 ? 1 : 0.85;
      for (const f of entry.fields) {
        for (const w of f.words) {
          const s = wordScore(alt, w);
          const v = s.score * f.weight * factor;
          if (v > best) {
            best = v;
            bestTypo = s.typo;
          }
        }
      }
    }
    if (best === 0) return { score: 0, base: 0, typo: false };
    total += best;
    typo ||= bestTypo;
  }
  const base = total;
  for (const name of entry.names) {
    if (name === query) total += 15;
    else if (name.startsWith(query)) total += 6;
  }
  return { score: total, base, typo };
}

// --- What can be found

const nameOf = (b: IndexBuilding) =>
  b.place ? (places.find((p) => p.id === b.place)?.name ?? b.name) : b.name;

const buildingLabel = (number: string) => {
  const b = campusIndex.buildings.find((x) => x.number === number);
  if (!b) return `Building ${number}`;
  return b.short || b.nicknames[0] || nameOf(b);
};

const anchorOf = (id: PlaceId): ScenePoint | null => {
  const geo = campusGeo.places[id];
  return geo && !geo.offscene ? geo.anchor : null;
};

function buildEntries(): Entry[] {
  const list: Entry[] = [];

  for (const place of places) {
    const building = campusIndex.buildings.find((b) => b.place === place.id);
    list.push({
      hit: {
        key: `place:${place.id}`,
        kind: "place",
        title: place.name,
        subtitle: building ? `Building ${building.number}` : "",
        href: `/places/${place.id}`,
        placeId: place.id,
        at: anchorOf(place.id),
      },
      fields: [
        field([place.name, place.shortName], 1.2),
        field(place.searchTerms, 1),
        ...(building
          ? [
              field([building.nl, ...building.nicknames, building.short], 1),
              field(building.number, 1),
            ]
          : []),
      ],
      names: [place.name, place.shortName, ...(building?.nicknames ?? [])].map(
        normalize,
      ),
    });
  }

  for (const room of rooms) {
    const place = placeOf(room);
    list.push({
      hit: {
        key: `room:${room.id}`,
        kind: "room",
        title: room.name,
        subtitle: `${place.shortName} · ${room.floor}`,
        href: `/places/${room.placeId}/${room.id}`,
        placeId: room.placeId,
        at: anchorOf(room.placeId),
      },
      fields: [
        field(room.name, 1.1),
        field([room.type, "study"], 0.7),
        field([place.shortName, place.name], 0.5),
      ],
      names: [normalize(room.name)],
    });
  }

  for (const b of campusIndex.buildings) {
    if (b.place) continue; // Found as a place above.
    list.push({
      hit: {
        key: `building:${b.number}`,
        kind: "building",
        title: b.name,
        subtitle: [`Building ${b.number}`, b.address?.split(",")[0]]
          .filter(Boolean)
          .join(" · "),
        href: `/buildings/${b.number}`,
        placeId: null,
        at: b.at,
      },
      fields: [
        field([b.name, b.short], 1.2),
        field([b.nl, ...b.nicknames], 1),
        field(b.number, 1),
        field(["building", "gebouw"], 0.3),
        field(b.address ?? "", 0.4),
      ],
      names: [b.name, b.nl, b.short, ...b.nicknames]
        .filter(Boolean)
        .map(normalize),
    });
  }

  // Unnamed spaces of one kind on one floor of one building are one result.
  const seen = new Set<string>();
  for (const unit of campusIndex.units) {
    const where = `${buildingLabel(unit.building)} · ${unit.floor ? floorName(unit.floor) : ""}`;
    const id = `${unit.building}:${unit.name}:${unit.floor}`;
    if (seen.has(id)) continue;
    seen.add(id);
    list.push({
      hit: {
        key: `space:${id}`,
        kind: "space",
        title: unit.name,
        subtitle:
          unit.named && unit.typeName ? `${unit.typeName} · ${where}` : where,
        href: `/buildings/${unit.building}/${spotSlug(unit)}`,
        placeId: null,
        at: unit.at,
      },
      fields: [
        field(unit.name, unit.named ? 1.1 : 0.9),
        field([unit.nl, ...unit.nicknames], 1),
        field([unit.typeName, unit.typeNl], 0.7),
        field(buildingLabel(unit.building), 0.35),
      ],
      names: [unit.name, unit.nl, ...unit.nicknames]
        .filter(Boolean)
        .map(normalize),
    });
  }
  return list;
}

let entries: Entry[] | null = null;

// --- "Near me", "near the library"

const NEAR_ME =
  /\b(near ?me|nearby|closest|nearest|around me|dichtbij|in de buurt|hier)\b/;
const NEAR_X = /\b(?:near|by|bij|naast|close to)\s+(.+)$/;

function distance(a: ScenePoint, b: ScenePoint) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Search everything on campus: places, study rooms, every building, named
 * spaces inside buildings and room codes. Typos and Dutch names work.
 * `you` is the student's position in scene metres, for "near me".
 */
export function searchCampus(
  input: string,
  you: ScenePoint | null = null,
): SearchResults {
  const empty: SearchResults = {
    hits: [],
    near: null,
    needsLocation: false,
    corrected: false,
  };
  let query = normalize(input);
  if (!query) return empty;
  entries ??= buildEntries();

  // Distance sorting.
  let near: SearchResults["near"] = null;
  let needsLocation = false;
  if (NEAR_ME.test(query)) {
    query = query.replace(NEAR_ME, " ").replace(/\s+/g, " ").trim();
    if (you) near = { label: "you", at: you };
    else needsLocation = true;
  } else {
    const m = query.match(NEAR_X);
    if (m) {
      const anchor = searchCampus(m[1]).hits.find((h) => h.at);
      if (anchor?.at) {
        near = { label: anchor.title, at: anchor.at };
        query = query.slice(0, m.index).trim();
      }
    }
  }

  type Scored = Hit & { base: number; typo: boolean };
  const hits: Scored[] = [];

  // Room codes come first: "08.01.02.110", "36 01 230", "EWI 01.230".
  if (/\d/.test(query)) {
    const parsed = parseRoomCode(input.replace(NEAR_ME, ""));
    // In a mapped building, a code with no room is a floor or wing: list instead.
    if (parsed && (parsed.room || !parsed.building.indoor)) {
      const { building, room } = parsed;
      const floor = parsed.floor ? floorName(parsed.floor) : null;
      hits.push({
        key: `code:${parsed.code}`,
        kind: "code",
        title: `Room ${parsed.code}`,
        subtitle: [
          buildingLabel(building.number),
          room?.wing ? `${room.wing} wing` : null,
          floor,
          room?.in,
        ]
          .filter(Boolean)
          .join(" · "),
        href: `/buildings/${building.number}/${parsed.code}`,
        placeId: building.place,
        at: room?.at ?? building.at,
        score: 100,
        base: 100,
        typo: false,
      });
    }
    // Partly typed codes list the rooms that start with them.
    const prefix = query.replace(/ /g, ".");
    if (/^\d{2}\.\d/.test(prefix)) {
      for (const room of campusIndex.rooms) {
        if (!room.code.startsWith(prefix) || room.code === parsed?.code)
          continue;
        hits.push({
          key: `code:${room.code}`,
          kind: "code",
          title: `Room ${room.code}`,
          subtitle: [room.wing && `${room.wing} wing`, room.floorName, room.in]
            .filter(Boolean)
            .join(" · "),
          href: `/buildings/${room.building}/${room.code}`,
          placeId: null,
          at: room.at,
          score: 60,
          base: 60,
          typo: false,
        });
        if (hits.length > 25) break;
      }
    }
  }

  const tokens = query ? query.split(" ") : [];
  if (tokens.length) {
    for (const entry of entries) {
      const { score, base, typo } = scoreEntry(tokens, query, entry);
      if (score <= 0) continue;
      // A named thing beats one of many restrooms.
      const weight =
        entry.hit.kind === "place"
          ? 1.15
          : entry.hit.kind === "space" && !entry.hit.subtitle.includes("·")
            ? 0.9
            : 1;
      hits.push({
        ...entry.hit,
        score: score * weight,
        base: base * weight,
        typo,
      });
    }
  } else if (near) {
    // Just "near me": everything with a position, closest first.
    for (const entry of entries) {
      if (entry.hit.kind === "place" || entry.hit.kind === "building")
        hits.push({ ...entry.hit, score: 1, base: 1, typo: false });
    }
  }

  if (!hits.length) return { ...empty, near, needsLocation };

  // Drop weak matches when there are strong ones. Name bonuses don't count
  // here, so "toilet" keeps the restrooms next to the one called "Toilet".
  const top = Math.max(...hits.map((h) => h.base));
  let kept: Scored[] = hits.filter((h) => h.base >= top * (near ? 0.3 : 0.45));
  // Typo matches only matter when nothing matched as typed.
  const exact = kept.filter((h) => !h.typo);
  if (exact.length) kept = exact;
  const corrected = !exact.length;

  if (near) {
    for (const h of kept) {
      if (h.at) h.metres = distance(near.at, h.at);
    }
    kept = kept
      .filter((h) => h.metres !== undefined)
      .sort((a, b) => a.metres! - b.metres! || b.score - a.score);
  } else {
    kept.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  }

  const unique = new Map<string, Hit>();
  for (const h of kept) {
    if (unique.has(h.key)) continue;
    const { base, typo, ...hit } = h;
    void base;
    void typo;
    unique.set(h.key, hit);
  }
  return {
    hits: [...unique.values()].slice(0, 40),
    near,
    needsLocation,
    corrected,
  };
}

/** Kept for older callers that want places and rooms. */
export function searchPlacesAndRooms(query: string): {
  places: Place[];
  rooms: Room[];
} {
  const { hits } = searchCampus(query);
  return {
    places: hits
      .filter((h) => h.kind === "place")
      .map((h) => places.find((p) => `place:${p.id}` === h.key)!),
    rooms: hits
      .filter((h) => h.kind === "room")
      .map((h) => rooms.find((r) => `room:${r.id}` === h.key)!),
  };
}
