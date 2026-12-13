# Beach Road, street match: the Ibaco corner

Visual reference: Google Street View, pano at the Beach Road / Panduranga Swamy Temple Road junction,
image capture June 2025. Looked at once, eyes only. No imagery was downloaded, traced or baked into the
build; the numbers below are what the frame shows, written down.

## What the corner shows

- **Ibaco is a corner shop on a side road, not on Beach Road.** The red `ibaco` fascia wraps the corner
  of a block whose long side faces the side road (the pano's road text reads Pandurangapuram). This
  settles the question `docs/walk-count.md` left open: the OSM node 50.5 m inland of Beach Road's
  centreline is correct, because the shop's door is on the side road. The row is not mis-coordinated;
  the stand point was simply being asked for on the wrong street.
- **The block is at least five storeys above the shop**, white and grey plaster, with a continuous
  balcony band and window air-conditioning units on every floor. The top of the block is out of frame,
  so five is a floor, not a measurement.
- **Shubham Cafe shares the block**, one level up on the same corner, with a black and yellow fascia.
  A second board below it advertises multi-cuisine. Both are real businesses and both are absent from
  the build's frontage row, which is expected: the row is OSM-tagged plots only.
- **The shopfronts are shuttered** at the time of capture, roller shutters down, with the fascia lit
  boards above. The build's shopfront model shows open glazing, which is the busier and more useful
  reading of a working street, so this is a note, not a defect.
- **Footpath at the corner: large-format rectangular pavers in grey and tan**, with the kerb painted in
  red and white blocks. The red brick paving the frontage record describes belongs to the promenade
  stretch, not to this junction. Two different footpath materials on one road is correct here, and the
  build currently has one.
- **Lamps: tall grey poles on the sea side**, single arm reaching over the carriageway, the nearest
  about 40 m from the corner and the next beyond it. That spacing is the number the lamp work needs and
  it is the one number this frame gives with any confidence.

## What it changes in the build

1. **The stand rule.** `docs/walk-count.md` refuses any stand point more than 26 m from Beach Road's
   centreline. Ibaco's door is on a mapped side street 50 m inland, so the honest stand is on that side
   street - which `street()` already accepts and the new distance rule now rejects. The rule needs a
   second arm: a stand is on the street if it is on the main road's corridor **or** on a mapped street
   that the district has built a surface for. That is the change that puts Ibaco back in the count
   without putting a visitor in a gap, and it needs a decision because it widens a rule I tightened an
   hour ago.
2. **Footpath material per stretch**, not per district: pavers at the junction, red brick on the
   promenade. The frontage data has one material for the row.
3. **Lamp spacing about 40 m**, for the lamp line's pool repeat (currently set at 24 m from the pole
   spacing assumption in `World.tsx`).

## Next street

Panduranga Swamy Temple Road, from this junction inland: it is the street Ibaco and the Temple front
onto, it is short, and it is the one that decides whether the inland lane work is a lane or a street.

## How to look, next time

Street View renders in the cloud browser on **config-h** for google.com/maps; on **config-c** the pano
URL opens to a black canvas and never draws, twice, while the ordinary place page renders fine on both.
Start on config-h and skip the ten minutes it took to find that out. The pano opens directly from
`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=<lat>,<lon>&heading=<deg>&pitch=0`.

## 31 Beach Road, looking south (Street View, May 2025)

Second viewpoint, about 300 m along from the Ibaco corner. Eyes only, nothing downloaded or traced.

What the frame shows, in the order it matters to the build:

- **The median carries a decorative iron railing on a black-and-white painted kerb.** Low planting
  behind it, and the railing has a repeating floral motif along its length. The build's median is a
  painted kerb with a hedge and no railing, which is the single most visible difference in this view:
  the railing is what gives the road its long horizontal line.
- **The median kerb is painted in black-and-white blocks**, not the red-and-white check that appears at
  the junctions. Two different kerb treatments on the same road, and the build currently paints one.
- **The sea-side footpath is red brick** with a black-and-white painted edge, and the promenade behind
  it is a separate paved strip with palms. This matches what the build already does, which is worth
  recording as confirmed rather than assumed.
