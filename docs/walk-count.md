# Walk count: why a row refuses

The panel says how many rows you can walk to. The number is not a count of names and not a count of
rows with coordinates: it runs the same test the arrival itself runs, so the label cannot promise a
walk it will not deliver. This file records, per refusing row, the reason the arrival gives and what
the row would need.

## Ibaco, RK Beach (measured 12 Dec 22:04, live build 698cc21b)

Probed with `&standprobe=1`, which tests every candidate in the row's stand record with `planArrival`,
the same function the arrival itself uses. 120 candidates, 0 clear:

- **85**: "that place is not on the built street". The reason is about the **stand point**, not the
  place. `street(x, z)` in `rkbeach/index.ts` is `roadDistance <= 26 || laneClearance <= 6`, and those
  85 candidates are 30 m or more inland of the centreline, so they were never viable. The stand grid
  spanned z -128.5 to -48.5 while the road runs at z about -17 to -38 across that x range.
- **35**: "the stand point for that place is not clear ground". These are the on-street candidates.
  They are walkable, and they fail `sightClear`: the place is behind the frontage, so the frontage row
  blocks the line from the road to it.

So the row is refused because **Ibaco cannot be seen from Beach Road**. The place itself passes the
district's own `built` test (`roadDistance <= 60 && -622 <= x <= 629`): the OSM node 17.714295,
83.322406 projects to (-116.1, -88.5), 50.5 m inland of the centreline at that x, and the district
record agrees (`side: inland`, `chainage_m: 913.5`). It is a real shop behind the frontage, not a bad
coordinate.

## Kursura to Kali Temple: straight line only

The 1,278.6 m between the submarine and the temple is a straight-line distance, computed from their
own coordinates through the district transform. It is not a walking distance and it is not a route.

