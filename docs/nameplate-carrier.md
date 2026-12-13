# The nameplate carrier

Main's call, 21:25: white text floating over a 3D street is the loudest student-game tell. A name in a
real place is on something. Two carriers, split by whether the person stands still:

- **board on the shopfront or wall** their frontage belongs to, for people anchored to a building. The
  wall belongs to the building, so the name does too.
- **enamel plate on a low post** set on the ground beside a person who walks. The pilot street is
  promenade and most of its residents walk, so this is the one built first. It is also the cheaper of
  the two.

## What the carrier has to do

1. Meet the ground. A post, not a hover: the plate has a physical reason to be where it is.
2. Take the sun. Lit by the same directional key as everything else, no unlit material.
3. Cast its own small shadow on the paving. `castShadow` on the plate and the post.
4. Carry the name at the plate's face, not above the person's head. The DOM label stays (it is crisp
   and costs no texture bytes) but its anchor moves from `[0, PLATE_Y, 0]` above the head to the
   plate's face, projected to screen.

## Cost, measured before building

`__perf.calls` on the landing is 204 today. A post plus a plate as two separate meshes per resident is
24 draw calls for twelve residents, which is a quarter of the current call count for a nameplate. So
the carrier is built as **one shared merged geometry** (post and plate in a single buffer) drawn through
a single instanced draw for every resident, plus per-instance matrix updates in the frame loop. Budget:
**+2 calls**, not +24. If the instanced path does not fit the existing per-person group transform, the
fallback is one merged mesh per resident at +12 calls, and that needs telling to main before it lands.

Textures: none. The plate face is flat colour; the name is DOM. The texture bill stays at the 29,692 KB
baseline recorded in the README.

## Not this pass

- No bilingual names, no Telugu on a nameplate (standing instruction: language is the user's decision).
- No invented shop names on the boards. The board carrier is only for people whose frontage exists in
  the real dataset.
