# Business layer — Beach Road corridor, Visakhapatnam

One row per place along Beach Road from RK Beach to Rushikonda, plus the streets
immediately behind it (within 600 m of the Beach Road centreline, between
17.708 N and 17.795 N). Built for the People of Vizag 3D city: a walker near a
shop, school, hospital or office sees its name, what it is, and the phone number
where a source publishes one.

Data snapshot: **11 December 2026**.

## Files

| file | what |
| --- | --- |
| `beach-road-corridor.json` | the dataset, one object per place |
| `beach-road-corridor.csv` | the same rows as CSV |
| `counts.json` | counts by category, category group and by km along the coast |
| `build_beach_road.py` | rebuilds the OpenStreetMap layer from a state extract |
| `merge_overture.py` | merges the Overture Maps layer and rewrites the files |
| `../../shops_beach_road.json` | compact `{n,k,x,z}` file, same shape as `shops_jagadamba.json` |

## Coverage

| measure | count |
| --- | --- |
| rows | 1,092 |
| from OpenStreetMap | 315 |
| from Overture Maps | 777 |
| with a phone number | 859 (79%) |
| — phone from OpenStreetMap | 14 |
| — phone from the business's own website | 37 |
| — phone from Overture | 808 |
| with a website | 376 (34%) |
| with a street address | 778 (71%) |
| with opening hours | 18 (2%) |
| with a menu link | 0 |
| placed on an OSM building footprint | 192 (of the 315 OSM rows) |

By category group: food 218, health 163, leisure 147, services 141, shopping
120, stay 116, education 91, finance 38, worship 32, government 21, transport 5.
Specific categories and the per-km density are in `counts.json`.

Rows per ~1 km band along the coast, south to north:

| lat band | rows |
| --- | --- |
| 17.705–17.714 (RK Beach, Pandurangapuram) | 248 |
| 17.714–17.723 (Kirlampudi Layout, VUDA Park) | 262 |
| 17.723–17.732 (Chinna Waltair) | 124 |
| 17.732–17.741 (Appughar, Sectors) | 190 |
| 17.741–17.750 (MVP Colony south) | 84 |
| 17.750–17.759 (MVP Colony north) | 26 |
| 17.759–17.768 (Sagarnagar) | 40 |
| 17.768–17.777 (Jodugullapalem) | 28 |
| 17.777–17.786 (Rushikonda) | 65 |
| 17.786–17.795 (Rushikonda north) | 25 |

OpenStreetMap alone gives 315 rows and 56 phone numbers; the stretch from MVP
Colony north to Rushikonda is thin in OSM. Overture fills most of that gap,
because its places are aggregated from other listings rather than mapped by
volunteers.

## Fields and where each one comes from

Every row carries a `sources` map naming the source of each populated field:
`openstreetmap`, `overture:2026-11-18.0`, or `web:<domain>` for a phone read
from the business's own site.

| field | source | licence |
| --- | --- | --- |
| `id` | `osm:node/…` / `osm:way/…` / `overture:<hash>` | see the source named |
| `name`, `name_te` | OSM `name` / `name:te`; Overture `names.primary` | ODbL 1.0 / CDLA-Permissive-2.0 |
| `category`, `osm_tag` | OSM tags; Overture `basic_category`, mapped to the same vocabulary | ODbL 1.0 / CDLA-Permissive-2.0 |
| `category_group`, `kind` | derived from `category` | derived |
| `brand`, `operator`, `cuisine` | OSM tags | ODbL 1.0 |
| `area` | nearest OSM `place=suburb/neighbourhood/locality` node within 2.5 km | ODbL 1.0 |
| `address` | OSM `addr:*`; Overture `addresses.freeform` | ODbL 1.0 / CDLA-Permissive-2.0 |
| `phone`, `phone_e164` | OSM `phone`; the business's own website (see `phone_source_url`); Overture `phones` | ODbL 1.0 / the business's published number / CDLA-Permissive-2.0 |
| `opening_hours` | OSM `opening_hours` (OSM syntax) | ODbL 1.0 |
| `website` | OSM `website`; Overture `websites` | ODbL 1.0 / CDLA-Permissive-2.0 |
| `menu` | OSM `menu` — no business on this corridor publishes one we can link | — |
| `lat`, `lon` | OSM geometry; Overture `bbox` centre | ODbL 1.0 / CDLA-Permissive-2.0 |
| `x`, `z` | projected from `lat`/`lon` (see below) | derived |
| `corridor_m` | distance from the Beach Road centreline | derived |
| `building_osm`, `building_levels` | OSM building footprint containing the point | ODbL 1.0 |
| `overture_confidence` | Overture's own confidence score | CDLA-Permissive-2.0 |

