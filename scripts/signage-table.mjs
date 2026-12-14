#!/usr/bin/env node
// The signage table, generated from the build data rather than written by hand.
//
//   node scripts/signage-table.mjs > signage-table.md
//
// Why it exists: the block-recording rule says build only what is really on that street, so every
// name a visitor can see has to answer one question — what record is behind it. A hand-written table
// answers that once and then rots. This one is current every time it runs.
//
// What counts as "in the build": a name painted on a board in the frontage row (signs.json in_render)
// or a row in the Places panel (osmkit places.json and landmarks.json for the district). Signage rows
// that are painted nowhere are not in the table; they are counted at the end and split into the two
// reasons a name can be invisible, because "missing geometry" and "dead data" need different fixes.
//
// A record line is the dataset row the name came from: an OSM node/way id, an Overture id, a Commons
// photograph, or a Wikipedia URL. "Unestablished" means the build data carries no record line for that
// name. It does NOT mean the place is invented — most of them came from the research pass and lost
// their source on the way in, which is why the verdict is "goes until a record is attached" and the
// name is kept rather than deleted.
import { readFileSync } from 'node:fs'

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))
const DISTRICT = process.argv[2] ?? 'rkbeach'
const signs = read('../src/game/districts/rkbeach/signs.json').signs
const places = read('../src/game/districts/osmkit/places.json')[DISTRICT] ?? []
const landmarks = read('../src/game/districts/osmkit/landmarks.json')[DISTRICT] ?? []
const published = read('../public/landmarks.json')
const stands = read('../src/game/districts/osmkit/stands.json')
// Records attached by the research pass: one row per name, with the source that establishes it.
// A name is only "established" when one of these rows names a source; the record line is quoted from
// the row rather than reconstructed here.
const venue = read('../src/game/districts/osmkit/venue-records.json')
const frontage = read('../src/game/districts/rkbeach/frontage.json')
const standTable = stands[DISTRICT] ?? {}
const unreachable = (stands._unreachable ?? {})[DISTRICT] ?? {}

const norm = (v) =>
  v
    .toLowerCase()
    .split(',')[0]
    .replace(/\b(rk beach|beach road|visakhapatnam|vizag|branch|the park|novotel|welcomhotel|four points|hotel)\b/g, '')
    .replace(/[^a-z0-9]+/g, '')

const standsByKey = {}
for (const [k, v] of Object.entries(standTable)) standsByKey[norm(k)] = v
const publishedByKey = {}
for (const p of published) publishedByKey[norm(p.n)] = p
const venueByKey = new Map()
for (const r of venue.rows) {
  const url = (r.sources ?? '').split(/[\s|]+/).find((s) => /^https?:/.test(s)) ?? ''
  venueByKey.set(norm(r.name), { line: r.record_line, url, row: r })
}
// A row renamed by a build change keeps its record: match by containment so "SBI Kohinoor Branch"
// still finds "State Bank of India Kohinoor - Premium Banking Centre".
const venueFor = (name) => {
  const k = norm(name)
  for (const v of venueByKey.values()) if (v.row.build_row && norm(v.row.build_row) === k) return v
  if (venueByKey.has(k)) return venueByKey.get(k)
  for (const [kk, v] of venueByKey) {
    if (kk && (kk.includes(k) || k.includes(kk)) && Math.abs(kk.length - k.length) <= 12) return v
  }
  return null
}
const signsByKey = {}
for (const s of signs) (signsByKey[norm(s.name)] ??= []).push(s)

const signFor = (name) => {
  const k = norm(name)
  if (signsByKey[k]) return signsByKey[k][0]
  for (const [kk, list] of Object.entries(signsByKey)) {
    if (kk && (kk.includes(k) || k.includes(kk)) && Math.abs(kk.length - k.length) <= 8) return list[0]
  }
  return null
}
const standFor = (name) => {
  const k = norm(name)
  if (standsByKey[k] && Number.isFinite(standsByKey[k].x)) return standsByKey[k]
  for (const [kk, v] of Object.entries(standsByKey)) {
    if (kk && (kk.includes(k) || k.includes(kk)) && Math.abs(kk.length - k.length) <= 8 && Number.isFinite(v.x)) return v
  }
  return null
}

