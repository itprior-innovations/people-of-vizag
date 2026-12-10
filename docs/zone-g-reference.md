# Zone G reference pass (Rushikonda / Lawsons Bay / MVP beach side)

What the blocks were built from. Nothing here is copied, traced or baked into a
texture: photographs are read for proportions, facade rhythm, signboard placement
and street furniture, then the geometry is written from OSM data and code.

## Data

- OpenStreetMap API extracts (`api.openstreetmap.org/api/0.6/map`), 2.4 km box at
  17.7370/83.3376 (Lawsons Bay Colony, MVP Colony beach side, Kailasagiri, the
  Andhra University edge) and 2.8 km box at 17.7860/83.3810 (Rushikonda beach,
  hill and the GITAM campus). Data (c) OpenStreetMap contributors, ODbL.
- Centres confirmed with Nominatim.
- Converter: `scripts/osm2district_pois.py` (same geometry rules as
  `scripts/osm2district.py`, plus the POI merge described below).

## What the reference photographs showed

Wikimedia Commons, geosearch around the two centres:

- `Lawsons_bay,_Visakhapatnam,_Andhra_Pradesh.jpg` - the beach itself: a line of
  about a hundred small fishing boats moored just offshore, dense canopy of trees
  along the shore, tall floodlight/street-light poles at the sand edge.
- `Karachettu_Road_in_Visakhaptnam.jpg` - a Vizag arterial: 2 to 4 storey buildings
  with shop boards stacked above the ground floor in Telugu and English, a yellow
  and black painted median kerb, white lane dashes, twin-arm street lights on the
  median, utility poles carrying transformer arms and dense drooping cable
  bundles, parked two-wheelers on the shoulder, avenue trees and palms.

Mapillary was not used: it needs an access token this run did not have. Google and
Apple street view were not used either (the pano viewport does not render in the
cloud browser, and pulling their tile endpoints is scraping).

## What was built from it

- `src/game/districts/osmkit/coastkit.ts` - utility poles every ~34 m along
  residential, unclassified, service and living streets with three drooping cable
  spans between consecutive poles; twin-arm street lights every ~42 m along
  primary, secondary and tertiary roads; fishing boats moored 12 to 45 m offshore
  along the mapped coastline. Wired for the two coast districts through
  `CoastExtras` in `DistrictWorld`.
- Signboards: real OSM shop, hotel and institution names merged onto the footprint
  that contains them, so the awnings, shopfront bands and sign sprites land on
  named buildings instead of anonymous boxes.
- Heights: OSM `building:levels` / `height` where tagged, otherwise inferred from
  building type, POI kind and beach frontage.

## Still open

- Rushikonda reads sparse because OSM only maps 276 buildings there (campus, a few
  resorts, the hill). More mapped detail, not more inference, is what closes that.
- Median kerbs painted yellow and black, and the two-wheeler parking bays, are not
  in the geometry yet; they need a road-median source that OSM does not carry here.
