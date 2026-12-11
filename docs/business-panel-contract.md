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

## Cost

The panel fetches this file once, after the scene is ready (idle callback), and scans it only on a
tap or on a 500 ms proximity check. Nothing here runs per frame, and no mesh carries an event
handler. Keep the file to a few hundred rows and well under a megabyte.
