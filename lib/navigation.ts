import { useSyncExternalStore } from "react";
import type { PlaceId, ScenePoint } from "@/data/types";
import { campusGeo, distance, geoOf } from "./geo";
import { arrivedCue, turnCue } from "./haptics";
import {
  loadNetwork,
  nextTurn,
  routeTo,
  type RouteMode,
  type Turn,
  type WalkRoute,
} from "./walking";

export type { RouteMode, Turn } from "./walking";

export type NavStatus =
  "idle" | "locating" | "active" | "denied" | "unavailable";

export interface NavState {
  target: PlaceId | null;
  status: NavStatus;
  position: { lat: number; lon: number; accuracy: number } | null;
  /** The walk along paths, or `null` while it's worked out or when there's no path network. */
  route: WalkRoute | null;
  /** `none`: no path network or no path found, so the map shows a straight line. */
  routing: "finding" | "found" | "none";
  mode: RouteMode;
  /** Compass heading in degrees (0 is north), when the phone shares it. */
  heading: number | null;
  /** The camera stays on the student and turns with them. */
  following: boolean;
  next: Turn | null;
}

let state: NavState = {
  target: null,
  status: "idle",
  position: null,
  route: null,
  routing: "finding",
  // Server and first client render agree on walk; the saved choice loads after mount.
  mode: "walk",
  heading: null,
  following: false,
  next: null,
};
let routedFrom: ScenePoint | null = null;
let watchId: number | null = null;
let cuedTurn: ScenePoint | null = null;
let cuedArrival = false;

/** Apply the route type saved on this device. Call once after mount. */
export function restoreMode() {
  const saved = readMode();
  if (saved !== state.mode) set({ mode: saved });
}

function readMode(): RouteMode {
  try {
    const saved = globalThis.localStorage?.getItem("find-tu:route-mode");
    if (saved === "walk" || saved === "bike" || saved === "sheltered")
      return saved;
  } catch {}
  return "walk";
}
const listeners = new Set<() => void>();

function set(patch: Partial<NavState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function getNav(): NavState {
  return state;
}

export function useNav<T>(select: (nav: NavState) => T): T {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => select(state),
    () => select(state),
  );
}

/** Follow the device's location and guide it to a place. */
export function startNavigation(target: PlaceId) {
  stopWatching();
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    set({ target, status: "unavailable", position: null });
    return;
  }
  routedFrom = null;
  cuedTurn = null;
  cuedArrival = false;
  set({
    target,
    status: state.position ? "active" : "locating",
    route: null,
    routing: "finding",
  });
  if (state.position) void reroute();
  watchId = navigator.geolocation.watchPosition(
    (p) => {
      set({
        status: "active",
        position: {
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          accuracy: p.coords.accuracy,
        },
      });
      void reroute();
      cue();
    },
    (error) => {
      stopWatching();
      set({
        status:
          error.code === error.PERMISSION_DENIED ? "denied" : "unavailable",
      });
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
  );
}

export function stopNavigation() {
  stopWatching();
  stopHeading();
  routedFrom = null;
  set({
    target: null,
    status: "idle",
    route: null,
    routing: "finding",
    following: false,
    heading: null,
    next: null,
  });
}

export function setMode(mode: RouteMode) {
  try {
    localStorage.setItem("find-tu:route-mode", mode);
  } catch {}
  routedFrom = null;
  set({ mode, route: null, routing: "finding" });
  void reroute();
}

/** Buzz before a turn and on arrival. */
function cue() {
  const { route, position, target } = state;
  if (!position || !target) return;
  const you = sceneOf(position);
  const next = route ? nextTurn(route, you) : null;
  set({ next });
  if (next && next.metres < 12) {
    const same =
      cuedTurn &&
      Math.hypot(cuedTurn[0] - next.point[0], cuedTurn[1] - next.point[1]) < 1;
    if (!same) {
      cuedTurn = next.point;
      turnCue(next.side);
    }
  }
  if (!cuedArrival && distance(position, geoOf(target)) < 30) {
    cuedArrival = true;
    arrivedCue();
  }
}

// --- Follow mode: keep the camera on the student and turn with the phone.

let headingListener: ((e: DeviceOrientationEvent) => void) | null = null;

/** Start or stop following. Asks for compass access on iPhone, which needs a tap. */
export async function setFollowing(on: boolean) {
  if (!on) {
    stopHeading();
    set({ following: false, heading: null });
    return;
  }
  set({ following: true });
  if (typeof window === "undefined" || headingListener) return;
  const Orientation = window.DeviceOrientationEvent as unknown as
    { requestPermission?: () => Promise<"granted" | "denied"> } | undefined;
  if (Orientation?.requestPermission) {
    try {
      if ((await Orientation.requestPermission()) !== "granted") return;
    } catch {
      return;
    }
  }
  let last = 0;
  headingListener = (e) => {
    const ios = (
      e as DeviceOrientationEvent & { webkitCompassHeading?: number }
    ).webkitCompassHeading;
    const heading =
      typeof ios === "number"
        ? ios
        : e.absolute && e.alpha !== null
          ? (360 - e.alpha) % 360
          : null;
    if (heading === null) return;
    // About ten updates a second is plenty and keeps React calm.
    const now = performance.now();
    if (now - last < 100) return;
    last = now;
    set({ heading });
  };
  window.addEventListener(
    "deviceorientationabsolute" in window
      ? ("deviceorientationabsolute" as "deviceorientation")
      : "deviceorientation",
    headingListener,
  );
}

