#!/usr/bin/env python3
"""Build one city zone from the OSM API: district geometry + the zone's named places.

Data (c) OpenStreetMap contributors, ODbL.

Why this exists: osm2district.py reads a single ~1.8 km Overpass box, so a zone made of several
neighbourhoods (Gajuwaka / Sheela Nagar / Kurmannapalem) needs many boxes stitched into one
district, and it drops the tagged nodes that carry shop and amenity names. This script fetches a
bbox as a grid of OSM API map calls, keeps ways AND tagged nodes, and writes:

  src/game/districts/<slug>/osm.json          district metres, same schema as osm2district.py
  public/shops_jagadamba.json                 appended: real shop/amenity signboards, city metres
  src/game/districts/osmkit/landmarks.json    merged: OSM place names for this district's HUD list

The shopfront pass, all of it from OSM tags (nothing invented):
  * a named POI node inside a building footprint names that building (real signboards)
  * retail / food / bank / clinic / hotel POIs mark the building `commercial`, which the
    renderer already gives awnings and shop shutters to
  * leisure=park/garden/pitch/playground and natural=beach become areas
  * building:levels / height are kept exactly; everything else is left null so the renderer
    keeps marking the height as inferred
  * land parcels mis-tagged as buildings (single polygons over 1.5 ha) are dropped, they would
    extrude into walls across the map

Usage:
  osm_zone.py --slug gajuwaka --bbox 83.158,17.655,83.240,17.735 --origin 17.6875,83.215 \
              --spawn 72.7,945.2 --face 2.878 [--cell 0.02] [--cache DIR] [--tiles]
"""
import argparse, json, math, os, sys, time, urllib.request
import xml.etree.ElementTree as ET

UA = 'people-of-vizag/0.1 (github.com/itprior-innovations/people-of-vizag)'
W = {'motorway': 14, 'trunk': 14, 'primary': 12, 'secondary': 10, 'tertiary': 8, 'tertiary_link': 6,
     'primary_link': 8, 'secondary_link': 8, 'residential': 6, 'unclassified': 6, 'service': 4,
     'track': 3, 'footway': 2, 'path': 2, 'steps': 2, 'cycleway': 2, 'living_street': 5}
TILE = 500.0
CITY_ORIGIN = (17.70, 83.20)          # tile grid origin, as in osm2tiles.py
CITY_KX = 111320 * math.cos(math.radians(CITY_ORIGIN[0]))
CITY_KZ = 110574
MAX_FOOTPRINT = 15000.0               # m^2: above this it is a land parcel, not a building

COMMERCIAL_AMENITY = {
    'restaurant', 'fast_food', 'cafe', 'food_court', 'bank', 'pharmacy', 'hospital', 'clinic',
    'doctors', 'dentist', 'marketplace', 'cinema', 'fuel', 'hotel', 'bar', 'pub', 'ice_cream',
    'money_transfer', 'bureau_de_change', 'veterinary', 'driving_school',
}
# Named POIs worth putting on a building, best first.
NAME_PRIORITY = [
    ('shop', None), ('amenity', COMMERCIAL_AMENITY), ('tourism', {'hotel', 'guest_house', 'mall'}),
    ('amenity', {'school', 'college', 'university', 'place_of_worship', 'bus_station', 'police',
                 'post_office', 'townhall', 'public_building', 'community_centre', 'library'}),
    ('office', None), ('craft', None), ('healthcare', None),
]
SKIP_AMENITY = {'parking', 'atm', 'bench', 'waste_basket', 'toilets', 'bicycle_parking', 'shelter'}


