/**
 * Builds data/campus-index.json, the search index for every campus building,
 * the named spaces inside them and BK City's room codes.
 *
 * Source: the Inclusive 3D Campus Map of TU Delft (GEOIT1501, 2025), MIT
 * licence, https://inclusivecampusmap.bk.tudelft.nl. Download its files into
 * scripts/.cache/indoor first (see HANDOFF.md).
 */
import fs from "node:fs/promises";
import { latLonFromRd, round1, sceneFromRd } from "./campus/geo.mjs";

const DIR = new URL("./.cache/indoor/", import.meta.url);
const OUT = new URL("../data/campus-index.json", import.meta.url);

/** Building numbers the app already has a page for. */
const PLACE_OF = {
  "08": "bk-city",
  "06": "botanical-garden",
  20: "aula",
  21: "library",
  26: "science-centre",
  29: "echo",
  33: "pulse",
  36: "eemcs",
  37: "x",
  39: "flux",
};

const city = JSON.parse(
  await fs.readFile(new URL("attributes.city.json", DIR)),
);
const codes = JSON.parse(
  await fs.readFile(new URL("thematic_codelist-definition.json", DIR)),
);
const objects = city.CityObjects;

const at = (p) => (p ? sceneFromRd(p[0], p[1]).map(round1) : null);
const clean = (s) => (typeof s === "string" ? s.trim() : "");
const hours = (a) =>
  ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
    .map((d) => clean(a[`Opening hours (${d})`]))
    .some(Boolean)
    ? [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ].map((d) => clean(a[`Opening hours (${d})`]).replace(/\./g, ":") || null)
    : null;

const STOREY = {
  K1: "Basement",
  "00": "Ground floor",
  T0: "Ground floor mezzanine",
  T1: "1st floor mezzanine",
};
const storeyName = (code) =>
  STOREY[code] ??
  (/^\d\d$/.test(code)
    ? `${Number(code)}${["th", "st", "nd", "rd"][Number(code)] ?? "th"} floor`
    : code);

const buildings = [];
for (const o of Object.values(objects)) {
  if (o.type !== "Building") continue;
  const a = o.attributes;
  const number = clean(a.space_id);
  if (!number || !a.icon_position) continue;
  const p = a.icon_position;
  const { lat, lon } = latLonFromRd(p[0], p[1]);
  buildings.push({
    number,
    name: clean(a["Name (EN)"]),
    nl: clean(a["Name (NL)"]),
    short: clean(a["ShortName (EN)"]),
    nicknames: (a.Nicknames ?? []).map(clean).filter(Boolean),
    address: clean(a.Address) || null,
    hours: hours(a),
    at: at(p),
    lat: Number(lat.toFixed(6)),
    lon: Number(lon.toFixed(6)),
    place: PLACE_OF[number] ?? null,
    indoor: false,
  });
}

// Wings of BK City: 08.01 and so on.
const wings = {};
for (const o of Object.values(objects)) {
  if (o.type !== "BuildingPart") continue;
  const name = clean(o.attributes["Name (EN)"]);
  wings[o.attributes.space_id] =
    { Noord: "North", Oost: "East", Zuid: "South", West: "West" }[name] ?? name;
}

const units = [];
const unitOfRoom = {};
for (const o of Object.values(objects)) {
  if (o.type !== "BuildingUnit") continue;
  const a = o.attributes;
  const code = clean(a["Precise Type Code"]) || clean(a.code);
  const kind = codes[code] ?? null;
  const name = clean(a["Name (EN)"]);
  const building =
    (a.unit_storeys?.[0] ?? a.unit_spaces?.[0] ?? "").split(/[._]/)[0] ||
    o.parents?.[0]?.match(/^Building_(\w+?)-/)?.[1];
  if (!building || !a.icon_position) continue;
  const unit = {
    building,
    name: name || clean(kind?.["Name (EN)"]) || code,
    nl: clean(a["Name (NL)"]) || clean(kind?.["Name (NL)"]),
    type: code,
    typeName: clean(kind?.["Name (EN)"]),
    typeNl: clean(kind?.["Name (NL)"]),
    nicknames: (a.Nicknames ?? []).map(clean).filter(Boolean),
    floor:
      clean(a["Entrance Storey Code"]) ||
      (a.unit_storeys?.[0] ?? "").split(".").at(-1) ||
      null,
    at: at(a.icon_position),
    named: Boolean(name),
    room:
      (a.unit_spaces ?? []).map((sp) =>
        sp.replace(/^Building_\w+?-BuildingRoom-/, "").replace(/_/g, "."),
      )[0] ?? null,
  };
  units.push(unit);
  for (const space of a.unit_spaces ?? []) {
    const id = space
      .replace(/^Building_\w+?-BuildingRoom-/, "")
      .replace(/_/g, ".");
    if (unit.named) unitOfRoom[id] = unit.name;
  }
}

const rooms = [];
for (const o of Object.values(objects)) {
  if (o.type !== "BuildingRoom") continue;
  const a = o.attributes;
  const code = clean(a.space_id);
  const [building, wing, storey] = code.split(".");
  rooms.push({
    code,
    building,
    wing: wings[`${building}.${wing}`] ?? null,
    floor: storey,
    floorName: storeyName(storey),
    in: unitOfRoom[code] ?? null,
    seats: a.Capacity ?? null,
    at: at(a.icon_position),
  });
}
for (const b of buildings)
  b.indoor = rooms.some((r) => r.building === b.number);

rooms.sort((a, b) => a.code.localeCompare(b.code));
units.sort(
  (a, b) =>
    a.building.localeCompare(b.building) || a.name.localeCompare(b.name),
);
buildings.sort((a, b) =>
  a.number.localeCompare(b.number, "en", { numeric: true }),
);

await fs.writeFile(
  OUT,
  JSON.stringify({
    source: "Inclusive 3D Campus Map of TU Delft (MIT licence)",
    buildings,
    units,
    rooms,
  }),
);
const size = (await fs.stat(OUT)).size;
console.log(
  `campus-index.json: ${buildings.length} buildings, ${units.length} spaces, ${rooms.length} rooms, ${(size / 1024).toFixed(0)} KB`,
);
