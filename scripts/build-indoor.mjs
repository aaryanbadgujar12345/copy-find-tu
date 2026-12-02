/**
 * Builds public/campus/indoor-08.json: BK City's floor plans and a walking
 * graph through its rooms, for 3D indoor routes.
 *
 * Source: the Inclusive 3D Campus Map of TU Delft (MIT licence). There are no
 * doors in the data, so rooms that share a stretch of wall count as connected,
 * and routes prefer corridors and halls over cutting through offices.
 */
import fs from "node:fs/promises";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { round1, sceneFromRd } from "./campus/geo.mjs";

const DIR = new URL("./.cache/indoor/", import.meta.url);
const OUT = new URL("../public/campus/indoor-08.json", import.meta.url);
const BUILDING = "08";

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(new URL("geometry.glb", DIR).pathname);
const city = JSON.parse(
  await fs.readFile(new URL("attributes.city.json", DIR)),
);
const objects = city.CityObjects;

// --- Room outlines from the triangle meshes: edges used once are the outline.

function outline(positions, indices) {
  const key = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
  // Weld vertices that sit at the same spot.
  const weld = new Map();
  const id = [];
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    const k = `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
    if (!weld.has(k)) weld.set(k, i);
    id.push(weld.get(k));
  }
  const count = new Map();
  for (let t = 0; t < indices.length; t += 3) {
    for (const [a, b] of [
      [indices[t], indices[t + 1]],
      [indices[t + 1], indices[t + 2]],
      [indices[t + 2], indices[t]],
    ]) {
      const k = key(id[a], id[b]);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
  }
  const next = new Map();
  for (const [k, n] of count) {
    if (n !== 1) continue;
    const [a, b] = k.split("_").map(Number);
    (next.get(a) ?? next.set(a, []).get(a)).push(b);
    (next.get(b) ?? next.set(b, []).get(b)).push(a);
  }
  // Walk the longest loop.
  let best = [];
  const used = new Set();
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const loop = [start];
    used.add(start);
    let prev = -1;
    let cur = start;
    for (;;) {
      const options = (next.get(cur) ?? []).filter((n) => n !== prev);
      const n = options.find((o) => !used.has(o)) ?? options[0];
      if (n === undefined || n === start) break;
      if (used.has(n)) break;
      used.add(n);
      loop.push(n);
      prev = cur;
      cur = n;
    }
    if (loop.length > best.length) best = loop;
  }
  return best.map((i) => positions[i]);
}

const area = (ring) => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % ring.length];
    s += x1 * z2 - x2 * z1;
  }
  return Math.abs(s / 2);
};

const geometryOf = new Map();
for (const node of doc.getRoot().listNodes()) {
  const m = node.getName().match(/^Building_08-BuildingRoom-(.+)-lod_0$/);
  if (!m || !node.getMesh()) continue;
  const prim = node.getMesh().listPrimitives()[0];
  const pos = prim.getAttribute("POSITION");
  const idx = prim.getIndices();
  const positions = [];
  const v = [0, 0, 0];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, v);
    positions.push([v[0], v[1], v[2]]);
  }
  const indices = idx ? Array.from(idx.getArray()) : positions.map((_, i) => i);
  const ring = outline(positions, indices);
  if (ring.length < 3) continue;
  geometryOf.set(m[1].replace(/_/g, "."), {
    ring: ring.map(([x, y]) => sceneFromRd(x, y).map(round1)),
    z: positions[0][2],
  });
}

// --- Storeys, wings and what each room is.

const storeys = {};
for (const o of Object.values(objects)) {
  if (o.type !== "BuildingStorey") continue;
  storeys[o.attributes.space_id] = {
    level: o.attributes.storey_level,
    name: o.attributes["Name (EN)"],
  };
}

const unitOfRoom = {};
const verticals = [];
const entrances = [];
for (const o of Object.values(objects)) {
  if (o.type !== "BuildingUnit") continue;
  if (!o.parents?.[0]?.startsWith(`Building_${BUILDING}-`)) continue;
  const a = o.attributes;
  const code = a["Precise Type Code"] ?? "";
  const spaces = (a.unit_spaces ?? []).map((s) =>
    s.replace(/^Building_\w+?-BuildingRoom-/, "").replace(/_/g, "."),
  );
  for (const s of spaces) unitOfRoom[s] = { name: a["Name (EN)"], code };
  if (/^Na-(St-Ve|El)/.test(code) && spaces.length > 1) {
    verticals.push({ lift: code.startsWith("Na-El"), spaces });
  }
  if (/^Na-Ex-No/.test(code) && a.icon_position) {
    entrances.push({
      at: sceneFromRd(a.icon_position[0], a.icon_position[1]).map(round1),
      accessible: code.endsWith("-Ac"),
    });
  }
}

const rooms = [];
for (const o of Object.values(objects)) {
  if (o.type !== "BuildingRoom") continue;
  const code = o.attributes.space_id;
  const geo = geometryOf.get(code);
  if (!geo) continue;
  const storey = code.split(".").slice(0, 3).join(".");
  const unit = unitOfRoom[code];
  const p = o.attributes.icon_position;
  const ringArea = area(geo.ring);
  const xs = geo.ring.map((q) => q[0]);
  const zs = geo.ring.map((q) => q[1]);
  const long = Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...zs) - Math.min(...zs),
  );
  // Corridors are long and thin, halls are big and have no named use.
  const thin = (long * long) / Math.max(ringArea, 1) > 4.5;
  const circulation =
    /^Na-(Fl|St|El|Ra|Ex)|^Na-Fl-Ha/.test(unit?.code ?? "") ||
    (!unit?.name && (thin || ringArea > 250));
  rooms.push({
    code,
    level: storeys[storey]?.level ?? 0,
    z: round1(geo.z),
    ring: geo.ring,
    at: p ? sceneFromRd(p[0], p[1]).map(round1) : geo.ring[0],
    name: unit?.name ?? null,
    walk: circulation,
    area: Math.round(ringArea),
  });
}

// --- Which rooms touch: two outline edges lying on each other for 1 m or more.

function sharedEdge(a, b) {
  let best = null;
  for (let i = 0; i < a.length; i++) {
    const p1 = a[i];
    const p2 = a[(i + 1) % a.length];
    const dx = p2[0] - p1[0];
    const dz = p2[1] - p1[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;
    const ux = dx / len;
    const uz = dz / len;
    for (let j = 0; j < b.length; j++) {
      const q1 = b[j];
      const q2 = b[(j + 1) % b.length];
      // Both ends of q within 0.6 m of the line through p, same direction.
      const off1 = Math.abs((q1[0] - p1[0]) * uz - (q1[1] - p1[1]) * ux);
      const off2 = Math.abs((q2[0] - p1[0]) * uz - (q2[1] - p1[1]) * ux);
      if (off1 > 0.6 || off2 > 0.6) continue;
      const t1 = (q1[0] - p1[0]) * ux + (q1[1] - p1[1]) * uz;
      const t2 = (q2[0] - p1[0]) * ux + (q2[1] - p1[1]) * uz;
      const lo = Math.max(0, Math.min(t1, t2));
      const hi = Math.min(len, Math.max(t1, t2));
      if (hi - lo < 1) continue;
      const mid = (lo + hi) / 2;
      if (!best || hi - lo > best.length)
        best = {
          length: hi - lo,
          at: [round1(p1[0] + ux * mid), round1(p1[1] + uz * mid)],
        };
    }
  }
  return best;
}

const bbox = (r) => {
  const xs = r.ring.map((p) => p[0]);
  const zs = r.ring.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
};
const boxes = rooms.map(bbox);

const links = []; // [roomA, roomB, doorX, doorZ]
for (let i = 0; i < rooms.length; i++) {
  for (let j = i + 1; j < rooms.length; j++) {
    if (rooms[i].level !== rooms[j].level) continue;
    const a = boxes[i];
    const b = boxes[j];
    if (
      a[0] > b[2] + 1 ||
      b[0] > a[2] + 1 ||
      a[1] > b[3] + 1 ||
      b[1] > a[3] + 1
    )
      continue;
    const edge = sharedEdge(rooms[i].ring, rooms[j].ring);
    if (edge) links.push([i, j, edge.at[0], edge.at[1]]);
  }
}

// --- Stairs and lifts join the same shaft on the floors they serve.

const indexOf = new Map(rooms.map((r, i) => [r.code, i]));
const climbs = []; // [roomA, roomB, lift?]
for (const v of verticals) {
  const shaft = v.spaces
    .map((s) => indexOf.get(s))
    .filter((i) => i !== undefined)
    .sort((a, b) => rooms[a].level - rooms[b].level);
  for (let k = 1; k < shaft.length; k++) {
    if (rooms[shaft[k]].level !== rooms[shaft[k - 1]].level)
      climbs.push([shaft[k - 1], shaft[k], v.lift ? 1 : 0]);
  }
  for (const i of shaft) rooms[i].walk = true;
}

// Rooms the data leaves unconnected (no shared wall found): join each island
// to the closest connected room on the same floor, so every room has a way in.
function components() {
  const adj = rooms.map(() => []);
  for (const [a, b] of links) {
    adj[a].push(b);
    adj[b].push(a);
  }
  for (const [a, b] of climbs) {
    adj[a].push(b);
    adj[b].push(a);
  }
  const comp = new Array(rooms.length).fill(-1);
  let id = 0;
  for (let s = 0; s < rooms.length; s++) {
    if (comp[s] >= 0) continue;
    const stack = [s];
    comp[s] = id;
    while (stack.length) {
      const u = stack.pop();
      for (const v of adj[u]) {
        if (comp[v] >= 0) continue;
        comp[v] = id;
        stack.push(v);
      }
    }
    id++;
  }
  return comp;
}
function gap(a, b) {
  let best = Infinity;
  let at = null;
  for (const p of a.ring)
    for (const q of b.ring) {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best) {
        best = d;
        at = [round1((p[0] + q[0]) / 2), round1((p[1] + q[1]) / 2)];
      }
    }
  return { d: best, at };
}
for (let pass = 0; pass < 4; pass++) {
  const comp = components();
  const size = new Map();
  for (const c of comp) size.set(c, (size.get(c) ?? 0) + 1);
  const main = [...size.entries()].sort((a, b) => b[1] - a[1])[0][0];
  let joined = 0;
  const seen = new Set();
  for (let i = 0; i < rooms.length; i++) {
    if (comp[i] === main || seen.has(comp[i])) continue;
    seen.add(comp[i]);
    // Closest pair between this island and the main part, same floor.
    let best = null;
    for (let a = 0; a < rooms.length; a++) {
      if (comp[a] !== comp[i]) continue;
      for (let b = 0; b < rooms.length; b++) {
        if (comp[b] !== main || rooms[b].level !== rooms[a].level) continue;
        const bx = boxes[a];
        const by = boxes[b];
        if (
          bx[0] > by[2] + 12 ||
          by[0] > bx[2] + 12 ||
          bx[1] > by[3] + 12 ||
          by[1] > bx[3] + 12
        )
          continue;
        const g = gap(rooms[a], rooms[b]);
        if (!best || g.d < best.d) best = { a, b, ...g };
      }
    }
    if (best && best.d < 12) {
      links.push([best.a, best.b, best.at[0], best.at[1]]);
      joined++;
    }
  }
  if (!joined) break;
}

// Entrances: the ground-floor room each door opens into.
const doors = entrances
  .map((e) => {
    let best = -1;
    let bestD = Infinity;
    rooms.forEach((r, i) => {
      if (r.level !== 0) return;
      const d = Math.hypot(r.at[0] - e.at[0], r.at[1] - e.at[1]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return { at: e.at, room: best, accessible: e.accessible };
  })
  .filter((d) => d.room >= 0);

const floors = [...new Set(rooms.map((r) => r.level))]
  .sort((a, b) => a - b)
  .map((level) => {
    const zs = rooms.filter((r) => r.level === level).map((r) => r.z);
    const name =
      Object.values(storeys).find((s) => s.level === level)?.name ??
      `Level ${level}`;
    return { level, name, z: round1(Math.min(...zs)) };
  });
const ground = floors.find((f) => f.level === 0)?.z ?? 0;
for (const r of rooms) r.y = round1(r.z - ground);
for (const f of floors) f.y = round1(f.z - ground);

await fs.writeFile(
  OUT,
  JSON.stringify({
    building: BUILDING,
    source: "Inclusive 3D Campus Map of TU Delft (MIT licence)",
    floors: floors.map(({ level, name, y }) => ({ level, name, y })),
    rooms: rooms.map(({ code, level, y, ring, at, name, walk }) => ({
      code,
      level,
      y,
      ring,
      at,
      name,
      walk,
    })),
    links,
    climbs,
    doors,
  }),
);
const size = (await fs.stat(OUT)).size;
console.log(
  `indoor-08.json: ${rooms.length} rooms on ${floors.length} levels, ${links.length} links, ${climbs.length} stair/lift links, ${doors.length} entrances, ${(size / 1024).toFixed(0)} KB`,
);