// Chainage along Beach Road for a record's own coordinate, so the coverage list can say which stretch
// of street a place needs rather than only how far inland it is.
const road = frontage.road
const chainageOf = (lat, lon) => {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  const x = (lon - 83.3235) * 106100
  const z = -(lat - 17.7135) * 111320
  let bestD = Infinity
  let bestS = 0
  let acc = 0
  for (let i = 1; i < road.length; i++) {
    const [x0, z0] = road[i - 1]
    const [x1, z1] = road[i]
    const dx = x1 - x0
    const dz = z1 - z0
    const seg = Math.hypot(dx, dz) || 1
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (seg * seg)))
    const d = Math.hypot(x0 + t * dx - x, z0 + t * dz - z)
    if (d < bestD) {
      bestD = d
      bestS = acc + t * seg
    }
    acc += seg
  }
  return { m: Math.round(bestS), off: Math.round(bestD) }
}

const rows = new Map()
for (const s of signs) rows.set(s.name, { name: s.name, sign: s })
for (const p of places) rows.set(p.n, { ...(rows.get(p.n) ?? { name: p.n }), place: p })
for (const l of landmarks) rows.set(l, { ...(rows.get(l) ?? { name: l }), landmark: true })

const out = []
for (const r of rows.values()) {
  const s = r.sign ?? signFor(r.name)
  const onBoard = Boolean(s?.in_render)
  const inPanel = Boolean(r.place) || Boolean(r.landmark)
  if (!onBoard && !inPanel) continue
  const venueRec = venueFor(r.name)
  const record = s?.id ?? publishedByKey[norm(r.name)]?.url ?? (venueRec ? venueRec.line : null)
  const stand = standFor(r.name)
  const footprint = Boolean(s?.building_osm)
  // A record is what the rule asks for. A stand is a separate question and has its own column, so an
  // established name with no stand stays; it is simply not walkable yet. "Moves" is reserved for a name
  // whose record says it is not on this street, or a board painted where no footprint exists.
  const offStreet = (venue.build_changes ?? []).some((c) => norm(c.name) === norm(r.name) && /off the beach frontage|out of the Places panel/i.test(c.change))
  let verdict, why
  if (!record) [verdict, why] = ['goes', 'no record line']
  else if (offStreet) [verdict, why] = ['moves', 'record says it is not on this frontage']
  else if (onBoard && !footprint) [verdict, why] = ['moves', 'board with no footprint behind it']
  else if (stand) [verdict, why] = ['stays', 'stand point']
  else if (onBoard) [verdict, why] = ['stays', 'board on its own footprint']
  else [verdict, why] = ['stays', 'record line, no stand point yet']
  const inland = Number((unreachable[r.name] ?? '').match(/(\d+) m inland/)?.[1] ?? NaN)
  const vrec = venueFor(r.name)?.row
  const ch = vrec && vrec.lat && vrec.lon ? chainageOf(Number(vrec.lat), Number(vrec.lon)) : null
  // Two different questions live in one column: a sign record says what the place calls itself, a
  // placement says where it is. The cell carries both, the sign record first and the placement under
  // it in small text with its source date, and a row with no sign record shows the placement alone.
  const placement = vrec && vrec.record_line
    ? `${vrec.record_line}${vrec.source_date ? ` — ${vrec.source_date}` : ''}`
    : null
  // When the record IS the placement (a row whose only record is a venue record), printing both would
  // say the same thing twice: the placement is shown once, in the record's place.
  const recordCell =
    record && placement && record !== vrec?.record_line
      ? `${record}<br><sub>placement: ${placement}</sub>`
      : record === vrec?.record_line
        ? placement // the record IS the placement: show it once, with its date
        : record ?? (placement ? `placement: ${placement}` : null)
  out.push({ name: r.name, recordCell, metresInland: Number.isFinite(inland) ? inland : null, chainage: s?.chainage_m != null ? Math.round(s.chainage_m) : ch ? ch.m : null, offset: ch ? ch.off : null, where: `${onBoard ? 'board' : ''}${onBoard && inPanel ? '+' : ''}${inPanel ? 'panel' : ''}`, record, walkable: Boolean(stand), verdict, why, unreachable: unreachable[r.name] ?? null })
}

