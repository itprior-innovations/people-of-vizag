# Walk count: why a row refuses

The panel says how many rows you can walk to. The number is not a count of names and not a count of
rows with coordinates: it runs the same test the arrival itself runs, so the label cannot promise a
walk it will not deliver. This file records, per refusing row, the reason the arrival gives and what
the row would need.

## Measured, not assumed

Ibaco, RK Beach, 12 Dec 22:04. Probed with `&standprobe=1` (the app tests every candidate in the
row's stand record with `planArrival`, the same function the arrival uses) against the live build
`698cc21b`. Result: 120 candidates tested, 0 clear, and the reasons split in a way that settles it.

- 35 candidates: "the stand point for that place is not clear ground".
- 85 candidates: "that place is not on the built street".

The second reason is the one that matters. It is a statement about the **place**, not about the stand
point, so no choice of stand point can ever pass. The stand grid was the wrong thing to vary.

The place is at (-116.1, -88.5) in scene metres, projected from the OSM node 17.714295, 83.322406.
Beach Road's centreline at that x is z = -38.0, so the node sits **50.5 m inland** of the centreline.
The district record agrees: `side: inland`, `chainage_m: 913.5`. Ibaco is behind the frontage, on a
service lane this district has not built. It is not a bad coordinate and it is not a bad stand point;
the row is asking to walk to a building the model does not have a street to.

## The two honest ways out

1. **Mark it unreachable, with this reason.** Cheap, truthful, and the number stays honest. Cost: the
   row reads as unbuilt when the building is in fact modelled behind the frontage.
2. **Test reachability instead of on-streetness.** The arrival should ask "can I stand on the built
   street and see this place", measured against the depth of the built block, rather than "is this
   place on the centreline corridor". That is the class fix: it would settle every set-back business
   in the district at once, and there are several (the inland-side rows are all set back to some
   degree). It needs a real threshold measured from the block depth in `frontage.json`, not a
   constant picked to make one row pass.

Option 2 is the one worth doing. Until it is done, Ibaco stays out of the walk count rather than in it
on a stand point that only looks clear.

## Rule for future rows

Before generating stand candidates for a refusing row, check the **place** against the built street
first. If the place itself fails the street test, the stand grid cannot help and the work is wasted.
