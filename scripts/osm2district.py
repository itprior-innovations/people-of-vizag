#!/usr/bin/env python3
"""Overpass `out geom` JSON -> compact district JSON in local metres (+X east, +Z south).
Data (c) OpenStreetMap contributors, ODbL. Usage: osm2district.py in.json out.json lat0 lon0"""
import json, math, sys
src, out, lat0, lon0 = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])  # optional --center: spawn near the box centre instead of the coast
KX = 111320 * math.cos(math.radians(lat0)); KZ = 110574
def pt(g): return [round((g['lon'] - lon0) * KX, 1), round(-(g['lat'] - lat0) * KZ, 1)]
W = {'motorway':14,'trunk':14,'primary':12,'secondary':10,'tertiary':8,'tertiary_link':6,'primary_link':8,'residential':6,'unclassified':6,'service':4,'track':3,'footway':2,'path':2,'steps':2,'cycleway':2,'living_street':5}
d = json.load(open(src)); roads=[]; blds=[]; areas=[]; coast=[]
for e in d['elements']:
    if e['type'] != 'way' or 'geometry' not in e: continue
    t = e.get('tags', {}); p = [pt(g) for g in e['geometry']]
    if len(p) < 2: continue
    if 'building' in t and len(p) > 3:
        b = t['building']; tt = b if b in ('apartments','house','commercial','kiosk') else 'yes'
        def num(s):
            try: return float(str(s).split()[0])
            except Exception: return None
        blds.append({'p': p[:-1] if p[0] == p[-1] else p, 'l': num(t.get('building:levels')), 'h': num(t.get('height')), 't': tt, 'n': t.get('name', '')})
    elif 'highway' in t and t['highway'] in W:
        roads.append({'k': t['highway'], 'w': W[t['highway']], 'n': t.get('name', ''), 'p': p})
    elif t.get('natural') == 'coastline': coast.append(p)
    else:
        k = t.get('leisure') if t.get('leisure') in ('park','garden','pitch','swimming_pool') else ('beach' if t.get('natural') == 'beach' else None)
        if k and len(p) > 3: areas.append({'k': k, 'n': t.get('name', ''), 'p': p})
# chain coastline ways into one polyline (OSM: water on the right of travel)
chain = []
rest = [c[:] for c in coast]
if rest:
    chain = rest.pop(0)
    while rest:
        for i, c in enumerate(rest):
            if math.dist(c[0], chain[-1]) < 3: chain += c[1:]; rest.pop(i); break
            if math.dist(c[-1], chain[0]) < 3: chain = c[:-1] + chain; rest.pop(i); break
        else: break
# a short coastline is a harbour or pond edge, not open sea: drop it
if chain and sum(math.dist(chain[i-1], chain[i]) for i in range(1, len(chain))) < 1500: chain = []
# spawn: road vertex (tertiary or bigger) nearest the coast among those with 8+ buildings within 90 m
spawn = [0, 0]
if True:
    cs = [((b['p'][0][0], b['p'][0][1])) for b in blds]
    allp = [q for b in blds for q in b['p']]
    best = 1e18
    for r in roads:
        if r['k'] in ('primary', 'secondary', 'tertiary'):
            for q in r['p']:
                if sum(1 for c in cs if abs(c[0]-q[0]) < 90 and abs(c[1]-q[1]) < 90) < 8: continue
                dd = min(math.dist(q, c) for c in chain[::5]) if (chain and '--center' not in sys.argv) else math.hypot(q[0], q[1])
                if any(abs(a[0]-q[0]) < 9 and abs(a[1]-q[1]) < 9 for a in allp): continue
                if dd < best: best = dd; spawn = q
json.dump({'origin': [lat0, lon0], 'roads': roads, 'buildings': blds, 'areas': areas, 'coast': chain, 'spawn': spawn}, open(out, 'w'), separators=(',', ':'))
print(len(roads), len(blds), len(areas), len(chain), spawn)