// one row per record: a name pointing at a record another row already uses is a duplicate
const byRecord = new Map()
for (const r of out) if (r.record) (byRecord.get(r.record) ?? byRecord.set(r.record, []).get(r.record)).push(r)
for (const list of byRecord.values()) {
  if (list.length < 2) continue
  list.sort((a, b) => (b.where.includes('board') ? 1 : 0) - (a.where.includes('board') ? 1 : 0) || b.name.length - a.name.length)
  for (const r of list.slice(1)) {
    r.verdict = 'goes'
    r.why = `duplicate of ${list[0].name}`
  }
}

const count = (f) => out.filter(f).length
const stays = out.filter((r) => r.verdict === 'stays')
const invisible = signs.filter((s) => !s.in_render)
const missingGeometry = invisible.filter((s) => s.building_osm)
const deadData = invisible.filter((s) => !s.building_osm)

// The no-stand queue, split by why each name cannot be walked to. One list would hide that these need
// different work: authoring a stand, moving a stand off a wall, or building the street the place is on.
const bucketOf = (r) => {
  const why = r.unreachable ?? ''
  if (r.where === 'board') return 'painted, no stand authored'
  if (/inside modelled ground/i.test(why)) return 'a stand would land on a wall'
  if (/no coordinate on the built street/i.test(why)) return 'no coordinate for a stand'
  if (/inland of Beach Road/i.test(why)) return 'coverage'
  // The record has a position but the street never gets a clear look at it, so this is record work
  // (find the shopfront) rather than stand work: no candidate point can fix it.
  if (/clear sight line/i.test(why)) return 'no clear sight line from the street'
  if (/outside the stretch/i.test(why)) return 'coverage'
  if (/no position of its own/i.test(why)) return 'no coordinate for a stand'
  return 'no stand authored'
}
const queue = out.filter((r) => r.verdict === 'stays' && !r.walkable && bucketOf(r) !== 'coverage')
const coverage = out.filter((r) => r.verdict === 'stays' && !r.walkable && bucketOf(r) === 'coverage')
const buckets = {}
for (const r of queue) (buckets[bucketOf(r)] ??= []).push(r)

// What the city covers, as its own line: a place beyond the built stretch is not a stand defect, it is
// a statement about how much of the seafront this district builds, and it belongs where a decision to
// publish can see it rather than inside a bucket.
const coverageRows = out.filter((r) => /outside the stretch/i.test(r.unreachable ?? ''))
const coverageFar = coverageRows
  .map((r) => ({ n: r.name, m: Number((r.unreachable ?? '').match(/(\d+) m outside/)?.[1] ?? NaN) }))
  .filter((r) => Number.isFinite(r.m))
  .sort((a, b) => a.m - b.m)

