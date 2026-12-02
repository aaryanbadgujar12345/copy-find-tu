import { useEffect, useState, useSyncExternalStore } from "react";
import type { ScenePoint } from "@/data/types";
import { INDOOR_BUILDINGS } from "./campus-index";

/** Built by `pnpm build:indoor` into public/campus/indoor-08.json. */
export interface IndoorRoom {
  code: string;
  level: number;
  /** Floor height above the ground floor, metres. */
  y: number;
  ring: ScenePoint[];
  at: ScenePoint;
  name: string | null;
  /** Corridor, hall, stairs: fine to walk through. */
  walk: boolean;
}

export interface IndoorData {
  building: string;
  floors: { level: number; name: string; y: number }[];
  rooms: IndoorRoom[];
  /** Rooms that share a wall: [a, b, x, z] with the middle of the shared wall. */
  links: [number, number, number, number][];
  /** Stairs and lifts: [lower room, upper room, 1 for a lift]. */
  climbs: [number, number, 0 | 1][];
  doors: { at: ScenePoint; room: number; accessible: boolean }[];
}

export type Point3 = [number, number, number];

export type IndoorStep =
  | {
      kind: "enter";
      side: string;
      accessible: boolean;
      level: number;
      at: ScenePoint;
    }
  | {
      kind: "climb";
      lift: boolean;
      to: string;
      up: boolean;
      /** Floor you start the climb on, and the one you end on. */
      level: number;
      toLevel: number;
      at: ScenePoint;
    }
  | {
      kind: "arrive";
      code: string;
      partOf: string | null;
      floor: string;
      level: number;
      at: ScenePoint;
    };

export interface IndoorRoute {
  points: Point3[];
  /** Which floor each point is on, for colouring. */
  levels: number[];
  steps: IndoorStep[];
  metres: number;
  target: IndoorRoom;
}

const cache = new Map<string, Promise<IndoorData | null>>();

export function loadIndoor(building: string): Promise<IndoorData | null> {
  if (!cache.has(building)) {
    cache.set(
      building,
      fetch(`/campus/indoor-${building}.json`)
        .then((r) => (r.ok ? (r.json() as Promise<IndoorData>) : null))
        .catch(() => null),
    );
  }
  return cache.get(building)!;
}

export { INDOOR_BUILDINGS };

export function useIndoor(building: string | null): IndoorData | null {
  const [data, setData] = useState<IndoorData | null>(null);
  useEffect(() => {
    if (!building || !INDOOR_BUILDINGS.has(building)) return;
    let live = true;
    void loadIndoor(building).then((d) => {
      if (live) setData(d);
    });
    return () => {
      live = false;
    };
  }, [building]);
  return building && INDOOR_BUILDINGS.has(building) ? data : null;
}

// --- "Avoid stairs", shared by the panel and the 3D map.

let avoidStairs = false;
const listeners = new Set<() => void>();

export function setAvoidStairs(value: boolean) {
  avoidStairs = value;
  try {
    localStorage.setItem("find-tu:avoid-stairs", value ? "1" : "0");
  } catch {}
  listeners.forEach((l) => l());
}

export function restoreAvoidStairs() {
  try {
    const saved = localStorage.getItem("find-tu:avoid-stairs") === "1";
    if (saved !== avoidStairs) setAvoidStairs(saved);
  } catch {}
}

export function useAvoidStairs(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => avoidStairs,
    () => false,
  );
}

// --- Routing

/** Seconds-ish cost of going up or down one level. */
const STAIRS_COST = 14;
const LIFT_COST = 22;
/** Cutting through an office or a studio is allowed, but costs more. */
const THROUGH_ROOM = 3;

interface Graph {
  /** Node positions: rooms first, then one door per link. */
  x: number[];
  z: number[];
  y: number[];
  level: number[];
  adj: { to: number; cost: number; lift?: boolean; climb?: boolean }[][];
}

const graphs = new WeakMap<IndoorData, Graph>();

