"""Beach Road inland massing, from the street record.

Why this exists: OSM has no building footprints on the inland stretch of Beach Road between
x 500 and 950 in our extract (zero of the 288 buildings in osm.json fall in that range), so the
district renders as an empty plain with the LOVE VIZAG letters standing in a field. The street
record (data/businesses/beach-road-corridor.json, 1092 entries with lat/lon) does know what is
there: 68 entries inland in that stretch, including four museums.

So each block below is anchored on a named street-record entry, not invented and not placed on a
grid. What IS my choice, because the record gives a point and a category and no dimensions: the
footprint, the height and the setback. Those are marked in the reason string.
"""
import json, math, sys

import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rows = json.load(open(f'{ROOT}/data/businesses/beach-road-corridor.json'))
osm = json.load(open(f'{ROOT}/src/game/districts/rkbeach/osm.json'))
# The RK Beach record (data/records) knows buildings OSM does not. A patch that lands on one of them
# would be a second building on a real footprint, so the record's footprints count as "already built".
rec = json.load(open(f'{ROOT}/data/records/vizag-rk-beach-01-17c631e3.json'))

X0, X1 = 400.0, 1000.0          # the inland stretch that renders empty
ROAD_CLEAR = 12.0               # nearest face to the road centreline: footpath + setback
SKIP_NEAR_BUILDING = 25.0       # if OSM already has a footprint this close, the gap is not ours
MERGE_R = 7.0                   # two entries this close are the same building

def rx(lon): return (lon - 83.3235) * 106100.0
def rz(lat): return -(lat - 17.7135) * 111320.0
def roadZ(x): return 105.0 - 0.524 * (x + 389.0)
# the road bearing, so a block's long face sits parallel to the carriageway
ROT = -math.atan2(-0.524, 1.0)

# footprint and height by category. Point records, so these are choices, scaled by what the
# category implies on a Beach Road frontage. Low-rise throughout: nothing here should stand over
# the beach landmarks.
SIZE = {
    'museum':          (34, 26, 9),
    'hotel':           (24, 18, 13),
    'college':         (26, 20, 11),
    'school':          (22, 18, 9),
    'hostel':          (18, 15, 11),
    'guest_house':     (16, 13, 10),
    'bank':            (17, 15, 10),
    'office':          (18, 15, 10),
    'restaurant':      (13, 12, 8),
    'clinic':          (14, 12, 8),
    'hospital':        (22, 18, 11),
}
DEFAULT = (14, 12, 8)

# wall tint by category, so 65 blocks do not read as one age. Chosen from the category, never from
# a randomiser: a museum is not the same age as a bank branch.
TINT = {
    'museum': '#CFC7B4', 'hotel': '#D8D2C4', 'college': '#C9BFA8', 'school': '#D2C6A9',
    'hostel': '#C4BBA8', 'guest_house': '#D6CDBB', 'bank': '#C3C6C6', 'office': '#BEBDB6',
    'restaurant': '#CDBFA6', 'clinic': '#D3CFC6', 'hospital': '#CFCBC2', 'beauty': '#CFC2B4',
    'services': '#C6C0B4', 'coffee': '#C9BDA8', 'pitch': '#BFB9A6', 'events_venue': '#C7C3BA',
}

bcent = []
for b in osm['buildings']:
    pts = b['p']; bcent.append((sum(p[0] for p in pts)/len(pts), sum(p[1] for p in pts)/len(pts)))
def rrx(lon): return (lon - 83.3235) * 106100.0
def rrz(lat): return -(lat - 17.7135) * 111320.0
for b in rec.get('buildings') or []:
    fp = b.get('footprint') or []
    if not fp: continue
    xs = [rrx(q[1]) for q in fp]; zs = [rrz(q[0]) for q in fp]
    bcent.append((sum(xs)/len(xs), sum(zs)/len(zs)))

cand = []
for r in rows:
    if not r.get('lat') or not r.get('lon'): continue
    x, z = rx(r['lon']), rz(r['lat'])
    if not (X0 <= x <= X1): continue
    if z >= roadZ(x) - 8: continue                    # must be inland of the carriageway
    if (r.get('category') or '') in ('artwork', 'attraction', 'beach', 'parking', 'park'): continue
    if any(math.hypot(x-bx, z-bz) < SKIP_NEAR_BUILDING for bx, bz in bcent): continue
    cand.append((x, z, r))
cand.sort(key=lambda t: t[0])

patches, used = [], []
for x, z, r in cand:
    if any(math.hypot(x-ux, z-uz) < MERGE_R for ux, uz in used): continue
    used.append((x, z))
    cat = (r.get('category') or '').strip() or 'unclassified'
    w, d, h = SIZE.get(cat, DEFAULT)
    # push the block back until its road-facing face clears the footpath
    half = (abs(math.sin(ROT))*d + abs(math.cos(ROT))*w) / 2.0
    minz = roadZ(x) - ROAD_CLEAR - half
    zc = min(z, minz)
    patches.append({
        'id': r['id'], 'name': r['name'], 'category': cat,
        'x': round(x, 1), 'z': round(zc, 1), 'w': w, 'd': d, 'h': h, 'rot': round(ROT, 4),
        'tint': TINT.get(cat, '#C8C2B4'),
        'reason': (f"street record: '{r['name']}' ({cat}) at this position; OSM has no footprint "
                   f"within {SKIP_NEAR_BUILDING:.0f} m. Footprint {w}x{d} m, height {h} m and the "
                   f"{ROAD_CLEAR:.0f} m road setback and the wall tint are my choice - the record is a point."),
    })

out = {'district': 'rkbeach', 'stretch': [X0, X1],
       'method': ('one block per named street-record entry inland of the carriageway, with no OSM '
                  'footprint within 25 m; entries closer than 7 m merged; dimensions are choices'),
       'count': len(patches), 'patches': patches}
json.dump(out, open(f'{ROOT}/src/game/districts/rkbeach/massing.json', 'w'), indent=1)
print('patches', len(patches), 'from', len(cand), 'candidates')
for p in patches[:14]: print(p['x'], p['z'], p['w'], p['h'], p['name'], '|', p['category'])
