#!/usr/bin/env python3
"""District builder with POI merge (used for Rushikonda and Lawsons Bay).

Same geometry rules and coordinate transform as scripts/osm2district.py, plus:
  * real shop / restaurant / hotel POIs from OSM nodes merged onto the building
    footprint that contains them (name + commercial frontage), so the world can
    show real signboards and awnings instead of anonymous boxes;
  * heights from OSM building:levels / height when tagged, otherwise inferred
    from building type, POI type and distance to the beach road.

Data (c) OpenStreetMap contributors, ODbL.
Usage: osm2district_pois.py in.xml out.json lat0 lon0 [--center]
"""
import json, math, sys
import xml.etree.ElementTree as ET

src, out = sys.argv[1], sys.argv[2]
lat0, lon0 = float(sys.argv[3]), float(sys.argv[4])
center = '--center' in sys.argv
KX = 111320 * math.cos(math.radians(lat0))
KZ = 110574


def pt(lat, lon):
    return [round((lon - lon0) * KX, 1), round(-(lat - lat0) * KZ, 1)]


W = {'motorway': 14, 'trunk': 14, 'primary': 12, 'secondary': 10, 'tertiary': 8, 'tertiary_link': 6,
     'primary_link': 8, 'residential': 6, 'unclassified': 6, 'service': 4, 'track': 3, 'footway': 2,
     'path': 2, 'steps': 2, 'cycleway': 2, 'living_street': 5}

root = ET.parse(src).getroot()
N = {}
for n in root.findall('node'):
    N[n.get('id')] = (float(n.get('lat')), float(n.get('lon')),
                      {x.get('k'): x.get('v') for x in n.findall('tag')})

roads, blds, areas, coast = [], [], [], []
for w in root.findall('way'):
    t = {x.get('k'): x.get('v') for x in w.findall('tag')}
    geo = [N[nd.get('ref')] for nd in w.findall('nd') if nd.get('ref') in N]
    if len(geo) < 2:
        continue
    p = [pt(g[0], g[1]) for g in geo]
    if 'building' in t and len(p) > 3:
        b = t['building']
        tt = b if b in ('apartments', 'house', 'commercial', 'kiosk') else 'yes'

        def num(s):
            try:
                return float(str(s).split()[0])
            except Exception:
                return None
        blds.append({'p': p[:-1] if p[0] == p[-1] else p, 'l': num(t.get('building:levels')),
                     'h': num(t.get('height')), 't': tt, 'n': t.get('name', '')})
    elif 'highway' in t and t['highway'] in W:
        roads.append({'k': t['highway'], 'w': W[t['highway']], 'n': t.get('name', ''), 'p': p})
    elif t.get('natural') == 'coastline':
        coast.append(p)
    else:
        k = t.get('leisure') if t.get('leisure') in ('park', 'garden', 'pitch', 'swimming_pool') else (
            'beach' if t.get('natural') == 'beach' else None)
        if k and len(p) > 3:
            areas.append({'k': k, 'n': t.get('name', ''), 'p': p})

# chain coastline ways into one polyline (OSM: water on the right of travel)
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

# --- POIs: shops, restaurants, hotels, banks, clinics, schools, temples, fuel ---
POI_KEYS = ('shop', 'amenity', 'tourism', 'office', 'healthcare', 'leisure')
SHOPPY = {'shop', 'amenity', 'tourism', 'office', 'healthcare'}
pois = []
for nid, (lat, lon, tags) in N.items():
    name = tags.get('name') or tags.get('brand')
    if not name:
        continue
    kind = next((tags[k] for k in POI_KEYS if tags.get(k) and tags[k] not in ('yes', 'no')), '')
    if not kind:
        continue
    x, z = pt(lat, lon)
    pois.append({'n': name, 'k': kind, 'x': x, 'z': z,
                 'shop': any(tags.get(k) for k in ('shop', 'amenity', 'tourism', 'office', 'healthcare'))})

print('pois', len(pois), file=sys.stderr)


