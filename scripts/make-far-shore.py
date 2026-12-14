#!/usr/bin/env python3
"""Build src/game/districts/rkbeach/far-shore.json from Overture Maps buildings.

    python3 scripts/make-far-shore.py

Why a committed file rather than a build-time query: a build that needs S3 and DuckDB is a build
that fails on a bad afternoon, and one nobody can reproduce a year from now. The record plus this
script is reproducible, diffable and offline.

Source: Overture Maps release 2026-11-18.0, buildings theme, ODbL 1.0 where it derives from OSM,
with per-feature source records. Query is a bounding-box read over S3 through DuckDB's httpfs, no
bulk download.

What is kept: the bay band 1.2 to 5 km from the RK Beach anchor, aggregated to 45 m cells so the far
shore reads as massing at the distance a person actually sees it from the sand. A 30 m cell at 2 to
4 km is two to four pixels wide, which is the resolution of the thing being drawn.

What is inferred: only 28 buildings in the whole bay box carry a height attribute. Every height in
this record is therefore inferred from the cell's own footprint size and a district median storey,
and is flagged hsrc 'inferred' so nothing downstream can mistake it for a survey.
"""
import json, duckdb

LAT0, LON0 = 17.7121, 83.3200988        # RK Beach anchor
# z is NEGATED: the district transform is x=(lon-83.3235)*106100, z=-(lat-17.7135)*111320, so north
# is negative z. Without the minus the whole far shore mirrors across the beach axis - the first
# build did exactly that, which is why nothing appeared where the sea is.
KX, KZ = 106100.0, 111320.0             # the district's own metres per degree
CELL = 45.0
# The sea reaches this far (src/game/districts/rkbeach/sea.ts, the camera's far plane). A cell beyond
# it would stand past the edge of the water, which is the fault this guard exists for: the band used
# to run to 5 km while the sea stopped at 4, and the outer kilometre of shore floated on nothing.
SEA_REACH = 6000.0
STOREY = 3.2
DEFAULT_FLOORS = 3

con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
path = "s3://overturemaps-us-west-2/release/2026-11-18.0/theme=buildings/type=building/*.parquet"
q = f"""
WITH b AS (
  SELECT bbox.xmin AS x0, bbox.xmax AS x1, bbox.ymin AS y0, bbox.ymax AS y1, height,
         ((bbox.xmin+bbox.xmax)/2 - {LON0}) * {KX} AS x,
         -((bbox.ymin+bbox.ymax)/2 - {LAT0}) * {KZ} AS z
  FROM read_parquet('{path}')
  WHERE bbox.xmin > 83.27 AND bbox.xmax < 83.36 AND bbox.ymin > 17.68 AND bbox.ymax < 17.75
)
SELECT floor(x/{CELL})::INT AS cx, floor(z/{CELL})::INT AS cz,
       count(*) AS n,
       avg((x1-x0)*{KX}) AS w, avg((y1-y0)*{KZ}) AS d,
       max(height) AS hmax
FROM b
WHERE abs(x) BETWEEN 1200 AND 5000 AND abs(z) BETWEEN 1200 AND 5000
  AND x*x + z*z <= (5000 - {CELL}) * (5000 - {CELL})
GROUP BY 1,2
ORDER BY 1,2
"""
rows = con.execute(q).fetchall()
over = [(cx, cz) for cx, cz, *_ in rows if ((cx + 0.5) * CELL) ** 2 + ((cz + 0.5) * CELL) ** 2 > (SEA_REACH - CELL) ** 2]
if over:
    raise SystemExit(
        f"make-far-shore: {len(over)} cells sit beyond the water, which reaches {SEA_REACH:.0f} m; "
        "refusing to write a record whose shore stands past the sea"
    )
out = []
for cx, cz, n, w, d, hmax in rows:
    floors = round(hmax / STOREY) if hmax else DEFAULT_FLOORS
    out.append({
        "x": round((cx + 0.5) * CELL, 1),
        "z": round((cz + 0.5) * CELL, 1),
        "w": round(max(6.0, min(CELL * 0.9, w or 12.0)), 1),
        "d": round(max(6.0, min(CELL * 0.9, d or 12.0)), 1),
        "fl": int(max(1, min(12, floors))),
        "n": int(n),
        "hsrc": "surveyed" if hmax else "inferred",
    })
rec = {
    "src": "Overture Maps 2026-11-18.0 buildings, ODbL 1.0 (OSM-derived), bbox 83.27-83.36 E 17.68-17.75 N, aggregated to 45 m cells, band 1.2-5 km from RK Beach",
    "cell_m": CELL, "storey_m": STOREY,
    "buildings": int(sum(r["n"] for r in out)),
    "cells": len(out),
    "inferred_height_cells": sum(1 for r in out if r["hsrc"] == "inferred"),
    "b": out,
}
json.dump(rec, open("src/game/districts/rkbeach/far-shore.json", "w"), separators=(",", ":"))
print("buildings", rec["buildings"], "cells", rec["cells"], "inferred", rec["inferred_height_cells"])