def fetch(bbox, cell, cache):
    lon0, lat0, lon1, lat1 = bbox
    os.makedirs(cache, exist_ok=True)
    nx = max(1, math.ceil((lon1 - lon0) / cell))
    ny = max(1, math.ceil((lat1 - lat0) / cell))
    ways, nodes = {}, {}
    for i in range(nx):
        for j in range(ny):
            b = (lon0 + i * (lon1 - lon0) / nx, lat0 + j * (lat1 - lat0) / ny,
                 lon0 + (i + 1) * (lon1 - lon0) / nx, lat0 + (j + 1) * (lat1 - lat0) / ny)
            fn = os.path.join(cache, 'c%d_%d.osm' % (i, j))
            if not (os.path.exists(fn) and os.path.getsize(fn) > 500):
                url = 'https://api.openstreetmap.org/api/0.6/map?bbox=%.5f,%.5f,%.5f,%.5f' % b
                for _ in range(3):
                    try:
                        req = urllib.request.Request(url, headers={'User-Agent': UA})
                        open(fn, 'wb').write(urllib.request.urlopen(req, timeout=180).read())
                        break
                    except Exception as e:  # noqa: BLE001 - retry any transport error
                        print('  retry %s (%s)' % (fn, e), file=sys.stderr)
                        time.sleep(4)
                else:
                    sys.exit('fetch failed for %s' % (fn,))
                time.sleep(0.5)
            root = ET.parse(fn).getroot()
            for n in root.findall('node'):
                nid = n.get('id')
                if nid not in nodes:
                    nodes[nid] = (float(n.get('lat')), float(n.get('lon')),
                                  {c.get('k'): c.get('v') for c in n.findall('tag')})
            for w in root.findall('way'):
                wid = w.get('id')
                if wid not in ways:
                    ways[wid] = ({c.get('k'): c.get('v') for c in w.findall('tag')},
                                 [nodes[r.get('ref')][:2] for r in w.findall('nd')
                                  if r.get('ref') in nodes])
    return list(ways.values()), list(nodes.values())


def num(s):
    try:
        return float(str(s).split()[0])
    except Exception:  # noqa: BLE001 - tags are free text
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


def area2(poly):
    s = 0.0
    for i in range(len(poly)):
        x1, z1 = poly[i - 1]
        x2, z2 = poly[i]
        s += x1 * z2 - x2 * z1
    return abs(s) / 2


def in_poly(x, z, poly):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def poi_kind(t):
    """(rank, name, commercial, kind) for a tagged node, or None."""
    if t.get('amenity') in SKIP_AMENITY:
        return None
    name = (t.get('name') or '').strip()
    if not name:
        return None
    for rank, (key, values) in enumerate(NAME_PRIORITY):
        v = t.get(key)
        if not v:
            continue
        if values is None or v in values:
            commercial = (key == 'shop') or (key == 'amenity' and v in COMMERCIAL_AMENITY) or \
                         key in ('tourism', 'office', 'craft')
            return rank, name, commercial, v
    return None


def merge_shops(path, entries):
    old = json.load(open(path)) if os.path.exists(path) else []
    have = {}
    for e in old:
        have.setdefault(e['n'].lower(), []).append((e['x'], e['z']))
    added = 0
    for e in entries:
        near = have.get(e['n'].lower(), [])
        if any(math.hypot(x - e['x'], z - e['z']) < 30 for x, z in near):
            continue
        old.append(e)
        near.append((e['x'], e['z']))
        have[e['n'].lower()] = near
        added += 1
    json.dump(old, open(path, 'w'), separators=(',', ':'))
    return added, len(old)


def merge_landmarks(path, slug, names):
    data = {}
    if os.path.exists(path) and os.path.getsize(path) > 2:
        data = json.load(open(path))
    prev = set(data.get(slug, []))
    data[slug] = sorted(prev | set(names))
    json.dump(data, open(path, 'w'), indent=1, ensure_ascii=False)
    return len(data[slug])