No walking route or walking distance between the two is published. Two official pages do place both
on the beachfront and nothing more: the Visakhapatnam district site records the Kali Temple as built
in 1984 on Beach Road (https://visakhapatnam.ap.gov.in/religion/), and the tourism page places the
submarine on the sands of RK Beach
(https://www.incredibleindia.gov.in/en/andhra-pradesh/visakhapatnam). Neither says anything about a
connection between them. The GVMC 2018 beachfront redevelopment draft maps both as landmarks on a
proposed continuous promenade, but it is a draft design presentation with no walking distance and the
readable copy is third-party hosted, so it is not citable as a route.

So: keep the number labelled straight line, do not derive a walk time or a walk distance from it, and
do not build a route by joining landmark pins. If it comes up in a status, the line is that the walk
between the two is straight-line only, because nobody publishes a walking route.

## The two honest ways out

1. **Mark it unreachable, with this reason**: 50 m inland behind the frontage, no clear sight line
   from Beach Road. Cheap and truthful; the row leaves the walk count and says why.
2. **Build the service lane behind the frontage** and stand in it. `street` already accepts a point
   within 6 m of a lane, and the sight line from the lane to the shop is short. That is the class fix:
   several inland-side rows are set back behind the frontage the same way, so one lane serves them all.

Option 2 is the one worth doing, but it is geometry work, not a threshold change. Picking a bigger
`ARRIVE_MAX_NUDGE` or a bigger `street` radius would walk the body through the frontage, which is the
bug `planArrival` exists to prevent.

## Rule for future rows

Read the refusal reason for **which argument it tests**. "Not on the built street" is about the stand
point; "not clear ground" is about the sight line. A stand grid that straddles the corridor generates
both, and only the second kind says anything about the place.

## The inland streets are drawn but not walkable (measured 13 Dec 01:37)

For Ibaco and Vista both, the stand candidates were regenerated on the mapped street in front of each
shop: 26 candidates along Pandurangaswamy Temple Road (9 m tertiary) for Ibaco, 12 along the residential
street for Vista, every one tested with the same `planArrival` the arrival uses. **All 38 refused, every
one with "the stand point for that place is not clear ground".**

What is ruled out:

- The points are not inside any OSM building polygon (checked all 89 footprints).
- They are not inside a massing patch or a frontage plot (checked all 58 patches and 56 plots).
- Both shops are inside their own building footprint, so the sight test's "the target's own mass is not
  an obstruction" rule applies.
- The street is a real street: Ibaco's door is on Pandurangaswamy Temple Road, which Street View
  confirms, and the district builds a surface for every non-primary way.

What is left is `walkable`, which tests the district's collider list - axis-aligned boxes built from
rotated building footprints. An AABB around a rotated building overshoots its corners, and a narrow
street between two of them is inside both boxes. That would make every inland street unwalkable while
looking perfectly built, which is exactly the symptom.

The fix is not another stand grid: it is colliders that follow the footprint (an oriented box or the
polygon itself) so the street between two buildings is walkable. That is a change to movement, so it
needs its own pass and a walk test, not a hurried edit at two in the morning.

## Why Vista's count came back and was taken away again

With a second arm added to the rule (a stand on a mapped carriageway counts, not just the main road's
corridor), the dock read **2** again: Vista's authored stand passes. That is the same alley landing the
frame rejected, so the arm was reverted rather than shipped. The count is 1 and the rule stands as it is
until the collider fix makes a proper stand on the side street possible.

## Ibaco on its own street: 26 candidates, still none (measured 13 Dec 02:38, build lb119)

With the sight-margin fix in and the candidate set regenerated on Pandurangaswamy Temple Road - the
street the shop's door is actually on - 26 candidates within 30 m of the shop were tested: 19 fail
`walkable` and 22 fail `sightClear`, which covers all 26 between them.

So the side street is drawn but is not a place a body can stand, and the view from it to the shop is
blocked as well. Two separate pieces of work, and neither is a stand-point choice:

1. **The street is not walkable ground.** `walkable` tests the collider list only, and these points are
   not inside any building polygon, massing patch or frontage plot - so something in the collider set
   still covers them. The next read is the specific box: the standprobe now reports walkable and sight
   separately, so add the blocking box's bounds to that report and name it.
2. **The sight line is blocked even from the street the door is on.** That is either the shop's own
   building (the margin is 3 m; a shop set deep in a large block can be further than that from its own
   nearest cell) or the frontage row between the street and the shop. Both are answerable from the same
   report.

Until those two are answered, Ibaco stays out of the count. The count is 4: Kali Temple, Amul, Araku
Coffee, AP Tourism Information Center.

## What actually blocks Ibaco and Vista (measured 13 Dec 07:03, with the sight box named)

The standprobe now reports the box the sight line hits, using the same 3 m forgiveness the sight test
uses. For the candidates that are walkable but refused:

| row | walkable candidates | the box in the way |
| --- | --- | --- |
| Ibaco | 3 of 26 | (-123.7, -80.6) to (-108.3, -64.7), 15.4 x 15.9 m |
| Vista | 5 of 16 | (-12, -133.8) to (2.2, -120.5), 14.2 x 13.3 m, and two more |

Both boxes are **neighbouring buildings, not the shop's own wall**. Ibaco's node sits at (-116.1, -88.5)
and the box in the way lies between the side street and the node, further inland. So the shop is not on
the street frontage in the model: its OSM node is a building centroid, 11 m inside a block, with another
building between it and the street its door is on.

That changes what block 1 is. Building a shopfront on the block's own side wall will not clear the sight
line, because the obstruction is a different building. The honest options, in order:

1. **Aim at the corner that faces the street.** For a corner shop the thing a visitor looks at is the
   corner of the block, not the centroid. The sight target should be the point of the block's footprint
   nearest the stand, and the building that stands between is then behind the visitor, not in front.
2. **Move the place, not the stand.** If the OSM node is a centroid, the record's own position for the
   shopfront is the street edge, and that is what the row should aim at.

Option 1 is a small change to the sight target and testable by the same probe. Option 2 needs the
shopfront position per row, which the June 2025 frames can give.

## Ibaco is unreachable from every street, which means the place is wrong, not the stand

Generated 80 candidates covering the side street **and** the Beach Road frontage within 26 m of the
node, including the corner itself, and tested all of them with the arrival's own test: **0 pass.**

That is decisive. If a shop cannot be seen from any point on either of the two streets it stands on, the
node is not where the shop is: it is a building centroid, 11 m inside the block, and every sight line to
it crosses a neighbour. No stand point, no clearance rule and no frontage on the shop's own wall can fix
that, because the obstruction is a different building.

So the next move on Ibaco is to **move the place to the shopfront**, not to move the stand. The June 2025
frame shows the shopfront on the corner facing Pandurangaswamy Temple Road, which is a point on the
building's own boundary, and that point has a clear line to the junction by construction.

Vista needs the same treatment: 16 candidates on its side street, 5 walkable, all blocked by three
neighbouring blocks, and its node is a centroid too.

## The vantage that would have been wrong (11:00, camera -84.3,1.7,-74.2)

Aiming the sight target at the nearest collider face instead of the place node gained Ibaco three
passing candidates out of a hundred. The best of them, (-84.3,-74.2), was photographed: the frame
shows a glass shopfront under a red and white awning with SHUBHAM CAFE on the fascia, and a hedge
along the pavement. It is a good landing at the wrong shop. The same change cost Amul and Araku
Coffee their landings, so it is out.

Two things come out of that frame. A stand can pass every clearance and sight test and still face
somebody else's shop, so the arrival now checks the shop in front of the stand against the row's own
name and refuses with the name it found (`sameShop` in `hud/Places.tsx`; business rows only, so a
landmark is not judged by the nearest shop). And Ibaco's real shopfront is the corner at
(-116.6,-85.1), not the node 3.4 m inside its polygon: the fix is to move the place, not the stand.

### Where the place coordinate actually lives

Not in `osmkit/places.json` (names only) and not in `osmkit/stands.json` (`px,pz` is a copy for the
probe). The arrival's place comes from `businesses` rows, fetched at runtime from
`public/businesses.json`: Ibaco is `osm:node/10300976233`, x 12981.2 z -1591.3 in corridor metres,
which is the -116.1,-88.5 seen locally, 3.4 m inside the building polygon.

So the fix is an explicit shopfront override, not a dataset edit and not a new stand: a small table
in `src/game/districts/rkbeach/index.ts` keyed by the dataset id, carrying the shopfront point and the
reference it came from (Ibaco: the corner polygon vertex (-116.6,-85.1) plus the June 2025 Street
View frame; Vista: its street edge, 17.5 m off the node). Stand matching and the arrival sight target
read the override, the dataset row stays the record of what OSM says, and `businesses.json` is not
hand-edited.

## Boards, measured on their own faces (?boardprobe=1)

The table above measured places rows, not boards, and signs.json's `offset_m` is the dataset place's
offset, not where a board renders. A board renders on its plot's street face at `d/2 + 0.04` and
4.22 m up. The QA hook `&boardprobe=1` walks outward from each board's own face in 2, 4, 6, 8, 10,
12, 15, 20, 25, 30 m steps and asks `planArrival` for the first distance a body is accepted.

Result on the row as built: 81 boards, 66 accepted from the street, 15 refused. Accepted distances
run 4 to 15 m back from the fascia. Of the 16 named boards in the signage table, 7 are accepted
(PERCOLATOR 12, temptoys 8, Shubham Cafe 8, Stark Cafe 6, Kandhari 10, Ramyun 10, Madras Filter
Coffee 6, AP Tourism 15) and 7 are refused (Cafe Coffee Day, A N Beach Hospital, Baba Cha, Ibaco,
Beach View Holiday Home, Araku coffee), all with "there is no room to stand clear of a wall" or
"the stand point for that place is not clear ground".

So the ground already reaches most shopfronts. What is missing is that a board is not an arrival
target: nothing in the places list points at one. That is wiring, not forecourt geometry, for the 66.
PUNJABI GRILL and Matsyadarshini have no board of their own title in the row, which has to be
checked before either is called in the render.

## Wiring boards as arrivals, tried and pulled back

Boards were made arrival targets: the district exposed every board with the point on its plot's
street face, Places appended a row for each board not already named, and the stand was the nearest
point out from the fascia at 6 m or more where the arrival rules accept. The dock went from "50 NAMED
1 YOU CAN WALK TO" to "109 NAMED 50 YOU CAN WALK TO".

The frames do not support it, so it is out of the tree. Landing on PERCOLATOR COFFEE HOUSE put the
camera 12.0 m from the computed face point, aimed 4.22 m up, and the frame is a wall of windows with
an awning strip along the bottom: no board, no shopfront. A frame from across the road shows that
plot as a plain multi-storey facade with no shopfront and no board at all. So the face point I derived
from the plot is not where that board renders, and the count of 50 would have been a number with no
frame behind it.

Next: read each board's world position from its own mesh (a ref on the board component), not from the
plot's centre and normal, and aim at that. Until a landing frame shows the board the row names, the
count stays at 1.

## The ground floor, and a data flag that a frame contradicts

A frame from across the road at the Matsyadarshini block shows a brown slab of identical windows
straight down to the pavement: no shopfront, no shutters, no entrance, and the awning strip at
first-floor height. So a board on that plot had nothing at eye level to hang on.

`frontage.ts` routed any board on a `quiet` plot (a temple, a museum, an aquarium) to a bare wall:
`best.board = spec` and no shop. That is now a street-level frontage instead: piers, lintel, glazing,
a door and a step, with the name on the fascia. `__boards` reports 56 boards placed, 0 on a plot
without a shopfront, and `plotDump` gives every plot's own flags.

But the flag and the render disagree on that block. At 3 m from the computed street face the frame is
a blank brown wall, and the plot's own dump says `shop: true, quiet: true, osm: true`. So either the
frontage is drawn on the face away from the road on this plot, or a plain OSM extrusion stands in
front of it. Until that is settled no count of "boards on a shopfront" means anything, and the
walkable count stays at 1.

## The plain box in front of the frontage row

The parent's hypothesis was right, and it is one fix. A raycast at the Matsyadarshini block put a
white plain surface 12.78 m from the camera with the plot's own kit geometry behind it at 15.9 m: an
OSM extrusion standing in front of the modelled frontage. `FRONTAGE_OSM` skipped a footprint only
when its centroid was within 4 m of a plot centre, so a footprint that straddled a plot was extruded
flat on top of it.

Two changes, both in `frontage.ts`:

- a filled plot whose rectangle overlaps a real footprint's plot is dropped, so the filler cannot
  stand in front of a real building;
- a footprint is skipped from the flat extrusion when any modelled plot's centre falls inside its
  box, not just within 4 m of its centroid.

Frame after both, 12 m from the same face: continuous glazing with mullions at eye level, the board
reading PERCOLATOR COFFEE HOUSE on the fascia, the floors above. Before it, the same camera was a
wall of windows with an awning strip and no shopfront.

## Boards as arrivals, second attempt, and the count

With the extrusion gone the wiring works. Every board in the row is a Places row whose target is the
board's own centre on its plot's street face, with the stand searched straight out along the plot's
road-facing normal at 6 m or more, and the camera pitch computed from the board's height so the board
is in frame rather than above it. The dock reads 105 named, 48 you can walk to.

Two landing frames: PERCOLATOR COFFEE HOUSE and MADRAS FILTER COFFEE, both with the board legible and
the shopfront under it.

What is not done: the mesh collector (`BoardAt`, reading the board group's world position) only wraps
the non-shop board path, and after the quiet-to-shop change nothing renders through that path, so
`__boardPos` reports nothing and the mesh comparison has not been made. The arrival targets still come
from the plot transform, which two frames now support but do not prove for every row.
