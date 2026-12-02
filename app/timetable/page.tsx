import type { Metadata } from "next";
import { Suspense } from "react";
import { TimetableView } from "@/components/timetable/TimetableView";
import { PanelHeader } from "@/components/ui/basics";
import { copy } from "@/lib/copy";

export const metadata: Metadata = { title: copy.timetable.title };

export default function TimetablePage() {
  return (
    <>
      <PanelHeader title={copy.timetable.title} back="/" />
      <Suspense>
        <TimetableView />
      </Suspense>
    </>
  );
}
