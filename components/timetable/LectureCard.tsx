"use client";

import { Clock, DoorOpen, MapPin, Navigation } from "lucide-react";
import Link from "next/link";
import { Directions } from "@/components/places/Directions";
import { buttonStyles } from "@/components/ui/basics";
import type { Lecture } from "@/data/types";
import { formatDay, formatTime, type CampusTime } from "@/lib/campus-time";
import { copy } from "@/lib/copy";
import { getPlace } from "@/lib/data/catalog";
import { legTo, useNav } from "@/lib/navigation";
import { locateLecture } from "@/lib/timetable/locate";

/** One lecture with where it is, when to leave and directions there. */
export function LectureCard({
  lecture,
  now,
  label,
}: {
  lecture: Lecture;
  now: CampusTime;
  label: string;
}) {
  const where = locateLecture(lecture.location);
  const place = where.placeId ? getPlace(where.placeId) : null;
  const buildingName = place?.name ?? where.building?.name ?? null;
  const searchUrl =
    !where.building && lecture.location.trim()
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`TU Delft ${lecture.location.split(/\n|,/)[0]}`)}`
      : null;
  const today = lecture.date === now.date;
  const onNow = today && lecture.start <= now.minutes;

  return (
    <div className="rounded-(--radius-card) bg-mist p-4">
      <p className="text-[12px] font-semibold tracking-wide text-brand-deep uppercase">
        {onNow ? copy.timetable.now : label}
      </p>
      <h2 className="mt-1 text-[19px] leading-6 font-semibold text-balance">
        {lecture.title}
      </h2>
      <p className="mt-2 flex items-center gap-2 text-[14px] text-ink-2">
        <Clock aria-hidden size={16} className="shrink-0" />
        {copy.timetable.time(
          formatDay(lecture.date, now.date),
          formatTime(lecture.start),
          formatTime(lecture.end),
        )}
      </p>
      <p className="mt-1 flex items-start gap-2 text-[14px] text-ink-2">
        <MapPin aria-hidden size={16} className="mt-0.5 shrink-0" />
        <span className="whitespace-pre-line">
          {lecture.location || copy.timetable.noLocation}
          {buildingName ? (
            <span className="block text-ink">
              {buildingName}
              {where.building
                ? ` · ${copy.timetable.building(where.building.number)}`
                : ""}
            </span>
          ) : null}
        </span>
      </p>
      {today ? (
        <p className="mt-2 text-[15px] font-semibold text-navy">
          {onNow
            ? copy.timetable.endsIn(lecture.end - now.minutes)
            : copy.timetable.startsIn(lecture.start - now.minutes)}
        </p>
      ) : null}

      {where.placeId ? (
        <>
          {today && !onNow ? (
            <LeaveBy lecture={lecture} now={now} placeId={where.placeId} />
          ) : null}
          <Directions placeId={where.placeId} />
          {where.spot && where.href ? (
            <Link
              href={where.href}
              className={`${buttonStyles.quiet} mt-1 justify-self-start`}
            >
              <DoorOpen aria-hidden size={18} />
              {copy.timetable.findRoom(where.spot.name)}
            </Link>
          ) : null}
        </>
      ) : where.building && where.href ? (
        <Link
          href={where.href}
          className={`${buttonStyles.primary} mt-4 w-full`}
        >
          <Navigation aria-hidden size={18} />
          {copy.timetable.directionsTo(where.building.short)}
        </Link>
      ) : searchUrl ? (
        <div className="mt-4 grid gap-2">
          <p className="text-[13px] leading-5 text-ink-2">
            {copy.timetable.offMap}
          </p>
          <a
            href={searchUrl}
            target="_blank"
            rel="noreferrer"
            className={`${buttonStyles.primary} justify-self-start`}
          >
            <Navigation aria-hidden size={18} />
            {copy.timetable.findInMaps}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      ) : null}
    </div>
  );
}

/** Once directions know where the student is, say when to set off. */
function LeaveBy({
  lecture,
  now,
  placeId,
}: {
  lecture: Lecture;
  now: CampusTime;
  placeId: NonNullable<ReturnType<typeof locateLecture>["placeId"]>;
}) {
  const nav = useNav((state) => state);
  if (nav.target !== placeId || !nav.position) return null;
  const leg = legTo(nav.position, placeId, nav.route);
  if (leg.arrived) return null;
  const leaveAt = lecture.start - leg.minutes;
  return (
    <p className="mt-2 rounded-2xl bg-mist px-3 py-2 text-[14px] font-medium">
      {leaveAt < now.minutes
        ? copy.timetable.late
        : copy.timetable.leaveBy(formatTime(leaveAt))}
    </p>
  );
}
