import type { Metadata } from "next";
import { Suspense } from "react";
import { StudyView } from "@/components/study/StudyView";
import { PanelHeader } from "@/components/ui/basics";
import { copy } from "@/lib/copy";

export const metadata: Metadata = { title: copy.study.title };

export default function StudyPage() {
  return (
    <>
      <PanelHeader title={copy.study.title} />
      <p className="-mt-1 mb-3 px-5 text-[14px] text-ink-2">
        {copy.study.intro}
      </p>
      <Suspense>
        <StudyView />
      </Suspense>
    </>
  );
}
