"use client";

import { OccupancyTag } from "@/components/ui/Occupancy";
import { useCampusTime } from "@/lib/campus-time";
import { copy } from "@/lib/copy";
import { getSpace, spaceHoursLabel, spaceOccupancy } from "@/lib/spaces";

/** How busy a space probably is now, and its hours today. */
export function SpaceLive({ id }: { id: string }) {
  const time = useCampusTime();
  const space = getSpace(id);
  if (!space) return null;
  const occupancy = time ? spaceOccupancy(space, time) : null;
  return (
    <div className="grid gap-1">
      <OccupancyTag occupancy={occupancy} />
      {occupancy?.state === "open" ? (
        <p className="text-[15px] font-semibold text-navy">
          {copy.spaces.free(occupancy.seats - occupancy.taken)}
        </p>
      ) : null}
      {time ? (
        <p className="text-[13px] text-ink-2">{spaceHoursLabel(space, time)}</p>
      ) : null}
    </div>
  );
}
