#!/usr/bin/env python3
"""Merge the 12 Overpass/PBF chunks into 500m render tiles.
Data (c) OpenStreetMap contributors, ODbL. Heights INFERRED downstream unless OSM tags levels/height.
Output: /tmp/pov/public/tiles/<tx>_<tz>.json + manifest.json. Coords are tile-local metres
(+X east, +Z south) relative to the tile's own SW corner, city origin at ORIGIN lat/lon."""
import json, math, glob, os

RAW = '/tmp/pov/data/osm-raw/tile_*.json'
OUT = '/tmp/pov/public/tiles'
ORIGIN = (17.70, 83.20)
TILE = 500.0
KX = 111320 * math.cos(math.radians(ORIGIN[0]))
KZ = 110574

W = {'motorway':14,'trunk':14,'primary':12,'secondary':10,'tertiary':8,'tertiary_link':6,
     'primary_link':8,'secondary_link':8,'residential':6,'unclassified':6,'service':4,
     'track':3,'footway':2,'path':2,'steps':2,'cycleway':2,'living_street':5}

def gm(lat, lon):
    return ((lon - ORIGIN[1]) * KX, -(lat - ORIGIN[0]) * KZ)  # global city metres

def num(s):
    try: return float(str(s).split()[0])
    except Exception: return None

def simplify(p, eps):
    # Douglas-Peucker, iterative
    if len(p) < 3: return p
    keep = [False]*len(p); keep[0] = keep[-1] = True
    stack = [(0, len(p)-1)]
    while stack:
        a, b = stack.pop()
        ax, az = p[a]; bx, bz = p[b]
        dx, dz = bx-ax, bz-az
        L2 = dx*dx + dz*dz or 1e-9
        dmax, imax = 0, -1
        for i in range(a+1, b):
            px, pz = p[i]
            t = max(0, min(1, ((px-ax)*dx + (pz-az)*dz)/L2))
            d = math.hypot(px-(ax+dx*t), pz-(az+dz*t))
            if d > dmax: dmax, imax = d, i
        if dmax > eps:
            keep[imax] = True
            stack.append((a, imax)); stack.append((imax, b))
    return [p[i] for i in range(len(p)) if keep[i]]

# 1. merge + dedupe by way id, convert to global metres
ways = {}
for f in sorted(glob.glob(RAW)):
    d = json.load(open(f))
    for e in d.get('elements', []):
        if e.get('type') != 'way' or 'geometry' not in e or e['id'] in ways: continue
        t = e.get('tags', {})
        is_b = 'building' in t
        is_r = t.get('highway') in W
        if not (is_b or is_r): continue
        p = [gm(g['lat'], g['lon']) for g in e['geometry']]
        if len(p) < 2: continue
        ways[e['id']] = (t, p, is_b)

print('unique ways', len(ways))

# 2. bucket into tiles
tiles = {}  # (tx,tz) -> {b:[], r:[]}
def tkey(x, z): return (math.floor(x/TILE), math.floor(z/TILE))

for wid, (t, p, is_b) in ways.items():
    xs = [q[0] for q in p]; zs = [q[1] for q in p]
    if is_b:
        if len(p) < 4: continue
        tt = t['building']
        tt = tt if tt in ('apartments','house','commercial','kiosk') else 'yes'
        poly = p[:-1] if p[0] == p[-1] else p
        poly = simplify(poly, 0.25)
        if len(poly) < 3: continue
        cx, cz = sum(xs)/len(xs), sum(zs)/len(zs)
        rec = {'p': poly, 'l': num(t.get('building:levels')), 'h': num(t.get('height')),
               't': tt, 'n': t.get('name','')}
        k = tkey(cx, cz)
        tiles.setdefault(k, {'b': [], 'r': []})['b'].append(rec)
    else:
        # bucket per-segment so no two tiles draw the same stretch (avoids z-fighting)
        runs = {}  # (tx,tz) -> current run of points
        def flush(k):
            r = runs.pop(k, None)
            if r and len(r) > 1:
                tiles.setdefault(k, {'b': [], 'r': []})['r'].append(
                    {'k': t['highway'], 'w': W[t['highway']], 'n': t.get('name',''), 'p': simplify(r, 0.4)})
            elif r is not None:
                runs[k] = r
        for i in range(1, len(p)):
            mx, mz = (p[i-1][0]+p[i][0])/2, (p[i-1][1]+p[i][1])/2
            k = tkey(mx, mz)
            if k in runs:
                runs[k].append(p[i])
            else:
                flush(k)
                runs[k] = [p[i-1], p[i]]
        for k in list(runs): flush(k)

# 3. write tile-local JSON
os.makedirs(OUT, exist_ok=True)
for old in glob.glob(os.path.join(OUT, '*.json')): os.remove(old)
manifest = {'origin': ORIGIN, 'tile': TILE, 'tiles': {}}
total_b = total_r = 0
for (tx, tz), td in sorted(tiles.items()):
    ox, oz = tx*TILE, tz*TILE
    def loc(poly): return [[round(x-ox, 1), round(z-oz, 1)] for x, z in poly]
    out = {
        'b': [{'p': loc(b['p']), 'l': b['l'], 'h': b['h'], 't': b['t'], 'n': b['n']} for b in td['b']],
        'r': [{'k': r['k'], 'w': r['w'], 'n': r['n'], 'p': loc(r['p'])} for r in td['r']],
    }
    name = f'{tx}_{tz}.json'
    with open(os.path.join(OUT, name), 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    manifest['tiles'][f'{tx}_{tz}'] = {'b': len(td['b']), 'r': len(td['r']),
                                       's': os.path.getsize(os.path.join(OUT, name))}
    total_b += len(td['b']); total_r += len(td['r'])

with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
    json.dump(manifest, f, separators=(',', ':'))

sizes = [v['s'] for v in manifest['tiles'].values()]
print('tiles', len(manifest['tiles']), 'buildings', total_b, 'roads', total_r)
print('tile size min/med/max KB', min(sizes)//1024, sorted(sizes)[len(sizes)//2]//1024, max(sizes)//1024)
print('total MB', sum(sizes)/1e6)
