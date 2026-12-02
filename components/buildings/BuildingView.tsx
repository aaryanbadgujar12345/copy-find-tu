import { ArrowRight, DoorOpen, Layers, MapPin, Navigation } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IndoorSteps } from "@/components/buildings/IndoorSteps";
import { Directions } from "@/components/places/Directions";
import { PanelHeader, Section } from "@/components/ui/basics";
import {
  buildingByNumber,
  INDOOR_BUILDINGS,
  campusIndex,
  floorName,
  parseRoomCode,
  spotSlug,
  type IndexUnit,
} from "@/lib/campus-index";
import { copy } from "@/lib/copy";
import { getPlace } from "@/lib/data/catalog";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Where a spot is inside a building: a room code or a named space. */
function findSpot(number: string, spot: string | undefined) {
  if (!spot) return null;
  const decoded = decodeURIComponent(spot);
  const unit = campusIndex.units.find(
    (u) => u.building === number && spotSlug(u) === decoded,
  );
  if (unit) return { kind: "space" as const, unit };
  const parsed = parseRoomCode(decoded);
  if (parsed && parsed.building.number === number)
    return { kind: "code" as const, parsed };
  return null;
}

export function BuildingView({
  number,
  spot,
}: {
  number: string;
  spot?: string;
}) {
  const building = buildingByNumber(number);
  if (!building) notFound();
  const found = findSpot(building.number, spot);
  if (spot && !found) notFound();
  const place = building.place ? getPlace(building.place) : undefined;
  const title =
    found?.kind === "space"
      ? found.unit.name
      : found?.kind === "code"
        ? copy.building.room(found.parsed.code)
        : (place?.name ?? building.name);
  const indoorTarget = INDOOR_BUILDINGS.has(building.number)
    ? found?.kind === "code"
      ? (found.parsed.room?.code ?? null)
      : found?.kind === "space"
        ? found.unit.room
        : null
    : null;
  const named = campusIndex.units.filter(
    (u) => u.building === building.number && u.named,
  );
  const byFloor = new Map<string, IndexUnit[]>();
  for (const u of named) {
    const key = u.floor ?? "?";
    byFloor.set(key, [...(byFloor.get(key) ?? []), u]);
  }
  const floorOrder = (f: string) =>
    f === "K1" ? -1 : f === "T0" ? 0.5 : f === "T1" ? 1.5 : Number(f) || 0;
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${building.lat},${building.lon}`;

  return (
    <article>
      <PanelHeader
        title={title}
        back={spot ? `/buildings/${building.number}` : "/"}
      />
      <p className="px-5 text-[14px] text-ink-2">
        {spot ? `${place?.shortName ?? building.name} · ` : ""}
        {copy.building.number(building.number)}
        {building.nl && building.nl !== building.name && !spot
          ? ` · ${building.nl}`
          : ""}
      </p>

      {found ? (
        <Section>
          <div className="grid gap-2 rounded-2xl bg-brand-soft p-4">
            {found.kind === "code" ? (
              <>
                <Fact icon={<Layers size={16} />}>
                  {found.parsed.floor
                    ? floorName(found.parsed.floor)
                    : copy.building.floorUnknown}
                  {found.parsed.room?.wing
                    ? ` · ${copy.building.wing(found.parsed.room.wing)}`
                    : ""}
                </Fact>
                {found.parsed.room?.in ? (
                  <Fact icon={<DoorOpen size={16} />}>
                    {copy.building.partOf(found.parsed.room.in)}
                  </Fact>
                ) : null}
                {!found.parsed.room ? (
                  <p className="text-[13px] leading-5 text-ink-2">
                    {building.indoor
                      ? copy.building.codeNotFound
                      : copy.building.noFloorPlan}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <Fact icon={<Layers size={16} />}>
                  {found.unit.floor
                    ? copy.building.enterOn(floorName(found.unit.floor))
                    : copy.building.floorUnknown}
                </Fact>
                {found.unit.typeName && found.unit.named ? (
                  <Fact icon={<DoorOpen size={16} />}>
                    {found.unit.typeName}
                  </Fact>
                ) : null}
                {found.unit.nl && found.unit.nl !== found.unit.name ? (
                  <p className="text-[13px] text-ink-2">
                    {copy.building.dutch(found.unit.nl)}
                  </p>
                ) : null}
              </>
            )}
          </div>
        </Section>
      ) : null}

      {indoorTarget ? (
        <Section title={copy.indoor.title}>
          <IndoorSteps building={building.number} target={indoorTarget} />
        </Section>
      ) : null}

      <Section title={copy.place.gettingThere}>
        {place ? (
          <>
            {spot ? (
              <p className="text-[14px] leading-5 text-ink-2">
                {copy.building.walkToBuilding(place.shortName)}
              </p>
            ) : null}
            <Directions placeId={place.id} />
          </>
        ) : (
          <a
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 text-[14px] font-semibold text-brand-deep hover:underline"
          >
            <Navigation aria-hidden size={16} />
            {copy.common.openInMaps}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </Section>

      {place && !spot ? (
        <Section>
          <Link
            href={`/places/${place.id}`}
            className="flex items-center justify-between rounded-2xl border border-line px-4 py-3 text-[15px] font-medium hover:border-ink-3"
          >
            {copy.building.placePage(place.shortName)}
            <ArrowRight aria-hidden size={16} />
          </Link>
        </Section>
      ) : null}

      {!spot && named.length > 0 ? (
        <Section title={copy.building.inside(named.length)}>
          <div className="grid gap-1">
            {[...byFloor.entries()]
              .sort(([a], [b]) => floorOrder(a) - floorOrder(b))
              .map(([floor, units]) => (
                <details key={floor} className="group rounded-2xl">
                  <summary className="flex cursor-pointer list-none items-center justify-between rounded-xl px-2 py-2 text-[15px] font-medium hover:bg-mist [&::-webkit-details-marker]:hidden">
                    {floor === "?"
                      ? copy.building.floorUnknown
                      : floorName(floor)}
                    <span className="text-[13px] font-normal text-ink-2">
                      {units.length}
                    </span>
                  </summary>
                  <ul role="list" className="pb-2">
                    {units.map((u) => (
                      <li key={spotSlug(u)}>
                        <Link
                          href={`/buildings/${building.number}/${spotSlug(u)}`}
                          className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-[14px] hover:bg-mist"
                        >
                          <MapPin
                            aria-hidden
                            size={14}
                            className="text-ink-3"
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {u.name}
                          </span>
                          <span className="text-[12px] text-ink-2">
                            {u.typeName}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
          </div>
        </Section>
      ) : null}

      {!spot ? (
        <Section title={copy.place.about}>
          {building.address ? (
            <p className="text-[15px]">{building.address}</p>
          ) : null}
          {building.nicknames.length ? (
            <p className="mt-1 text-[14px] text-ink-2">
              {copy.building.alsoCalled(building.nicknames.join(", "))}
            </p>
          ) : null}
          {building.hours ? (
            <dl className="mt-3 grid grid-cols-[3rem_1fr] gap-y-1 text-[14px]">
              {building.hours.map((h, i) => (
                <div key={DAYS[i]} className="contents">
                  <dt className="text-ink-2">{DAYS[i]}</dt>
                  <dd>{h ?? copy.building.notListed}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </Section>
      ) : null}

      <p className="px-5 pt-2 pb-6 text-[12px] leading-5 text-ink-2">
        {copy.building.credit}{" "}
        <a
          href="https://inclusivecampusmap.bk.tudelft.nl"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          Inclusive 3D Campus Map
        </a>
        .
      </p>
    </article>
  );
}

function Fact({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <p className="flex items-center gap-2 text-[15px] font-medium text-navy">
      <span aria-hidden className="text-brand-deep">
        {icon}
      </span>
      {children}
    </p>
  );
}
