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

## Measured on the built scene, 12 Dec 23:10-23:26 (builds lb99-lb101)

Three findings, all from the built bundle rather than from reading code.

1. **`merged()` cannot carry a texture.** It requires a `normal` attribute on every input and it
   writes only position and normal. Passing it a `ribbonUV` geometry (position and uv, no normal)
   throws `TypeError: Cannot read properties of undefined (reading 'array')` inside the merge, which
   takes the whole world down: `window.__vizagBoot.worldReady` stayed false for 22 s and the page
   never reached the city. A lighting tweak that blanks the page is the worst failure this file can
   produce, so any textured pool needs its own merge that copies position and uv.
2. **A pool ribbon needs `side: THREE.DoubleSide`.** `ribbonUV` winds its triangles the way the road
   ribbons do, and road materials are drawn double-sided, so a single-sided additive material renders
   the back face and shows nothing.
3. **With both fixed, the pool geometry is in the scene and still invisible.** Triangle count rose by
   178 (381202 to 381380), the world built in 20.9 s, and two frames at 21:14 taken before and after
   the change are pixel-identical across the carriageway (mean RGB 33.9/30.2/29.1 in both). So the
   geometry draws and contributes nothing to the picture. The next thing to read is the value the
   material's opacity is actually set to at 21:14: `LampLine` drives it from `lights.value`, which
   comes from `lightsOn(nightnessAt(...))`, and nothing in the frame proves that is above zero -
   the lit shop windows come from `litShare`, a different signal, so a frame full of lit windows does
   not prove `lights.value` is on. Expose it as `window.__lights` and read it before touching the
   geometry again.

The work was reverted, so nothing unverified shipped. The build at 9ff29f5f is what is live.

## The gate is not the problem (measured, build lb102)

`window.__lights` now reports the value the lamp line is driven by. At 21:14 it reads **1**. So
`lightsOn(nightnessAt(21:14))` is fully on, the material's opacity is 1, the material is additive with
a near-white colour, and the ribbon is 4.6 m wide along the whole of Beach Road. Nothing shows.

That leaves the geometry itself. A 4.6 m additive strip at full opacity on a dark road cannot be
invisible if it is where it is supposed to be, so either `offsetLine`/`ribbon` is producing a
degenerate run for the primary roads, or the strip is somewhere other than the kerb (a wrong
`MEDIAN`/`LANE` pair would put it under the median planting, which is at y 0.225 and would hide it
completely). Read the built geometry's bounding box next: `lampLine` should span the length of Beach
Road in x and sit at y 0.075. If the box is empty, the fault is in `beach`; if the box is in the right
place, the fault is that something above it is opaque.

## The mesh draws with everything right and contributes nothing (build lb106)

Read from the live scene at 21:14 with the QA hooks:

| what | value |
| --- | --- |
| `lights.value` driving the material | 1 |
| material opacity | 1 |
| material visible | true |
| material side | 2 (DoubleSide) |
| transparent | true |
| geometry position count | 972 |
| geometry bounding box | x -576.6 to 1303.6, y 0.2, z -910.8 to 232 |

So the band is in the scene, it spans the length of Beach Road, it is double-sided, it is fully
opaque-in-blend-terms and additive, and it is raised above the footpath at y 0.18. Two frames at
21:14, one before and one after raising it and making it double-sided, are unchanged.

Two experiments were run and neither showed the band: raising it from 0.075 to 0.18 (so the footpath
can no longer occlude it) and switching the material to DoubleSide (so winding cannot cull it). Both
were reverted, because a change that does nothing on screen should not ship.

**The next experiment is a control, not another theory.** Draw the same geometry with a plain opaque
`MeshStandardMaterial` in bright red, no blending and no transparency. If red shows, the fault is in
the additive/transparent path at renderer level (tone mapping or blend state) and the geometry is
fine. If red does not show, the geometry is the fault: 972 vertices that span the road but produce no
visible triangles is what a degenerate ribbon (all points collinear, or a zero-width offset) looks
like, and the fix belongs in how the ribbon is generated, not in the light.

## The control ran, and it says the geometry is the fault (builds lb108, lb109)

Experiment 1, the control: the same geometry with a plain opaque `MeshStandardMaterial` in red, no
transparency and no blending. The red material is in the served bundle (the hex is present in the
chunk). No red band appeared. That rules out the transparent/additive path: a lit opaque surface on
the carriageway would have shown.

