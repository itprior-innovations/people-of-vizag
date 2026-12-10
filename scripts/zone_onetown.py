#!/usr/bin/env python3
"""Jagadamba Junction + Old Town / One Town: street-level detail for the 500 m city tiles.

The whole-city pass rendered every OSM footprint at a height guessed from its tag, with no
street-level content, which is why the blocks read as flat boxes. This rebuilds the tiles over
the Jagadamba / One Town zone from a fresh OSM extract and adds:

  * real building:levels / height where OSM has them, and a street-aware height model where it
    does not (frontage rows on big roads are taller and commercial, deep plots are not),
  * building subtypes (retail, hotel, temple, hospital, warehouse ...) so the renderer can style
    them instead of painting every wall from one random palette,
  * every named shop / amenity / place of worship as a street-facing outlet,
  * real pedestrian crossings and landuse blocks (market, retail, industrial, railway, water).

Input : data/osm-raw/zone_onetown.json   (Overpass "out geom", ODbL)
Output: public/tiles/<tx>_<tz>.json      (merged with what is already there outside the zone)
        public/shops_jagadamba.json      (union with the existing POI file)

Data (c) OpenStreetMap contributors, ODbL. No Google or Apple street-view imagery is used or
stored anywhere: those are visual reference only.

Usage: python3 scripts/zone_onetown.py
"""
import json, math, os, hashlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ROOT, 'data/osm-raw/zone_onetown.json')
TILES = os.path.join(ROOT, 'public/tiles')
SHOPS = os.path.join(ROOT, 'public/shops_jagadamba.json')

ORIGIN = (17.70, 83.20)
TILE = 500.0
KX = 111320 * math.cos(math.radians(ORIGIN[0]))
KZ = 110574
# The zone this pass owns (lat/lon). Must match the extract's bbox exactly: the merge only
# replaces what this pass actually re-fetched, and keeps everything else in the shared tiles.
ZONE = (17.7055, 83.2905, 17.7275, 83.3175)

W = {'motorway': 14, 'trunk': 14, 'primary': 12, 'secondary': 10, 'tertiary': 8, 'tertiary_link': 6,
     'primary_link': 8, 'secondary_link': 8, 'residential': 6, 'unclassified': 6, 'service': 4,
     'track': 3, 'footway': 2, 'path': 2, 'steps': 2, 'cycleway': 2, 'living_street': 5,
     'pedestrian': 6}
BIG = ('primary', 'secondary', 'tertiary', 'trunk', 'primary_link', 'secondary_link', 'tertiary_link')

# Floors by building type when OSM has no levels. Old Vizag is a low-rise market city: shop rows
# of 2-3 floors on the main roads, 1-2 floor houses behind, apartment blocks of 4-7.
FLOORS = {'apartments': 5, 'commercial': 3, 'retail': 3, 'office': 4, 'hotel': 4, 'mixed': 3,
          'residential': 2, 'house': 1, 'kiosk': 1, 'warehouse': 1, 'industrial': 1, 'factory': 1,
          'school': 2, 'college': 2, 'university': 3, 'hospital': 3, 'church': 1, 'temple': 1,
          'mosque': 1, 'public': 2, 'civic': 2, 'government': 3, 'yes': 2, 'roof': 1}
SUBTYPE = {'apartments': 'apartments', 'commercial': 'commercial', 'retail': 'retail', 'office': 'office',
           'hotel': 'hotel', 'residential': 'residential', 'house': 'house', 'kiosk': 'kiosk',
           'warehouse': 'warehouse', 'industrial': 'industrial', 'factory': 'industrial',
           'school': 'school', 'college': 'school', 'university': 'school', 'hospital': 'hospital',
           'church': 'church', 'temple': 'temple', 'mosque': 'temple', 'public': 'civic',
           'civic': 'civic', 'government': 'civic'}


def gm(lat, lon):
    return ((lon - ORIGIN[1]) * KX, -(lat - ORIGIN[0]) * KZ)


def num(s):
    try:
        return float(str(s).split()[0])
    except Exception:
        return None


