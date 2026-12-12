#!/usr/bin/env python3
"""Beach Road frontage for the RK Beach district, straight from the OSM API.

Writes src/game/districts/rkbeach/frontage.json:
  real[]  buildings that front Beach Road (within 50 m), with their frontage width,
          depth, building:levels where tagged, and name
  pois[]  named shops / amenities / tourism nodes within 55 m of the road

Data (c) OpenStreetMap contributors, ODbL. Overpass is not used (it rate-limits these
boxes); this hits the plain map endpoint instead.
"""
import json, math, subprocess, sys, xml.etree.ElementTree as ET

LAT0, LON0 = 17.7135, 83.3235           # district origin (same as osm.json)
MLAT = 111320.0
MLON = 111320.0 * math.cos(math.radians(LAT0))
BOX = (83.3155, 17.7040, 83.3375, 17.7210)   # lon0, lat0, lon1, lat1
OUT = 'src/game/districts/rkbeach/frontage.json'


def fetch(path):
    url = f"https://api.openstreetmap.org/api/0.6/map?bbox={BOX[0]},{BOX[1]},{BOX[2]},{BOX[3]}"
    subprocess.run(['curl', '-s', '-m', '110', '-A',
                    'people-of-vizag/0.1 (github.com/itprior-innovations/people-of-vizag)',
                    url, '-o', path], check=True)
    return ET.parse(path).getroot()


