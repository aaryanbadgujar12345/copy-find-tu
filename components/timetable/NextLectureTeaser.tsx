"use client";

import { ChevronRight, GraduationCap } from "lucide-react";
import Link from "next/link";
import { IconTile, Section } from "@/components/ui/basics";
import { formatDay, formatTime, useCampusTime } from "@/lib/campus-time";
import { copy } from "@/lib/copy";
import { nextLecture, useTimetable } from "@/lib/data/timetable";
import { locateLecture } from "@/lib/timetable/locate";

/** The next lecture on Explore, once a timetable is added. */
export function NextLectureTeaser() {
  const timetable = useTimetable();
  const now = useCampusTime();
  if (!timetable || !now) return null;
  const lecture = nextLecture(timetable.lectures, now);
  if (!lecture) return null;
  const where = locateLecture(lecture.location);
  const today = lecture.date === now.date;
  const onNow = today && lecture.start <= now.minutes;
  const placeText = where.label ?? lecture.location;

  return (
    <Section title={onNow ? copy.timetable.now : copy.timetable.next}>
      <Link
        href={`/timetable?lecture=${lecture.id}`}
        className="flex items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3 transition-colors hover:bg-[#d3f1fb]"
      >
        <IconTile tone="brand">
          <GraduationCap size={20} strokeWidth={1.8} />
        </IconTile>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold">
            {lecture.title}
          </span>
          <span className="block truncate text-[13px] text-ink-2">
            {[
              `${formatDay(lecture.date, now.date)} ${formatTime(lecture.start)}`,
              placeText,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {today && !onNow ? (
            <span className="block text-[13px] font-medium text-navy">
              {copy.timetable.startsIn(lecture.start - now.minutes)}
            </span>
          ) : null}
        </span>
        <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-3" />
      </Link>
    </Section>
  );
}