No phone number, opening time, menu or address is invented. A field with no
published value is `null`.

## How much to trust each row

- **OpenStreetMap rows** are mapped by hand, so the name and position match the
  ground; the phone is only there when a mapper recorded it.
- **Overture rows** come from aggregated commercial listings (Meta, Microsoft
  and others). The name and phone are what that listing publishes. Position is
  the listing's own coordinate, which can be tens of metres out, and the same
  business sometimes appears twice under two names.
- Overture phones were filtered to valid Indian numbers (+91 and 10 digits, or
  an 0891 landline); numbers that are obviously corporate switchboards or
  malformed were dropped with the row.
- Before any of this goes on a poster or into a printed directory, spot-check
  the phone against the shopfront. In-app it is fine to show as-is.

## What was not used

Google Maps, Google Business Profiles, Apple Maps and Apple Business were not
queried, scraped or copied, and no data derived from them is in these files.
No logos are included. No menus are included.

Google Places could fill the remaining 21% of phone numbers, but it is not
needed here, and its terms would not let the data sit in a permanent dataset
anyway: the Maps Platform terms restrict caching Places content beyond 30 days
except place IDs.

## Coordinate frame

The scene uses a local metre grid, the same one already baked into
`shops_jagadamba.json` and `landmarks.json`:

```
x = (lon - 83.2)  * 111320 * cos(17.7°)      // east positive
z = -(lat - 17.7) * 111320                   // north negative
```

Checked against 637 rows already in the repo: median difference 15 m, which is
the difference between a way centroid and the point the earlier build used.
Positions place a marker on the right block, not on the right doorstep.

## Regenerating

```bash
# 1. OpenStreetMap layer
curl -O https://download.openstreetmap.fr/extracts/asia/india/andhra_pradesh-latest.osm.pbf
pip install osmium
python3 build_beach_road.py andhra_pradesh-latest.osm.pbf

# 2. Overture layer (needs pyarrow + s3fs, and overture_places_bbox.json)
pip install pyarrow s3fs
python3 merge_overture.py
```

The OSM step keeps every named node and way inside 17.690–17.805 N,
83.295–83.410 E carrying a `shop`/`amenity`/`office`/`tourism`/`healthcare`/
`leisure`/`craft`/`club` tag, drops anything more than 600 m from a way named
"Beach Road", merges duplicates of the same name within 60 m, and projects to
scene coordinates. The Overture step reads the `places` theme of release
`2026-11-18.0` from `s3://overturemaps-us-west-2`, clips to the same box,
keeps rows with a category and a valid Indian phone, merges them into the OSM
rows by name and proximity, and appends the rest.

## Attribution

Contains information from OpenStreetMap, made available under the Open Database
License (ODbL) v1.0. Show "© OpenStreetMap contributors" with a link to
https://www.openstreetmap.org/copyright wherever this data appears. The OSM-
derived part of the database is itself ODbL and stays ODbL if published.

Contains data from Overture Maps Foundation, release 2026-11-18.0, made
available under CDLA-Permissive-2.0. Credit "© Overture Maps Foundation".

Phone numbers read from a business's own website are that business's published
contact details, not licensed data; the URL each came from is in
`phone_source_url`.