def main():
    root = fetch('/tmp/osm_frontage.xml')
    N = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in root.findall('node')}

    def xy(lon, lat):
        return ((lon - LON0) * MLON, -(lat - LAT0) * MLAT)

    ways = []
    for w in root.findall('way'):
        tags = {t.get('k'): t.get('v') for t in w.findall('tag')}
        pts = [xy(*N[nd.get('ref')]) for nd in w.findall('nd') if nd.get('ref') in N]
        if len(pts) >= 2:
            ways.append((w.get('id'), tags, pts))

    road_ways = sorted([w for w in ways if w[1].get('name') == 'Beach Road' and 'highway' in w[1]],
                       key=lambda w: -len(w[2]))
    road = road_ways[0][2]
    cum = [0.0]
    for i in range(1, len(road)):
        cum.append(cum[-1] + math.hypot(road[i][0] - road[i - 1][0], road[i][1] - road[i - 1][1]))

    def project(p):
        best = (1e9, 0.0, (0.0, 0.0))
        for j in range(1, len(road)):
            ax, az = road[j - 1]
            bx, bz = road[j]
            dx, dz = bx - ax, bz - az
            l2 = dx * dx + dz * dz or 1.0
            t = max(0.0, min(1.0, ((p[0] - ax) * dx + (p[1] - az) * dz) / l2))
            d = math.hypot(p[0] - (ax + t * dx), p[1] - (az + t * dz))
            if d < best[0]:
                l = math.hypot(dx, dz) or 1.0
                best = (d, cum[j - 1] + t * (cum[j] - cum[j - 1]), (dx / l, dz / l))
        return best

    def centroid(p):
        return (sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p))

    real = []
    for wid, tags, pts in ways:
        if 'building' not in tags or len(pts) < 4:
            continue
        c = centroid(pts)
        if abs(c[0]) > 640 or abs(c[1]) > 460:
            continue
        d, s, (tx, tz) = project(c)
        # The cutoff is "does this building front the road", and a building's front edge is what
        # fronts the road, not its middle. Testing the centroid dropped every deep block: Apollo
        # Pharmacy's block is 38.6 m deep, its front edge 28.0 m from the centreline and its centroid
        # 54.1 m, so a 50 m centroid rule threw away a pharmacy standing on Beach Road. Ten buildings
        # in this box are like that. `d` stays the centroid distance (the row's own front/back test
        # uses it); `de` is the nearest point of the footprint, and the cutoff uses that.
        de = min(project(q)[0] for q in pts)
        if de >= 50:
            continue
        # Frontage width and depth in the BUILDING's own frame, not the road's. Measuring the extent
        # along the road's axes gives a bounding box, not a footprint: across the 53 buildings it
        # overstates true area by a median 51% and up to 3.4x, so a modest building standing at an
        # angle to Beach Road could be dropped by the row's "depth under 34 m" test for being deep
        # when it is not. The minimum-area rectangle is the footprint's own rectangle; w is the side
        # that faces the road (the one closer to the road tangent), dep the other.
        def hull(ps):
            qs = sorted(set(ps))
            if len(qs) < 3:
                return qs
            def cross(o, a, b):
                return (a[0]-o[0])*(b[1]-o[1]) - (a[1]-o[1])*(b[0]-o[0])
            lo = []
            for q in qs:
                while len(lo) >= 2 and cross(lo[-2], lo[-1], q) <= 0:
                    lo.pop()
                lo.append(q)
            up = []
            for q in reversed(qs):
                while len(up) >= 2 and cross(up[-2], up[-1], q) <= 0:
                    up.pop()
                up.append(q)
            return lo[:-1] + up[:-1]
        H = hull([(round(q[0], 2), round(q[1], 2)) for q in pts]) or [(0.0, 0.0)]
        best = None
        for i in range(len(H)):
            a = H[i]
            b = H[(i + 1) % len(H)]
            ex, ez = b[0]-a[0], b[1]-a[1]
            L = math.hypot(ex, ez)
            if L < 1e-6:
                continue
            ux, uz = ex/L, ez/L
            us = [q[0]*ux + q[1]*uz for q in H]
            vs = [-q[0]*uz + q[1]*ux for q in H]
            su, sv = max(us)-min(us), max(vs)-min(vs)
            if best is None or su*sv < best[0]:
                best = (su*sv, su, sv, ux, uz)
        if best is None:
            along = [(-(q[1] - c[1]) * tz + (q[0] - c[0]) * tx) for q in pts]
            across = [((q[0] - c[0]) * tz + (q[1] - c[1]) * -tx) for q in pts]
        else:
            _, su, sv, ux, uz = best
            # which side faces the road: the one whose axis is closer to the road tangent
            if abs(ux*tx + uz*tz) >= abs(ux*-tz + uz*tx):
                along, across = [0.0, su], [0.0, sv]
            else:
                along, across = [0.0, sv], [0.0, su]
        real.append({
            's': round(s, 1), 'd': round(d, 1), 'de': round(de, 1), 'x': round(c[0], 1), 'z': round(c[1], 1),
            'w': round(max(along) - min(along), 1), 'dep': round(max(across) - min(across), 1),
            'lv': int(tags['building:levels']) if tags.get('building:levels', '').isdigit() else None,
            'n': tags.get('name'), 'b': tags.get('building'),
            'shop': tags.get('shop'), 'am': tags.get('amenity'), 'tou': tags.get('tourism'),
            'roof': tags.get('roof:shape'),
        })
    real.sort(key=lambda r: r['s'])

    pois = []
    for wid, tags, pts in ways:
        c = centroid(pts)
        if abs(c[0]) > 640 or abs(c[1]) > 460:
            continue
        if not any(k in tags for k in ('shop', 'amenity', 'tourism', 'leisure', 'office')):
            continue
        d, s, _ = project(c)
        if d < 55:
            pois.append({'n': tags.get('name'), 'k': tags.get('shop') or tags.get('amenity') or tags.get('tourism') or tags.get('leisure') or tags.get('office'),
                         's': round(s, 1), 'x': round(c[0], 1), 'z': round(c[1], 1), 'd': round(d, 1)})
    for n in root.findall('node'):
        tags = {t.get('k'): t.get('v') for t in n.findall('tag')}
        if not tags or not any(k in tags for k in ('shop', 'amenity', 'tourism', 'leisure', 'office')):
            continue
        p = xy(float(n.get('lon')), float(n.get('lat')))
        if abs(p[0]) > 640 or abs(p[1]) > 460:
            continue
        d, s, _ = project(p)
        if d < 55:
            pois.append({'n': tags.get('name'), 'k': tags.get('shop') or tags.get('amenity') or tags.get('tourism') or tags.get('leisure') or tags.get('office'),
                         's': round(s, 1), 'x': round(p[0], 1), 'z': round(p[1], 1), 'd': round(d, 1)})
    pois.sort(key=lambda p: p['s'])

    out = {'origin': [LAT0, LON0], 'road': [[round(x, 1), round(z, 1)] for x, z in road],
           'roadLen': round(cum[-1], 1), 'real': real, 'pois': pois}
    with open(OUT, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print(f"{OUT}: {len(real)} frontage buildings, {len(pois)} nearby named POIs, road {cum[-1]:.0f} m")


if __name__ == '__main__':
    main()
