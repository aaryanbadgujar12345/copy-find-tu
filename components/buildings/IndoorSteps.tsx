"use client";

import {
  Accessibility,
  ArrowDown,
  ArrowUp,
  DoorOpen,
  MapPin,
} from "lucide-react";
import { useEffect, useMemo } from "react";
import { copy } from "@/lib/copy";
import { campusGeo } from "@/lib/geo";
import {
  restoreAvoidStairs,
  setAvoidStairs,
  showFloor,
  useAvoidStairs,
  useIndoorRoute,
  useShownFloor,
  type IndoorStep,
} from "@/lib/indoor";

/** Step-by-step way from the entrance to a room, matching the line on the map. */
export function IndoorSteps({
  building,
  target,
}: {
  building: string;
  target: string;
}) {
  const avoidStairs = useAvoidStairs();
  useEffect(restoreAvoidStairs, []);
  const arrive = useMemo(() => campusGeo.places["bk-city"]?.anchor ?? null, []);
  const { data, route } = useIndoorRoute(building, target, arrive);
  const shown = useShownFloor();

  return (
    <div className="grid gap-3">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-2xl bg-mist px-4">
        <span className="flex items-center gap-2 text-[14px] font-medium">
          <Accessibility aria-hidden size={16} />
          {copy.indoor.avoidStairs}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={avoidStairs}
          onChange={(e) => setAvoidStairs(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="relative h-6 w-10 rounded-full bg-line transition-colors peer-checked:bg-brand peer-focus-visible:outline-2 peer-focus-visible:outline-brand after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
        />
      </label>

      <div aria-live="polite">
        {!data ? (
          <p className="text-[14px] text-ink-2">{copy.indoor.loading}</p>
        ) : !route ? (
          <p className="rounded-2xl bg-warning-soft p-3 text-[14px] leading-5 text-warning-ink">
            {copy.indoor.noRoute}
          </p>
        ) : (
          <>
            <ol className="grid gap-0">
              {route.steps.map((step, i) => {
                // The floor this step happens on: a climb is shown where it ends.
                const floor = step.kind === "climb" ? step.toLevel : step.level;
                return (
                  <Step
                    key={i}
                    step={step}
                    last={i === route.steps.length - 1}
                    active={shown === floor}
                    onShow={() => showFloor(floor)}
                  />
                );
              })}
            </ol>
            <p className="mt-2 text-[13px] text-ink-2">
              {copy.indoor.total(route.metres)}
            </p>
          </>
        )}
      </div>
      <p className="text-[12px] leading-5 text-ink-2">{copy.indoor.note}</p>
    </div>
  );
}

function Step({
  step,
  last,
  active,
  onShow,
}: {
  step: IndoorStep;
  last: boolean;
  active: boolean;
  onShow: () => void;
}) {
  const Icon =
    step.kind === "enter"
      ? DoorOpen
      : step.kind === "climb"
        ? step.up
          ? ArrowUp
          : ArrowDown
        : MapPin;
  const text =
    step.kind === "enter"
      ? copy.indoor.enter(step.side, step.accessible)
      : step.kind === "climb"
        ? copy.indoor.climb(step.lift, step.up, step.to)
        : copy.indoor.arrive(step.code, step.floor, step.partOf);
  return (
    <li className="relative flex gap-3 pb-3">
      {!last ? (
        <span
          aria-hidden
          className="absolute top-8 bottom-0 left-[15px] w-0.5 bg-brand/30"
        />
      ) : null}
      <span
        aria-hidden
        className={`flex size-8 shrink-0 items-center justify-center rounded-full ${
          last ? "bg-navy text-white" : "bg-brand-soft text-brand-deep"
        }`}
      >
        <Icon size={16} />
      </span>
      <button
        type="button"
        onClick={onShow}
        aria-current={active ? "step" : undefined}
        className={`-mx-2 -my-1 flex-1 rounded-xl px-2 py-1 text-left text-[15px] leading-6 transition-colors hover:bg-mist ${
          active ? "bg-brand-soft/60" : ""
        }`}
      >
        {text}
        <span className="block text-[12px] font-medium text-brand-deep">
          {copy.indoor.showOnMap}
        </span>
      </button>
    </li>
  );
}