const L = []
L.push(`# Signage table — every name in the ${DISTRICT} build\n`)
L.push(`Generated by \`scripts/signage-table.mjs\` from \`signs.json\`, \`osmkit/places.json\`, \`osmkit/landmarks.json\`, \`public/landmarks.json\` and \`osmkit/stands.json\`. Regenerate it rather than editing it.\n`)
L.push('**In the build** means a name a visitor can see: painted on a board in the frontage row, or a row in the Places panel.\n')
L.push('**Record line** is the dataset row behind the name: an OSM node/way id, an Overture id, a Commons photograph, or a Wikipedia URL. **Unestablished means the build data carries no record line. It does not mean the place is invented** — most came from the research pass and lost their source on the way into the data, so they cannot stay until a record is attached.\n')
L.push('## Counts\n')
L.push('| | count |')
L.push('| --- | --- |')
L.push(`| Names in the build | ${out.length} |`)
L.push(`| — with a record line | ${count((r) => r.record)} |`)
L.push(`| Stays | ${count((r) => r.verdict === 'stays')} |`)
L.push(`| — inside the walkable set (has a stand point) | ${stays.filter((r) => r.walkable).length} |`)
L.push(`| — established, no stand point (not walkable yet) | ${stays.filter((r) => !r.walkable).length} |`)
L.push(`| Moves | ${count((r) => r.verdict === 'moves')} |`)
L.push(`| **Stand queue — real, on a built street, no way to walk to it** | **${queue.length}** |`)
for (const [b, list] of Object.entries(buckets).sort((a, c) => c[1].length - a[1].length)) L.push(`| — ${b} | ${list.length} |`)
L.push(`| Goes — unestablished (no record line) | ${count((r) => r.verdict === 'goes' && r.why === 'no record line')} |`)
L.push(`| Goes — duplicate of another row | ${count((r) => r.verdict === 'goes' && r.why.startsWith('duplicate'))} |`)
L.push(`| Signage rows painted nowhere — footprint exists, board missing (missing geometry) | ${missingGeometry.length} |`)
L.push(`| Signage rows painted nowhere — no footprint (dead data) | ${deadData.length} |`)
L.push('')
L.push('## What the city covers\n')
L.push(`**${coverageRows.length} named places with record lines sit outside the stretch of street this district builds.** They are not stand defects: the district builds one stretch of Beach Road, and these are beyond it. The list is what a decision to publish needs, because it says how much of the seafront the city actually covers.\n`)
if (coverageFar.length) {
  L.push('| Name | Beyond the built edge |')
  L.push('| --- | --- |')
  for (const r of coverageFar) L.push(`| ${r.n.replace(/\|/g, '/')} | ${r.m} m |`)
  L.push('')
}
L.push('The rest are on streets the build does not reach, inside the district map but off the built street.\n')
L.push('')
L.push('## The table\n')
L.push('| Name | Where | Record line | Walkable | Verdict | Why |')
L.push('| --- | --- | --- | --- | --- | --- |')
for (const r of [...out].sort((a, b) => a.verdict.localeCompare(b.verdict) || a.name.localeCompare(b.name))) {
  L.push(`| ${r.name.replace(/\|/g, '/')} | ${r.where} | ${(r.recordCell ?? 'unestablished').replace(/\|/g, '/')} | ${r.walkable ? 'yes' : 'no'} | ${r.verdict} | ${r.why} |`)
}
L.push('')
L.push('## The coverage list\n')
L.push(`${coverage.length} names whose only real position is inland, on a street this district has not built. These are not a stand problem: there is nowhere to stand because there is no street. Each row gives how far inland and, where a signage row carries one, the chainage along Beach Road, so the list says which stretch gets built first.\n`)
L.push('| Name | Record line | Metres inland | Chainage on Beach Road | Off the road |')
L.push('| --- | --- | --- | --- | --- |')
for (const r of coverage.sort((a, b) => (a.chainage ?? 1e9) - (b.chainage ?? 1e9))) L.push(`| ${r.name.replace(/\|/g, '/')} | ${(r.record ?? '').replace(/\|/g, '/')} | ${r.metresInland ?? 'unknown'} | ${r.chainage ?? 'unknown'} | ${r.offset ?? 'unknown'} |`)
L.push('')
L.push('## The stand queue\n')
L.push(`Every name below has a record line and no stand point, so it can be read about and not walked to. Split by why, because each needs different work.\n`)
for (const [b, list] of Object.entries(buckets).sort((a, c) => c[1].length - a[1].length)) {
  L.push(`### ${b} — ${list.length}\n`)
  L.push('| Name | Where | Record line |')
  L.push('| --- | --- | --- |')
  for (const r of list.sort((x, y) => x.name.localeCompare(y.name))) L.push(`| ${r.name.replace(/\|/g, '/')} | ${r.where} | ${(r.record ?? '').replace(/\|/g, '/')} |`)
  L.push('')
}
L.push('## Painted nowhere\n')
L.push(`**${missingGeometry.length} with a footprint and no board.** These are missing geometry: the building is in the scene, the sign is not. This is the queue for painting more of the row.\n`)
L.push('| Name | Record line | Category |')
L.push('| --- | --- | --- |')
for (const s of missingGeometry.sort((a, b) => a.name.localeCompare(b.name))) L.push(`| ${s.name.replace(/\|/g, '/')} | ${s.id} | ${s.cat} |`)
L.push('')
L.push(`**${deadData.length} with no footprint.** Dead data: there is nothing in the scene for the board to sit on. Either the footprint gets built or the name leaves the signage data.\n`)
L.push('| Name | Record line | Category |')
L.push('| --- | --- | --- |')
for (const s of deadData.sort((a, b) => a.name.localeCompare(b.name))) L.push(`| ${s.name.replace(/\|/g, '/')} | ${s.id} | ${s.cat} |`)
L.push('')
process.stdout.write(L.join('\n'))
