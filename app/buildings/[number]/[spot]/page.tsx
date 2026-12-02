import type { Metadata } from "next";
import { Suspense } from "react";
import { BuildingView } from "@/components/buildings/BuildingView";
import { campusIndex } from "@/lib/campus-index";
import { spotSlug } from "@/lib/campus-index";

export function generateStaticParams() {
  return [
    ...campusIndex.units.map((u) => ({
      number: u.building,
      spot: spotSlug(u),
    })),
    ...campusIndex.rooms.map((r) => ({ number: r.building, spot: r.code })),
  ];
}

export async function generateMetadata({
  params,
}: PageProps<"/buildings/[number]/[spot]">): Promise<Metadata> {
  const { spot } = await params;
  const unit = campusIndex.units.find((u) => spotSlug(u) === spot);
  return { title: unit?.name ?? `Room ${decodeURIComponent(spot)}` };
}

export default function SpotPage({
  params,
}: PageProps<"/buildings/[number]/[spot]">) {
  return (
    <Suspense>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({
  params,
}: {
  params: Promise<{ number: string; spot: string }>;
}) {
  const { number, spot } = await params;
  return <BuildingView number={number} spot={spot} />;
}