def build(ways, nodes, origin, spawn_anchor, face, out_district, shops_path, landmarks_path,
          slug, write_tiles, out_tiles):
    lat0, lon0 = origin
    KX = 111320 * math.cos(math.radians(lat0))
    KZ = 110574

    def loc(lat, lon):
        return [round((lon - lon0) * KX, 1), round(-(lat - lat0) * KZ, 1)]

    def city(lat, lon):
        return [round((lon - CITY_ORIGIN[1]) * CITY_KX, 1), round(-(lat - CITY_ORIGIN[0]) * CITY_KZ, 1)]

    pois = []
    for lat, lon, t in nodes:
        k = poi_kind(t)
        if k:
            pois.append((loc(lat, lon), k[0], k[1], k[2], k[3], lat, lon))

    roads, blds, areas = [], [], []
    dropped = 0
    for t, geo in ways:
        if len(geo) < 2:
            continue
        p = [loc(g[0], g[1]) for g in geo]
        if 'building' in t and len(p) > 3:
            b = t['building']
            tt = b if b in ('apartments', 'house', 'commercial', 'kiosk') else 'yes'
            poly = p[:-1] if p[0] == p[-1] else p
            poly = simplify(poly, 0.25)
            if len(poly) < 3:
                continue
            if area2(poly) > MAX_FOOTPRINT:
                dropped += 1
                continue
            xs = [q[0] for q in poly]
            zs = [q[1] for q in poly]
            bb = (min(xs), max(xs), min(zs), max(zs))
            name = (t.get('name') or '').strip()
            best = None
            for (px, pz), rank, pname, commercial, kind, _la, _lo in pois:
                if not (bb[0] <= px <= bb[1] and bb[2] <= pz <= bb[3]):
                    continue
                if in_poly(px, pz, poly) and (best is None or rank < best[0]):
                    best = (rank, pname, commercial)
            if best:
                if not name:
                    name = best[1]
                if best[2] and tt == 'yes':
                    tt = 'commercial'
            blds.append({'p': poly, 'l': num(t.get('building:levels')),
                         'h': num(t.get('height')), 't': tt, 'n': name})
        elif t.get('highway') in W:
            roads.append({'k': t['highway'], 'w': W[t['highway']], 'n': (t.get('name') or '').strip(), 'p': p})
        else:
            k = None
            if t.get('leisure') in ('park', 'garden', 'pitch', 'playground', 'swimming_pool'):
                k = 'park' if t['leisure'] == 'playground' else t['leisure']
            elif t.get('landuse') in ('recreation_ground', 'grass', 'village_green'):
                k = 'park'
            elif t.get('natural') == 'beach':
                k = 'beach'
            if k and len(p) > 3:
                areas.append({'k': k, 'n': (t.get('name') or '').strip(),
                              'p': p[:-1] if p[0] == p[-1] else p})

    # Spawn: nearest vertex of a tertiary-or-bigger road to the requested anchor.
    spawn = list(spawn_anchor)
    best = 1e18
    for r in roads:
        if r['k'] in ('primary', 'secondary', 'tertiary'):
            for q in r['p']:
                d = math.hypot(q[0] - spawn_anchor[0], q[1] - spawn_anchor[1])
                if d < best:
                    best, spawn = d, q

    district = {'origin': [lat0, lon0], 'roads': roads, 'buildings': blds, 'areas': areas,
                'coast': [], 'spawn': spawn, 'face': face}
    os.makedirs(os.path.dirname(out_district), exist_ok=True)
    json.dump(district, open(out_district, 'w'), separators=(',', ':'))

    # Named places: shops get a signboard in the city world, names also list in the HUD.
    shops = [{'n': n, 'k': k, 'x': city(la, lo)[0], 'z': city(la, lo)[1]}
             for (_p, rank, n, _c, k, la, lo) in pois]
    shops.sort(key=lambda e: (e['k'] != 'mall', e['n']))
    added, total = merge_shops(shops_path, shops)
    named = sorted({n for (_p, _r, n, _c, _k, _la, _lo) in pois}, key=str.lower)
    nland = merge_landmarks(landmarks_path, slug, named[:400])

    ntiles = 0
    if write_tiles:
        ntiles = write_tile_files(ways, out_tiles)
    return district, dropped, added, total, nland, ntiles