Experiment 2, after the control: the ribbon moved onto the carriageway itself
(`MEDIAN/2 + LANE*0.5` = 4.4 m from the centreline, width LANE = 7.2 m, y 0.06) instead of the kerb,
where the old offset of 8.9 m put only 1.4 m of its 4.6 m width over asphalt and the rest under the
footpath at y 0.15. Mean RGB across the road region before and after: 35.6/32.3/31.0 and 35.5/32.3/30.9.
Unchanged.

So the band does not draw even when it is unlit, opaque, double-sided, flat at y 0.06 and lying in the
middle of the carriageway. Everything about the material has now been eliminated, which leaves the
merged geometry: 972 vertices spanning the road with no visible triangles is what degenerate triangles
look like. The next step is not another material. Build the same ribbon as its own `<mesh>` with
`ribbon()` alone, bypassing `merged()`, and if that shows, the fault is in `merged()`'s non-indexed
path for these inputs; if it does not, read the first six vertices and their triangle areas and the
answer will be there.

Both experiments were reverted. Live stays 163f18e7.

## Bypassing merged() changed nothing either (build lb111)

The ribbons were rebuilt as separate meshes, one per road side, straight from `ribbon(offsetLine(...))`
with no `merged()` in the path, at `MEDIAN/2 + LANE*0.5` (4.4 m from the centreline), width `LANE`
(7.2 m), y 0.06. Mean RGB across the carriageway: 35.5/32.3/30.9 against the control's 35.6/32.3/31.0.
Unchanged.

That eliminates the merge. What is left, in order of likelihood:

1. **The band is not where the camera is.** Every experiment so far has been judged from one camera at
   x -200 looking along the road. The promenade, the red brick footpath, the carriageway and the painted
   kerb are four parallel bands in that frame and it is not obvious which is which at night. Shoot the
   next frame from directly above the road (`&cam` with y 40, looking straight down) so the band, if it
   exists, is unmistakable, and put a numbered marker at a known chainage to orient it.
2. **`beach` is not the road I think it is.** `beach = roads.filter(r => r.k === 'primary')` and there
   are 2 primary ways plus a primary_link in the file. The lampLine box spans x -576 to 1303, which is
   far wider than the 1.8 km stretch, so the set may include a road outside the built area.
3. **The opacity is not what the hook says.** `__lampMat.opacity` read 1 in the earlier build; in this
   one the material is created per mesh and the hook only records the last one.

Nothing shipped: reverted, live stays 163f18e7.

## Strength and width did not make the pools read at this vantage (build lb131, 13 Dec 04:56)

Raised the additive strength from 0.55 to 0.85 and widened the pool ribbon from LANE to 1.35 x LANE, then
shot the same eye-level camera at 21:14. The carriageway in that frame is still dark and no pool is
visible; the frame is in fact darker overall than the previous one, which is the live weather feed doing
its work between runs - cloud cover changes the whole lighting, so brightness across two runs is not a
comparison. Judged by eye: no improvement.

Reverted. What this says is that the vantage, not the strength, is the thing to fix: the camera at
x -200 on the promenade may not be looking at the carriageway the pools lie on at all - the frame has a
wide paved band, a red brick band, a dark band and a painted kerb band running parallel, and which of
those is the road is not obvious after dark. The next frame should stand ON the carriageway (y 1.7, on
the road centreline) and look along it, where a pool can only be the thing under the camera.

## Standing on the road, the pools are there (13 Dec 04:57, live 2d3e5faf)

Camera on the carriageway centreline at x -200, y 1.7, looking along the road: the asphalt reads grey
rather than black, the lamp poles stand at the kerb, the red brick footpath and the blue painted kerb
separate cleanly from the road, and pale pools show along the carriageway under the poles. Frame:
/downloads/pools-onroad.png. The weather feed reported fog at that moment, which flattens the contrast,
so this is the floor rather than the best case.

So the earlier "no pools at eye level" frames were the vantage: from the promenade the carriageway is a
narrow band at the edge of frame, and a ground effect cannot be judged from there. The pools work; what
is left is whether they are strong enough on a clear night, which needs a frame at a clear hour rather
than another change.
