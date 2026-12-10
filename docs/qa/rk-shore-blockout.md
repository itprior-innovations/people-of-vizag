# RK Beach shoreline: blockout checkpoint

Scope: coast, supplemental sand fill, primary roads, start and first mission stops. Data: existing OpenStreetMap snapshot in `src/game/districts/rkbeach/osm.json`. No geometry, collision, effect or asset changes at this checkpoint.

Render: `python scripts/rk_shore_blockout.py > rk-shore.svg`. Keep north up and the same viewport for the next layer. For in-game comparisons also lock camera, time and quality.

Defects and checks:

- The supplemental sand fill stops at a sampled coastline point around x=563 m on the north-east side even though its road-side limit extends to x=700 m. Interpolate the coast at the exact −700 m and 700 m clipping planes to remove the diagonal cutoff in the next geometry pass. Check with the same blockout.
- The smooth OSM trace does not reproduce the stripes shown by the perspective screenshot. The stripes are therefore not explained by the mapped coastline alone. Before changing materials, compare the same camera with the sea, distant plane and transparent coast strips toggled independently. Confirm whether depth overlap, texture sampling or the shader is responsible; do not change everything at once.
- Keep the collision boundary on the same surveyed coast data. Recheck the mission start and both stop positions. Do not fill playable water or shift the promenade solely to match a screenshot.
