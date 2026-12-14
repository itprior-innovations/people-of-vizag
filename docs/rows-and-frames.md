# Rows, frames and the QA hooks

Written 14 Dec 2026, after a night spent chasing a walk-to-a-shop test that kept refusing. Everything
here cost time to learn; none of it is guesswork.

## The frame offset

`businesses.json` is in its own frame. The app converts it with an offset it computes from the district,
and the only trustworthy way to get that number is to ask the app:

    window.__biz.frame()   // { dx: 13097.209, dz: -1502.820 }

Do **not** derive it by hand from the extract constants. A hand derivation was 6.1 m out, which is
enough to aim past a shop and blame the wall behind it.

## Two populations of rows

There are two, and they are not interchangeable:

- **places rows** (`src/game/districts/osmkit/places.json`): the Places panel, the stand points, the
  arrival check, `__standSplit` and `__walkTo`. Coordinates are already in the district frame.
- **business rows** (`public/businesses.json`): the in-scene business panel, the shop tap, the shop
  prompt. Coordinates need the offset above.

A name in one is usually not in the other. `__standSplit('Araku Coffee', ...)` returns `no row`
because Araku Coffee is a business row; `__standSplit('Kali Temple', ...)` answers properly because
that one is a places row.

## QA hooks, and what each is for

    window.__biz.frame()          the offset (above)
    window.__biz.view()           camera position, yaw, pitch, and the world direction (use dir, not rotation.x)
    window.__biz.tap(x, y)        what the panel's own raycast hits at a screen point: a business or a sign
    window.__biz.goto(id)         drive to a business row - teleports and turns; the orientation is not reliable
    window.__walkTo(x, z, lx, lz) walk to a stand looking at a point, through the arrival check
    window.__standSplit(name, x, z)  walk / sight / ok / reason for a places row and a candidate stand
    window.__nearState            where the panel thinks the player is, and whether they have moved

## Known defect, to fix after the walk-to work

The arrival check prints **"the stand point for that place is not clear ground"** when the name was
never in its list at all. That message sends the reader looking for a wall that is not there. It should
say "no stand point for that name" when the lookup misses, or accept business rows as well. Until then,
a refusal with that message means "wrong population", not "blocked sight line".

## What a shop tap needs, proved by frame

Walk to a road point that arrives cleanly (`__walkTo(451.8, -328.3, 457.8, -328.3)` lands at
455.18, -328.07), settle the view, then tap the shop where it actually is on screen rather than at the
centre: the street geometry does not put the shop in the middle of the frame. A tap on a shopfront opens
its card; walking past the same shop without tapping raises the approach prompt and opens nothing.
