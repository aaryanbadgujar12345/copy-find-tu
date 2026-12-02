"use client";

import {
  Armchair,
  Building2,
  CalendarDays,
  DoorOpen,
  GraduationCap,
  LocateFixed,
  MapPin,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { ScenePoint } from "@/data/types";
import { PlaceStatus } from "@/components/places/PlaceStatus";
import {
  ChipLink,
  EmptyState,
  IconTile,
  RowLink,
  Section,
} from "@/components/ui/basics";
import { Notices } from "@/components/ui/Notices";
import { PlaceIcon } from "@/components/ui/PlaceIcon";
import { NextLectureTeaser } from "@/components/timetable/NextLectureTeaser";
import {
  CATEGORIES,
  isCategoryId,
  noticesFor,
  places,
} from "@/lib/data/catalog";
import { copy } from "@/lib/copy";
import { inScene, sceneOf, useNav } from "@/lib/navigation";
import { searchCampus, type Hit } from "@/lib/search";

const TASKS = [
  {
    href: "/timetable",
    title: copy.timetable.title,
    hint: copy.timetable.taskHint,
    Icon: GraduationCap,
  },
  {
    href: "/study",
    title: copy.explore.taskStudy,
    hint: copy.explore.taskStudyHint,
    Icon: Armchair,
  },
  {
    href: "/book",
    title: copy.explore.taskBook,
    hint: copy.explore.taskBookHint,
    Icon: CalendarDays,
  },
  {
    href: "/events",
    title: copy.explore.taskEvents,
    hint: copy.explore.taskEventsHint,
    Icon: Sparkles,
  },
];

export function ExploreView() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const category = params.get("category");
  const activeCategory = isCategoryId(category) ? category : null;

  function updateQuery(next: string) {
    setQuery(next);
    const search = new URLSearchParams();
    if (next.trim()) search.set("q", next);
    else if (activeCategory) search.set("category", activeCategory);
    const qs = search.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const navPosition = useNav((nav) => nav.position);
  const [fix, setFix] = useState<ScenePoint | null>(null);
  const [locating, setLocating] = useState<"idle" | "busy" | "off">("idle");
  const youRaw = navPosition ? sceneOf(navPosition) : fix;
  const you = youRaw && inScene(youRaw) ? youRaw : null;
  const results = searchCampus(query, you);

  function locate() {
    if (!("geolocation" in navigator)) return setLocating("off");
    setLocating("busy");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setFix(sceneOf({ lat: p.coords.latitude, lon: p.coords.longitude }));
        setLocating("idle");
      },
      () => setLocating("off"),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }
  const searching = query.trim().length > 0;
  const listed = activeCategory
    ? places.filter((place) => place.categories.includes(activeCategory))
    : places;

  return (
    <>
      <div
        data-drag
        className="sticky top-0 z-10 touch-none bg-linear-to-b from-paper from-85% to-paper/0 px-5 pt-1 pb-4 lg:pt-5"
      >
        <h1 className="sr-only">{copy.nav.explore}</h1>
        <label className="relative block">
          <span className="sr-only">{copy.explore.searchLabel}</span>
          <Search
            aria-hidden
            size={18}
            className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-2"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => updateQuery(event.target.value)}
            placeholder={copy.explore.searchPlaceholder}
            className="h-12 w-full rounded-[14px] bg-mist pr-11 pl-11 text-[16px] transition placeholder:text-ink-2 focus:bg-paper focus:shadow-[0_0_0_2px_var(--color-brand),0_4px_16px_rgb(15_26_36/0.08)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {searching ? (
            <button
              type="button"
              onClick={() => updateQuery("")}
              aria-label={copy.explore.clearSearch}
              className="absolute top-1.5 right-1.5 flex size-9 items-center justify-center rounded-full text-ink-2 hover:bg-line"
            >
              <X aria-hidden size={16} />
            </button>
          ) : null}
        </label>
        {searching ? null : (
          <nav
            aria-label={copy.explore.categories}
            className="-mx-5 mt-3 scrollbar-none flex gap-2 overflow-x-auto px-5"
          >
            {CATEGORIES.map(({ id, label }) => (
              <ChipLink
                key={id}
                href={activeCategory === id ? "/" : `/?category=${id}`}
                replace
                scroll={false}
                active={activeCategory === id}
              >
                {label}
              </ChipLink>
            ))}
          </nav>
        )}
      </div>

      {searching ? (
        <SearchResults
          query={query}
          results={results}
          locating={locating}
          onLocate={locate}
          onTry={updateQuery}
        />
      ) : (
        <>
          {activeCategory ? null : <Notices notices={noticesFor(null)} />}
          {activeCategory ? null : <NextLectureTeaser />}
          {activeCategory ? null : (
            <Section title={copy.explore.tasksTitle}>
              <ul role="list" className="grid grid-cols-2 gap-2">
                {TASKS.map(({ href, title, hint, Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      data-press
                      className="flex h-full flex-col gap-3 rounded-(--radius-card) bg-mist p-3.5 transition hover:bg-line active:bg-press"
                    >
                      <IconTile tone="brand">
                        <Icon size={20} strokeWidth={1.8} />
                      </IconTile>
                      <span>
                        <span className="block text-[15px] leading-5 font-semibold">
                          {title}
                        </span>
                        <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-2">
                          {hint}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section
            title={
              activeCategory
                ? copy.explore.count(listed.length)
                : copy.explore.allPlaces
            }
          >
            <ul role="list">
              {listed.map((place) => (
                <li key={place.id}>
                  <RowLink
                    href={`/places/${place.id}`}
                    title={place.name}
                    subtitle={<PlaceStatus placeId={place.id} />}
                    leading={
                      <IconTile>
                        <PlaceIcon id={place.id} />
                      </IconTile>
                    }
                  />
                </li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </>
  );
}

function HitIcon({ hit }: { hit: Hit }) {
  if (hit.placeId && (hit.kind === "place" || hit.kind === "room"))
    return <PlaceIcon id={hit.placeId} />;
  if (hit.kind === "room") return <Armchair size={20} strokeWidth={1.8} />;
  if (hit.kind === "building") return <Building2 size={20} strokeWidth={1.8} />;
  if (hit.kind === "code") return <DoorOpen size={20} strokeWidth={1.8} />;
  return <MapPin size={20} strokeWidth={1.8} />;
}

function SearchResults({
  query,
  results,
  locating,
  onLocate,
  onTry,
}: {
  query: string;
  results: ReturnType<typeof searchCampus>;
  locating: "idle" | "busy" | "off";
  onLocate: () => void;
  onTry: (q: string) => void;
}) {
  const { hits, near, needsLocation, corrected } = results;
  const status = (
    <p role="status" className="sr-only">
      {copy.explore.resultCount(hits.length)}
    </p>
  );
  const locationNote = needsLocation ? (
    <div className="mx-5 mb-1 flex items-center justify-between gap-3 rounded-2xl bg-brand-soft px-4 py-3">
      <p className="text-[14px] text-navy">
        {locating === "off" ? copy.explore.locationOff : copy.explore.nearYou}
      </p>
      {locating !== "off" ? (
        <button
          type="button"
          onClick={onLocate}
          disabled={locating === "busy"}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-paper px-3 text-[13px] font-semibold text-navy shadow-sm disabled:opacity-60"
        >
          <LocateFixed aria-hidden size={14} />
          {locating === "busy"
            ? copy.explore.locating
            : copy.explore.useLocation}
        </button>
      ) : null}
    </div>
  ) : null;

  if (hits.length === 0) {
    return (
      <>
        {status}
        {locationNote}
        <EmptyState
          icon={<Search size={22} />}
          title={copy.explore.noResults(query.trim())}
          body={copy.explore.noResultsHint}
        >
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {copy.explore.tries.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onTry(t)}
                className="rounded-full border border-line px-3 py-1.5 text-[13px] font-medium hover:border-ink-3"
              >
                {t}
              </button>
            ))}
          </div>
        </EmptyState>
      </>
    );
  }
  return (
    <>
      {status}
      {locationNote}
      <Section
        title={
          near
            ? near.label === "you"
              ? copy.explore.nearYou
              : copy.explore.nearPlace(near.label)
            : undefined
        }
      >
        {corrected ? (
          <p className="mb-2 text-[13px] text-ink-2">
            {copy.explore.corrected}
          </p>
        ) : null}
        <ul role="list">
          {hits.map((hit) => (
            <li key={hit.key}>
              <RowLink
                href={hit.href}
                title={hit.title}
                subtitle={
                  hit.kind === "place" ? (
                    <PlaceStatus placeId={hit.placeId!} />
                  ) : (
                    hit.subtitle
                  )
                }
                leading={
                  <IconTile>
                    <HitIcon hit={hit} />
                  </IconTile>
                }
                trailing={
                  hit.metres !== undefined ? (
                    <span className="shrink-0 text-[13px] font-medium text-ink-2 tabular-nums">
                      {copy.explore.metres(hit.metres)}
                    </span>
                  ) : undefined
                }
              />
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
