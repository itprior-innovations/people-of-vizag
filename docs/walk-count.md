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
