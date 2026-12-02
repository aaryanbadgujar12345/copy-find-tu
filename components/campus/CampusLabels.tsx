"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { ArrowUpRight, MapPin } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import * as THREE from "three";
import { levelWord } from "@/components/ui/Occupancy";
import { PlaceIcon } from "@/components/ui/PlaceIcon";
import { copy } from "@/lib/copy";
import type { PlaceId, ScenePoint } from "@/data/types";
import type { CampusTime } from "@/lib/campus-time";
import { getPlace, places, roomsIn } from "@/lib/data/catalog";
import { campusGeo } from "@/lib/geo";
import type { MapFocus } from "@/lib/map-focus";
import { placeOccupancy } from "@/lib/occupancy";
import { getUi } from "@/lib/ui-store";
import { LEVEL_TINT } from "./scene";

const MARKER_PLACES = new Set<PlaceId>(["tram-19", "bike-parking", "food"]);
const ALWAYS_MARKED = new Set<PlaceId>(["tram-19"]);

/** Label elements and the 3D point each one follows. Written by the overlay, read every frame. */
const anchors = new Map<
  string,
  { element: HTMLElement; point: THREE.Vector3 }
>();

function edgePoint(bearing: number): ScenePoint {
  const { min, max } = campusGeo.bounds;
  const rad = (bearing * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dz = -Math.cos(rad);
  const scale = Math.min(
    Math.abs((dx > 0 ? max[0] : min[0]) / (dx || 1e-6)),
    Math.abs((dz > 0 ? max[1] : min[1]) / (dz || 1e-6)),
  );
  return [dx * scale * 0.92, dz * scale * 0.92];
}

function track(key: string, point: [number, number, number]) {
  return (element: HTMLElement | null) => {
    if (element)
      anchors.set(key, { element, point: new THREE.Vector3(...point) });
    else anchors.delete(key);
  };
}

/** Inside the canvas: moves every label to where its point lands on screen. */
export function LabelProjector() {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const projected = new THREE.Vector3();

  const sizes = useRef(new WeakMap<HTMLElement, [number, number]>());
  const frame = useRef(0);

  useFrame(() => {
    const { insets } = getUi();
    frame.current++;
    // Zoomed out, labels shrink to names only so the map stays calm.
    const far = camera.position.y > 650;
    const layer = anchors.values().next().value?.element.parentElement;
    if (layer && layer.dataset.zoom !== (far ? "far" : "near")) {
      layer.dataset.zoom = far ? "far" : "near";
      frame.current = 0;
    }
    const shown: {
      x: number;
      y: number;
      w: number;
      h: number;
      p: number;
      element: HTMLElement;
    }[] = [];
    for (const { element, point } of anchors.values()) {
      projected.copy(point).project(camera);
      const x = ((projected.x + 1) / 2) * size.width;
      const y = ((1 - projected.y) / 2) * size.height;
      const visible =
        projected.z < 1 &&
        x > insets.left + 24 &&
        x < size.width + 40 &&
        y > -20 &&
        y < size.height - insets.bottom - 8;
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      if (!visible) {
        element.style.visibility = "hidden";
        continue;
      }
      let box = sizes.current.get(element);
      if (!box || frame.current % 30 === 0) {
        box = [element.offsetWidth, element.offsetHeight];
        sizes.current.set(element, box);
      }
      shown.push({
        x,
        y,
        w: box[0],
        h: box[1],
        p: Number(element.dataset.priority ?? 0),
        element,
      });
    }
    // Most important first; anything that would overlap a placed label waits.
    shown.sort((a, b) => b.p - a.p);
    const placed: typeof shown = [];
    for (const label of shown) {
      const clash = placed.some(
        (o) =>
          Math.abs(o.x - label.x) * 2 < o.w + label.w + 6 &&
          Math.abs(o.y - label.y) * 2 < o.h + label.h + 4,
      );
      const keep = !clash || label.p >= 3;
      label.element.style.visibility = keep ? "visible" : "hidden";
      if (keep) placed.push(label);
    }
  });
  return null;
}

/** Outside the canvas: the labels themselves, as normal buttons in the page. */
export function LabelLayer({
  focus,
  time,
}: {
  focus: MapFocus;
  time: CampusTime | null;
}) {
  const router = useRouter();
  const go = (id: PlaceId) => router.push(`/places/${id}`);
  const base =
    "pointer-events-auto absolute top-0 left-0 invisible will-change-transform active:scale-100";

  const pin = focus.pin;
  // Inside a building the floor plan has its own markers.
  if (focus.indoor?.target) return null;
  return (
    <div className="group/labels pointer-events-none absolute inset-0 overflow-hidden">
      {pin ? (
        <div
          key={pin.at.join(",")}
          ref={track("pin", [pin.at[0], 6, pin.at[1]])}
          data-priority={4}
          role="img"
          aria-label={pin.label}
          className={`${base} pointer-events-none flex flex-col items-center`}
        >
          <span className="flex min-h-7 items-center gap-1 rounded-full bg-navy py-1 pr-3 pl-2 text-[12px] font-semibold whitespace-nowrap text-white shadow-md">
            <MapPin aria-hidden size={13} />
            {pin.label}
          </span>
          <span aria-hidden className="-mt-1 size-2.5 rotate-45 bg-navy" />
        </div>
      ) : null}
      {places.map((place) => {
        const geo = campusGeo.places[place.id];
        if (!geo) return null;
        const selected = focus.selected === place.id;
        const lit = !focus.highlighted || focus.highlighted.includes(place.id);

        if (MARKER_PLACES.has(place.id)) {
          const show =
            selected ||
            ALWAYS_MARKED.has(place.id) ||
            (focus.highlighted?.includes(place.id) ?? false);
          if (!show) return null;
          return geo.markers.map((marker, index) => (
            <button
              key={`${place.id}-${index}`}
              ref={track(`${place.id}-${index}`, [
                marker.point[0],
                2,
                marker.point[1],
              ])}
              type="button"
              onClick={() => go(place.id)}
              title={marker.name}
              data-priority={selected ? 3 : 2}
              aria-label={`${place.name}: ${marker.name}`}
              className={`${base} flex size-9 items-center justify-center rounded-full border-2 border-white shadow-md transition-colors ${
                selected
                  ? "bg-navy text-white"
                  : lit
                    ? "bg-paper text-ink"
                    : "bg-paper/70 text-ink-2"
              }`}
            >
              <PlaceIcon id={place.id} size={14} />
            </button>
          ));
        }

        const point: ScenePoint = geo.offscene
          ? edgePoint(geo.offscene.bearing)
          : geo.anchor;
        const rooms = roomsIn(place.id);
        const found = getPlace(place.id);
        const occupancy =
          time && found && rooms.length > 0
            ? placeOccupancy(found, rooms, time)
            : null;

        return (
          <button
            key={place.id}
            ref={track(place.id, [
              point[0],
              geo.offscene ? 4 : geo.height + 8,
              point[1],
            ])}
            type="button"
            onClick={() => go(place.id)}
            aria-current={selected ? "true" : undefined}
            data-priority={
              selected ? 3 : focus.highlighted && lit ? 2 : lit ? 1 : 0
            }
            className={`${base} flex min-h-7 items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-[12px] font-semibold whitespace-nowrap shadow-md transition-[background-color,color,opacity] duration-300 ${
              selected
                ? "z-10 bg-navy text-white"
                : lit
                  ? "bg-paper text-ink hover:bg-mist"
                  : "bg-paper/70 text-ink-2 opacity-70"
            }`}
          >
            <span
              className={`flex size-5 items-center justify-center rounded-full ${selected ? "bg-white/15" : "bg-mist"}`}
            >
              <PlaceIcon id={place.id} size={12} />
            </span>
            {place.shortName}
            {occupancy?.state === "open" ? (
              <span className="flex items-center gap-1 font-medium text-ink-2 group-data-[zoom=far]/labels:hidden">
                <span
                  aria-hidden
                  className="size-2 rounded-full"
                  style={{ background: LEVEL_TINT[occupancy.level] }}
                />
                <span className={selected ? "text-white/85" : undefined}>
                  {levelWord(occupancy)}
                </span>
                <span className="sr-only">({copy.occupancy.estimate})</span>
              </span>
            ) : occupancy?.state === "closed" ? (
              <span
                className={`font-medium group-data-[zoom=far]/labels:hidden ${selected ? "text-white/85" : "text-ink-2"}`}
              >
                {copy.occupancy.closed}
              </span>
            ) : null}
            {geo.offscene ? <ArrowUpRight aria-hidden size={12} /> : null}
          </button>
        );
      })}
    </div>
  );
}