def in_poly(x, z, p):
    c = False
    for i in range(len(p)):
        j = i - 1
        xi, zi = p[i]
        xj, zj = p[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
    return c


def dist_to_coast(x, z):
    if not chain:
        return 1e9
    return min(math.hypot(x - q[0], z - q[1]) for q in chain[::2])


# --- merge POIs onto footprints and assign heights ---
# Which name a footprint gets when several POIs stand on it. Taking the first one in OSM
# order is arbitrary and it drops the name that matters: a mall's cinema lost to a kiosk
# on the same footprint. Significance first (named beats unnamed, a destination beats a
# shop type), then the biggest kind, then the nearest to the footprint centre.
BIG = ('mall', 'cinema', 'department_store', 'hospital', 'hotel', 'resort', 'supermarket', 'marketplace', 'college', 'university', 'station', 'bus_station')
MID = ('restaurant', 'cafe', 'bank', 'pharmacy', 'clothing', 'electronics', 'furniture', 'jewellery', 'bakery', 'fast_food', 'food_court')


def poi_rank(q, cx, cz):
    k = q['k'] or ''
    tier = 0 if k in BIG else (1 if k in MID else (3 if k in ('kiosk', 'vending_machine', 'atm') else 2))
    return (0 if q['n'] else 1, tier, round(math.hypot(q['x'] - cx, q['z'] - cz), 1))


named = 0
for b in blds:
    xs = [q[0] for q in b['p']]
    zs = [q[1] for q in b['p']]
    cx, cz = sum(xs) / len(xs), sum(zs) / len(zs)
    inside = [q for q in pois if in_poly(q['x'], q['z'], b['p'])]
    if not inside:
        inside = [q for q in pois if abs(q['x'] - cx) < 9 and abs(q['z'] - cz) < 9]
        inside = inside[:1]
    inside.sort(key=lambda q: poi_rank(q, cx, cz))
    if inside and not b['n']:
        b['n'] = inside[0]['n']
        named += 1
    if inside and any(q['shop'] for q in inside) and b['t'] in ('yes', 'house', 'apartments'):
        b['t'] = 'commercial'
    # heights: tagged wins; otherwise type + POI + beach-road position
    if b['h'] is None and b['l'] is None:
        dc = dist_to_coast(cx, cz)
        k = inside[0]['k'] if inside else ''
        if k in ('hotel', 'resort', 'apartment', 'hospital', 'mall', 'supermarket'):
            h = 3.2 * (4 + (hash((round(cx), round(cz))) % 4))
        elif b['t'] == 'apartments':
            h = 3.2 * (4 + (hash((round(cx), round(cz))) % 3))
        elif b['t'] == 'commercial':
            h = 3.2 * (2 + (hash((round(cx), round(cz))) % 3))
        elif b['t'] == 'kiosk':
            h = 3.0
        elif b['t'] == 'house':
            h = 6.4 if hash((round(cx), round(cz))) % 3 else 9.6
        else:
            h = 3.2 * (2 + (hash((round(cx), round(cz))) % 3))
        if dc < 120 and h < 9.6:
            h += 3.2  # beach frontage builds up
        b['h'] = round(h, 1)

# Street stalls: a named cafe / tea stall / petty shop that sits on no footprint gets a
# small kiosk footprint of its own, so real names appear as stalls instead of empty road.
STALL = ('cafe', 'fast_food', 'food_court', 'restaurant', 'bakery', 'convenience', 'kiosk',
         'tea', 'coffee', 'snack', 'street_vendor', 'beverages', 'butcher', 'greengrocer',
         'supermarket', 'mobile_phone', 'clothes', 'hardware', 'pharmacy', 'beauty')
kiosks = 0
for q in pois:
    if q['k'] not in STALL:
        continue
    if any(in_poly(q['x'], q['z'], b['p']) for b in blds):
        continue
    if any(abs(q['x'] - b['p'][0][0]) < 6 and abs(q['z'] - b['p'][0][1]) < 6 for b in blds):
        continue
    if dist_to_coast(q['x'], q['z']) < 3:
        continue
    w, d2 = 3.2, 2.6
    blds.append({'p': [[round(q['x'] - w, 1), round(q['z'] - d2, 1)], [round(q['x'] + w, 1), round(q['z'] - d2, 1)],
                       [round(q['x'] + w, 1), round(q['z'] + d2, 1)], [round(q['x'] - w, 1), round(q['z'] + d2, 1)]],
                 'l': None, 'h': 3.0, 't': 'kiosk', 'n': q['n']})
    kiosks += 1
print('kiosk stalls', kiosks, file=sys.stderr)
print('buildings', len(blds), 'named from POI', named, file=sys.stderr)

# spawn: road vertex (tertiary or bigger) nearest the coast with 8+ buildings within 90 m
spawn = [0, 0]
allp = [q for b in blds for q in b['p']]
cs = [(b['p'][0][0], b['p'][0][1]) for b in blds]
best = 1e18
for r in roads:
    if r['k'] in ('primary', 'secondary', 'tertiary'):
        for q in r['p']:
            if sum(1 for c in cs if abs(c[0] - q[0]) < 90 and abs(c[1] - q[1]) < 90) < 8:
                continue
            dd = min(math.dist(q, c) for c in chain[::5]) if (chain and not center) else math.hypot(q[0], q[1])
            if any(abs(a[0] - q[0]) < 9 and abs(a[1] - q[1]) < 9 for a in allp):
                continue
            if dd < best:
                best = dd
                spawn = q

json.dump({'origin': [lat0, lon0], 'roads': roads, 'buildings': blds, 'areas': areas,
           'coast': chain, 'spawn': spawn}, open(out, 'w'), separators=(',', ':'))
print('roads', len(roads), 'buildings', len(blds), 'areas', len(areas), 'coast', len(chain), 'spawn', spawn,
      'named', sum(1 for b in blds if b['n']), file=sys.stderr)
