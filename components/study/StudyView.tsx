"use client";

import {
  ChevronRight,
  LocateFixed,
  SlidersHorizontal,
  Sparkles,
  Star,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { OccupancyTag } from "@/components/ui/Occupancy";
import { Skeleton } from "@/components/ui/basics";
import { useCampusTime } from "@/lib/campus-time";
import { copy } from "@/lib/copy";
import {
  DEFAULT_FILTERS,
  findSeats,
  matches,
  spaceBuildings,
  spaceHoursLabel,
  spaceOccupancy,
  spaces,
  walkMinutes,
  type Facility,
  type Noise,
  type Pick,
  type SpaceFilters,
} from "@/lib/spaces";
import { toggleFavourite, useFavourites, useYou } from "@/lib/spaces-client";

const FILTER_KEY = "find-tu:study-filters";
const NEEDS: Facility[] = [
  "power",
  "daylight",
  "computer",
  "monitor",
  "whiteboard",
  "coffee",
  "group",
];
type Sort = "best" | "near" | "seats";

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`h-9 shrink-0 rounded-full border px-3.5 text-[13px] font-medium transition ${
        active
          ? "border-navy bg-navy text-white"
          : "border-line bg-paper text-ink hover:border-ink-3"
      }`}
    >
      {children}
    </button>
  );
}

export function FavouriteButton({ id, name }: { id: string; name: string }) {
  const favs = useFavourites();
  const on = favs.has(id);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={
        on ? copy.spaces.unfavourite(name) : copy.spaces.favourite(name)
      }
      onClick={() => toggleFavourite(id)}
      className="flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 transition hover:bg-mist"
    >
      <Star aria-hidden size={18} className={on ? "fill-busy text-busy" : ""} />
    </button>
  );
}