- **Lamps stand on the median**, tall grey poles with a single arm reaching over the carriageway,
  roughly 30 to 40 m apart, plus a heritage-style lamp post with a peaked lantern at the promenade edge
  near the palms. The build has the poles and no heritage post.
- **The road surface carries painted lane markings and "Beach Rd" lettering** in white, and the
  carriageway is two lanes each way. The build has the lanes and no road lettering.
- Frontage heights are not readable from this viewpoint: the buildings are far to the right and
  foreshortened. They need a viewpoint facing inland, which is the next one to take.

### What it changes

1. A median railing, modelled as one repeated element, because it is the strongest line in the view.
2. Kerb paint that varies by stretch: black-and-white on the median, red-and-white at junctions.
3. A heritage lamp post at the promenade edge, which is a landmark in its own right.

## The Ibaco block, side-street frontage (Street View, Jun 2025, heading 185 from the junction)

The reference for the first block to build, read from the side street looking seaward. Eyes only, nothing
downloaded or traced.

- **The block's side elevation faces the side street directly.** Ground floor is a **red roller shutter**,
  shut, under a plain plaster band; above it the balconies and windows of the upper floors, at least four
  storeys, the top out of frame. This is the face a stand on the side street would be looking at, and it
  is the face the build does not have: the district models the Beach Road frontage and stops.
- **A compound wall with a green metal gate** runs from the corner toward the sea between the block and
  the junction, about 2 m high, rendered and painted, with a decorative iron gate. That wall, not the
  building, is what closes the corner.
- **The footpath on the side street is red brick paving with a grey concrete kerb**, and at the junction
  itself the kerb is painted in black-and-white blocks. Same brick as the Beach Road footpath, different
  kerb treatment, which matches what the 31 Beach Road viewpoint showed.
- **The side street is asphalt with white edge lines**, and its name is painted on the surface in white
  capitals. Two lanes, no median.
- **A tall street lamp stands at the corner**, twin-headed, on the footpath beside the compound wall.

### What block 1 needs, and what it does not

Needs: the block's side elevation with its shutter and the plaster band above it; the compound wall and
gate to the corner; the red brick footpath and the black-and-white kerb blocks at the junction; the twin
lamp at the corner.

Does not need, and must not get: any shopfront beyond the shutter that the frame shows, any brand on the
side elevation, or an invented door. The shutter is the doorway the stand faces, and it is enough for the
arrival to have something real to look at.

## Where block 1 actually lives in the model (measured 13 Dec 07:00)

Both shops are inland OSM buildings, not frontage-row plots, which changes what has to be built:

| row | OSM building | nearest frontage plot | distance |
| --- | --- | --- | --- |
| Ibaco | index 160 in `osm.json` | s 547.3, at (-122.6, -111.6), 19.7 x 33.8, 6 levels | 24.0 m |
| Vista, The Park | index 12 in `osm.json` | s 643.5, at (-32.5, -146.2), 17.4 x 28.1, 6 levels | 17.5 m |

So the frontage row does not cover either block: `Frontage.tsx` builds one street face per plot, local +Z
facing Beach Road, and these two buildings are drawn as plain OSM massing behind it. That is why a stand
on the side street has nothing to look at, and it is also why the sight test fails - the building's own
wall is all there is.

Block 1 therefore needs a **street face on an OSM building**, driven by data rather than by hand:

1. A small record per building: which OSM building, which polygon edge is the side-street face, the
   storey count, the shutter colour, and the datum for the shutter head. Ibaco: building 160, the edge
   facing Pandurangaswamy Temple Road, 6 levels, red shutter, head at 2.6 m.
2. One component that renders that face: the shutter, the plaster band above it, and the floor bands of
   the floors above, using the same `FloorFace` the frontage row uses so the two cannot drift.
3. The compound wall and gate from the corner, which is what closes the corner in the frame.
4. Only then the stand, chosen by the same tests as everything else: clearance, right shop, and a frame
   at the landing.

Nothing here is invented: the shutter, the plaster band, the wall, the gate, the brick footpath and the
black-and-white kerb blocks are all in the June 2025 frame, and the building's own extent comes from OSM.
