#!/usr/bin/env python3
"""Merge Overture Maps places (phones, websites) into the Beach Road dataset.

Reads an already-built beach-road-corridor.json (from build_beach_road.py) and
adds Overture places inside the same 600 m corridor that carry a valid Indian
phone number, merging by name+proximity into the existing rows first.

Input : overture_places_bbox.json  - Overture place records (names, phones,
        websites, addresses, bbox, basic_category, confidence) clipped to
        17.69-17.81 N, 83.29-83.41 E, from
        s3://overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/
Output: beach-road-corridor.json / .csv / shops_beach_road.json (rewritten)

Overture data is CDLA-Permissive-2.0. OSM data is ODbL 1.0.
"""
OV=json.load(open('/tmp/ov_corridor.json'))
P='/downloads/pov/data/businesses/beach-road-corridor.json'
osm=json.load(open(P))
CAT={'restaurant':'restaurant','casual_eatery':'restaurant','cafe':'cafe','coffee_shop':'cafe','bar':'bar','lounge':'bar',
'food_truck_stand':'fast_food','hospital':'hospital','specialized_health_care':'clinic','health_care':'clinic',
'diagnostics_imaging_or_lab_service':'clinic','dental_clinic':'dentist','pharmacy_and_drug_store':'pharmacy',
'medical_service':'clinic','physical_medicine_and_rehabilitation':'clinic','hotel':'hotel','resort':'hotel','lodging':'hotel',
'professional_service':'office','real_estate_service':'office','financial_service':'office','corporate_or_business_office':'office',
'b2b_office_and_professional_service':'office','technical_service':'office','media_service':'office','building_or_construction_service':'office',
'home_service':'services','travel_service':'services','event_or_party_service':'events_venue','rental_service':'services',
'shipping_or_delivery_service':'services','manufacturer':'services','social_or_community_service':'community_centre',
'civic_organization':'government','personal_or_beauty_service':'beauty','wellness_service':'spa','gym':'gym',
'sport_or_fitness_facility':'sports','fashion_and_apparel_store':'clothes','food_and_beverage_store':'convenience',
'hardware_home_and_garden_store':'hardware','electronics_store':'electronics','animal_and_pet_store':'pet',
'books_music_and_video_store':'books','flowers_and_gifts_store':'florist','shopping':'general','place_of_learning':'school',
'college_university':'college','preschool':'school','high_school':'school','education':'school','educational_service':'school',
'specialty_school':'school','tutoring_service':'school','library':'library','bank_or_credit_union':'bank','atm':'atm',
'hindu_place_of_worship':'temple','christian_place_of_worship':'church','religious_organization':'temple',
'government_office':'government','police_station':'police','historic_site':'attraction','beach':'attraction','park':'park',
'museum':'museum','art_gallery':'gallery','music_venue':'events_venue','automotive_service':'car_repair'}
GROUP={'food':{'restaurant','fast_food','cafe','bar','food_court','ice_cream','bakery','coffee'},
'stay':{'hotel','hostel','guest_house','apartment'},
'health':{'hospital','clinic','doctor','dentist','pharmacy','medical_supply','blood_bank','nursing_home'},
'education':{'school','college','university','library'},
'worship':{'temple','church','place_of_worship','grave_yard'},
'shopping':{'clothes','supermarket','convenience','general','hardware','mall','electronics','pet','books','florist','beauty','jewelry','shoes','furniture','optician','stationery','tailor'},
'finance':{'bank','atm','insurance'},
'government':{'government','post_office','police','fire_station'},
'transport':{'bus_station','fuel','car_rental','charging_station'},
'leisure':{'park','pitch','playground','sports','gym','cinema','museum','attraction','artwork','events_venue','community_centre','spa','gallery','toilets','information','aquarium'},
'services':{'company','office','newspaper','car_repair','services'}}
def group_of(c):
    for g,s in GROUP.items():
        if c in s: return g
    return 'other'
KIND={'food':'commercial','stay':'commercial','shopping':'commercial','finance':'commercial','services':'commercial',
'health':'health','education':'education','worship':'worship','government':'public','transport':'public','leisure':'place'}
def valid(p):
    d=re.sub(r'\D','',p)
    if d.startswith('91') and len(d)==12 and (d[2] in '6789' or d[2:5]=='891'): return '+'+d
    if len(d)==10 and d[0] in '6789': return '+91'+d
    return None
def norm(n): return re.sub(r'[^a-z0-9]','',n.lower())
# index OSM rows
by_norm=collections.defaultdict(list)
for r in osm: by_norm[norm(r['name'])].append(r)
added=[]; merged=0
seen=set()
for o in sorted(OV,key=lambda x:-(x['conf'] or 0)):
    ph=[valid(p) for p in o['phones'] if valid(p)]
    if not ph: continue
    if not o['cat'] or o['cat'] not in CAT: continue
    n=norm(o['name'])
    if len(n)<3: continue
    # merge into OSM row?
    tgt=None
    for r in by_norm.get(n,[]):
        if math.dist((o['x'],o['z']),(r['x'],r['z']))<80: tgt=r; break
    if tgt is None:
        for r in osm:
            if abs(r['x']-o['x'])<60 and abs(r['z']-o['z'])<60 and difflib.SequenceMatcher(None,n,norm(r['name'])).ratio()>0.9:
                tgt=r; break
    if tgt is not None:
        if not tgt['phone']:
            tgt['phone']=ph[0]; tgt['phone_e164']=ph[0]; tgt['sources']['phone']='overture:2026-11-18.0'
            merged+=1
        continue
    key=(n,round(o['x']/50),round(o['z']/50))
    if key in seen: continue
    seen.add(key)
    cat=CAT[o['cat']]; g=group_of(cat)
    rid='overture:'+hashlib.md5(f"{o['name']}|{o['x']}|{o['z']}".encode()).hexdigest()[:12]
    added.append({
      'id':rid,'name':o['name'],'name_te':None,'category':cat,'category_group':g,
      'kind':KIND.get(g,'commercial'),'osm_tag':None,'brand':None,'operator':None,
      'area':None,'address':o['addr'],'addr_street':None,
      'phone':ph[0],'phone_e164':ph[0],'opening_hours':None,
      'website':o['web'],'menu':None,'cuisine':None,
      'lat':o['lat'],'lon':o['lon'],'x':o['x'],'z':o['z'],'corridor_m':o['corr'],
      'building_osm':None,'building_levels':None,
      'sources':{'geometry':'overture:2026-11-18.0','name':'overture:2026-11-18.0',
                 'category':'overture:2026-11-18.0','phone':'overture:2026-11-18.0'},
      'overture_confidence':o['conf'],'verified_on':'2026-12-11'})
print("merged phones into OSM rows:",merged,"new Overture rows:",len(added))
allrows=osm+added
allrows.sort(key=lambda r:(r['corridor_m'], r['name'].lower()))
json.dump(allrows,open(P,'w'),indent=1,ensure_ascii=False)
print("total rows",len(allrows),"with phone",sum(1 for r in allrows if r['phone']))
print(collections.Counter(r['category_group'] for r in allrows).most_common())
