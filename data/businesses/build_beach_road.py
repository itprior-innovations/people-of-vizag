#!/usr/bin/env python3
"""Build the Beach Road business layer from an OpenStreetMap extract.

Usage:  python3 build_beach_road.py andhra_pradesh-latest.osm.pbf
Needs:  pip install osmium

Source: OSM extract (download.openstreetmap.fr, ODbL 1.0).
Output: beach-road-corridor.json / .csv next to this script, plus
        ../../shops_beach_road.json for the scene.
"""
import csv, json, math, os, re, sys, collections

import osmium

# ---- corridor definition -------------------------------------------------
BBOX = (17.6900, 17.8050, 83.2950, 83.4100)   # lat0, lat1, lon0, lon1
LATW, LONW = (17.7050, 17.7950), (83.3050, 83.4050)  # rows kept
CORRIDOR_MAX = 600.0                          # metres from Beach Road
MLAT = 111320.0
MLON = 111320.0 * math.cos(math.radians(17.7))
OLAT, OLON = 17.7, 83.2                       # scene frame origin

def gx(lon): return (lon - OLON) * MLON
def gz(lat): return -(lat - OLAT) * MLAT

PRIM = ['shop', 'amenity', 'office', 'tourism', 'healthcare', 'craft', 'club', 'leisure']
CATNORM = {'atm': 'atm', 'bank': 'bank', 'hospital': 'hospital', 'clinic': 'clinic',
    'doctors': 'doctor', 'dentist': 'dentist', 'pharmacy': 'pharmacy', 'restaurant': 'restaurant',
    'fast_food': 'fast_food', 'cafe': 'cafe', 'bar': 'bar', 'pub': 'bar', 'food_court': 'food_court',
    'ice_cream': 'ice_cream', 'school': 'school', 'college': 'college', 'university': 'college',
    'kindergarten': 'school', 'place_of_worship': 'temple', 'park': 'park', 'fitness_centre': 'gym',
    'cinema': 'cinema', 'fuel': 'fuel', 'bus_station': 'bus_station', 'post_office': 'post_office',
    'police': 'police', 'government_office': 'government', 'library': 'library', 'marketplace': 'market',
    'hotel': 'hotel', 'hostel': 'hostel', 'guest_house': 'guest_house', 'museum': 'museum',
    'attraction': 'attraction', 'artwork': 'artwork', 'mall': 'mall', 'department_store': 'mall'}

def primary(tags):
    for k in PRIM:
        if k in tags:
            return k, tags[k]
    return None

def get(tags, *keys):
    for k in keys:
        v = tags.get(k)
        if v and v.strip():
            return v.strip()
    return None

def kind_of(k, v):
    if k in ('shop', 'office', 'craft'):
        return 'commercial'
    if k == 'amenity':
        if v in ('restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'food_court', 'ice_cream', 'bank',
                 'atm', 'fuel', 'pharmacy', 'marketplace', 'car_rental', 'veterinary'):
            return 'commercial'
        if v in ('hospital', 'clinic', 'doctors', 'dentist', 'nursing_home'):
            return 'health'
        if v in ('school', 'college', 'university', 'library'):
            return 'education'
        if v == 'place_of_worship':
            return 'worship'
        if v in ('park', 'toilets'):
            return 'place'
        return 'public'
    if k == 'tourism':
        return 'commercial' if v in ('hotel', 'hostel', 'guest_house', 'apartment', 'motel', 'resort') else 'place'
    if k == 'healthcare':
        return 'health'
    if k == 'leisure':
        return 'commercial' if v in ('fitness_centre', 'sports_centre', 'swimming_pool') else 'place'
    return 'commercial'

GROUPS = {
 'food': {'restaurant','fast_food','cafe','bar','food_court','ice_cream','bakery','coffee'},
 'stay': {'hotel','hostel','guest_house','apartment'},
 'health': {'hospital','clinic','doctor','dentist','pharmacy','medical_supply','blood_bank','nursing_home'},
 'education': {'school','college','university','library'},
 'worship': {'temple','place_of_worship','grave_yard'},
 'shopping': {'clothes','supermarket','convenience','general','hardware','mall','electronics',
              'mobile_phone','shoes','jewelry','furniture','optician','books','car_parts',
              'motorcycle','car','tailor','tattoo','beauty','hairdresser','massage','wine','stationery'},
 'finance': {'bank','atm','insurance'},
 'government': {'government','post_office','police','fire_station'},
 'transport': {'bus_station','fuel','car_rental','charging_station'},
 'leisure': {'park','pitch','playground','sports','gym','cinema','museum','attraction','artwork',
             'events_venue','community_centre','centre','stadium','toilets','information','aquarium'},
 'services': {'company','newspaper','office'},
}
def group_of(cat):
    for g, s in GROUPS.items():
        if cat in s:
            return g
    return 'other'

