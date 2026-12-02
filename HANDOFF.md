# Handoff

Left: ~3 hours of agent work, plus 8 items waiting on people · updated 2026-11-25
Status: ⬜ open · 🟡 in progress · ✅ done

## Next

- ⬜ **Review the prototype** on phone and desktop: `pnpm dev`, then the flows in [README.md](README.md#try-it). Owner: you.
- ⬜ **Still image for devices without WebGL** · ~30 min. The spec asks for a still of the campus; today they get a short message instead. Owner: agent.
- ⬜ **`ui-review` pass** on the main screens · ~1h. Owner: agent.
- ⬜ **Rebuild the campus model** with `pnpm build:campus` on a machine with internet. The box now reaches south to 51.9865, so Aerospace Engineering, The Fellowship and the rest of south campus get 3D buildings; today the scene stops just south of X and only the campus outline continues. Until then, `node scripts/campus/patch-glb.mjs` was used to split campus and city buildings and add Flux offline. Owner: agent.
- 🟡 **Walking routes from your location.** `pnpm build:campus` now also writes `public/campus/paths.json`, the campus footpath network, and directions follow it. Until the model is rebuilt, directions fall back to a dashed straight line. Owner: you (run the rebuild).

## Open questions

- ⬜ **TU Delft brand use.** Can this prototype use the TU Delft name, flame logo and cyan, and who signs off? The app uses the cyan and the name, no logo. Owner: you.
- ⬜ **Booking email domains.** Assumed `@tudelft.nl` and `@student.tudelft.nl`. Owner: you.
- ⬜ **Product name.** `find-tu` is a working name. Renaming also renames the GitHub repo. Owner: you.
- ⬜ **Services desk location.** Pinned to the OSM point "Education & Student Affairs", which has no building of its own. Is that the desk students actually visit? Owner: you.
- ⬜ **Science Centre building.** The OSM point sits in the building OSM calls "Bouwcampus" (Van der Burghweg 1). Confirm it's the right one. Owner: you.
- ⬜ **Hosting.** Which Vercel project and team for previews? Owner: you.
- ⬜ **Flux height and hours.** Flux isn't in 3DBAG yet, so it's drawn from its OSM footprint as a 12 m block ([TBC: real roof height]). Its opening hours aren't published, so the app says "Opening hours not listed". Owner: you.

## Placeholder content

Invented for the mocks. Replace before anyone outside the team sees it.

- Rooms, seats, facilities, floors and directions in Library, Pulse and Echo (`data/rooms.ts`).
- Room photos: illustrations stand in for real photos.
- Opening hours and summaries for all 15 places (`data/places.ts`).
- The example timetable on My timetable (`lib/data/timetable.ts`): courses, halls and slot times are invented.
- Events, FAQ entries and notices (`data/content.ts`). Events now have fixed dates (26 Nov to 11 Dec 2026) and no "More info" link until there's a real page; the Events screen says they're examples. After 11 Dec the list is empty.
- Occupancy is an estimate from the hour of day and the day of the week, labelled as one in the app. Other people's bookings are generated per room and day.

## Verify

Built and checked in headless Chrome. Still needs a real device:

- ⬜ **Phone gestures** · on an iPhone and an Android: drag the sheet between its three heights, pan with one finger, pinch and rotate with two → the map moves, the page doesn't. Owner: you.
- ⬜ **Directions from my location** · on campus, a place → Directions from my location → allow location → a blue dot, a line to the building, distance and minutes that update as you walk, "You've arrived" within 30 m. Open route in Google Maps → walking directions from where you are. Owner: you.
- ⬜ **Screen reader** · VoiceOver on iPhone and NVDA on Windows: skip link, search results are announced, busy levels read as "Busy, estimate", directions updates are announced. Owner: you.
- ⬜ **My timetable** · export your own timetable from MyTimetable as .ics → My timetable → Pick an .ics file → your next lecture shows with its building, the camera flies there, Directions from my location gives a walk and "Leave by". Lectures in buildings not on the map (3mE, CiTG and others) open Google Maps. Check room codes and location text in a real export match. Owner: you.
- ⬜ **Closest to me** · on campus, Recommend → Silent → Closest to me → allow location → rooms with distances. Off campus it should say so. Owner: you.
- ⬜ **Share** · on a phone, a room → Share → the system share sheet opens. Owner: you.
- ⬜ **Frame rate** · scroll and pan the campus on a mid-range Android → smooth, no stutter. Owner: you.

## Search index and indoor data

`data/campus-index.json` holds every campus building, the named spaces inside
them and BK City's 694 room codes. It comes from the Inclusive 3D Campus Map of
TU Delft (MIT licence). To refresh it, download their files into
`scripts/.cache/indoor` and run `pnpm build:index`:

```
cd scripts/.cache/indoor
for f in geometry.glb attributes.city.json info_pane-hierarchy.json children_units-order.json thematic_codelist-definition.json thematic_codelist-hierarchy.json; do
  curl -fL --connect-timeout 20 -o "$f" "https://inclusivecampusmap.bk.tudelft.nl/assets/threejs/buildings/$f"
done
```

Search (`lib/search.ts`) handles typos, Dutch and everyday words, nicknames
like EWI, room codes (`08.01.02.110`, `36 01 230`, `EWI 01.230`), and
"near me" / "near the library" sorting. Buildings and rooms open at
`/buildings/[number]` and `/buildings/[number]/[room code or space]`.

## BK indoor routes

`pnpm build:indoor` reads the same Inclusive 3D Campus Map files and writes
`public/campus/indoor-08.json`: BK City's 694 room outlines on 7 levels, which
rooms share a wall, stairs and lifts between floors, and the 8 entrances.
`lib/indoor.ts` routes from the best entrance to a room (with "Avoid stairs"
using lifts and step-free doors); `components/campus/IndoorLayer.tsx` draws the
floor, the room and the line inside the faded building. 682 of 694 rooms are
routable; the data has no doors, so routes go room to room and prefer
corridors and halls.

## Study spaces

`data/spaces.json` holds all 200 Spacefinder spaces (built by
`pnpm build:spaces` from `scripts/.cache/spacefinder`). `/study` has the
"Find me a seat" picker, filters (noise, type, needs, building, open now),
favourites stored on the device, and sorting by free seats, distance or size.
Each space has a page at `/study/[id]`.
