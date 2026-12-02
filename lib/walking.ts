import type { PlaceId, ScenePoint } from "@/data/types";

/** How the student wants to get there. */
export type RouteMode = "walk" | "bike" | "sheltered";

/** Bits in paths.json `flags`, set by scripts/campus/routes.mjs. */
const WALK = 1;
const BIKE = 2;
const COVERED = 4;

/** The campus path network that `pnpm build:campus` writes to public/campus/paths.json. */
interface PathsFile {
  nodes: number[];
  edges: number[];
  /** One per link. Missing in models built before route types existed. */
  flags?: number[];
  places: Partial<Record<PlaceId, number>>;
}

interface Network {
  x: Float32Array;
  z: Float32Array;
  start: Int32Array;
  next: Int32Array;
  weight: Float32Array;
  flags: Uint8Array;
  /** Whether the file said which links are bikeable and covered. */
  typed: boolean;
  places: Partial<Record<PlaceId, number>>;
}

export interface WalkRoute {
  mode: RouteMode;
  points: ScenePoint[];
  metres: number;
  /** For bike routes: points up to here are cycled, the rest is the walk from the rack. */
  rideUntil?: number;
  /** Metres under a roof or through a building. */
  coveredMetres: number;
  minutes: number;
}

/** Metres per minute: walking about 5 km/h, cycling about 15 km/h. */
export const SPEED = { walk: 80, bike: 250 } as const;

let loading: Promise<Network | null> | null = null;

/** Fetch the network once. `null` when the model was built before it existed. */
export function loadNetwork(): Promise<Network | null> {
  loading ??= fetch("/campus/paths.json")
    .then((res) => (res.ok ? (res.json() as Promise<PathsFile>) : null))
    .then((file) => (file ? toNetwork(file) : null))
    .catch(() => null);
  return loading;
}

function toNetwork(file: PathsFile): Network {
  const count = file.nodes.length / 2;
  const x = new Float32Array(count);
  const z = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    x[i] = file.nodes[i * 2];
    z[i] = file.nodes[i * 2 + 1];
  }
  const typed = Array.isArray(file.flags);
  const degree = new Int32Array(count + 1);
  for (const node of file.edges) degree[node + 1]++;
  const start = new Int32Array(count + 1);
  for (let i = 0; i < count; i++) start[i + 1] = start[i] + degree[i + 1];
  const fill = start.slice(0, count);
  const next = new Int32Array(file.edges.length);
  const weight = new Float32Array(file.edges.length);
  const flags = new Uint8Array(file.edges.length);
  for (let e = 0; e < file.edges.length; e += 2) {
    const a = file.edges[e];
    const b = file.edges[e + 1];
    const w = Math.hypot(x[a] - x[b], z[a] - z[b]);
    const f = typed ? file.flags![e / 2] : WALK;
    next[fill[a]] = b;
    flags[fill[a]] = f;
    weight[fill[a]++] = w;
    next[fill[b]] = a;
    flags[fill[b]] = f;
    weight[fill[b]++] = w;
  }
  return { x, z, start, next, weight, flags, typed, places: file.places };
}

/** Whether the network knows bike paths and covered ways. */
export function knowsModes(net: Network): boolean {
  return net.typed;
}

function nearest(net: Network, [px, pz]: ScenePoint, need = 0): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < net.x.length; i++) {
    if (need && !touches(net, i, need)) continue;
    const d = (net.x[i] - px) ** 2 + (net.z[i] - pz) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function touches(net: Network, node: number, need: number): boolean {
  for (let k = net.start[node]; k < net.start[node + 1]; k++) {
    if (net.flags[k] & need) return true;
  }
  return false;
}

/** Cost of a link for a mode, or Infinity when it can't be used. */
function costOf(mode: RouteMode, flags: number, metres: number): number {
  if (mode === "bike") return flags & BIKE ? metres : Infinity;
  if (!(flags & WALK)) return Infinity;
  // Sheltered: open-air metres count for more, so the route ducks under roofs.
  if (mode === "sheltered") return flags & COVERED ? metres : metres * 2.2;
  return metres;
}

/** Dijkstra from one node to another, as a list of node indices. */
function search(
  net: Network,
  begin: number,
  end: number,
  mode: RouteMode,
): number[] | null {
  const dist = new Float64Array(net.x.length).fill(Infinity);
  const prev = new Int32Array(net.x.length).fill(-1);
  const heap: [number, number][] = [[0, begin]];
  dist[begin] = 0;
  while (heap.length) {
    const [d, u] = pop(heap);
    if (u === end) break;
    if (d > dist[u]) continue;
    for (let k = net.start[u]; k < net.start[u + 1]; k++) {
      const v = net.next[k];
      const nd = d + costOf(mode, net.flags[k], net.weight[k]);
      if (nd < dist[v]) {
        dist[v] = nd;
        prev[v] = u;
        push(heap, [nd, v]);
      }
    }
  }
  if (!Number.isFinite(dist[end])) return null;
  const nodes: number[] = [];
  for (let n = end; n !== -1; n = prev[n]) nodes.push(n);
  return nodes.reverse();
}

function coveredAlong(net: Network, nodes: number[]): number {
  let metres = 0;
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    for (let k = net.start[a]; k < net.start[a + 1]; k++) {
      if (net.next[k] === nodes[i]) {
        if (net.flags[k] & COVERED) metres += net.weight[k];
        break;
      }
    }
  }
  return metres;
}

function lengthOf(points: ScenePoint[]): number {
  let metres = 0;
  for (let i = 1; i < points.length; i++) {
    metres += Math.hypot(
      points[i][0] - points[i - 1][0],
      points[i][1] - points[i - 1][1],
    );
  }
  return metres;
}

