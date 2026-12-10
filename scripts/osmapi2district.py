#!/usr/bin/env python3
"""OSM API (api.openstreetmap.org/api/0.6/map) extract -> district JSON in local metres (+X east, +Z south).

Why this exists next to osm2district.py: Overpass is blocked from the build boxes, so zones are pulled
straight from the OSM API (scripts/fetch_osm_api.py) and converted here. On top of the plain conversion it
keeps the detail that stops buildings reading as flat boxes:

  * building:levels / height when mapped (real storeys, not a guess)
  * a real building type (house / apartments / commercial / hotel / school / hospital / industrial / worship ...)
  * every named POI mapped into the footprint it sits in, so a shop's real name can hang on that shopfront
  * road width from width / lanes when tagged

Data (c) OpenStreetMap contributors, ODbL.

Usage:
  osmapi2district.py raw.json out.json LAT0 LON0 SPAWN_LAT SPAWN_LON [--half 1000]
"""
import json, math, sys

KX = lambda lat0: 111320 * math.cos(math.radians(lat0))
KZ = 110574.0

W = {'motorway': 14, 'trunk': 14, 'primary': 12, 'secondary': 10, 'tertiary': 8, 'tertiary_link': 6,
     'primary_link': 8, 'secondary_link': 8, 'trunk_link': 10, 'motorway_link': 10, 'residential': 6,
     'unclassified': 6, 'service': 4, 'services': 4, 'living_street': 5, 'pedestrian': 4, 'track': 3,
     'footway': 2, 'path': 2, 'steps': 2, 'cycleway': 2}

TYPES = [
    (('house', 'detached', 'bungalow', 'villa', 'terrace', 'semi', 'cabin', 'farm'), 'house'),
    (('apartments', 'residential', 'dormitory', 'terrace_house'), 'apartments'),
    (('commercial', 'retail', 'office', 'supermarket', 'mall', 'marketplace', 'kiosk_shop'), 'commercial'),
    (('hotel', 'hostel', 'guest_house', 'motel', 'resort'), 'hotel'),
    (('school', 'college', 'university', 'kindergarten', 'education'), 'school'),
    (('hospital', 'clinic', 'healthcare'), 'hospital'),
    (('industrial', 'warehouse', 'factory', 'manufacture', 'depot', 'hangar'), 'industrial'),
    (('church', 'temple', 'mosque', 'shrine', 'chapel', 'place_of_worship', 'religious'), 'worship'),
    (('garage', 'garages', 'shed', 'hut', 'carport', 'roof', 'service'), 'shed'),
    (('construction', 'ruins'), 'construction'),
    (('kiosk',), 'kiosk'),
    (('train_station', 'transportation', 'bus_station', 'parking'), 'transport'),
    (('government', 'public', 'civic', 'courthouse', 'fire_station', 'police'), 'government'),
]
TYPE_MAP = {k: v for keys, v in TYPES for k in keys}

POI_TAGS = ('shop', 'amenity', 'craft', 'office', 'tourism', 'leisure', 'healthcare')
POI_AMENITY = {'restaurant', 'cafe', 'fast_food', 'bank', 'atm', 'pharmacy', 'hospital', 'clinic', 'fuel',
               'marketplace', 'bus_station', 'place_of_worship', 'school', 'college', 'cinema', 'theatre',
               'police', 'post_office', 'fire_station', 'driving_school', 'nightclub', 'bar', 'pub',
               'internet_cafe', 'car_wash', 'car_repair', 'veterinary', 'dentist', 'doctors', 'library',
               'community_centre', 'townhall', 'courthouse', 'parking', 'taxi', 'bureau_de_change'}


