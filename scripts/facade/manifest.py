#!/usr/bin/env python3
"""Plot manifest for a district's facade atlas.

Reads the district's osm.json (OSM footprints) and writes one entry per building:
plot id, centroid, footprint area, frontage length (longest edge, the face a crop is shot
against) and an estimated storey count. The atlas crops are keyed to these plot ids, so a
photograph of a building lands on the building it was taken of.

    python3 scripts/facade/manifest.py --district rkbeach \
        --src src/game/districts/rkbeach/osm.json --out public/facades/rkbeach-plots.json
"""
import argparse, json, math, os


def area(p):
    a = 0.0
    for i in range(len(p)):
        x1, z1 = p[i]
        x2, z2 = p[(i + 1) % len(p)]
        a += x1 * z2 - x2 * z1
    return abs(a) / 2


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--district', required=True)
    ap.add_argument('--src', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    raw = json.load(open(a.src))
    rows = []
    for i, b in enumerate(raw.get('buildings', [])):
        p = b.get('p') or []
        if len(p) < 3:
            continue
        xs = [q[0] for q in p]
        zs = [q[1] for q in p]
        front = 0.0
        for j in range(len(p)):
            x1, z1 = p[j]
            x2, z2 = p[(j + 1) % len(p)]
            front = max(front, math.hypot(x2 - x1, z2 - z1))
        h = b.get('h')
        storeys = int(round(h / 3.2)) if h else None
        rows.append({'id': '%s-%04d' % (a.district, i), 'i': i,
                     'cx': round(sum(xs) / len(xs), 1), 'cz': round(sum(zs) / len(zs), 1),
                     'area': round(area(p), 1), 'frontage': round(front, 1),
                     'storeys': storeys, 'name': b.get('n') or '', 'type': b.get('t') or ''})
    os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
    json.dump({'district': a.district, 'plots': rows}, open(a.out, 'w'), indent=1)
    named = sum(1 for r in rows if r['name'])
    print('%s: %d plots, %d named, frontage %.1f-%.1f m' %
          (a.district, len(rows), named,
           min((r['frontage'] for r in rows), default=0), max((r['frontage'] for r in rows), default=0)))


if __name__ == '__main__':
    main()
