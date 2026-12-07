#!/usr/bin/env python3
"""Fetch ways with geometry for a ~2 km box from the OSM API and write Overpass-like JSON.
Data (c) OpenStreetMap contributors, ODbL. Usage: fetch_osm.py slug lat lon out.json"""
import sys, subprocess, json
import xml.etree.ElementTree as ET

slug, lat, lon, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4]
h = 0.009
url = f"https://api.openstreetmap.org/api/0.6/map?bbox={lon-h:.4f},{lat-h:.4f},{lon+h:.4f},{lat+h:.4f}"
xml = f"/tmp/{slug}.xml"
subprocess.run(['curl', '-s', '-m', '60', '-A', 'people-of-vizag/0.1 (github.com/itprior-innovations/people-of-vizag)', url, '-o', xml])
r = ET.parse(xml).getroot()
N = {n.get('id'): {'lat': float(n.get('lat')), 'lon': float(n.get('lon'))} for n in r.findall('node')}
els = []
for w in r.findall('way'):
    t = {x.get('k'): x.get('v') for x in w.findall('tag')}
    els.append({'type': 'way', 'tags': t, 'geometry': [N[n.get('ref')] for n in w.findall('nd') if n.get('ref') in N]})
json.dump({'elements': els}, open(out, 'w'))
print(slug, len(els))
