"use client";

import { useEffect } from "react";

import {
  Bike,
  Footprints,
  LocateFixed,
  Navigation,
  Umbrella,
  X,
} from "lucide-react";
import { buttonStyles } from "@/components/ui/basics";
import type { PlaceId } from "@/data/types";
import { copy } from "@/lib/copy";
import { unlockSound } from "@/lib/haptics";

const MODES: { id: RouteMode; icon: typeof Bike }[] = [
  { id: "walk", icon: Footprints },
  { id: "bike", icon: Bike },
  { id: "sheltered", icon: Umbrella },
];
import {
  directionsUrl,
  inScene,
  legTo,
  type RouteMode,
  sceneOf,
  restoreMode,
  setFollowing,
  setMode,
  startNavigation,
  stopNavigation,
  useNav,
} from "@/lib/navigation";

/** Guide the student from where they are to this place. */
export function Directions({ placeId }: { placeId: PlaceId }) {
  const nav = useNav((state) => state);
  useEffect(restoreMode, []);
  const mine = nav.target === placeId;
  const position = mine ? nav.position : null;
  const route = mine ? nav.route : null;
  const leg = position ? legTo(position, placeId, route) : null;
  const far = position ? !inScene(sceneOf(position)) : false;

  return (
    <div className="mt-4 grid gap-3">
      {!mine || nav.status === "idle" ? (
        <button
          type="button"
          onClick={() => {
            unlockSound();
            startNavigation(placeId);
          }}
          className={buttonStyles.primary}
        >
          <Navigation aria-hidden size={18} />
          {copy.directions.start}
        </button>
      ) : null}

      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium text-ink-2">
          {copy.directions.modeLabel}
        </legend>
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-mist p-1">
          {MODES.map(({ id, icon: Icon }) => (
            <label
              key={id}
              title={copy.directions.modeHint[id]}
              className="flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-[14px] font-medium text-ink-2 transition-colors has-checked:bg-paper has-checked:text-navy has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-brand"
            >
              <input
                type="radio"
                name="route-mode"
                value={id}
                checked={nav.mode === id}
                onChange={() => setMode(id)}
                className="sr-only"
              />
              <Icon aria-hidden size={16} />
              {copy.directions.modes[id]}
            </label>
          ))}
        </div>
        <p className="text-[12px] text-ink-2">
          {copy.directions.modeHint[nav.mode]}
        </p>
      </fieldset>

      <div aria-live="polite" className="grid gap-2 empty:hidden">
        {mine && nav.status === "locating" ? (
          <p className="text-[14px] text-ink-2">{copy.directions.locating}</p>
        ) : null}
        {mine && nav.status === "denied" ? (
          <p className="rounded-2xl bg-warning-soft p-3 text-[14px] leading-5 text-warning-ink">
            {copy.directions.denied}
          </p>
        ) : null}
        {mine && nav.status === "unavailable" ? (
          <p className="rounded-2xl bg-warning-soft p-3 text-[14px] leading-5 text-warning-ink">
            {copy.directions.unavailable}
          </p>
        ) : null}
        {leg && position ? (
          <div className="rounded-2xl bg-brand-soft p-4">
            <p className="text-[17px] font-semibold text-navy">
              {leg.arrived
                ? copy.directions.arrived
                : `${copy.directions.away(leg.metres)}, ${
                    route?.mode === "bike"
                      ? copy.directions.ride(leg.minutes)
                      : copy.directions.walk(leg.minutes)
                  }`}
            </p>
            {route && !leg.arrived ? (
              <p className="mt-1 text-[15px] font-medium text-navy">
                {nav.next
                  ? copy.directions.turn(nav.next.side, nav.next.metres)
                  : copy.directions.straightOn}
              </p>
            ) : null}
            {route && route.mode !== nav.mode ? (
              <p className="mt-1 text-[13px] text-ink-2">
                {copy.directions.noModes}
              </p>
            ) : null}
            {route?.mode === "bike" ? (
              <p className="mt-1 text-[13px] text-ink-2">
                {copy.directions.bikeNote}
              </p>
            ) : null}
            {route && route.coveredMetres >= 20 ? (
              <p className="mt-1 text-[13px] text-ink-2">
                {copy.directions.covered(route.coveredMetres)}
              </p>
            ) : null}
            <p className="mt-1 text-[13px] leading-5 text-ink-2">
              {far
                ? copy.directions.farAway
                : route
                  ? copy.directions.routeNote
                  : nav.routing === "finding"
                    ? copy.directions.finding
                    : copy.directions.lineNote}
            </p>
            {position.accuracy >= 1 ? (
              <p className="mt-1 text-[12px] text-ink-2">
                {copy.directions.accuracy(position.accuracy)}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {mine && nav.status === "active" && !far ? (
        <button
          type="button"
          aria-pressed={nav.following}
          onClick={() => void setFollowing(!nav.following)}
          className={
            nav.following ? buttonStyles.primary : buttonStyles.secondary
          }
        >
          <LocateFixed aria-hidden size={16} />
          {nav.following ? copy.directions.following : copy.directions.follow}
        </button>
      ) : null}
      {nav.following && mine ? (
        <p className="-mt-1 text-[12px] text-ink-2">
          {copy.directions.followHint}
        </p>
      ) : null}

      <div className="grid gap-2">
        <a
          href={directionsUrl(placeId, position, nav.mode)}
          target="_blank"
          rel="noreferrer"
          className={
            mine && nav.status !== "idle"
              ? buttonStyles.primary
              : `${buttonStyles.quiet} justify-self-start`
          }
        >
          {copy.directions.openRoute}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        {mine && nav.status !== "idle" ? (
          <button
            type="button"
            onClick={stopNavigation}
            className={buttonStyles.secondary}
          >
            <X aria-hidden size={16} />
            {copy.directions.stop}
          </button>
        ) : null}
      </div>
    </div>
  );
}
