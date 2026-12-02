import type { Metadata } from "next";
import { Suspense } from "react";
import { BuildingView } from "@/components/buildings/BuildingView";
import { buildingByNumber, campusIndex } from "@/lib/campus-index";

export function generateStaticParams() {
  return campusIndex.buildings.map((b) => ({ number: b.number }));
}

export async function generateMetadata({
  params,
}: PageProps<"/buildings/[number]">): Promise<Metadata> {
  const { number } = await params;
  return { title: buildingByNumber(number)?.name };
}

export default function BuildingPage({
  params,
}: PageProps<"/buildings/[number]">) {
  return (
    <Suspense>
      <Content params={params} />
    </Suspense>
  );
}

async function Content({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  return <BuildingView number={number} />;
}
