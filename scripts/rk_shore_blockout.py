#!/usr/bin/env python3
"""Render a fixed, top-down blockout of the RK Beach shore from the checked-in OSM data.

From the repo root: python scripts/rk_shore_blockout.py > rk-shore.svg
No external dependencies, network, assets or changes to the runtime world.
"""
import json
from pathlib import Path

world = json.loads(Path('src/game/districts/rkbeach/osm.json').read_text())
coast = world['coast'][0] + world['coast'][1][1:]
xmin, zmin, scale = -730, -365, 0.61
W, H = 920, 690

def xy(x, z):
    return (35 + (x - xmin) * scale, 102 + (z - zmin) * scale)

def points(path):
    return ' '.join(f'{x:.1f},{y:.1f}' for x, y in (xy(*p) for p in path))

def coast_z(x):
    for (a,b),(c,d) in zip(coast,coast[1:]):
        if a <= x <= c and c != a:
            return b+(x-a)*(d-b)/(c-a)
    raise ValueError(f'{x} lies outside the mapped coastline')

line = [(xmin,coast_z(xmin))] + [p for p in coast if xmin < p[0] < 700] + [(700,coast_z(700))]
clipped_fill = [p for p in coast if -700 < p[0] < 700]
clip_end_x = clipped_fill[-1][0]
print(f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<rect width="100%" height="100%" fill="#141d2a"/>
<text x="34" y="40" fill="#f6f0db" font-family="sans-serif" font-weight="700" font-size="26">RK Beach · Shoreline blockout</text>
<text x="35" y="69" fill="#aebccc" font-family="sans-serif" font-size="14">North up · OSM local metres · geometry only · no game changes</text>
<defs><clipPath id="map"><rect x="35" y="102" width="873" height="520" rx="5"/></clipPath></defs>
<g clip-path="url(#map)">
<rect x="35" y="102" width="873" height="520" fill="#413d38"/>
<polygon points="{points(line+[(700,570),(xmin,570)])}" fill="#25627a"/>
<polyline points="{points(line)}" fill="none" stroke="#91e1fb" stroke-width="2.2"/>
<polygon points="{points(clipped_fill+[(x,114-0.524*(x+389)) for x in [700,400,0,-400,-700]])}" fill="#d49f4b" fill-opacity=".52" stroke="#ffcf7c" stroke-width="1.8"/>
''')
for r in world['roads']:
    if r['k'] == 'primary':
        print(f'<polyline points="{points(r["p"])}" fill="none" stroke="#dddbe1" stroke-width="2.6" stroke-opacity=".73"/>')
for tag,x,z,color,align in [('Spawn',-318,157,'#ffffff','end'),('Museum stop',-372,146,'#ffd177','end'),('Promenade stop',20,-125,'#ffd177','start'),('Fill stops short',clip_end_x,coast_z(clip_end_x),'#ff8f89','end')]:
    cx,cy=xy(x,z)
    tx=cx+(10 if align=='start' else -10)
    lz=cy+(-13 if tag!='Spawn' else 16)
    print(f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="4" fill="{color}" stroke="#141d2a" stroke-width="1.5"/><text x="{tx:.1f}" y="{lz:.1f}" text-anchor="{align}" fill="{color}" font-family="sans-serif" font-size="13" stroke="#141d2a" stroke-width="2.8" paint-order="stroke">{tag}</text>')
print('''</g><text x="35" y="648" fill="#91e1fb" font-family="sans-serif" font-size="14">Blue: OSM coast</text><text x="198" y="648" fill="#ffcf7c" font-family="sans-serif" font-size="14">Amber: current supplemental sand fill</text><text x="525" y="648" fill="#dddbe1" font-family="sans-serif" font-size="14">White: mapped primary roads</text>
<text x="35" y="673" fill="#aebccc" font-family="sans-serif" font-size="12">© OpenStreetMap contributors. Diagram shows contour alignment, not the rendered wave materials.</text></svg>''')
