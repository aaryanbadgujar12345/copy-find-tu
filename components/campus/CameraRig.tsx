"use client";

import { CameraControls, CameraControlsImpl } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { campusGeo } from "@/lib/geo";
import type { MapFocus } from "@/lib/map-focus";
import {
  getNav as getNavSnapshot,
  inScene,
  sceneOf,
  setFollowing,
  useNav,
} from "@/lib/navigation";
import { getUi, useUi } from "@/lib/ui-store";
import { prefersReducedMotion } from "./scene";

const { ACTION } = CameraControlsImpl;
const OVERVIEW_DISTANCE = 1500;
const PLACE_DISTANCE = 560;
/** Close enough to read the path ahead, far enough to see the next turn. */
const FOLLOW_DISTANCE = 300;

/** Narrow screens see less sideways, so the camera steps back to fit the campus. */
function fit(distance: number, width: number, height: number): number {
  const aspect = width / Math.max(1, height);
  return aspect < 1
    ? distance * Math.min(1.7, 1 / Math.sqrt(aspect))
    : distance;
}
const TILT_3D = 0.9;
/** Seconds to settle. Flights are slow and calm; the student's own input is quick and direct. */
const FLY_SMOOTH = 0.6;
const HAND_SMOOTH = 0.22;

/** Programmatic moves glide; any touch, drag or scroll takes over at once. */
function fly(c: CameraControlsImpl, animate: boolean) {
  if (animate) c.smoothTime = FLY_SMOOTH;
}

function center(): THREE.Vector3 {
  const { min, max } = campusGeo.bounds;
  return new THREE.Vector3((min[0] + max[0]) / 2, 0, (min[1] + max[1]) / 2);
}