def write_tile_files(ways, out_tiles):
    """Optional: same 500 m tiles osm2tiles.py writes, merged into whatever is already there."""
    def gm(lat, lon):
        return ((lon - CITY_ORIGIN[1]) * CITY_KX, -(lat - CITY_ORIGIN[0]) * CITY_KZ)

    tiles = {}
    for t, geo in ways:
        if len(geo) < 2:
            continue
        p = [gm(g[0], g[1]) for g in geo]
        if 'building' in t and len(p) > 3:
            poly = simplify(p[:-1] if p[0] == p[-1] else p, 0.25)
            if len(poly) < 3 or area2(poly) > MAX_FOOTPRINT:
                continue
            xs = [q[0] for q in poly]
            zs = [q[1] for q in poly]
            tt = t['building'] if t['building'] in ('apartments', 'house', 'commercial', 'kiosk') else 'yes'
            k = (int(math.floor(sum(xs) / len(xs) / TILE)), int(math.floor(sum(zs) / len(zs) / TILE)))
            tiles.setdefault(k, {'b': [], 'r': []})['b'].append(
                {'p': poly, 'l': num(t.get('building:levels')), 'h': num(t.get('height')),
                 't': tt, 'n': (t.get('name') or '').strip()})
        elif t.get('highway') in W:
            runs = {}

            def flush(k):
                r = runs.pop(k, None)
                if r and len(r) > 1:
                    tiles.setdefault(k, {'b': [], 'r': []})['r'].append(
                        {'k': t['highway'], 'w': W[t['highway']], 'n': (t.get('name') or '').strip(),
                         'p': simplify(r, 0.4)})

            for i in range(1, len(p)):
                k = (int(math.floor((p[i - 1][0] + p[i][0]) / 2 / TILE)),
                     int(math.floor((p[i - 1][1] + p[i][1]) / 2 / TILE)))
                if k in runs:
                    runs[k].append(p[i])
                else:
                    flush(k)
                    runs[k] = [p[i - 1], p[i]]
            for k in list(runs):
                flush(k)

    manifest_path = os.path.join(out_tiles, 'manifest.json')
    manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else \
        {'origin': list(CITY_ORIGIN), 'tile': TILE, 'tiles': {}}
    written = 0
    for (tx, tz), td in tiles.items():
        if not td['b'] and not td['r']:
            continue
        ox, oz = tx * TILE, tz * TILE
        loc = lambda poly: [[round(x - ox, 1), round(z - oz, 1)] for x, z in poly]  # noqa: E731
        fresh = {'b': [{'p': loc(b['p']), 'l': b['l'], 'h': b['h'], 't': b['t'], 'n': b['n']} for b in td['b']],
                 'r': [{'k': r['k'], 'w': r['w'], 'n': r['n'], 'p': loc(r['p'])} for r in td['r']]}
        name = '%d_%d.json' % (tx, tz)
        path = os.path.join(out_tiles, name)
        old = {'b': [], 'r': []}
        if os.path.exists(path):
            try:
                old = json.load(open(path))
            except ValueError:
                old = {'b': [], 'r': []}
        out = {'b': list(old.get('b', [])), 'r': list(old.get('r', []))}
        for b in fresh['b']:
            cx = sum(q[0] for q in b['p']) / len(b['p'])
            cz = sum(q[1] for q in b['p']) / len(b['p'])
            if any(abs(sum(q[0] for q in o['p']) / len(o['p']) - cx) < 2.0 and
                   abs(sum(q[1] for q in o['p']) / len(o['p']) - cz) < 2.0 for o in out['b'] if o['p']):
                continue
            out['b'].append(b)
        for r in fresh['r']:
            if any(o['k'] == r['k'] and o['p'] and r['p'] and
                   math.hypot(o['p'][0][0] - r['p'][0][0], o['p'][0][1] - r['p'][0][1]) < 3.0 and
                   math.hypot(o['p'][-1][0] - r['p'][-1][0], o['p'][-1][1] - r['p'][-1][1]) < 3.0
                   for o in out['r']):
                continue
            out['r'].append(r)
        json.dump(out, open(path, 'w'), separators=(',', ':'))
        manifest['tiles']['%d_%d' % (tx, tz)] = {'b': len(out['b']), 'r': len(out['r']),
                                                 's': os.path.getsize(path)}
        written += 1
    json.dump(manifest, open(manifest_path, 'w'), separators=(',', ':'))
    return written


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--slug', required=True)
    ap.add_argument('--bbox', required=True, help='lon0,lat0,lon1,lat1')
    ap.add_argument('--origin', required=True, help='lat0,lon0 of the district frame')
    ap.add_argument('--spawn', required=True, help='x,z anchor for the spawn, district metres')
    ap.add_argument('--face', type=float, default=0.0)
    ap.add_argument('--cell', type=float, default=0.02, help='fetch grid cell in degrees')
    ap.add_argument('--cache', default=None)
    ap.add_argument('--tiles', action='store_true', help='also merge 500 m city tiles')
    a = ap.parse_args()
    bbox = tuple(float(v) for v in a.bbox.split(','))
    origin = tuple(float(v) for v in a.origin.split(','))
    spawn = tuple(float(v) for v in a.spawn.split(','))
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    cache = a.cache or os.path.join('/tmp', 'osm-' + a.slug)
    ways, nodes = fetch(bbox, a.cell, cache)
    district, dropped, added, total, nland, ntiles = build(
        ways, nodes, origin, spawn, a.face,
        os.path.join(root, 'src/game/districts', a.slug, 'osm.json'),
        os.path.join(root, 'public/shops_jagadamba.json'),
        os.path.join(root, 'src/game/districts/osmkit/landmarks.json'),
        a.slug, a.tiles, os.path.join(root, 'public/tiles'))
    named = sum(1 for b in district['buildings'] if b['n'])
    comm = sum(1 for b in district['buildings'] if b['t'] == 'commercial')
    tagged = sum(1 for b in district['buildings'] if b['l'] or b['h'])
    print('ways %d  buildings %d (named %d, commercial %d, OSM-tagged height/levels %d, dropped %d)'
          % (len(ways), len(district['buildings']), named, comm, tagged, dropped))
    print('roads %d  areas %d  spawn %s' % (len(district['roads']), len(district['areas']), district['spawn']))
    print('shops +%d (total %d)  landmarks %d  tiles %d' % (added, total, nland, ntiles))


if __name__ == '__main__':
    main()