def num(s, default=None):
    """First number in a tag like '12', '12 m', '40 ft', 'G+3'."""
    if s is None:
        return default
    s = str(s).strip().lower().replace(',', '.')
    if not s:
        return default
    if 'ft' in s or "'" in s:
        try:
            return round(float(''.join(c for c in s.split('ft')[0] if c.isdigit() or c == '.')) * 0.3048, 2)
        except Exception:
            return default
    if s.startswith('g+'):
        try:
            return 1 + int(s[2:])
        except Exception:
            return default
    tok = ''
    for c in s:
        if c.isdigit() or c == '.':
            tok += c
        elif tok:
            break
    try:
        return float(tok)
    except Exception:
        return default


def clean(n):
    return (n or '').split(';')[0].strip()


def ring(pts):
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    return pts


def area_of(p):
    a = 0.0
    for i in range(len(p)):
        x1, z1 = p[i]
        x2, z2 = p[(i + 1) % len(p)]
        a += x1 * z2 - x2 * z1
    return abs(a) / 2


def inside(x, z, p):
    c = False
    j = len(p) - 1
    for i in range(len(p)):
        xi, zi = p[i]
        xj, zj = p[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def main():
    src, out = sys.argv[1], sys.argv[2]
    lat0, lon0, slat, slon = (float(v) for v in sys.argv[3:7])
    half = 1000.0
    if '--half' in sys.argv:
        half = float(sys.argv[sys.argv.index('--half') + 1])
    kx, kz = KX(lat0), KZ
    pt = lambda la, lo: [round((lo - lon0) * kx, 1), round(-(la - lat0) * kz, 1)]

    d = json.load(open(src))
    nodes = d['nodes']
    ways = d['ways']

    roads, blds, areas, coast = [], [], [], []
    for w in ways:
        t = w['tags']
        nds = [nodes[r] for r in w['nds'] if r in nodes]
        if len(nds) < 2:
            continue
        p = [pt(la, lo) for la, lo, _ in nds]
        if 'building' in t and len(p) > 3:
            b = t['building']
            tt = TYPE_MAP.get(b, 'yes')
            lv = num(t.get('building:levels'))
            ht = num(t.get('height'))
            blds.append({'p': ring(p), 'l': lv, 'h': ht, 't': tt, 'n': clean(t.get('name')), 's': []})
        elif 'highway' in t and t['highway'] in W:
            wd = num(t.get('width')) or (num(t.get('lanes')) or 0) * 3.2 or W[t['highway']]
            roads.append({'k': t['highway'], 'w': round(max(2.0, min(20.0, wd)), 1), 'n': clean(t.get('name')), 'p': p})
        elif t.get('natural') == 'coastline':
            coast.append(p)
        else:
            k = None
            if t.get('leisure') in ('park', 'garden', 'pitch', 'swimming_pool'):
                k = t['leisure']
            elif t.get('natural') == 'beach':
                k = 'beach'
            elif t.get('natural') in ('water', 'wood', 'scrub') and len(p) > 3:
                k = 'park' if t['natural'] in ('wood', 'scrub') else 'water'
            elif t.get('landuse') in ('grass', 'recreation_ground', 'village_green'):
                k = 'park'
            if k and len(p) > 3:
                areas.append({'k': k, 'n': clean(t.get('name')), 'p': p})

    # named POIs -> the footprint they sit in (shops hang their real name on that shopfront)
    pois = []
    for nid, (la, lo, t) in nodes.items():
        kind = next((f"{tag}={t[tag]}" for tag in POI_TAGS if tag in t), None)
        if not kind or not t.get('name'):
            continue
        if 'amenity' in t and t['amenity'] not in POI_AMENITY:
            continue
        if 'leisure' in t and t['leisure'] not in ('fitness_centre', 'sports_centre', 'marketplace'):
            continue
        pois.append({'n': clean(t['name']), 'k': kind, 'p': pt(la, lo)})
    for w in ways:
        t = w['tags']
        if not t.get('name') or 'building' in t or 'highway' in t:
            continue
        kind = next((f"{tag}={t[tag]}" for tag in POI_TAGS if tag in t), None)
        if not kind:
            continue
        nds = [nodes[r] for r in w['nds'] if r in nodes]
        if not nds:
            continue
        pois.append({'n': clean(t['name']), 'k': kind,
                     'p': pt(sum(n[0] for n in nds) / len(nds), sum(n[1] for n in nds) / len(nds))})

    placed = 0
    for poi in pois:
        x, z = poi['p']
        host = None
        for b in blds:
            xs = [q[0] for q in b['p']]
            zs = [q[1] for q in b['p']]
            if xs[0] - 1 <= x <= max(xs) + 1 and min(zs) - 1 <= z <= max(zs) + 1 and inside(x, z, b['p']):
                host = b
                break
        if host is None:
            best, bd = None, 14.0
            for b in blds:
                cx = sum(q[0] for q in b['p']) / len(b['p'])
                cz = sum(q[1] for q in b['p']) / len(b['p'])
                dd = math.hypot(cx - x, cz - z)
                if dd < bd:
                    best, bd = b, dd
            host = best
        if host is None:
            continue
        if len(host['s']) < 4:
            host['s'].append(poi['n'])
        if host['t'] in ('yes', 'house', 'shed', 'construction') and poi['k'].split('=')[0] in ('shop', 'amenity', 'craft', 'office'):
            host['t'] = 'commercial' if poi['k'].split('=')[1] not in ('place_of_worship',) else host['t']
        placed += 1

    # coastline: chain ways (OSM keeps water on the right of travel), drop short harbour/pond edges
    chain = []
    rest = [c[:] for c in coast]
    if rest:
        chain = rest.pop(0)
        while rest:
            for i, c in enumerate(rest):
                if math.dist(c[0], chain[-1]) < 3:
                    chain += c[1:]
                    rest.pop(i)
                    break
                if math.dist(c[-1], chain[0]) < 3:
                    chain = c[:-1] + chain
                    rest.pop(i)
                    break
            else:
                break
    if chain and sum(math.dist(chain[i - 1], chain[i]) for i in range(1, len(chain))) < 1500:
        chain = []

    # spawn: the busiest street corner in the zone - the road vertex with the most named shops and
    # buildings within 70 m - so you land on a real commercial stretch, not in an empty depot yard.
    shops_xy = [p['p'] for p in pois]
    bcent = [[sum(q[0] for q in b['p']) / len(b['p']), sum(q[1] for q in b['p']) / len(b['p'])] for b in blds]
    spawn, face, best = [0, 0], 0.0, -1e18
    for r in roads:
        if r['k'] in ('footway', 'steps', 'path', 'cycleway', 'service', 'track'):
            continue
        weight = 1.0 if r['k'] in ('primary', 'secondary', 'tertiary') else 0.6
        for i, q in enumerate(r['p']):
            ns = sum(1 for sp in shops_xy if abs(sp[0] - q[0]) < 70 and abs(sp[1] - q[1]) < 70)
            nb = sum(1 for bc in bcent if abs(bc[0] - q[0]) < 70 and abs(bc[1] - q[1]) < 70)
            score = (ns * 3 + min(nb, 60)) * weight
            if score > best:
                best = score
                spawn = q
                a = r['p'][max(0, i - 1)]
                b2 = r['p'][min(len(r['p']) - 1, i + 1)]
                face = round(math.atan2(b2[1] - a[1], b2[0] - a[0]), 3)
    json.dump({'origin': [lat0, lon0], 'roads': roads, 'buildings': blds, 'areas': areas,
               'coast': chain, 'spawn': spawn, 'face': face}, open(out, 'w'), separators=(',', ':'))
    print(f"{out}: roads={len(roads)} buildings={len(blds)} areas={len(areas)} coast={len(chain)} "
          f"poi={len(pois)} placed={placed} named={sum(1 for b in blds if b['n'])} "
          f"levels={sum(1 for b in blds if b['l'])} height={sum(1 for b in blds if b['h'])} "
          f"withShops={sum(1 for b in blds if b['s'])} spawn={spawn} face={face}")


if __name__ == '__main__':
    main()