function graphOf(data: IndoorData): Graph {
  const known = graphs.get(data);
  if (known) return known;
  const g: Graph = { x: [], z: [], y: [], level: [], adj: [] };
  for (const r of data.rooms) {
    g.x.push(r.at[0]);
    g.z.push(r.at[1]);
    g.y.push(r.y);
    g.level.push(r.level);
    g.adj.push([]);
  }
  const d = (a: number, b: number) =>
    Math.hypot(g.x[a] - g.x[b], g.z[a] - g.z[b]);
  for (const [a, b, x, z] of data.links) {
    const door = g.x.length;
    g.x.push(x);
    g.z.push(z);
    g.y.push(data.rooms[a].y);
    g.level.push(data.rooms[a].level);
    g.adj.push([]);
    for (const room of [a, b]) {
      const base = d(room, door);
      // Leaving or entering a room through its wall: rooms you only pass
      // through cost more. The destination is cheap again at search time.
      const cost = base * (data.rooms[room].walk ? 1 : THROUGH_ROOM);
      g.adj[room].push({ to: door, cost });
      g.adj[door].push({ to: room, cost });
    }
  }
  for (const [a, b, lift] of data.climbs) {
    const levels = Math.abs(data.rooms[a].level - data.rooms[b].level);
    const cost = (lift ? LIFT_COST : STAIRS_COST) * Math.max(1, levels);
    g.adj[a].push({ to: b, cost, lift: Boolean(lift), climb: true });
    g.adj[b].push({ to: a, cost, lift: Boolean(lift), climb: true });
  }
  graphs.set(data, g);
  return g;
}

const SIDES = [
  "north",
  "north-east",
  "east",
  "south-east",
  "south",
  "south-west",
  "west",
  "north-west",
];