const pointOf = (net: Network, n: number): ScenePoint => [net.x[n], net.z[n]];

/**
 * The route from a scene point to a place's door. Bike routes ride to the
 * rack closest to the door and walk the rest. Falls back to walking when the
 * network has no bike or roof information.
 */
export function routeTo(
  net: Network,
  from: ScenePoint,
  target: PlaceId,
  goal: ScenePoint,
  mode: RouteMode = "walk",
  racks: ScenePoint[] = [],
): WalkRoute | null {
  const end = net.places[target];
  if (end === undefined) return null;
  const want: RouteMode = net.typed ? mode : "walk";
  const tail = (door: ScenePoint) =>
    Math.hypot(door[0] - goal[0], door[1] - goal[1]) > 60 ? [goal] : [];

  if (want === "bike" && racks.length) {
    const door = pointOf(net, end);
    const rack = racks.reduce((a, b) =>
      Math.hypot(a[0] - door[0], a[1] - door[1]) <=
      Math.hypot(b[0] - door[0], b[1] - door[1])
        ? a
        : b,
    );
    const ride = search(
      net,
      nearest(net, from, BIKE),
      nearest(net, rack, BIKE),
      "bike",
    );
    const walk = ride ? search(net, ride.at(-1)!, end, "walk") : null;
    if (ride && walk) {
      const ridePoints = [from, ...ride.map((n) => pointOf(net, n))];
      const walkPoints = walk.slice(1).map((n) => pointOf(net, n));
      const points = [...ridePoints, ...walkPoints, ...tail(door)];
      const rideMetres = lengthOf(ridePoints);
      const metres = lengthOf(points);
      return {
        mode: "bike",
        points,
        metres,
        rideUntil: ridePoints.length - 1,
        coveredMetres: coveredAlong(net, walk),
        minutes: Math.max(
          1,
          Math.round(
            rideMetres / SPEED.bike + (metres - rideMetres) / SPEED.walk + 1,
          ),
        ),
      };
    }
  }

  const walkMode = want === "bike" ? "walk" : want;
  const nodes = search(net, nearest(net, from, WALK), end, walkMode);
  if (!nodes) return null;
  const door = pointOf(net, end);
  const points = [from, ...nodes.map((n) => pointOf(net, n)), ...tail(door)];
  const metres = lengthOf(points);
  return {
    mode: walkMode,
    points,
    metres,
    coveredMetres: coveredAlong(net, nodes),
    minutes: Math.max(1, Math.round(metres / SPEED.walk)),
  };
}

/** Kept for callers that only walk. */
export function walkTo(
  net: Network,
  from: ScenePoint,
  target: PlaceId,
  goal: ScenePoint,
): WalkRoute | null {
  return routeTo(net, from, target, goal, "walk");
}

export interface Turn {
  side: "left" | "right";
  /** Metres from the student to the turn. */
  metres: number;
  point: ScenePoint;
}

/**
 * The next real turn ahead of the student: a bend of more than 40 degrees,
 * measured over about 12 m either side so small kinks in the path don't count.
 */
export function nextTurn(route: WalkRoute, you: ScenePoint): Turn | null {
  const pts = route.points;
  if (pts.length < 3) return null;
  // Where along the route the student is.
  let at = 0;
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - you[0], pts[i][1] - you[1]);
    if (d < best) {
      best = d;
      at = i;
    }
  }
  const back = (i: number) => walkAlong(pts, i, -12);
  const ahead = (i: number) => walkAlong(pts, i, 12);
  let travelled = best;
  for (let i = at + 1; i < pts.length - 1; i++) {
    travelled += Math.hypot(
      pts[i][0] - pts[i - 1][0],
      pts[i][1] - pts[i - 1][1],
    );
    // pts[0] is the raw GPS fix; the hop from it onto the path is not a turn.
    if (i < 2) continue;
    const a = back(i);
    const b = ahead(i);
    const inA = Math.atan2(pts[i][1] - a[1], pts[i][0] - a[0]);
    const outA = Math.atan2(b[1] - pts[i][1], b[0] - pts[i][0]);
    let bend = outA - inA;
    while (bend > Math.PI) bend -= 2 * Math.PI;
    while (bend < -Math.PI) bend += 2 * Math.PI;
    if (Math.abs(bend) > (40 * Math.PI) / 180) {
      // Scene x is east and z is south, so a positive bend turns right.
      return {
        side: bend > 0 ? "right" : "left",
        metres: travelled,
        point: pts[i],
      };
    }
  }
  return null;
}

function walkAlong(pts: ScenePoint[], i: number, metres: number): ScenePoint {
  const step = metres < 0 ? -1 : 1;
  let left = Math.abs(metres);
  let j = i;
  while (j + step >= 0 && j + step < pts.length) {
    const d = Math.hypot(
      pts[j + step][0] - pts[j][0],
      pts[j + step][1] - pts[j][1],
    );
    if (d >= left) {
      const t = left / d;
      return [
        pts[j][0] + (pts[j + step][0] - pts[j][0]) * t,
        pts[j][1] + (pts[j + step][1] - pts[j][1]) * t,
      ];
    }
    left -= d;
    j += step;
  }
  return pts[j];
}

function push(heap: [number, number][], item: [number, number]) {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heap[p][0] <= heap[i][0]) break;
    [heap[p], heap[i]] = [heap[i], heap[p]];
    i = p;
  }
}

function pop(heap: [number, number][]): [number, number] {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
      if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
      if (m === i) break;
      [heap[m], heap[i]] = [heap[i], heap[m]];
      i = m;
    }
  }
  return top;
}
