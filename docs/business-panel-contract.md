# Business panel: the data contract

The in-scene business panel (`src/game/hud/BusinessPanel.tsx`) reads one file,
`public/businesses.json`, through `src/game/businesses.ts`. This page is the contract between the
panel and whoever produces the rows. It is written so the two can land without a rewrite: the
reader takes the long field names below, and also the short aliases the corridor passes tend to use.

## The file

Either a bare array of rows, or:

```json
{ "generated": "2026-12-11", "scope": "what this file covers", "rows": [ ... ] }
```

## A row

| field | type | meaning |
| --- | --- | --- |
| `id` | string | stable id, unique in the file |
| `name` | string | **as it is signwritten**, verbatim: no re-casing, no completion, no translation |
| `nameSource` | string? | where the words came from (`osm`, `own site`, `board photo`) |
| `category` | string | the words the panel prints, e.g. `Ice cream parlour` |
| `categoryKey` | string | machine key, e.g. `ice_cream`; the panel uses it to say what a shop of this kind sells |
| `sells` | string? | what it sells, **only** from a source that says so (its own menu or site) |
| `sellsSource` | string? | `own menu`, `own site`, or `category` when the line is the category's, not a menu's |
| `address` | string? | the published address |
| `phone` | string? | digits as published; `null` means no number is shown and no CALL button exists |
| `phoneSource` | string? | e.g. `its own site, arakucafes.com` |
| `hours` | string? | opening hours as published |
| `hoursSource` | string? | |
| `website` | string? | the business's own site |
| `menuUrl` | string? | a menu page that exists; `null` means no MENU button |
| `orderUrl` | string? | an order page that exists; `null` means no ORDER button |
| `x`, `z` | number | scene coordinates, the same frame as `frontage.json` and `landmarks.json` |
| `s` | number? | metres along the corridor, when the dataset measures that way |
| `source` | string? | one line naming where the row's facts came from |
| `checked` | string? | the date those facts were last read at the source |
| `note` | string? | optional caveat, e.g. a source that was down when checked |

Short aliases the reader also accepts: `n`/`name`, `k`/`category`, `tel`/`phone`, `url`/`website`,
`menu`/`menuUrl`, `order`/`orderUrl`, `opening_hours`/`hours`, `goods`/`sells`.

## The rule the panel is built around

A field that no source published stays `null`, and the panel says so in words:

- no `phone` → no CALL button, and the PHONE field reads "No number published for this shop".
- no `menuUrl` and no `orderUrl` → no MENU/ORDER buttons, and one line says why.
- no row at all for a shopfront the scene builds → the panel shows the words on its board and
  says there is no listing yet. It never invents a name, a number or a menu.

So the honest answer to "why is this shop empty?" is a row with fewer fields, never a filled-in guess.

## The two coordinate frames, and the ten metres between them

Rows arrive in the **city frame**: metres from 83.2 E, 17.7 N, projected at
`KX = 111320 * cos(17.7 deg)` on x and `111320` on z. The RK Beach district is drawn from its own
origin, 17.7135 N 83.3235 E, inside that frame, so the loader subtracts the district origin once
(`FRAME_DX` 13097.2 m, `FRAME_DZ` -1502.8 m) and every row is in scene metres from then on. Skip
that step and every shop sits 13 km off the map: taps miss, the proximity prompt stays quiet, and a
shop with a published number is told it has none.

Two things to know before touching it:

- **The city district's own `gz` uses `KZ = 110574`, not `111320`.** The corridor was projected at
  111320 on both axes, so the two disagree by about 10 m of north drift, which on this row is a
  shopfront. The panel uses 111320 because the shipped data is what it has to match, and
  `businesses.frame.test.ts` holds it there: Araku coffee must land within 1 m of its own board and
  at least 80 percent of same-named shops within 3 m. **If those two ever have to agree, find out
  which one is wrong before picking one.** Nobody has yet.
- **Most rows are not on the modelled street.** The corridor runs kilometres past the ~1.3 km of
  frontage built here; 51 of 1092 rows land within the 26 m prompt radius of a named shopfront. A
  row with no frontage nearby is still openable by id, and the panel says in words that there is no
  frontage to walk up to.

## Cost

The panel fetches this file once, after the scene is ready (idle callback), and scans it only on a
tap or on a 500 ms proximity check. Nothing here runs per frame, and no mesh carries an event
handler. Keep the file to a few hundred rows and well under a megabyte.
