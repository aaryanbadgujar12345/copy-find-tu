/**
 * Builds data/spaces.json: every study space on TU Delft Spacefinder, with
 * facilities, noise level, seats, building hours and map position.
 * Input: scripts/.cache/spacefinder/spaces.json and buildings.json, taken from
 * spacefinder.tudelft.nl (see HANDOFF.md).
 */
import fs from "node:fs/promises";
import { round1, sceneFromLatLon } from "./campus/geo.mjs";

const DIR = new URL("./.cache/spacefinder/", import.meta.url);
const OUT = new URL("../data/spaces.json", import.meta.url);
const rows = JSON.parse(await fs.readFile(new URL("spaces.json", DIR)));
const buildings = JSON.parse(await fs.readFile(new URL("buildings.json", DIR)));

const CATEGORY = {
  "Open study area": "open",
  "Study room": "room",
  "Project room (bookable)": "project",
  "Hall / hallway": "hall",
  "Food & drink": "food",
};
const yes = (v) => v === "Yes";
const span = (s) => {
  if (!s || /closed/i.test(s)) return null;
  const m = s.match(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const open = Number(m[1]) * 60 + Number(m[2]);
  let close = Number(m[3]) * 60 + Number(m[4]);
  if (close === 0 || close === 23 * 60 + 59) close = 24 * 60;
  return [open, close];
};
const slug = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const spaces = rows.map((r) => {
  const number = String(r["Building no."]).replace(/^'/, "");
  return {
    id: `${slug(r.Building)}-${slug(r["Space ID"])}`,
    building: number,
    buildingCode: r.Building,
    buildingName: r["Building name"],
    name: r["Space name"],
    kind: CATEGORY[r["Category (derived)"]] ?? "open",
    floor: r.Floor,
    room: r.Room ?? null,
    seats: r.Seats ?? 0,
    noise: String(r["Noise level"]).toLowerCase(),
    has: {
      power: yes(r["Power outlets"]),
      daylight: yes(r.Daylight),
      whiteboard: yes(r.Whiteboard),
      screen: yes(r["Presentation screen"]),
      coffee: yes(r["Near coffee machine"]),
      printer: yes(r["Near printer"]),
      toilet: yes(r["Near bathroom"]),
      group: yes(r["Group tables"]),
      computer: yes(r.Computer),
      monitor: yes(r["Docking station / monitor"]),
      chairs: yes(r["Adjustable chairs"]),
    },
    note: r["Remarks / booking"] ?? null,
    at: sceneFromLatLon(r.Latitude, r.Longitude).map(round1),
    lat: Number(r.Latitude.toFixed(6)),
    lon: Number(r.Longitude.toFixed(6)),
    link: r["Spacefinder link"],
  };
});

const hours = Object.fromEntries(
  Object.entries(buildings).map(([n, [, monThu, fri, weekend]]) => [
    n,
    { monThu: span(monThu), fri: span(fri), weekend: span(weekend) },
  ]),
);

await fs.writeFile(
  OUT,
  JSON.stringify({ retrieved: "2026-11-25", hours, spaces }),
);
console.log(
  `spaces.json: ${spaces.length} spaces in ${Object.keys(hours).length} buildings, ${((await fs.stat(OUT)).size / 1024).toFixed(0)} KB`,
);
