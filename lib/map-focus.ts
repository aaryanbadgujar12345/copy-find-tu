import type { PlaceId, ScenePoint } from "@/data/types";
import { getSpace } from "./space-data";
import {
  buildingByNumber,
  INDOOR_BUILDINGS,
  campusIndex,
  parseRoomCode,
  spotSlug,
} from "./campus-index";
import {
  bookableRooms,
  events,
  getRoom,
  isCategoryId,
  isPlaceId,
  places,
  studyPlaces,
} from "./data/catalog";
import { lectureForMap } from "./data/timetable";
import { locateLecture } from "./timetable/locate";

export interface MapFocus {
  selected: PlaceId | null;
  /** Places to keep bright. `null` keeps every place bright. */
  highlighted: PlaceId[] | null;
  showRoute: boolean;
  /** A building or a room without its own place: a pin on the map. */
  pin?: { at: ScenePoint; label: string } | null;
  /** Show this building's floors, with a route to `target` (a room code). */
  indoor?: { building: string; target: string | null } | null;
}

const unique = (ids: PlaceId[]) => [...new Set(ids)];

/** What the campus shows for a URL. The URL is the only source, so back and links just work. */
export function mapFocus(pathname: string, params: URLSearchParams): MapFocus {
  const parts = pathname.split("/").filter(Boolean);

  if (parts[0] === "places" && parts[1] && isPlaceId(parts[1])) {
    return { selected: parts[1], highlighted: null, showRoute: true };
  }
  if (parts[0] === "buildings" && parts[1]) {
    const building = buildingByNumber(parts[1]);
    if (building) {
      const spot = parts[2] ? decodeURIComponent(parts[2]) : null;
      const unit = spot
        ? campusIndex.units.find(
            (u) => u.building === building.number && spotSlug(u) === spot,
          )
        : undefined;
      const room = spot && !unit ? parseRoomCode(spot)?.room : undefined;
      const at = unit?.at ?? room?.at ?? (building.place ? null : building.at);
      return {
        selected: building.place,
        highlighted: null,
        showRoute: false,
        // Inside, the floor plan marks the room itself.
        pin:
          at && !(INDOOR_BUILDINGS.has(building.number) && (room || unit?.room))
            ? {
                at,
                label:
                  unit?.name ??
                  (room ? room.code : building.short || building.name),
              }
            : null,
        indoor: INDOOR_BUILDINGS.has(building.number)
          ? {
              building: building.number,
              target: room?.code ?? unit?.room ?? null,
            }
          : null,
      };
    }
  }
  if (parts[0] === "book" && parts[1] && parts[1] !== "sent") {
    const room = getRoom(parts[1]);
    if (room)
      return { selected: room.placeId, highlighted: null, showRoute: true };
  }
  if (parts.length === 0) {
    const category = params.get("category");
    if (isCategoryId(category)) {
      return {
        selected: null,
        highlighted: places
          .filter((place) => place.categories.includes(category))
          .map((place) => place.id),
        showRoute: false,
      };
    }
  }
  if (parts[0] === "study" && parts[1] && parts[1] !== "recommend") {
    const space = getSpace(parts[1]);
    if (space) {
      return {
        selected: buildingByNumber(space.building)?.place ?? null,
        highlighted: null,
        showRoute: false,
        pin: { at: space.at, label: space.name },
      };
    }
  }
  if (parts[0] === "timetable") {
    const lecture = lectureForMap(params.get("lecture"));
    const where = lecture ? locateLecture(lecture.location) : null;
    if (where?.building) {
      return {
        selected: where.building.place,
        highlighted: null,
        showRoute: !!where.building.place,
        pin:
          where.spot || !where.building.place
            ? {
                at: where.spot?.at ?? where.building.at,
                label: where.spot?.name ?? where.building.name,
              }
            : null,
      };
    }
  }
  if (parts[0] === "study") {
    return {
      selected: null,
      highlighted: studyPlaces.map((place) => place.id),
      showRoute: false,
    };
  }
  if (parts[0] === "book" || parts[0] === "booking") {
    return {
      selected: null,
      highlighted: unique(bookableRooms.map((room) => room.placeId)),
      showRoute: false,
    };
  }
  if (parts[0] === "events") {
    return {
      selected: null,
      highlighted: unique(events.map((event) => event.placeId)),
      showRoute: false,
    };
  }
  return { selected: null, highlighted: null, showRoute: false };
}
