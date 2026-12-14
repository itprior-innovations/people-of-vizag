# Measured, not assumed

A handover note. Every entry below is the same defect in a different place: **a plausible constant
standing in for a per-object measurement.** It looked right, it was not measured, and it was wrong
in a way only a frame revealed.

When you change one of these, change the thing that measures it, not the number.

| Where | The constant | What it should have been |
| --- | --- | --- |
| Shop boards | 9 m offset from the plot | the plot's own frontage depth, per plot |
| Kerbs | one yellow tone for every kerb | the kerb's own face material and paint |
| Plot assignment | centroid test | a point-in-polygon test on the actual footprint |
| Road frame, and parking bay paint | a bounding box (twice: the road frame, then the bays laid out across each parking polygon's axis-aligned box, which on a diagonal strip covers the carriageway) | the road's own polyline, and each parking polygon's own long axis |
| Stands | a fixed offset from the shop point | the frontage line, measured |
| promEarth | y 0.10 | the sand surface at that point |
| Ground fill | flat '#5C4C38' | the surface sampled from the reference frames |
| Inland massing (Beach Road) | one shared window material for 65 blocks | a repeat set from each block's own width and height: one window stretched across a 34 m museum frontage reads as a bare slab |

### Kailasagiri, and the limits that travel with a DEM height

The hill in `Horizon.tsx` reads 178 m at 4.73 km. That number is the Copernicus GLO-30 surface DEM's
highest cell whose centre falls inside the mapped park (OSM way 1261303120), about 178 m above
EGM2008 at 17.750000 N 83.340278 E, with no higher sampled cell within 1 km. The build's own 150 m
grid node there reads 178.1 m, so the hill is at the source height and the figure is not a choice.

Three limits travel with it, and any sentence that quotes the height must carry them:
- GLO-30 is a SURFACE model. The cell includes structures and vegetation.
- A cell centre is not a surveyed summit. The grid is about 30 by 29 m and the sample is PixelIsPoint.
- The 164 m drop to the lowest sampled cell within 500 m is surface relief, not street-relative
  height and not bare ground.

RK Beach's own ridge height is still unresolved. Dataset: Copernicus DEM GLO-30, tile
Copernicus_DSM_COG_10_N17_00_E083_00_DEM, licence COP-DEM-30.

Two rules that came out of the same class of failure, worth keeping beside it:

- **Both files or neither.** Signage lives in `osm.json` and `frontage.json`; the stands live in a
  data file and a counter. Change both, or the change does nothing.
- **Say which number is a measurement.** Where a value is a choice (a board's width, a filler
  block's height, a plinth's depth), the data file says so in its own reason string. A reader must
  be able to tell the two apart without asking.

## Two more that cost a build each

- **A silent 404 that looks like a geometry bug.** The LOVE VIZAG fonts are fetched at runtime, and
  without `NEXT_PUBLIC_BASE_PATH` in their URLs they 404 under the static export. The failure mode is
  not an error: the component simply renders a plinth with no letters on it, which reads exactly like
  broken geometry. Same class as the second data file. Any asset fetched at runtime needs the base
  path, and any component that fetches before it can draw needs to say so when the fetch fails.
- **A value stamped per frame from a render-time list.** `window.__people` was written every frame
  from the list the component had computed at render. The list was derived from module state
  (`active.def`) that React cannot see, and the district id does not change on the first activation,
  so the component never re-rendered and the stamp stayed 0 for the whole visit. It is now a getter
  over the bodies and plates actually drawn, and the store bumps `districtEpoch` on activation.
  If a number can be read from something, read it from that thing.