function sideOf(data: IndoorData, at: ScenePoint): string {
  const xs = data.rooms.map((r) => r.at[0]);
  const zs = data.rooms.map((r) => r.at[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  // Scene z points south, so north is -z.
  const bearing = (Math.atan2(at[0] - cx, -(at[1] - cz)) * 180) / Math.PI;
  return SIDES[Math.round(((bearing + 360) % 360) / 45) % 8];
}

export function floorLabel(data: IndoorData, level: number): string {
  return (
    data.floors.find((f) => f.level === level)?.name.replace(" | ", " ") ??
    `Level ${level}`
  );
}

/**
 * The way from a BK entrance to a room. Picks the entrance that makes the
 * whole trip shortest from `arrive` (where the outdoor route ends), and only
 * step-free entrances and lifts when stairs are to be avoided.
 */
export function indoorRoute(
  data: IndoorData,
  targetCode: string,
  options: { avoidStairs?: boolean; arrive?: ScenePoint | null } = {},
): IndoorRoute | null {
  const target = data.rooms.findIndex((r) => r.code === targetCode);
  if (target < 0) return null;
  const g = graphOf(data);
  const n = g.x.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const via = new Int8Array(n); // 1 stairs, 2 lift
  const heap: [number, number][] = [];
  const doors = data.doors.filter(
    (d) =>
      !options.avoidStairs ||
      d.accessible ||
      data.doors.every((x) => !x.accessible),
  );
  const startOf = new Map<number, (typeof data.doors)[number]>();
  for (const door of doors) {
    const outside = options.arrive
      ? Math.hypot(
          door.at[0] - options.arrive[0],
          door.at[1] - options.arrive[1],
        )
      : 0;
    const c =
      outside +
      Math.hypot(door.at[0] - g.x[door.room], door.at[1] - g.z[door.room]);
    if (c < dist[door.room]) {
      dist[door.room] = c;
      startOf.set(door.room, door);
      heap.push([c, door.room]);
    }
  }
  heap.sort((a, b) => a[0] - b[0]);
  while (heap.length) {
    const [d, u] = popMin(heap);
    if (u === target) break;
    if (d > dist[u]) continue;
    for (const e of g.adj[u]) {
      if (e.climb && options.avoidStairs && !e.lift) continue;
      // Into the destination room costs a plain walk.
      const cost =
        e.to === target && !e.climb
          ? Math.hypot(g.x[u] - g.x[e.to], g.z[u] - g.z[e.to])
          : e.cost;
      const nd = d + cost;
      if (nd < dist[e.to]) {
        dist[e.to] = nd;
        prev[e.to] = u;
        via[e.to] = e.climb ? (e.lift ? 2 : 1) : 0;
        pushHeap(heap, [nd, e.to]);
      }
    }
  }
  if (!Number.isFinite(dist[target])) return null;

  const chain: number[] = [];
  for (let v = target; v !== -1; v = prev[v]) chain.push(v);
  chain.reverse();
  const door = startOf.get(chain[0])!;

  const points: Point3[] = [[door.at[0], g.y[chain[0]], door.at[1]]];
  const levels: number[] = [g.level[chain[0]]];
  const steps: IndoorStep[] = [
    {
      kind: "enter",
      side: sideOf(data, door.at),
      accessible: door.accessible,
      level: g.level[chain[0]],
      at: door.at,
    },
  ];
  let metres = 0;
  for (let i = 0; i < chain.length; i++) {
    const v = chain[i];
    const p: Point3 = [g.x[v], g.y[v], g.z[v]];
    const last = points[points.length - 1];
    if (via[v]) {
      // A climb: go up in place, then carry on.
      const kind = via[v] === 2;
      const prevStep = steps[steps.length - 1];
      const to = floorLabel(data, g.level[v]);
      const up = g.level[v] > g.level[chain[i - 1]];
      if (
        prevStep.kind === "climb" &&
        prevStep.lift === kind &&
        prevStep.up === up
      ) {
        prevStep.to = to;
        prevStep.toLevel = g.level[v];
      } else {
        steps.push({
          kind: "climb",
          lift: kind,
          to,
          up,
          level: g.level[chain[i - 1]],
          toLevel: g.level[v],
          at: [last[0], last[2]],
        });
      }
      points.push([last[0], p[1], last[2]]);
      levels.push(g.level[v]);
    } else {
      metres += Math.hypot(p[0] - last[0], p[2] - last[2]);
    }
    points.push(p);
    levels.push(g.level[v]);
  }
  const room = data.rooms[target];
  steps.push({
    kind: "arrive",
    code: room.code,
    partOf: room.name,
    floor: floorLabel(data, room.level),
    level: room.level,
    at: room.at,
  });
  return { points, levels, steps, metres, target: room };
}

function pushHeap(heap: [number, number][], item: [number, number]) {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (heap[p][0] <= heap[i][0]) break;
    [heap[p], heap[i]] = [heap[i], heap[p]];
    i = p;
  }
}

function popMin(heap: [number, number][]): [number, number] {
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

/** The floors a route passes through, in the order you walk them. */
export function routeFloors(route: IndoorRoute): number[] {
  const out: number[] = [];
  for (const l of route.levels) if (out.at(-1) !== l) out.push(l);
  // A climb passes through floors in between; only keep where you walk.
  return out.filter((l, i) => {
    if (i === 0 || i === out.length - 1) return true;
    return route.steps.some(
      (s) => s.kind === "climb" && (s.level === l || s.toLevel === l),
    );
  });
}

// --- Which floor the map shows, shared by the panel, the floor switcher and the 3D map.

let shownFloor: number | null = null;
const floorListeners = new Set<() => void>();

export function showFloor(level: number | null) {
  if (shownFloor === level) return;
  shownFloor = level;
  floorListeners.forEach((l) => l());
}

export function useShownFloor(): number | null {
  return useSyncExternalStore(
    (l) => {
      floorListeners.add(l);
      return () => floorListeners.delete(l);
    },
    () => shownFloor,
    () => null,
  );
}

/** The route for a target, worked out once per change and shared. */
export function useIndoorRoute(
  building: string | null,
  target: string | null,
  arrive: ScenePoint | null,
): { data: IndoorData | null; route: IndoorRoute | null } {
  const data = useIndoor(building);
  const avoid = useAvoidStairs();
  const [state, setState] = useState<{
    key: string;
    route: IndoorRoute | null;
  }>({ key: "", route: null });
  const key = `${building}:${target}:${avoid}`;
  useEffect(() => {
    if (!data || !target) return;
    const route = indoorRoute(data, target, { avoidStairs: avoid, arrive });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState({ key, route });
    // Start on the floor you walk in on.
    showFloor(route ? route.levels[0] : null);
  }, [data, target, avoid, arrive, key]);
  return { data, route: state.key === key ? state.route : null };
}