# ---- read the extract ----------------------------------------------------
class Collector(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.nodes, self.ways, self.places = [], [], []
    def node(self, o):
        if not o.tags or not o.location.valid():
            return
        lat, lon = o.location.lat, o.location.lon
        if not (BBOX[0] <= lat <= BBOX[1] and BBOX[2] <= lon <= BBOX[3]):
            return
        t = dict(o.tags)
        if t.get('place') in ('suburb','neighbourhood','quarter','locality','village','city_district') and t.get('name'):
            self.places.append((gx(lon), gz(lat), t['name']))
        if 'name' in t and primary(t):
            self.nodes.append({'type':'node','id':o.id,'tags':t,'lon':lon,'lat':lat})
    def way(self, o):
        if not o.tags:
            return
        try:
            pts = [(n.location.lon, n.location.lat) for n in o.nodes if n.location.valid()]
        except Exception:
            return
        if not pts:
            return
        if not any(BBOX[0] <= la <= BBOX[1] and BBOX[2] <= lo <= BBOX[3] for lo, la in pts):
            return
        t = dict(o.tags)
        if 'name' in t and primary(t):
            self.ways.append({'type':'way','id':o.id,'tags':t,'pts':pts})

def main(pbf):
    h = Collector()
    h.apply_file(pbf, locations=True)
    print(f"read {len(h.nodes)} named nodes, {len(h.ways)} named ways, {len(h.places)} place nodes")

    # Beach Road centreline segments, in scene metres
    segs = []
    for w in h.ways:
        t = w['tags']
        if t.get('highway') and t.get('name', '').lower().startswith('beach road'):
            pts = [(gx(lo), gz(la)) for lo, la in w['pts']]
            segs += list(zip(pts, pts[1:]))
    def dist_to_corridor(P):
        best = 1e18
        for a, b in segs:
            vx, vy = b[0]-a[0], b[1]-a[1]
            L2 = vx*vx + vy*vy
            t = 0 if L2 == 0 else max(0, min(1, ((P[0]-a[0])*vx + (P[1]-a[1])*vy) / L2))
            d = math.dist(P, (a[0]+t*vx, a[1]+t*vy))
            best = min(best, d)
        return best

    rows = []
    for f in h.nodes + h.ways:
        t = f['tags']
        if f['type'] == 'node':
            lon, lat = f['lon'], f['lat']
        else:
            lon = sum(p[0] for p in f['pts']) / len(f['pts'])
            lat = sum(p[1] for p in f['pts']) / len(f['pts'])
        if not (LATW[0] <= lat <= LATW[1] and LONW[0] <= lon <= LONW[1]):
            continue
        X, Z = gx(lon), gz(lat)
        d = dist_to_corridor((X, Z))
        if d > CORRIDOR_MAX:
            continue
        k, v = primary(t)
        cat = CATNORM.get(v, v)
        addr = ', '.join([a for a in (get(t,'addr:housenumber'), get(t,'addr:street'),
                                      get(t,'addr:suburb') or get(t,'addr:neighbourhood'),
                                      get(t,'addr:city'), get(t,'addr:postcode')) if a])
        area = min(h.places, key=lambda p: math.dist((X, Z), (p[0], p[1])), default=None)
        rows.append({
            'id': f"osm:{f['type']}/{f['id']}",
            'name': get(t, 'name'),
            'name_te': get(t, 'name:te'),
            'category': cat,
            'category_group': group_of(cat),
            'kind': kind_of(k, v),
            'osm_tag': f"{k}={v}",
            'brand': get(t, 'brand'),
            'operator': get(t, 'operator'),
            'area': area[2] if area and math.dist((X, Z), (area[0], area[1])) < 2500 else None,
            'address': addr or None,
            'addr_street': get(t, 'addr:street'),
            'phone': get(t, 'phone', 'contact:phone', 'contact:mobile', 'mobile'),
            'opening_hours': get(t, 'opening_hours'),
            'website': get(t, 'website', 'contact:website', 'url'),
            'menu': get(t, 'menu', 'contact:menu'),
            'cuisine': get(t, 'cuisine'),
            'lat': round(lat, 6), 'lon': round(lon, 6),
            'x': round(X, 1), 'z': round(Z, 1),
            'corridor_m': round(d, 1),
            'sources': {'geometry': 'openstreetmap', 'name': 'openstreetmap', 'category': 'openstreetmap'},
            'verified_on': '2026-12-11',
        })

    # merge duplicates: same normalised name within 60 m
    def norm(n): return re.sub(r'[^a-z0-9]', '', n.lower())
    rows.sort(key=lambda r: (-sum(1 for f in ('phone','website','opening_hours','address') if r[f]),
                             0 if r['id'].startswith('osm:node') else 1))
    kept = []
    for r in rows:
        dup = next((o for o in kept if norm(o['name']) == norm(r['name'])
                    and math.dist((r['x'], r['z']), (o['x'], o['z'])) < 60), None)
        if dup:
            for f in ('phone','website','opening_hours','address','menu','name_te','brand','operator','cuisine'):
                if not dup[f] and r[f]:
                    dup[f] = r[f]
        else:
            kept.append(r)
    kept.sort(key=lambda r: (r['corridor_m'], r['name'].lower()))

    here = os.path.dirname(os.path.abspath(__file__))
    json.dump(kept, open(os.path.join(here, 'beach-road-corridor.json'), 'w'),
              indent=1, ensure_ascii=False)
    cols = ['id','name','name_te','category','category_group','kind','area','address','phone',
            'opening_hours','website','menu','cuisine','lat','lon','x','z','corridor_m','osm_tag']
    with open(os.path.join(here, 'beach-road-corridor.csv'), 'w', newline='', encoding='utf-8') as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction='ignore')
        w.writeheader()
        for r in kept:
            w.writerow(r)
    compact = [{'n': r['name'], 'k': r['category'], 'x': r['x'], 'z': r['z']} for r in kept]
    json.dump(compact, open(os.path.join(here, '..', '..', 'shops_beach_road.json'), 'w'),
              ensure_ascii=False)
    stats = {'rows': len(kept), 'with_phone': sum(1 for r in kept if r['phone']),
             'by_category': dict(collections.Counter(r['category'] for r in kept).most_common())}
    print(json.dumps(stats, indent=1))

if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1])
