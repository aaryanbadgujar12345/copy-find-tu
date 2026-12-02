import { Check, ExternalLink, Navigation } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Directions } from "@/components/places/Directions";
import { SpaceLive } from "@/components/study/SpaceLive";
import { FavouriteButton } from "@/components/study/StudyView";
import { PanelHeader, Section, buttonStyles } from "@/components/ui/basics";
import { buildingByNumber } from "@/lib/campus-index";
import { copy } from "@/lib/copy";
import {
  getSpace,
  spaceHoursTable,
  spaces,
  spacesRetrieved,
  type Facility,
} from "@/lib/space-data";

export function generateStaticParams() {
  return spaces.map((s) => ({ space: s.id }));
}

export async function generateMetadata({
  params,
}: PageProps<"/study/[space]">): Promise<Metadata> {
  const { space } = await params;
  const s = getSpace(space);
  return { title: s ? `${s.name}, ${s.buildingCode}` : undefined };
}

export default function SpacePage({ params }: PageProps<"/study/[space]">) {
  return (
    <Suspense>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ space: string }> }) {
  const { space: id } = await params;
  const space = getSpace(id);
  if (!space) notFound();
  const building = buildingByNumber(space.building);
  const facilities = (Object.keys(space.has) as Facility[]).filter(
    (k) => space.has[k],
  );
  const maps = `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${space.lat},${space.lon}`;

  return (
    <article>
      <PanelHeader title={space.name} back="/study">
        <FavouriteButton id={space.id} name={space.name} />
      </PanelHeader>
      <p className="px-5 text-[14px] text-ink-2">
        <Link
          href={`/buildings/${space.building}`}
          className="font-medium text-ink hover:underline"
        >
          {space.buildingName}
        </Link>{" "}
        · {space.floor}
        {space.room ? ` · ${copy.spaces.room(space.room)}` : ""}
      </p>

      <Section>
        <div className="grid gap-3 rounded-2xl bg-brand-soft p-4">
          <SpaceLive id={space.id} />
          <p className="text-[14px] text-navy">
            {copy.spaces.kindName[space.kind]} ·{" "}
            {copy.spaces.noise[space.noise]} · {copy.common.seats(space.seats)}
          </p>
        </div>
      </Section>

      <Section title={copy.place.gettingThere}>
        {building?.place ? (
          <Directions placeId={building.place} />
        ) : (
          <a
            href={maps}
            target="_blank"
            rel="noreferrer"
            className={buttonStyles.primary}
          >
            <Navigation aria-hidden size={18} />
            {copy.common.openInMaps}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </Section>

      {facilities.length ? (
        <Section title={copy.spaces.facilities}>
          <ul role="list" className="grid grid-cols-2 gap-2">
            {facilities.map((f) => (
              <li key={f} className="flex items-center gap-2 text-[14px]">
                <Check aria-hidden size={16} className="text-quiet" />
                {copy.spaces.facility[f]}
              </li>
            ))}
          </ul>
          {space.note ? (
            <p className="mt-3 text-[14px] leading-5 text-ink-2">
              {space.note}
            </p>
          ) : null}
        </Section>
      ) : null}

      <Section title={copy.spaces.hours}>
        <dl className="grid grid-cols-[6rem_1fr] gap-y-1 text-[14px]">
          {spaceHoursTable(space).map((row) => (
            <div key={row.days} className="contents">
              <dt className="text-ink-2">{row.days}</dt>
              <dd>{row.hours}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section>
        <a
          href={space.link}
          target="_blank"
          rel="noreferrer"
          className={
            space.kind === "project"
              ? buttonStyles.primary
              : buttonStyles.secondary
          }
        >
          {space.kind === "project"
            ? copy.spaces.bookOnSpacefinder
            : copy.spaces.onSpacefinder}
          <ExternalLink aria-hidden size={16} />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
        <p className="mt-4 text-[12px] leading-5 text-ink-2">
          {copy.spaces.source(spacesRetrieved)}
        </p>
      </Section>
    </article>
  );
}