export function StudyView() {
  const time = useCampusTime();
  const favs = useFavourites();
  const { you, locate, state: locating } = useYou();
  const [filters, setFilters] = useState<SpaceFilters>(DEFAULT_FILTERS);
  const [sort, setSort] = useState<Sort>("best");
  const [showFilters, setShowFilters] = useState(false);
  const [picks, setPicks] = useState<Pick[] | null>(null);

  // Filters stay as the student left them, on this device.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(FILTER_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setFilters({ ...DEFAULT_FILTERS, ...JSON.parse(saved) });
    } catch {}
  }, []);
  function update(patch: Partial<SpaceFilters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    setPicks(null);
    try {
      localStorage.setItem(FILTER_KEY, JSON.stringify(next));
    } catch {}
  }

  const rows = useMemo(() => {
    if (!time) return null;
    const list = spaces
      .filter((s) => matches(s, filters, time, favs))
      .map((space) => {
        const occupancy = spaceOccupancy(space, time);
        const free =
          occupancy.state === "open" ? occupancy.seats - occupancy.taken : -1;
        return {
          space,
          occupancy,
          free,
          minutes: you ? walkMinutes(you, space.at) : null,
        };
      });
    const order = {
      best: (a: (typeof list)[number], b: (typeof list)[number]) =>
        Number(favs.has(b.space.id)) - Number(favs.has(a.space.id)) ||
        b.free - a.free,
      near: (a: (typeof list)[number], b: (typeof list)[number]) =>
        (a.minutes ?? 99) - (b.minutes ?? 99) || b.free - a.free,
      seats: (a: (typeof list)[number], b: (typeof list)[number]) =>
        b.space.seats - a.space.seats,
    }[sort];
    return list.sort(order);
  }, [time, filters, favs, you, sort]);

  const activeCount =
    Number(Boolean(filters.building)) +
    filters.need.length +
    Number(!filters.openNow) +
    Number(filters.kind !== "study");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="px-5">
        <button
          type="button"
          disabled={!time}
          onClick={() => time && setPicks(findSeats(filters, time, you, favs))}
          className="flex w-full items-center gap-3 rounded-(--radius-card) bg-navy px-4 py-3.5 text-left text-white transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          <span
            aria-hidden
            className="flex size-10 items-center justify-center rounded-xl bg-white/10"
          >
            <Sparkles size={20} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold">
              {copy.spaces.findSeat}
            </span>
            <span className="block text-[13px] text-white/75">
              {you ? copy.spaces.findSeatHintNear : copy.spaces.findSeatHint}
            </span>
          </span>
        </button>
        {!you && locating !== "off" ? (
          <button
            type="button"
            onClick={locate}
            disabled={locating === "busy"}
            className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand-deep hover:underline disabled:opacity-60"
          >
            <LocateFixed aria-hidden size={14} />
            {locating === "busy"
              ? copy.explore.locating
              : copy.spaces.useLocation}
          </button>
        ) : null}
      </div>

      {picks ? (
        <section aria-live="polite" className="px-5">
          {picks.length === 0 ? (
            <p className="rounded-2xl bg-warning-soft p-4 text-[14px] leading-5 text-warning-ink">
              {copy.spaces.noSeat}
            </p>
          ) : (
            <ol className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {picks.map((p, i) => (
                <li key={p.space.id}>
                  <Link
                    href={`/study/${p.space.id}`}
                    className={`flex items-center gap-3 rounded-2xl p-4 transition ${
                      i === 0
                        ? "bg-brand-soft hover:bg-brand-soft/70"
                        : "border border-line hover:border-ink-3"
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      {i === 0 ? (
                        <span className="mb-0.5 block text-[12px] font-semibold tracking-wide text-brand-deep uppercase">
                          {copy.spaces.bestPick}
                        </span>
                      ) : null}
                      <span className="block truncate text-[16px] font-semibold">
                        {p.space.name}
                      </span>
                      <span className="block text-[13px] text-ink-2">
                        {p.space.buildingCode} · {p.space.floor} ·{" "}
                        {copy.spaces.free(p.free)}
                        {p.minutes !== null
                          ? ` · ${copy.spaces.walk(p.minutes)}`
                          : ""}
                      </span>
                    </span>
                    <ChevronRight
                      aria-hidden
                      size={18}
                      className="text-ink-3"
                    />
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
        <div className="scrollbar-none flex gap-2 overflow-x-auto px-5">
          <Chip
            active={showFilters || activeCount > 0}
            onClick={() => setShowFilters((v) => !v)}
          >
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal aria-hidden size={14} />
              {copy.spaces.filters}
              {activeCount ? ` (${activeCount})` : ""}
            </span>
          </Chip>
          {(["silent", "quiet", "noisy"] as Noise[]).map((n) => (
            <Chip
              key={n}
              active={filters.noise === n}
              onClick={() => update({ noise: filters.noise === n ? null : n })}
            >
              {copy.spaces.noise[n]}
            </Chip>
          ))}
          <Chip
            active={filters.favouritesOnly}
            onClick={() => update({ favouritesOnly: !filters.favouritesOnly })}
          >
            <span className="flex items-center gap-1">
              <Star aria-hidden size={13} />
              {copy.spaces.favourites}
            </span>
          </Chip>
        </div>

        {showFilters ? (
          <div className="mx-5 grid gap-3 rounded-2xl bg-mist p-4">
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold text-ink-2">
                {copy.spaces.typeLabel}
              </legend>
              <div className="flex flex-wrap gap-2">
                {(["study", "project", "all"] as const).map((k) => (
                  <Chip
                    key={k}
                    active={filters.kind === k}
                    onClick={() => update({ kind: k })}
                  >
                    {copy.spaces.kinds[k]}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-[13px] font-semibold text-ink-2">
                {copy.spaces.needLabel}
              </legend>
              <div className="flex flex-wrap gap-2">
                {NEEDS.map((n) => (
                  <Chip
                    key={n}
                    active={filters.need.includes(n)}
                    onClick={() =>
                      update({
                        need: filters.need.includes(n)
                          ? filters.need.filter((x) => x !== n)
                          : [...filters.need, n],
                      })
                    }
                  >
                    {copy.spaces.facility[n]}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <label className="grid gap-1.5">
              <span className="text-[13px] font-semibold text-ink-2">
                {copy.spaces.buildingLabel}
              </span>
              <select
                value={filters.building ?? ""}
                onChange={(e) => update({ building: e.target.value || null })}
                className="h-11 rounded-xl border border-line bg-paper px-3 text-[15px]"
              >
                <option value="">{copy.spaces.anyBuilding}</option>
                {spaceBuildings.map((b) => (
                  <option key={b.number} value={b.number}>
                    {b.code} · {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between gap-3 text-[15px]">
              {copy.spaces.openNow}
              <input
                type="checkbox"
                checked={filters.openNow}
                onChange={(e) => update({ openNow: e.target.checked })}
                className="size-5 accent-navy"
              />
            </label>
            {activeCount ? (
              <button
                type="button"
                onClick={() =>
                  update({ ...DEFAULT_FILTERS, noise: filters.noise })
                }
                className="justify-self-start text-[13px] font-semibold text-brand-deep hover:underline"
              >
                {copy.spaces.reset}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between px-5">
        <p
          role="status"
          className="text-[13px] font-semibold tracking-wide text-ink-2 uppercase"
        >
          {rows ? copy.spaces.count(rows.length) : copy.common.loading}
        </p>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          <span className="sr-only">{copy.spaces.sortLabel}</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="h-9 rounded-full border border-line bg-paper px-3 text-[13px] font-medium text-ink"
          >
            <option value="best">{copy.spaces.sort.best}</option>
            <option value="near" disabled={!you}>
              {copy.spaces.sort.near}
            </option>
            <option value="seats">{copy.spaces.sort.seats}</option>
          </select>
        </label>
      </div>

      <ul
        role="list"
        className="grid grid-cols-[minmax(0,1fr)] gap-2 px-5 pb-6"
      >
        {!rows
          ? Array.from({ length: 6 }, (_, i) => (
              <li key={i}>
                <Skeleton className="h-20 w-full rounded-(--radius-card)" />
              </li>
            ))
          : rows.slice(0, 120).map(({ space, occupancy, minutes }) => (
              <li
                key={space.id}
                className={`flex items-center gap-1 rounded-(--radius-card) border border-line pr-2 transition hover:border-ink-3 ${
                  occupancy.state === "closed" ? "bg-mist/60" : ""
                }`}
              >
                <Link
                  href={`/study/${space.id}`}
                  className="min-w-0 flex-1 rounded-(--radius-card) py-3 pl-4"
                >
                  <span className="block truncate text-[15px] font-semibold">
                    {space.name}
                  </span>
                  <span className="block truncate text-[13px] text-ink-2">
                    {space.buildingCode} · {space.floor} ·{" "}
                    {copy.spaces.noise[space.noise]} ·{" "}
                    {copy.common.seats(space.seats)}
                  </span>
                  <span className="mt-1 flex items-center gap-2">
                    <OccupancyTag occupancy={occupancy} />
                    <span className="text-[12px] text-ink-2">
                      {minutes !== null
                        ? copy.spaces.walk(minutes)
                        : occupancy.state === "closed" && time
                          ? spaceHoursLabel(space, time)
                          : ""}
                    </span>
                  </span>
                </Link>
                <FavouriteButton id={space.id} name={space.name} />
              </li>
            ))}
        {rows && rows.length === 0 ? (
          <li className="rounded-2xl bg-mist p-4 text-[14px] text-ink-2">
            {copy.spaces.none}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
