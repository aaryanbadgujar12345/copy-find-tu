"use client";

import { Html } from "@react-three/drei";
import type { CameraControlsImpl } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { ArrowDown, ArrowUp, DoorOpen } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { copy } from "@/lib/copy";
import { campusGeo } from "@/lib/geo";
import {
  floorLabel,
  useIndoorRoute,
  useShownFloor,
  type IndoorRoom,
} from "@/lib/indoor";
import type { MapFocus } from "@/lib/map-focus";
import { getUi } from "@/lib/ui-store";
import { RouteRibbon } from "./RouteRibbon";
import { prefersReducedMotion, SCENE_COLORS } from "./scene";

/** The floor model floats above the roofs, over a sheet that hides the city. */
const BASE = 70;
const SLAB = 0.8;
const WALL = 1.8;

const COLORS = {
  sheet: "#dde3e6",
  slab: "#b9c5cb",
  room: "#ffffff",
  hall: "#e3f0f6",
  wall: "#ffffff",
  wallEdge: "#8a9ca6",
  target: SCENE_COLORS.selected,
};

const flat = (room: IndoorRoom) =>
  new THREE.Shape(room.ring.map(([x, z]) => new THREE.Vector2(x, -z)));

function floorGeometry(rooms: IndoorRoom[]): THREE.BufferGeometry | null {
  if (!rooms.length) return null;
  const parts = rooms.map((r) => new THREE.ShapeGeometry(flat(r)));
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  merged?.rotateX(-Math.PI / 2);
  return merged;
}

function slabGeometry(rooms: IndoorRoom[]): THREE.BufferGeometry | null {
  if (!rooms.length) return null;
  const parts = rooms.map(
    (r) =>
      new THREE.ExtrudeGeometry(flat(r), { depth: SLAB, bevelEnabled: false }),
  );
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  merged?.rotateX(-Math.PI / 2);
  merged?.translate(0, -SLAB, 0);
  return merged;
}

/** Thin walls along every room outline, shared walls only once. */
function wallGeometry(rooms: IndoorRoom[]) {
  const seen = new Set<string>();
  const pos: number[] = [];
  const tops: number[] = [];
  const key = (a: number[], b: number[]) => {
    const k1 = `${a[0].toFixed(0)},${a[1].toFixed(0)}`;
    const k2 = `${b[0].toFixed(0)},${b[1].toFixed(0)}`;
    return k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
  };
  for (const r of rooms) {
    for (let i = 0; i < r.ring.length; i++) {
      const a = r.ring[i];
      const b = r.ring[(i + 1) % r.ring.length];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.3) continue;
      const k = key(a, b);
      if (seen.has(k)) continue;
      seen.add(k);
      pos.push(
        a[0],
        0,
        a[1],
        b[0],
        0,
        b[1],
        b[0],
        WALL,
        b[1],
        a[0],
        0,
        a[1],
        b[0],
        WALL,
        b[1],
        a[0],
        WALL,
        a[1],
      );
      tops.push(a[0], WALL, a[1], b[0], WALL, b[1]);
    }
  }
  const walls = new THREE.BufferGeometry();
  walls.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  walls.computeVertexNormals();
  const edges = new THREE.BufferGeometry();
  edges.setAttribute("position", new THREE.Float32BufferAttribute(tops, 3));
  return { walls, edges };
}