function stopHeading() {
  if (!headingListener) return;
  window.removeEventListener(
    "deviceorientationabsolute" as "deviceorientation",
    headingListener,
  );
  window.removeEventListener("deviceorientation", headingListener);
  headingListener = null;
}

/** Work the walk out again once the student has moved a little. */
async function reroute() {
  const { target, position } = state;
  if (!target || !position) return;
  const from = sceneOf(position);
  if (
    routedFrom &&
    Math.hypot(from[0] - routedFrom[0], from[1] - routedFrom[1]) < 12
  )
    return;
  routedFrom = from;
  const goal = geoOf(target);
  if (goal.offscene || !inScene(from)) {
    set({ route: null, routing: "none" });
    return;
  }
  const net = await loadNetwork();
  if (state.target !== target) return;
  const route = net
    ? routeTo(net, from, target, goal.anchor, state.mode, campusGeo.bikeParking)
    : null;
  set({ route, routing: route ? "found" : "none" });
  cue();
}

function stopWatching() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

/** Metres a person walks per minute, about 5 km/h. */
const WALK_PER_MINUTE = 80;
/** Paths are longer than a straight line; this is a typical campus detour. */
const DETOUR = 1.3;

export interface Leg {
  metres: number;
  minutes: number;
  arrived: boolean;
}

export function legTo(
  from: { lat: number; lon: number },
  target: PlaceId,
  route: WalkRoute | null = null,
): Leg {
  const straight = distance(from, geoOf(target));
  const metres = route ? route.metres : straight * DETOUR;
  return {
    metres,
    minutes: route
      ? route.minutes
      : Math.max(1, Math.round(metres / WALK_PER_MINUTE)),
    arrived: straight < 30,
  };
}

export function directionsUrl(
  target: PlaceId,
  from?: { lat: number; lon: number } | null,
  mode: RouteMode = "walk",
): string {
  const { lat, lon } = geoOf(target);
  const travel = mode === "bike" ? "bicycling" : "walking";
  const origin = from ? `&origin=${from.lat},${from.lon}` : "";
  return `https://www.google.com/maps/dir/?api=1&travelmode=${travel}&destination=${lat},${lon}${origin}`;
}

/**
 * Lat/lon to scene metres. Fitted once from the places in campus-geo.json,
 * which carry both, so it matches the 3D model without shipping proj4.
 */
const toScene = (() => {
  const samples = Object.values(campusGeo.places).filter(
    (p) => !p.offscene && p.anchor,
  );
  const lat0 = campusGeo.origin.lat;
  const lon0 = campusGeo.origin.lon;
  const rows = samples.map((p) => [p.lat - lat0, p.lon - lon0, 1]);
  const solve = (values: number[]) => {
    const m = [0, 1, 2].map((i) =>
      [0, 1, 2].map((j) => rows.reduce((s, r) => s + r[i] * r[j], 0)),
    );
    const v = [0, 1, 2].map((i) =>
      rows.reduce((s, r, k) => s + r[i] * values[k], 0),
    );
    for (let c = 0; c < 3; c++) {
      for (let r = c + 1; r < 3; r++) {
        const f = m[r][c] / m[c][c];
        for (let k = c; k < 3; k++) m[r][k] -= f * m[c][k];
        v[r] -= f * v[c];
      }
    }
    const x = [0, 0, 0];
    for (let r = 2; r >= 0; r--) {
      let s = v[r];
      for (let k = r + 1; k < 3; k++) s -= m[r][k] * x[k];
      x[r] = s / m[r][r];
    }
    return x;
  };
  const ax = solve(samples.map((p) => p.anchor[0]));
  const az = solve(samples.map((p) => p.anchor[1]));
  return (lat: number, lon: number): ScenePoint => {
    const a = lat - lat0;
    const b = lon - lon0;
    return [ax[0] * a + ax[1] * b + ax[2], az[0] * a + az[1] * b + az[2]];
  };
})();

export function sceneOf(position: { lat: number; lon: number }): ScenePoint {
  return toScene(position.lat, position.lon);
}

/** Whether a scene point is inside the 3D model. */
export function inScene([x, z]: ScenePoint): boolean {
  const { min, max } = campusGeo.bounds;
  return x >= min[0] && x <= max[0] && z >= min[1] && z <= max[1];
}
