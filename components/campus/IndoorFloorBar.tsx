"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo } from "react";
import { copy } from "@/lib/copy";
import { campusGeo } from "@/lib/geo";
import {
  floorLabel,
  routeFloors,
  showFloor,
  useIndoorRoute,
  useShownFloor,
} from "@/lib/indoor";
import type { MapFocus } from "@/lib/map-focus";

/** "Step 1 of 2 · Ground floor": walk through the route one floor at a time. */
export function IndoorFloorBar({ focus }: { focus: MapFocus }) {
  const arrive = useMemo(() => campusGeo.places["bk-city"]?.anchor ?? null, []);
  const { data, route } = useIndoorRoute(
    focus.indoor?.building ?? null,
    focus.indoor?.target ?? null,
    arrive,
  );
  const shown = useShownFloor();
  if (!data || !route) return null;
  const floors = routeFloors(route);
  const index = Math.max(0, floors.indexOf(shown ?? floors[0]));
  const current = floors[index];
  const hint =
    index === floors.length - 1
      ? copy.indoor.barLast
      : (() => {
          const climb = route.steps.find(
            (s) => s.kind === "climb" && s.level === current,
          );
          return climb && climb.kind === "climb"
            ? copy.indoor.markerClimb(
                climb.lift,
                climb.up,
                floorLabel(data, climb.toLevel),
              )
            : "";
        })();

  const onRoute = new Set(floors);
  return (
    <>
      <nav
        aria-label={copy.indoor.floors}
        className="pointer-events-auto absolute top-[116px] right-3 z-20 flex flex-col overflow-hidden rounded-2xl bg-paper shadow-lg ring-1 ring-line lg:top-[124px]"
      >
        {[...data.floors].reverse().map((f) => {
          const active = f.level === current;
          return (
            <button
              key={f.level}
              type="button"
              onClick={() => showFloor(f.level)}
              aria-current={active ? "true" : undefined}
              aria-label={f.name.replace(" | ", " ")}
              className={`relative flex h-8 w-10 items-center justify-center text-[13px] font-semibold transition-colors lg:h-10 lg:w-11 ${
                active ? "bg-navy text-white" : "text-ink hover:bg-mist"
              }`}
            >
              {copy.indoor.floorShort(f.level)}
              {onRoute.has(f.level) && !active ? (
                <span
                  aria-hidden
                  className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-brand"
                />
              ) : null}
            </button>
          );
        })}
      </nav>
      <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3 pr-16 lg:top-5 lg:pr-3 lg:pl-[492px]">
        <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-paper p-1 shadow-lg ring-1 ring-line">
          <button
            type="button"
            onClick={() => showFloor(floors[index - 1])}
            disabled={index === 0}
            aria-label={copy.indoor.barPrevious}
            className="flex size-10 items-center justify-center rounded-full text-ink hover:bg-mist disabled:opacity-30"
          >
            <ChevronLeft aria-hidden size={18} />
          </button>
          <div aria-live="polite" className="min-w-40 px-2 text-center">
            <p className="text-[11px] font-semibold tracking-wide text-ink-2 uppercase">
              {copy.indoor.barStep(index + 1, floors.length)}
            </p>
            <p className="text-[15px] leading-5 font-semibold text-navy">
              {floorLabel(data, current)}
            </p>
            {hint ? <p className="text-[12px] text-ink-2">{hint}</p> : null}
          </div>
          <button
            type="button"
            onClick={() => showFloor(floors[index + 1])}
            disabled={index === floors.length - 1}
            aria-label={copy.indoor.barNext}
            className="flex size-10 items-center justify-center rounded-full bg-navy text-white hover:opacity-90 disabled:bg-mist disabled:text-ink disabled:opacity-30"
          >
            <ChevronRight aria-hidden size={18} />
          </button>
        </div>
      </div>
    </>
  );
}