def simplify(p, eps):
    if len(p) < 3:
        return p
    keep = [False] * len(p)
    keep[0] = keep[-1] = True
    stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        ax, az = p[a]
        bx, bz = p[b]
        dx, dz = bx - ax, bz - az
        L2 = dx * dx + dz * dz or 1e-9
        dmax, imax = 0, -1
        for i in range(a + 1, b):
            px, pz = p[i]
            t = max(0, min(1, ((px - ax) * dx + (pz - az) * dz) / L2))
            d = math.hypot(px - (ax + dx * t), pz - (az + dz * t))
            if d > dmax:
                dmax, imax = d, i
        if dmax > eps:
            keep[imax] = True
            stack.append((a, imax))
            stack.append((imax, b))
    return [p[i] for i in range(len(p)) if keep[i]]


def area(p):
    a = 0.0
    for i in range(len(p)):
        j = (i - 1) % len(p)
        a += p[j][0] * p[i][1] - p[i][0] * p[j][1]
    return abs(a) / 2


def centroid(p):
    return (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p))


def tkey(x, z):
    return (math.floor(x / TILE), math.floor(z / TILE))


def jitter(wid):
    """Stable pseudo-random in [-1, 1] from the OSM way id."""
    h = int(hashlib.md5(str(wid).encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    return h * 2 - 1


data = json.load(open(RAW))
els = data['elements']
print('raw elements', len(els))

# ---------------------------------------------------------------- roads first (heights need them)
roads = []
for e in els:
    if e['type'] != 'way':
        continue
    t = e.get('tags', {})
    k = t.get('highway')
    if k not in W or 'geometry' not in e:
        continue
    pts = [gm(g['lat'], g['lon']) for g in e['geometry']]
    if len(pts) < 2:
        continue
    roads.append((k, W[k], t.get('name', ''), pts))

# 50 m grid of big-road samples: frontage test for heights, and crossing orientation
GRID = 50.0
grid = {}
segs = {}
def gkey(x, z):
    return (math.floor(x / GRID), math.floor(z / GRID))
for kind, w, name, pts in roads:
    if kind not in BIG:
        continue
    for i in range(1, len(pts)):
        ax, az = pts[i - 1]
        bx, bz = pts[i]
        L = math.hypot(bx - ax, bz - az)
        steps = max(1, int(L // 15))
        ux, uz = ((bx - ax) / L, (bz - az) / L) if L else (1.0, 0.0)
        for s in range(steps + 1):
            x = ax + (bx - ax) * s / steps
            z = az + (bz - az) * s / steps
            grid.setdefault(gkey(x, z), []).append((x, z, kind, ux, uz))


def near_big_road(x, z, reach=40.0):
    """Nearest primary/secondary/tertiary centre line within reach: (distance, kind, ux, uz)."""
    best = None
    gx, gz = gkey(x, z)
    for dx in (-1, 0, 1):
        for dz in (-1, 0, 1):
            for (rx, rz, kind, ux, uz) in grid.get((gx + dx, gz + dz), ()):
                d = math.hypot(rx - x, rz - z)
                if best is None or d < best[0]:
                    best = (d, kind, ux, uz)
    if best and best[0] <= reach:
        return best
    return None


# ---------------------------------------------------------------- buildings
tiles = {}
def bucket(x, z):
    return tiles.setdefault(tkey(x, z), {'b': [], 'r': [], 'o': [], 'x': [], 'u': []})


stats = {'levels': 0, 'inferred': 0, 'named': 0}
for e in els:
    if e['type'] != 'way':
        continue
    t = e.get('tags', {})
    if 'building' not in t or 'geometry' not in e:
        continue
    pts = [gm(g['lat'], g['lon']) for g in e['geometry']]
    if len(pts) >= 4 and pts[0] == pts[-1]:
        pts = pts[:-1]
    if len(pts) < 3:
        continue
    poly = simplify(pts, 0.25)
    if len(poly) < 3:
        continue
    A = area(poly)
    if A < 4:
        continue
    cx, cz = centroid(poly)
    btype = t['building']
    levels = num(t.get('building:levels'))
    height = num(t.get('height'))
    if levels:
        h = levels * 3.05 + 1.1
        stats['levels'] += 1
        inferred = 0
    elif height:
        h = height
        stats['levels'] += 1
        inferred = 0
    else:
        floors = FLOORS.get(btype, 2)
        # plot size: a 30 m2 stall is one floor, a 900 m2 block is not a hut
        if A < 45:
            floors = min(floors, 1)
        elif A < 90:
            floors = min(floors, 2)
        elif A > 600:
            floors = max(floors, 3)
        nb = near_big_road(cx, cz, 26.0)
        if nb and btype in ('yes', 'commercial', 'retail', 'residential', 'apartments', 'office'):
            floors += 1          # shop row fronting a main road
        j = jitter(e['id'])
        if abs(j) > 0.6:
            floors += 1 if j > 0 else -1
        floors = max(1, min(8, floors))
        h = floors * 3.05 + (0.9 if floors > 1 else 0.4)
        stats['inferred'] += 1
        inferred = 1
    name = (t.get('name') or '').split(';')[0].strip()
    if name:
        stats['named'] += 1
    rec = {'p': [[round(x, 1), round(z, 1)] for x, z in poly], 'l': levels, 'h': round(h, 1),
           't': btype if btype in ('apartments', 'house', 'commercial', 'kiosk') else 'yes',
           'n': name}
    sub = SUBTYPE.get(btype)
    if t.get('amenity') == 'place_of_worship':
        sub = 'temple'
    if sub:
        rec['s'] = sub
    if inferred:
        rec['i'] = 1
    bucket(cx, cz)['b'].append(rec)

# ---------------------------------------------------------------- roads into tiles (per segment)
for kind, w, name, pts in roads:
    runs = {}
    def flush(k):
        r = runs.pop(k, None)
        if r and len(r) > 1:
            tiles.setdefault(k, {'b': [], 'r': [], 'o': [], 'x': [], 'u': []})['r'].append(
                {'k': kind, 'w': w, 'n': name, 'p': simplify(r, 0.4)})
    for i in range(1, len(pts)):
        mx, mz = (pts[i - 1][0] + pts[i][0]) / 2, (pts[i - 1][1] + pts[i][1]) / 2
        k = tkey(mx, mz)
        if k in runs:
            runs[k].append(pts[i])
        else:
            flush(k)
            runs[k] = [pts[i - 1], pts[i]]
    for k in list(runs):
        flush(k)

# ---------------------------------------------------------------- landuse blocks
for e in els:
    if e['type'] != 'way':
        continue
    t = e.get('tags', {})
    lu = t.get('landuse') or t.get('natural') or t.get('leisure')
    if not lu or 'geometry' not in e:
        continue
    pts = [gm(g['lat'], g['lon']) for g in e['geometry']]
    if len(pts) >= 4 and pts[0] == pts[-1]:
        pts = pts[:-1]
    if len(pts) < 3:
        continue
    poly = simplify(pts, 0.6)
    if len(poly) < 3 or area(poly) < 120:
        continue
    cx, cz = centroid(poly)
    bucket(cx, cz)['u'].append({'k': lu, 'p': [[round(x, 1), round(z, 1)] for x, z in poly]})

# ---------------------------------------------------------------- outlets (named shops/amenities)
POI_KEYS = ('shop', 'amenity', 'tourism', 'historic', 'craft', 'office')
outlets = []
for e in els:
    t = e.get('tags', {})
    name = (t.get('name') or '').split(';')[0].strip()
    if not name:
        continue
    kind = next((t[k] for k in POI_KEYS if k in t), None)
    if not kind:
        continue
    if e['type'] == 'node' and 'lat' in e:
        x, z = gm(e['lat'], e['lon'])
    elif e['type'] == 'way' and 'geometry' in e:
        pts = [gm(g['lat'], g['lon']) for g in e['geometry']]
        if len(pts) < 3:
            continue
        x, z = centroid(pts)
    else:
        continue
    outlets.append({'n': name, 'k': kind, 'x': round(x, 1), 'z': round(z, 1)})
print('outlets', len(outlets))

# ---------------------------------------------------------------- pedestrian crossings
cross = 0
for e in els:
    t = e.get('tags', {})
    if e['type'] != 'node' or t.get('highway') != 'crossing' or 'lat' not in e:
        continue
    x, z = gm(e['lat'], e['lon'])
    nb = near_big_road(x, z, 40.0)
    ang = round(math.degrees(math.atan2(nb[2], nb[3])), 1) if nb else 0.0   # along the road
    w = {'primary': 12, 'secondary': 10, 'tertiary': 8, 'trunk': 14}.get(nb[1], 8) if nb else 8
    bucket(x, z)['x'].append([round(x, 1), round(z, 1), ang, w])
    cross += 1
print('crossings', cross)

# ---------------------------------------------------------------- write tiles (merge with existing)
ZONE_LAT0, ZONE_LON0, ZONE_LAT1, ZONE_LON1 = ZONE
def inside_zone(x, z):
    lat = ORIGIN[0] - z / KZ
    lon = ORIGIN[1] + x / KX
    return ZONE_LAT0 <= lat <= ZONE_LAT1 and ZONE_LON0 <= lon <= ZONE_LON1


def loc(poly, ox, oz):
    return [[round(x - ox, 1), round(z - oz, 1)] for x, z in poly]


written = 0
total_b = 0
for (tx, tz), td in sorted(tiles.items()):
    path = os.path.join(TILES, '%d_%d.json' % (tx, tz))
    old = {}
    if os.path.exists(path):
        try:
            old = json.load(open(path))
        except Exception:
            old = {}
    ox, oz = tx * TILE, tz * TILE
    # An old building stays unless this pass re-fetched it: dropping by zone alone loses
    # anything the extract could not return (relation-mapped blocks, ways clipped by the bbox).
    newc = [(sum(q[0] for q in b['p']) / len(b['p']), sum(q[1] for q in b['p']) / len(b['p'])) for b in td['b']]
    newr = [(sum(q[0] for q in r['p']) / len(r['p']), sum(q[1] for q in r['p']) / len(r['p']), r['k']) for r in td['r']]
    keep_b = []
    for b in old.get('b', []):
        lx = sum(q[0] for q in b['p']) / len(b['p'])
        lz = sum(q[1] for q in b['p']) / len(b['p'])
        replaced = inside_zone(lx + ox, lz + oz)
        if not replaced:
            keep_b.append(b)
    keep_r = []
    for r in old.get('r', []):
        lx = sum(q[0] for q in r['p']) / len(r['p'])
        lz = sum(q[1] for q in r['p']) / len(r['p'])
        replaced = inside_zone(lx + ox, lz + oz)
        if not replaced:
            keep_r.append(r)
    out = {'b': keep_b + [dict(b, p=loc([tuple(q) for q in b['p']], ox, oz)) for b in td['b']],
           'r': keep_r + [dict(r, p=loc([tuple(q) for q in r['p']], ox, oz)) for r in td['r']]}
    if td['o']:
        out['o'] = [dict(o, x=round(o['x'] - ox, 1), z=round(o['z'] - oz, 1)) for o in td['o']]
    if td['x']:
        out['x'] = [[round(x - ox, 1), round(z - oz, 1), a, w] for x, z, a, w in td['x']]
    if td['u']:
        out['u'] = [dict(u, p=loc([tuple(q) for q in u['p']], ox, oz)) for u in td['u']]
    with open(path, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    written += 1
    total_b += len(out['b'])

print('tiles written', written, 'buildings in them', total_b)
print('heights: from OSM', stats['levels'], 'modelled', stats['inferred'], 'named buildings', stats['named'])

# ---------------------------------------------------------------- outlets file (union with existing)
old_shops = json.load(open(SHOPS)) if os.path.exists(SHOPS) else []
seen = [(s['x'], s['z']) for s in old_shops]
merged = list(old_shops)
added = 0
for o in outlets:
    if any(abs(o['x'] - x) < 12 and abs(o['z'] - z) < 12 for x, z in seen):
        continue
    merged.append({'n': o['n'], 'k': o['k'], 'x': o['x'], 'z': o['z']})
    seen.append((o['x'], o['z']))
    added += 1
with open(SHOPS, 'w') as f:
    json.dump(merged, f, indent=1, ensure_ascii=False)
print('outlets in shops_jagadamba.json', len(merged), '(+%d)' % added)
