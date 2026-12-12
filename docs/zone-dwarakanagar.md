# Zone D: Dwaraka Nagar, Diamond Park and the RTC Complex

The commercial core of Dwaraka Nagar built block by block: the six lanes, Diamond Park,
and the APSRTC Dwaraka bus station (RTC Complex). `src/game/districts/dwarakanagar/zone.json`
is the block plan; `zone.ts` types it; `ZoneDetail.tsx` builds it on top of the generic OSM
district world.

## What is built

- **Street-facing shop boards.** Every POI inside the zone (270 of them) is matched to the
  street front of the building it sits in and given a painted board on that frontage, with the
  real name from OSM, the shop's category colour, and the Telugu name where OSM carries one.
  One texture atlas (8 x 20 cells) per 160 boards, so all boards are one or two draw calls.
  Boards glow after dark with the city clock.
- **Ground floors.** Shutter band, lintel and a striped canvas awning under every board, so a
  street reads as a row of shops rather than a blank wall.
- **Upper floors.** Window chajjas, balcony slabs with railings on the taller blocks, wall
  air-conditioners, and a stair head or lift room on every roof over 6 m.
- **Real heights.** `zone.json.heights` carries the OSM `building:levels` for the zone's blocks
  (25 buildings have levels mapped in this zone) and those override the inferred height.
  Everything else still uses the engine's inferred heights and is marked as inferred in the
  world's credits line.
- **Streets.** Raised footpaths along every drivable road in the zone, zebra crossings at the
  junctions, street lamps on the main roads, bus shelters on RTC Complex Road, an auto stand
  beside the terminal, and lane name boards ("2ND LANE DWARAKA NAGAR" / "2వ లేన్") where each
  lane meets the main road.
- **Diamond Park.** Hedge along the boundary, the two crossing paths, a fountain basin at the
  centre, benches and park lamps, and the gate: two pillars with the "DIAMOND PARK /
  డైమండ్ పార్క్" arch board.
- **RTC Complex.** The OSM footprints already carry the terminal's platform buildings, so the
  forecourt gets bay markings, three standing buses, queue rails, and the
  "APSRTC DWARAKA BUS STATION / ఆర్టీసీ కాంప్లెక్స్" board on its road frontage.

## Spawn fix

The Dwaraka Nagar district used to spawn in Akkayyapalem (17.7314, 83.2981), about 700 m west
of the area it is named after, so entering the district never put you in Dwaraka Nagar.
`zone.spawn` now places you on Diamond Park Road beside the park, facing up the road.

## Reference, and what is inferred

- OpenStreetMap extract pulled straight from the OSM API (Overpass was unavailable):
  `https://api.openstreetmap.org/api/0.6/map?bbox=83.2985,17.7235,83.3095,17.7325`, fetched
  2026-12-11. Footprints, lane names, shop and amenity names, `building:levels`.
  Data (c) OpenStreetMap contributors, ODbL.
- Google Maps / Apple Maps place lookups for the named landmarks (Diamond Park, the five APSRTC
  terminals at RTC Complex, the lanes) to confirm what each block is.
- The street look follows the project rule: our own blocks built from what the street shows,
  never copied imagery.
- Sign text is the OSM `name` tag. It is as accurate as the mapping, not independently verified.
- Heights are real only where OSM tags levels; the rest stay inferred.

### Dated reference frames (photo library, added 12 Dec 2026)

Two IM3847 photographs, CC BY-SA 4.0, OSM anchors ODbL. They are dated observations of form, not
current conditions: use what the frame shows on its own date, and credit the photographer wherever
the geometry built from them is shown.

- City Central Park north entrance, 6 Feb 2019: yellow entrance block, paved forecourt, kerbed beds
  of clipped shrubs. OSM way 402890424.
  https://commons.wikimedia.org/wiki/File:Entrance_of_VMRDA_city_Central_Park_(February_2019).jpg
- Telugu Talli Flyover, 18 Dec 2016: yellow-and-black kerb blocks and orange planters along the deck.
  OSM way 402901432.
  https://commons.wikimedia.org/wiki/File:Telugutalli_flyover.jpg

Nothing else in the library qualified for this zone, so the reference pass for Dwaraka Nagar is
closed as of 12 Dec 2026.

## Verifying it

```
npm run build && npx next start -p 3010
# ?district=dwarakanagar puts you in the zone; &zonedebug=1 logs what the zone built
# and exposes window.__look so a screenshot pass can aim the camera.
http://127.0.0.1:3010/?district=dwarakanagar&time=10:30&zonedebug=1
```

`?at=x,z,face` still works for standing anywhere in the district.

## osmkit/kit.ts: world-space textures are sampled at anisotropy 16 (12 Dec 2026)

Two numbers in `kit.ts` changed from 4 to 16, by the build lead, and left in place with main's
agreement. Reason: every world-space texture there is sampled across a 9 km ground plane and every
road in an OSM district, which is a grazing angle almost everywhere. At 4 the mip chain collapses
the floor to a single flat tone and the junction reads as bare earth from the air. The same fault
had already been fixed twice in the RK Beach materials. Nothing structural changed in the file.

If a later pass wants those numbers lower for a specific texture, lower it on that texture, not on
the shared loader: the loader's value is what makes the ground readable at all.
