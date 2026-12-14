# Beach Road frontage: what is mapped and what is filled

Built in `src/game/districts/rkbeach/frontage.ts` and `Frontage.tsx`. Two kinds of plot
stand in the row, and they are deliberately different so nobody reads a filled plot as
evidence of a real building:

- **Mapped plots** come from an OSM footprint: their own position, size, tagged floor
  count and name. They carry the full street detail - shopfront, real-name board,
  awning, shutter, compound wall, pitched roof where the tag or the photos show one.
- **Filled plots** close the gaps between them. They are plainer on purpose: plain
  concrete paint, no shopfront, no board, no awning, no compound wall, flat roof.
  Their width, depth and setback are invented. They exist so the row reads as a street
  instead of a scatter, and they must never be cited as evidence.

Heights: mapped plots use `building:levels` where tagged (1, 2, 5, 5, 6, 6, 6 on the
front line). Filled plots sit at 5-6 floors, the band the tagged buildings and the
public photos agree on. The 13-storey tower named in the reference PDF is an estimate
from a photo whose base is out of frame, so it is not used as a height.

Source: OSM API, pulled 11 December 2026 by `scripts/osm_frontage.py` (ODbL, (c)
OpenStreetMap contributors). Reference for massing and facade rhythm: Google Maps 2D
labels and satellite imagery, plus the public-reference PDF of 11 December 2026, which
cites Wikimedia Commons photos. No street-level imagery was copied, traced or baked.

## Mapped frontage buildings (35)

| s (m) | local x, z | footprint w x d | levels | name |
|---|---|---|---|---|
| 9 | -582, 178 | 28.2 x 21.2 | 5 | - |
| 42 | -555, 159 | 15.5 x 17.7 | not tagged | - |
| 64 | -537, 145 | 16.0 x 18.9 | 2 | MG |
| 110 | -500, 119 | 3.7 x 4.4 | not tagged | - |
| 117 | -495, 113 | 12.1 x 12.2 | not tagged | - |
| 124 | -484, 119 | 8.8 x 9.2 | not tagged | - |
| 129 | -479, 117 | 8.4 x 8.5 | not tagged | - |
| 132 | -471, 124 | 3.8 x 3.3 | not tagged | - |
| 153 | -453, 112 | 5.6 x 4.2 | not tagged | - |
| 198 | -425, 72 | 19.4 x 17.4 | not tagged | - |
| 240 | -379, 66 | 43.7 x 31.3 | not tagged | Matsyadarshini |
| 269 | -358, 46 | 21.2 x 16.7 | not tagged | - |
| 396 | -253, -27 | 10.5 x 8.8 | not tagged | - |
| 462 | -194, -61 | 36.1 x 31.9 | not tagged | Sunrise Apartments |
| 489 | -168, -71 | 22.4 x 18.4 | not tagged | - |
| 601 | -70, -126 | 31.0 x 25.7 | 6 | - |
| 624 | -49, -134 | 31.2 x 26.9 | 6 | - |
| 644 | -32, -146 | 32.9 x 28.4 | 6 | - |
| 681 | 12, -141 | 5.9 x 3.6 | not tagged | Amul |
| 689 | 19, -145 | 5.6 x 3.4 | not tagged | Araku coffee |
| 692 | 15, -160 | 30.4 x 14.7 | 5 | - |
| 700 | 29, -149 | 8.7 x 6.1 | not tagged | AP Tourism Information Center |
| 739 | 68, -159 | 18.9 x 9.1 | not tagged | - |
| 758 | 82, -172 | 12.6 x 12.7 | not tagged | - |
| 784 | 104, -188 | 13.9 x 12.1 | not tagged | - |
| 803 | 122, -193 | 13.2 x 7.4 | not tagged | - |
| 834 | 148, -210 | 14.2 x 11.8 | not tagged | - |
| 837 | 142, -230 | 9.4 x 5.1 | not tagged | - |
| 962 | 258, -279 | 17.4 x 9.8 | not tagged | - |
| 994 | 285, -294 | 13.5 x 11.2 | not tagged | - |
| 1063 | 349, -321 | 10.8 x 7.8 | not tagged | - |
| 1076 | 360, -328 | 10.7 x 8.5 | not tagged | - |
| 1106 | 390, -337 | 7.1 x 5.3 | not tagged | - |
| 1140 | 414, -365 | 37.7 x 28.4 | not tagged | - |
| 1329 | 589, -437 | 42.0 x 21.9 | 1 | VMDRA Sea King Museum |