/** The main direction of the walls, so the camera can line up with them. */
function gridAngle(rooms: IndoorRoom[]): number {
  const bins = new Array(90).fill(0);
  for (const r of rooms) {
    for (let i = 0; i < r.ring.length; i++) {
      const a = r.ring[i];
      const b = r.ring[(i + 1) % r.ring.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let deg = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
      deg = ((deg % 90) + 90) % 90;
      bins[Math.round(deg) % 90] += len;
    }
  }
  const best = bins.indexOf(Math.max(...bins));
  return (best * Math.PI) / 180;
}

function Pill({
  at,
  tone,
  icon,
  label,
  sub,
}: {
  at: THREE.Vector3;
  tone: "start" | "climb" | "end";
  icon?: React.ReactNode;
  label: string;
  sub?: string;
}) {
  const style = {
    start: "bg-paper text-navy ring-1 ring-black/5",
    climb: "bg-[#ffcf5c] text-navy",
    end: "bg-navy text-white",
  }[tone];
  return (
    <Html
      position={at}
      center
      zIndexRange={[30, 10]}
      style={{ pointerEvents: "none" }}
    >
      <div className="flex -translate-y-6 flex-col items-center drop-shadow-md">
        <div
          className={`flex items-center gap-2 rounded-2xl px-3 py-1.5 whitespace-nowrap ${style}`}
        >
          {icon}
          <span className="leading-tight">
            <span className="block text-[13px] font-semibold">{label}</span>
            {sub ? (
              <span
                className={`block text-[11px] ${tone === "end" ? "text-white/75" : "text-ink-2"}`}
              >
                {sub}
              </span>
            ) : null}
          </span>
        </div>
        <span
          className={`-mt-1.5 size-3 rotate-45 rounded-[2px] ${
            tone === "end"
              ? "bg-navy"
              : tone === "climb"
                ? "bg-[#ffcf5c]"
                : "bg-paper"
          }`}
        />
      </div>
    </Html>
  );
}

/** A soft ring that keeps pulsing around the room, so even a small one stands out. */
function TargetPulse({ at }: { at: THREE.Vector3 }) {
  const ring = useRef<THREE.Mesh>(null);
  const still = useMemo(() => prefersReducedMotion(), []);
  useFrame(({ clock }) => {
    if (!ring.current || still) return;
    const t = (clock.elapsedTime % 1.6) / 1.6;
    ring.current.scale.setScalar(1 + t * 2.2);
    (ring.current.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - t);
  });
  return (
    <mesh
      ref={ring}
      position={at}
      rotation={[-Math.PI / 2, 0, 0]}
      renderOrder={49}
    >
      <ringGeometry args={[2.2, 3, 40]} />
      <meshBasicMaterial
        color={SCENE_COLORS.selected}
        transparent
        opacity={0.5}
        depthTest={false}
      />
    </mesh>
  );
}

/**
 * Inside a building: the floor you're on as a small architectural model, with
 * walls, the room you're heading to lit up, and the route on this floor.
 */
export function IndoorLayer({ focus }: { focus: MapFocus }) {
  const building = focus.indoor?.building ?? null;
  const target = focus.indoor?.target ?? null;
  const arrive = useMemo(() => campusGeo.places["bk-city"]?.anchor ?? null, []);
  const { data, route } = useIndoorRoute(building, target, arrive);
  const shown = useShownFloor();
  const controls = useThree((s) => s.controls) as CameraControlsImpl | null;
  const size = useThree((s) => s.size);

  const targetRoom = target
    ? data?.rooms.find((r) => r.code === target)
    : undefined;
  const level = shown ?? targetRoom?.level ?? 0;

  const model = useMemo(() => {
    if (!data) return null;
    const rooms = data.rooms.filter((r) => r.level === level);
    const { walls, edges } = wallGeometry(rooms);
    return {
      slab: slabGeometry(rooms),
      rooms: floorGeometry(rooms.filter((r) => !r.walk && r.code !== target)),
      halls: floorGeometry(rooms.filter((r) => r.walk && r.code !== target)),
      walls,
      edges,
      angle: gridAngle(rooms),
      box: new THREE.Box3().setFromPoints(
        rooms.flatMap((r) =>
          r.ring.map(([x, z]) => new THREE.Vector3(x, BASE, z)),
        ),
      ),
    };
  }, [data, level, target]);

  const targetModel = useMemo(() => {
    if (!targetRoom || targetRoom.level !== level) return null;
    const g = new THREE.ExtrudeGeometry(flat(targetRoom), {
      depth: WALL * 0.6,
      bevelEnabled: false,
    });
    g.rotateX(-Math.PI / 2);
    return g;
  }, [targetRoom, level]);

  const segment = useMemo(() => {
    if (!route) return [];
    return route.points
      .filter((_, i) => route.levels[i] === level)
      .map(([x, , z]) => new THREE.Vector3(x, BASE + 0.25, z));
  }, [route, level]);

  // Line the camera up with the building and frame this floor's route.
  useEffect(() => {
    if (!controls || !model) return;
    const box =
      segment.length > 1
        ? new THREE.Box3().setFromPoints(segment)
        : model.box.clone();
    if (targetRoom && targetRoom.level === level) {
      for (const [x, z] of targetRoom.ring)
        box.expandByPoint(new THREE.Vector3(x, BASE, z));
    }
    // Frame a circle around the route: it fits the same from any angle.
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    sphere.radius = Math.max(sphere.radius, 16) + 6;
    const { insets } = getUi();
    // The panel or sheet covers part of the view, so ask for more room.
    const covered = Math.max(
      insets.left / Math.max(size.width, 1),
      insets.bottom / Math.max(size.height, 1),
    );
    sphere.radius /= 1 - Math.min(covered, 0.6);
    Object.assign(controls, { minDistance: 20 });
    const animate = !prefersReducedMotion();
    // Turn so the walls run square to the screen, then tilt for depth.
    const now = controls.azimuthAngle;
    let want = model.angle;
    while (want - now > Math.PI / 4) want -= Math.PI / 2;
    while (want - now < -Math.PI / 4) want += Math.PI / 2;
    void controls.rotateTo(want, getUi().view === "2d" ? 0 : 0.8, animate);
    void controls.fitToSphere(sphere, animate);
  }, [controls, model, segment, targetRoom, level, size]);

  // Back outside, the campus view keeps its usual closest zoom.
  useEffect(
    () => () => {
      if (controls) Object.assign(controls, { minDistance: 140 });
    },
    [controls],
  );

  if (!data || !focus.indoor || !model) return null;

  const enter = route?.steps.find((s) => s.kind === "enter");
  const near = (a: [number, number], b: [number, number]) =>
    Math.hypot(a[0] - b[0], a[1] - b[1]) < 25;
  const climbs = route?.steps.filter(
    (s) =>
      s.kind === "climb" &&
      (s.level === level ||
        // Where you arrive, the room's own marker says enough when it's close.
        (s.toLevel === level &&
          !(targetRoom?.level === level && near(s.at, targetRoom.at)))),
  );
  const at = (p: [number, number], up = WALL) =>
    new THREE.Vector3(p[0], BASE + up, p[1]);

  return (
    <group>
      {/* Hide the city under a soft sheet, so only this floor is in view. */}
      <mesh
        position={[0, BASE - SLAB - 0.5, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <planeGeometry args={[6000, 6000]} />
        <meshBasicMaterial color={COLORS.sheet} />
      </mesh>

      <group position={[0, BASE, 0]}>
        {model.slab ? (
          <mesh geometry={model.slab} receiveShadow>
            <meshStandardMaterial color={COLORS.slab} roughness={1} />
          </mesh>
        ) : null}
        {model.rooms ? (
          <mesh geometry={model.rooms} position={[0, 0.02, 0]}>
            <meshStandardMaterial color={COLORS.room} roughness={1} />
          </mesh>
        ) : null}
        {model.halls ? (
          <mesh geometry={model.halls} position={[0, 0.04, 0]}>
            <meshStandardMaterial color={COLORS.hall} roughness={1} />
          </mesh>
        ) : null}
        <mesh geometry={model.walls}>
          <meshStandardMaterial
            color={COLORS.wall}
            emissive="#ffffff"
            emissiveIntensity={0.45}
            roughness={1}
            side={THREE.DoubleSide}
          />
        </mesh>
        <lineSegments geometry={model.edges}>
          <lineBasicMaterial color={COLORS.wallEdge} />
        </lineSegments>
        {targetModel ? (
          <mesh geometry={targetModel} position={[0, 0.05, 0]}>
            <meshStandardMaterial
              color={COLORS.target}
              emissive={COLORS.target}
              emissiveIntensity={0.35}
              transparent
              opacity={0.85}
            />
          </mesh>
        ) : null}
      </group>

      {segment.length > 1 ? (
        <RouteRibbon points={segment} color={SCENE_COLORS.you} />
      ) : null}

      {enter && enter.level === level ? (
        <Pill
          at={at(enter.at, 0.5)}
          tone="start"
          icon={<DoorOpen aria-hidden size={16} />}
          label={copy.indoor.markerEnter}
          sub={copy.indoor.markerEnterSub(enter.side)}
        />
      ) : null}
      {climbs?.map((s, i) =>
        s.kind === "climb" ? (
          <Pill
            key={i}
            at={at(s.at)}
            tone="climb"
            icon={
              s.up ? (
                <ArrowUp aria-hidden size={16} />
              ) : (
                <ArrowDown aria-hidden size={16} />
              )
            }
            label={
              s.level === level &&
              !(
                enter &&
                enter.level === level &&
                Math.hypot(enter.at[0] - s.at[0], enter.at[1] - s.at[1]) < 25
              )
                ? copy.indoor.markerClimb(
                    s.lift,
                    s.up,
                    floorLabel(data, s.toLevel),
                  )
                : s.lift
                  ? copy.indoor.lift
                  : copy.indoor.stairs
            }
          />
        ) : null,
      )}
      {targetRoom && targetRoom.level === level ? (
        <TargetPulse at={at(targetRoom.at, 0.3)} />
      ) : null}
      {targetRoom && targetRoom.level === level ? (
        <Pill
          at={at(targetRoom.at, WALL * 0.6)}
          tone="end"
          label={targetRoom.name ?? targetRoom.code}
          sub={
            targetRoom.name ? targetRoom.code : copy.indoor.markerDestination
          }
        />
      ) : null}
    </group>
  );
}
