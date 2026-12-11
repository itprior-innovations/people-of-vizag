# Zone merge rules

Written 2026-12-11. These are the rules that survived being checked against the repo, not the ones we assumed.

## Shared files

`src/game/world/DistrictWorld.tsx` is the generic district dispatcher, not any one zone's file. It is the maintainer's to apply at merge.

No zone edits it directly. A zone hands over marked hunks and the maintainer applies them. If a second zone needs it while a merge is open, the second one serialises: it does not start on that file until the first has merged.

This rule replaced an earlier one ("zone A does not touch it") that was true of zone A and false of the repo: git log on the file shows zone D (86c1bb06), zone G (70842afe) and two merge fixups (0550eaca, b812740a) had already edited it.

## Generated district data

`scripts/osm2district_pois.py` is the precedent every zone runs for footprints, names and heights.

- A footprint takes the name of its most significant POI, not the first one in OSM order: named before unnamed, then kind tier (mall, cinema, department_store, hospital, hotel, resort, supermarket, marketplace, college, university, station, bus_station above restaurant/cafe/bank/pharmacy/clothing/electronics/furniture/jewellery/bakery/fast_food/food_court, above plain shop types, above kiosk/vending_machine/atm), then distance to the footprint centroid. Before 7aff0735 this was `inside[0]['n']`, which dropped Jagadamba Cinemas off the mall footprint.
- Never run a blanket `osm.json` regeneration across every district. Regenerate the district you are building.
- `rkbeach` is permanently excluded from regeneration: its `osm.json` has a different schema and its world is hand-built.
- Zones do not set their own building heights. Heights come from tags, then type, then POI, then beach-road position, all in the shared script.

## Evidence

A change is claimed only with a frame that shows it, captured after the scene has drawn. A build marker and a boot screen are not gameplay proof. Software-renderer fps is not device fps and is labelled as such when quoted.
