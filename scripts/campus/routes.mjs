import { closestOnSegment, dist, sceneFromLatLon } from "./geo.mjs";

const WALKABLE = new Set([
  "footway",
  "path",
  "pedestrian",
  "cycleway",
  "service",
  "residential",
  "living_street",
  "steps",
  "track",
  "unclassified",
  "tertiary",
  "secondary",
  "primary",
]);

/** Walking graph from OSM ways: node positions and weighted neighbours. */
export function buildGraph(osm) {
  const pos = new Map();
  const adj = new Map();
  const link = (a, b, w) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push([b, w]);
  };
  for (const e of osm) {
    if (e.type !== "way" || !e.geometry || !e.nodes) continue;
    const t = e.tags ?? {};
    if (!WALKABLE.has(t.highway)) continue;
    if (t.foot === "no" || (t.access === "no" && t.foot !== "yes")) continue;
    if (t.tunnel && t.tunnel !== "no" && t.tunnel !== "building_passage")
      continue;
    for (let i = 0; i < e.nodes.length; i++) {
      if (!pos.has(e.nodes[i])) {
        pos.set(
          e.nodes[i],
          sceneFromLatLon(e.geometry[i].lat, e.geometry[i].lon),
        );
      }
      if (i > 0) {
        const w = dist(pos.get(e.nodes[i - 1]), pos.get(e.nodes[i]));
        link(e.nodes[i - 1], e.nodes[i], w);
        link(e.nodes[i], e.nodes[i - 1], w);
      }
    }
  }
  return largestComponent({ pos, adj });
}

const ROADS = new Set([
  "residential",
  "living_street",
  "service",
  "unclassified",
  "tertiary",
  "secondary",
  "track",
  "cycleway",
]);
const FOOT_ONLY = new Set([
  "footway",
  "pedestrian",
  "path",
  "steps",
  "corridor",
]);
const NO_BIKE = new Set(["no", "dismount", "use_sidepath"]);

/** Bits in the network's `flags`: walk, bike, covered. */
export const WALK = 1;
export const BIKE = 2;
export const COVERED = 4;

function flagsOf(t) {
  let flags = 0;
  const footOk =
    (WALKABLE.has(t.highway) || t.highway === "corridor") &&
    t.foot !== "no" &&
    !(t.access === "no" && t.foot !== "yes") &&
    !(t.tunnel === "yes" && !FOOT_ONLY.has(t.highway));
  if (footOk) flags |= WALK;
  const bikeOk = FOOT_ONLY.has(t.highway)
    ? t.highway !== "steps" &&
      t.highway !== "corridor" &&
      ["yes", "designated", "permissive"].includes(t.bicycle)
    : ROADS.has(t.highway) &&
      !NO_BIKE.has(t.bicycle) &&
      !(t.access === "no" && t.bicycle !== "yes");
  if (bikeOk) flags |= BIKE;
  if (
    (t.covered && t.covered !== "no") ||
    t.tunnel === "building_passage" ||
    t.indoor === "yes" ||
    t.highway === "corridor"
  )
    flags |= COVERED;
  return flags;
}

/**
 * The network the app routes on: every way someone can walk or cycle, with
 * flags per link. Same node ids as buildGraph, so entrances carry over.
 */
export function buildNetwork(osm) {
  const pos = new Map();
  const adj = new Map();
  const link = (a, b, w, flags) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push([b, w, flags]);
  };
  for (const e of osm) {
    if (e.type !== "way" || !e.geometry || !e.nodes) continue;
    const flags = flagsOf(e.tags ?? {});
    if (!(flags & (WALK | BIKE))) continue;
    for (let i = 0; i < e.nodes.length; i++) {
      if (!pos.has(e.nodes[i])) {
        pos.set(
          e.nodes[i],
          sceneFromLatLon(e.geometry[i].lat, e.geometry[i].lon),
        );
      }
      if (i > 0) {
        const w = dist(pos.get(e.nodes[i - 1]), pos.get(e.nodes[i]));
        link(e.nodes[i - 1], e.nodes[i], w, flags);
        link(e.nodes[i], e.nodes[i - 1], w, flags);
      }
    }
  }
  return largestComponent({ pos, adj });
}

/** Drop islands of path that don't connect to the main network. */
function largestComponent(graph) {
  const seen = new Set();
  let best = [];
  for (const start of graph.pos.keys()) {
    if (seen.has(start)) continue;
    const comp = [start];
    seen.add(start);
    for (let i = 0; i < comp.length; i++) {
      for (const [v] of graph.adj.get(comp[i]) ?? []) {
        if (!seen.has(v)) {
          seen.add(v);
          comp.push(v);
        }
      }
    }
    if (comp.length > best.length) best = comp;
  }
  const keep = new Set(best);
  for (const id of [...graph.pos.keys()]) {
    if (!keep.has(id)) {
      graph.pos.delete(id);
      graph.adj.delete(id);
    }
  }
  return graph;
}

export function nearestNode(graph, p, filter = () => true) {
  let best = null;
  let bestD = Infinity;
  for (const [id, q] of graph.pos) {
    if (!filter(id, q)) continue;
    const d = dist(p, q);
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

/** Graph node closest to a footprint's edge. */
export function nearestNodeToRing(graph, ring) {
  let best = null;
  let bestD = Infinity;
  for (const [id, q] of graph.pos) {
    for (let i = 0; i < ring.length; i++) {
      const d = dist(
        q,
        closestOnSegment(q, ring[i], ring[(i + 1) % ring.length]),
      );
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
  }
  return best;
}

/** Dijkstra from one node: distances and predecessors. */
export function shortestFrom(graph, start) {
  const d = new Map([[start, 0]]);
  const prev = new Map();
  const heap = [[0, start]];
  const done = new Set();
  while (heap.length) {
    const [du, u] = popMin(heap);
    if (done.has(u)) continue;
    done.add(u);
    for (const [v, w] of graph.adj.get(u) ?? []) {
      const nd = du + w;
      if (nd < (d.get(v) ?? Infinity)) {
        d.set(v, nd);
        prev.set(v, u);
        pushHeap(heap, [nd, v]);
      }
    }
  }
  return { d, prev };
}

/** Nodes from `node` back to the Dijkstra start. */
export function pathTo(prev, node) {
  const out = [node];
  while (prev.has(out.at(-1))) out.push(prev.get(out.at(-1)));
  return out;
}

function pushHeap(h, item) {
  h.push(item);
  let i = h.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p][0] <= h[i][0]) break;
    [h[p], h[i]] = [h[i], h[p]];
    i = p;
  }
}

function popMin(h) {
  const top = h[0];
  const last = h.pop();
  if (h.length) {
    h[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < h.length && h[l][0] < h[m][0]) m = l;
      if (r < h.length && h[r][0] < h[m][0]) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
    }
  }
  return top;
}
