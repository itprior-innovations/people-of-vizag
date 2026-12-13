# Plan: a Madhurawada district

**Status: plan only. Not started, not scheduled.** Main asked for the shape and the cost, not a build.

## Why it is a real gap

Madhurawada is the northern growth corridor: MVV City, the IT hill, the Bheemili road out of town.
The city currently stops south of it. Every district in the build is a place a visitor could stand in;
Madhurawada is the one large place a Vizag resident would notice missing.

## Shape, matching the districts that already exist

A district is four things, in this order:

1. **Data.** `src/game/districts/<id>/osm.json` - an extraction of the OSM ways and buildings inside
   the district's own bounding box, and nothing outside it. The standing rule holds: **no blanket
   regeneration across every district.** One bbox, one file, generated on its own.
2. **Registry entry.** `registry.ts`: id, name, title, Telugu name, identity line, accent colour,
   `built: true`. The Telugu name is a civic label on the portal card, not new content invented for
   the street.
3. **World.** The district's own `World.tsx` (or a thin wrapper over the generic OSM builder if the
   corridor needs no bespoke pieces). Ground, road, buildings, frontage, and the anchor reference.
4. **Anchor reference.** The 7 April 2024 crossing photograph, under the limits in
   `docs/reference-madhurawada-crossing.md` - crossing and immediate street edge only, no name from
   the photo, dated observation only, no face in the crop.

## Cost, in my terms

| step | what it is | estimate |
|---|---|---|
| OSM extraction | bbox around 17.79 N, 83.356 E; roads, buildings, landuse | ~1 h, mostly waiting on the Overpass query and trimming |
| District file + registry | the four fields plus the world wrapper | ~1 h |
| Ground and road | the corridor's own surfaces, reusing the shared materials from the beach pilot | ~2-3 h |
| Buildings | extrude from the OSM footprints; the same massing rules as the other districts | ~2 h |
| The anchor | crossing, kerbed island, the reference panel with date and map anchor | ~1-2 h |
| People | 6-10 residents with routines, on the same plate and carrier system | ~1-2 h |
| QA | 390 and desktop frames, walkable, the plate counter, no invented brands, no invented names | ~2 h |

**Roughly a day of work, done properly, and it cannot be done properly in fragments.** It also inherits
whatever the ready-time work decides: a new district that builds everything before it says ready makes
the load problem worse, so it should be built after the first-frame-first loading split, not before.

## What it must not do

- No invented shop names or brands on the frontage.
- No street name taken from the photograph.
- No claim that the crossing is usable today.
- No second language added to the street: Telugu stays on civic objects and the portal card, as the
  other districts do.
- No regeneration of any other district's `osm.json`.
