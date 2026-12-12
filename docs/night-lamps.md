# Why the lamp line does not light (starting point for the next pass)

Not fixed. This is what is measured in the code, so the next pass starts from facts instead of
re-adding pools and hoping.

## What exists

`src/game/districts/rkbeach/World.tsx`

- `lampLine` (line 1438) is two ribbons of width 4.6 m, one either side of the road, centred at
  `offsetLine(r.p, +/- (MEDIAN / 2 + LANE + 0.9))`, laid at **y = 0.075**.
- `<LampLine>` (line 737) renders it with an additive `MeshBasicMaterial` `#DCE9FF`, `fog: false`,
  `renderOrder: 2`, and `opacity = lights.value` every frame.
- `lights.value = lightsOn(night)` in `src/game/scene/Lighting.tsx`, and
  `lightsOn = clamp((night - 0.35) / 0.55)`, so at 21:14 it should be 1.

## The heights, measured from the same file

| surface | y |
| --- | --- |
| road, non-primary | 0.04 |
| lane strips | 0.05 |
| **lamp line** | **0.075** |
| footpath edge | 0.035 |
| footpath | 0.15 |
| median curb | 0.15 |
| median soil | 0.225 |

The lamp line sits 3.5 cm above the lane, which is inside the depth-buffer range that z-fights at
distance, and 2.3 m of its 4.6 m width runs under the footpath (y 0.15) on the inland side, where it
cannot be seen at all. Neither of those explains "nothing rendered", but both have to be dealt with
before a pool can be judged.

## Two hypotheses to test, in this order

1. **The ribbon is buried, not missing.** Check the y of the primary road mesh (the `beach` roads use
   a different material and possibly a different height from the non-primary `road` at 0.04). If the
   primary surface is above 0.075, the whole line is under the asphalt.
2. **`mat.visible` does nothing.** `LampLine` sets `mat.visible = on > 0` on the *material*.
   `visible` is a property of `Object3D`, not of `Material`, so that line is inert. Harmless while
   opacity is non-zero, but it is a signal the author thought it was gating the mesh, so check the
   render path assumes nothing from it.

Test by probing the scene, not by eye: read the material's opacity and the mesh's world y at 21:14
from a live frame, then move the ribbon up 4 cm and shoot the same camera twice.

## The bar

A night frame has to show lamp pools on the road that a visitor can see as pools. A ribbon at road
level with no falloff is not a pool; it is a painted stripe. When this is done, the frame to compare
against is `/downloads/night-lift.png` (21:14, after the hemisphere lift).
