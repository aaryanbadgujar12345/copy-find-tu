import type { Lecture } from "@/data/types";
import { addDays, campusTime, weekdayOf } from "@/lib/campus-time";
import { sortLectures } from "@/lib/timetable/ics";
import { readStored, useStored, writeStored } from "./storage";

const KEY = "timetable";

export interface StoredTimetable {
  /** Where it came from, like the file name. */
  source: string;
  importedAt: number;
  lectures: Lecture[];
}

/** `false`: nothing imported. `null` while prerendering. */
export function useTimetable(): StoredTimetable | false | null {
  return useStored<StoredTimetable | false>(KEY, false);
}

export function saveTimetable(source: string, lectures: Lecture[]) {
  writeStored<StoredTimetable>(KEY, {
    source,
    importedAt: Date.now(),
    lectures: sortLectures(lectures),
  });
}

export function clearTimetable() {
  writeStored<StoredTimetable | false>(KEY, false);
}

/** The lecture that's on now, or the next one to start. */
export function nextLecture(
  lectures: Lecture[],
  now: { date: string; minutes: number },
): Lecture | null {
  return upcomingLectures(lectures, now)[0] ?? null;
}

export function upcomingLectures(
  lectures: Lecture[],
  now: { date: string; minutes: number },
): Lecture[] {
  return lectures.filter(
    (lecture) =>
      lecture.date > now.date ||
      (lecture.date === now.date && lecture.end > now.minutes),
  );
}

/** For the map, which reads the URL and this store but no React state. */
export function lectureForMap(id: string | null): Lecture | null {
  const stored = readStored<StoredTimetable | false>(KEY, false);
  if (!stored) return null;
  if (id) return stored.lectures.find((lecture) => lecture.id === id) ?? null;
  return nextLecture(stored.lectures, campusTime(Date.now()));
}

const SLOTS = [
  { start: 8 * 60 + 45, end: 10 * 60 + 30 },
  { start: 10 * 60 + 45, end: 12 * 60 + 30 },
  { start: 13 * 60 + 45, end: 15 * 60 + 30 },
  { start: 15 * 60 + 45, end: 17 * 60 + 30 },
];

/** Invented lectures for the next two weeks, so the feature can be tried without a real timetable. */
const EXAMPLE_WEEK: { title: string; location: string; slot: number }[][] = [
  [
    {
      title: "Calculus",
      location: "Lecture hall A - Aula (Building 20)",
      slot: 0,
    },
    {
      title: "Programming",
      location: "Lecture hall 1 - EEMCS (Building 36)",
      slot: 2,
    },
  ],
  [
    { title: "Linear algebra", location: "Hall 2 - Pulse", slot: 1 },
    {
      title: "Project workshop",
      location: "Room 3 - Flux (Building 39)",
      slot: 3,
    },
  ],
  [
    {
      title: "Calculus",
      location: "Lecture hall A - Aula (Building 20)",
      slot: 0,
    },
    {
      title: "Design studio",
      location: "Studio - BK City (Building 8)",
      slot: 2,
    },
  ],
  [
    { title: "Programming", location: "Hall B - Echo", slot: 1 },
    { title: "Physics", location: "Lecture hall - Building 22", slot: 2 },
  ],
  [
    { title: "Linear algebra", location: "Hall 2 - Pulse", slot: 0 },
    {
      title: "Study skills",
      location: "Room 1 - Library (Building 21)",
      slot: 1,
    },
  ],
];

export function exampleLectures(today: string): Lecture[] {
  const lectures: Lecture[] = [];
  for (let day = 0; day < 14; day++) {
    const date = addDays(today, day);
    const weekday = weekdayOf(date);
    for (const item of EXAMPLE_WEEK[weekday] ?? []) {
      const slot = SLOTS[item.slot];
      lectures.push({
        id: `example-${date}-${item.slot}`,
        title: item.title,
        date,
        start: slot.start,
        end: slot.end,
        location: item.location,
      });
    }
  }
  return lectures;
}