## Named places within 55 m of the road (29)

| s (m) | name | kind |
|---|---|---|
| 0 | NTR | artwork |
| 0 | Union Bank of India | bank |
| 2 | RK Beach | bus_station |
| 34 | Mayuri Restaurant | restaurant |
| 40 | Food World | restaurant |
| 46 | Bezawada Foods | fast_food |
| 64 | MG | car |
| 113 | Kali Temple | place_of_worship |
| 195 | Cafe Coffee Day | cafe |
| 226 | A N Beach Hospital - Multi Speciality Hospital | hospital |
| 240 | Matsyadarshini | aquarium |
| 279 | GVMC - Eco Bazar | craft |
| 318 | Mermaids | artwork |
| 406 | Dinosaur | artwork |
| 519 | Baba Cha | cafe |
| 543 | Ibaco | ice_cream |
| 546 | Shubham Cafe | cafe |
| 552 | Stark Cafe | cafe |
| 644 | Beach View Holiday Home | apartment |
| 681 | Amul | ice_cream |
| 689 | Araku coffee | cafe |
| 700 | AP Tourism Information Center | information |
| 908 | Barista | cafe |
| 914 | The Thickshake Factory | fast_food |
| 1139 | Kandhari | restaurant |
| 1147 | Ramyun | fast_food |
| 1165 | Madras Filter Coffee | coffee |
| 1248 | VMRDA Sea Harrier Museum | museum |
| 1329 | VMDRA Sea King Museum | museum |

## The shopfront reference is missing

The shopfronts on this row are built from what the data and the public record carry: the mapped
footprint, the OSM name, the board's category colour, and the frontage rhythm the public photos show
at distance. What they are not built from is a dated photograph of a named shopfront.

That reference pass closed on 14 December 2026 with nothing usable: photographs with legible names
could not be tied to an exact frontage, and the rest showed distant signs rather than storefronts. So
the glazing, the mullion spacing, the door position, the shutter, the awning and the goods inside are
this build's invention inside the row's rhythm, not a record of any particular shop. They must not be
cited as evidence of a real shopfront, and nothing here should be sharpened by guessing at a
photograph that does not exist.

## Not built yet

- RK Beach Run bus bay: curved slatted canopy, benches, planters
- Four-head signal mast at the bus-bay junction
- Statues and memorials on the seaward edge as objects (OSM carries 22 artworks, 13 memorials)
- The 6-8 floor blocks behind the row beyond 80 m are still flat extrusions

## Cost, and where the shopfront spends it

Measured on the live build through the cloud browser, which is a software rasteriser at 1 FPS, so
the seconds are a ceiling and not a target:

- 671ce6e7: `__sceneReady` at 26.6 s (Cafe Coffee Day camera) and 30.8 s (sand camera), page still
  alive and rendering at 85 s. Not measured on real hardware yet.
- Shopfront glazing (0014) adds one transparent pane per shop: 62 extra draw calls on the row. The
  mullions, door, sill and transom are opaque and merge with the rest of the plot, so the pane is
  the whole cost of the glazing.
- The interior light is two emissive materials per shop, which `StaticMerge` skips for the same
  reason: those are not merged either. If the row's draw calls need cutting, that is the pair to
  look at first, and the day value can become a plain light material with the emissive kept for
  after dark.