export function CameraRig({ focus }: { focus: MapFocus }) {
  const controls = useRef<CameraControlsImpl>(null);
  const view = useUi((state) => state.view);
  const recenter = useUi((state) => state.recenter);
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const size = useThree((state) => state.size);
  const canvas = useThree((state) => state.gl.domElement);
  const offset = useRef<{ x: number; y: number } | null>(null);
  const navTarget = useNav((nav) => nav.target);
  const hasFix = useNav((nav) => nav.position !== null);
  const animate = !prefersReducedMotion();
  const following = useNav((nav) => nav.following);
  const position = useNav((nav) => nav.position);
  const heading = useNav((nav) => nav.heading);

  // Dragging the map hands control back to the student.
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const stop = () => {
      if (getNavSnapshot().following) void setFollowing(false);
    };
    c.addEventListener("controlstart", stop);
    return () => c.removeEventListener("controlstart", stop);
  }, []);

  useEffect(() => {
    const c = controls.current;
    if (!c || !following) return;
    void c.dollyTo(fit(FOLLOW_DISTANCE, size.width, size.height), animate);
    if (getUi().view === "3d") void c.rotatePolarTo(0.95, animate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [following, animate]);

  useEffect(() => {
    const c = controls.current;
    if (!c || !following || !position) return;
    const you = sceneOf(position);
    if (!inScene(you)) return;
    void c.moveTo(you[0], 0, you[1], animate);
  }, [following, position, animate]);

  useEffect(() => {
    const c = controls.current;
    if (!c || !following || heading === null || getUi().view === "2d") return;
    // Heading is clockwise from north; the camera sits behind the student.
    const want = (-heading * Math.PI) / 180;
    const now = c.azimuthAngle;
    const turn = Math.atan2(Math.sin(want - now), Math.cos(want - now));
    if (Math.abs(turn) < 0.05) return;
    void c.rotateAzimuthTo(now + turn, animate);
  }, [following, heading, animate]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const { min, max } = campusGeo.bounds;
    const inset = 220;
    c.setBoundary(
      new THREE.Box3(
        new THREE.Vector3(min[0] + inset, 0, min[1] + inset),
        new THREE.Vector3(max[0] - inset, 80, max[1] - inset),
      ),
    );
    c.boundaryFriction = 0.2;
    c.minDistance = 140;
    c.maxDistance = 2400;
    c.dollyToCursor = true;
    c.smoothTime = HAND_SMOOTH;
    c.draggingSmoothTime = 0.06;
    c.dollySpeed = 0.6;
    c.mouseButtons.left = ACTION.SCREEN_PAN;
    c.mouseButtons.right = ACTION.ROTATE;
    c.mouseButtons.wheel = ACTION.DOLLY;
    c.touches.one = ACTION.TOUCH_SCREEN_PAN;
    c.touches.two = ACTION.TOUCH_DOLLY_ROTATE;
    c.touches.three = ACTION.TOUCH_ROTATE;
    const target = center();
    const distance = fit(
      OVERVIEW_DISTANCE,
      window.innerWidth,
      window.innerHeight,
    );
    void c.setLookAt(
      target.x + 260,
      distance * 0.6,
      target.z + distance * 0.85,
      target.x,
      0,
      target.z,
      false,
    );
  }, []);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const takeOver = () => {
      c.smoothTime = HAND_SMOOTH;
    };
    c.addEventListener("controlstart", takeOver);
    c.addEventListener("rest", takeOver);
    canvas.addEventListener("wheel", takeOver, { passive: true });
    return () => {
      c.removeEventListener("controlstart", takeOver);
      c.removeEventListener("rest", takeOver);
      canvas.removeEventListener("wheel", takeOver);
    };
  }, [canvas]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    fly(c, animate);
    if (view === "2d") {
      c.minPolarAngle = 0;
      c.maxPolarAngle = 0.0001;
      c.minAzimuthAngle = 0;
      c.maxAzimuthAngle = 0;
      void c.rotateTo(0, 0, animate);
    } else {
      c.minPolarAngle = 0;
      c.maxPolarAngle = 1.2;
      c.minAzimuthAngle = -Infinity;
      c.maxAzimuthAngle = Infinity;
      void c.rotatePolarTo(TILT_3D, animate);
    }
  }, [view, animate]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    const geo = focus.selected ? campusGeo.places[focus.selected] : null;
    if (geo && !geo.offscene) {
      fly(c, animate);
      void c.moveTo(geo.anchor[0], geo.height * 0.3, geo.anchor[1], animate);
      const distance = fit(PLACE_DISTANCE, size.width, size.height);
      if (c.distance > distance) void c.dollyTo(distance, animate);
    }
    // Only a new selection moves the camera, not a resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus.selected, animate]);

  const pinKey = focus.pin ? focus.pin.at.join(",") : "";
  useEffect(() => {
    const c = controls.current;
    if (!c || !focus.pin) return;
    fly(c, animate);
    void c.moveTo(focus.pin.at[0], 0, focus.pin.at[1], animate);
    // Inside a building: closer and more from above, so the floor plan reads.
    const inside = Boolean(focus.indoor?.target);
    const distance = fit(
      inside ? 300 : PLACE_DISTANCE * 0.8,
      size.width,
      size.height,
    );
    if (inside || c.distance > distance) void c.dollyTo(distance, animate);
    if (inside && getUi().view === "3d") void c.rotatePolarTo(0.55, animate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey, animate]);

  useEffect(() => {
    const c = controls.current;
    const { target, position } = getNavSnapshot();
    if (!c || !target || !position || getNavSnapshot().following) return;
    const goal = campusGeo.places[target];
    const you = sceneOf(position);
    if (goal.offscene || !inScene(you)) return;
    const span = Math.hypot(you[0] - goal.anchor[0], you[1] - goal.anchor[1]);
    fly(c, animate);
    void c.moveTo(
      (you[0] + goal.anchor[0]) / 2,
      0,
      (you[1] + goal.anchor[1]) / 2,
      animate,
    );
    void c.dollyTo(
      fit(Math.max(PLACE_DISTANCE, span * 2.4), size.width, size.height),
      animate,
    );
    // Frame the walk once when directions start, not on every position update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navTarget, hasFix, animate]);

  useEffect(() => {
    const c = controls.current;
    if (!c || recenter === 0) return;
    const target = center();
    fly(c, animate);
    void c.moveTo(target.x, 0, target.z, animate);
    void c.dollyTo(fit(OVERVIEW_DISTANCE, size.width, size.height), animate);
    if (getUi().view === "3d") void c.rotatePolarTo(TILT_3D, animate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenter, animate]);

  /** Keep the map centred in the space the panel leaves free, easing as the panel moves. */
  useFrame((_, delta) => {
    const { insets } = getUi();
    const goal = {
      x: -Math.min(insets.left, size.width * 0.6) / 2,
      y: Math.min(insets.bottom, size.height * 0.7) / 2,
    };
    const current = offset.current ?? goal;
    const ease = animate ? 1 - Math.exp(-delta * 9) : 1;
    const next = {
      x: current.x + (goal.x - current.x) * ease,
      y: current.y + (goal.y - current.y) * ease,
    };
    if (Math.abs(goal.x - next.x) < 0.5) next.x = goal.x;
    if (Math.abs(goal.y - next.y) < 0.5) next.y = goal.y;
    if (
      offset.current &&
      next.x === offset.current.x &&
      next.y === offset.current.y &&
      camera.view?.fullWidth === size.width &&
      camera.view?.fullHeight === size.height
    )
      return;
    offset.current = next;
    camera.setViewOffset(
      size.width,
      size.height,
      next.x,
      next.y,
      size.width,
      size.height,
    );
    camera.updateProjectionMatrix();
  });

  return <CameraControls ref={controls} makeDefault />;
}
