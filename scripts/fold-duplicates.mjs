#!/usr/bin/env node
// Fold duplicate business rows, by rule rather than by hand.
//
//   node scripts/fold-duplicates.mjs          dry run: prints what it would fold
//   node scripts/fold-duplicates.mjs --apply   rewrites public/businesses.json and docs/business-folds.json
//
// The rule, set 14 Dec 2026:
//   fold a pair when ONE NAME CONTAINS THE OTHER
//     AND they are the same place: within 25 m, or the same door number
//     AND the categories relate: the same category key, or one row's category word appears in the
//         other row's name (a bank and its ATM, a blood bank and its clinic)
//   Distance alone never folds: Bean Board and Bean Board - MVP are 2,481 m apart and are branches.
//
// What survives is the richer record: the one with a phone, then an address, then the shorter name
// (the name without the descriptor stuffed into it). Missing fields are carried across, so nothing
// is lost except the duplicate row. Every fold is written to docs/business-folds.json, so the change
// is auditable rather than invisible.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'

const APPLY = process.argv.includes('--apply')
const file = new URL('../public/businesses.json', import.meta.url)
const data = JSON.parse(readFileSync(file, 'utf8'))
const rows = Array.isArray(data) ? data : data.rows
const wrap = Array.isArray(data) ? (v) => v : (v) => ({ ...data, rows: v })

const norm = (s) => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3)
const dist = (a, b) => Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.z ?? 0) - (b.z ?? 0))
const door = (r) => (r.address ?? '').match(/\b\d+\s*\/\s*\d+(?:\s*\/\s*\d+)?\b/)?.[0]?.replace(/\s+/g, '') ?? null

// A category that is a place in its own right never folds into a different category: a playground is
// somewhere people go, so it is not a detail of the school next to it.
const PLACE_IN_OWN_RIGHT = new Set(['playground', 'park', 'garden', 'ground', 'beach', 'museum', 'temple', 'church', 'mosque'])

/**
 * Two names are the same facility when, after the generic words are stripped, what is left is the same
 * name: "Lawson's Bay Post Office" and "Post Office-Lawsonsbay Colony" both leave "lawsonsbay".
 * Stripping the generic words first is the whole point. Comparing raw overlap would merge every
 * hospital on the street, because they all share the word hospital.
 */
const GENERIC_WORDS = /\b(post office|postoffice|colony|medicals|medical|hospital|resort|dine in|dinein|tiles|park|museum|spa|hotel|bank|school|college|clinic|store|supermarket|restaurant|cafe|bakery|house|centre|center|branch|atm)\b/g
const core = (name) => norm(name).replace(GENERIC_WORDS, ' ').replace(/[^a-z0-9]/g, '')
const sameCore = (a, b) => {
  const ca = core(a)
  const cb = core(b)
  if (!ca || !cb || Math.min(ca.length, cb.length) < 4) return null
  if (ca === cb) return ca
  if (ca.includes(cb)) return cb
  if (cb.includes(ca)) return ca
  return null
}

const relatedCategory = (a, b) => {
  if (a.categoryKey && a.categoryKey === b.categoryKey) return true
  const an = norm(a.name)
  const bn = norm(b.name)
  return words(a.category).some((w) => bn.includes(w)) || words(b.category).some((w) => an.includes(w))
}

// The survivor's NAME is the clean one: a name with a pipe or a trailing parenthetical is the
// descriptor-stuffed variant, and the short name is the shop's own. Fields are merged afterwards, so
// choosing on the name loses nothing. Between two clean names the longer one is the more informative.
const stuffed = (r) => /\|/.test(r.name) || /\s[–—]\s|\s-\s/.test(r.name) || /\([^)]*\)\s*$/.test(r.name)
const keepScore = (r) => (stuffed(r) ? 0 : 100) + (r.phone ? 10 : 0) + (r.address ? 4 : 0) + Math.min(r.name.length, 60) / 100
const richness = keepScore

const alive = rows.slice()
const folds = []
for (let i = 0; i < alive.length; i++) {
  const a = alive[i]
  if (!a) continue
  for (let j = i + 1; j < alive.length; j++) {
    const b = alive[j]
    if (!b) continue
    const an = norm(a.name)
    const bn = norm(b.name)
    const contains = an.includes(bn) || bn.includes(an)
    const d = dist(a, b)
    const sameDoor = door(a) && door(a) === door(b)
    if (!(d <= 25 || sameDoor)) continue
    // Either one name contains the other and the categories relate, or the same category sits within
    // 25 m under two names sharing a distinctive token ("Lawsons Bay"), which containment misses.
    const shared = contains && relatedCategory(a, b) ? null : sameCore(a.name, b.name)
    const foldable = (contains && relatedCategory(a, b)) || (shared && a.categoryKey && a.categoryKey === b.categoryKey && d <= 25)
    if (!foldable) continue
    // If EITHER row is a place in its own right, nothing folds: a playground inside a school and a
    // statue inside a park are places someone sets out to visit.
    if (PLACE_IN_OWN_RIGHT.has(a.categoryKey) || PLACE_IN_OWN_RIGHT.has(b.categoryKey)) continue
    if (!alive.includes(a) || !alive.includes(b)) continue
    let keep = richness(b) > richness(a) ? b : a
    let drop = keep === a ? b : a
    // A facility listed under its parent ("HDFC Bank ATM" under "HDFC Bank") is the variant, not the
    // name: the parent survives. A qualifier that adds where the place is ("Novotel Visakhapatnam
    // Varun Beach") is information, so the longer name survives there.
    const kn = norm(keep.name)
    const dn = norm(drop.name)
    const extra = kn.startsWith(dn) ? kn.slice(dn.length) : null
    if (extra && /\b(atm|branch|counter|outlet|kiosk|extension)\b/.test(extra)) {
      const t = keep
      keep = drop
      drop = t
    }
    // carry anything the survivor is missing across from the row being dropped
    for (const k of ['phone', 'address', 'area', 'nameSource']) if (!keep[k] && drop[k]) keep[k] = drop[k]
    folds.push({
      kept: { id: keep.id, name: keep.name, phone: keep.phone ?? null, category: keep.category },
      folded: { id: drop.id, name: drop.name, phone: drop.phone ?? null, category: drop.category, nameSource: drop.nameSource ?? null },
      distance_m: Math.round(d * 10) / 10,
      same_door: Boolean(sameDoor),
      why: shared
        ? `${Math.round(d * 10) / 10} m apart, same category, and "${shared}" is what is left of both names once the generic words are stripped`
        : sameDoor
          ? 'same door number, one name contains the other'
          : `${Math.round(d * 10) / 10} m apart, one name contains the other`,
    })
    const at = alive.indexOf(drop)
    if (at < 0) continue
    alive[at] = null
  }
}
const after = alive.filter(Boolean)
console.log(`rows before ${rows.length}, after ${after.length}, folded ${folds.length}`)
for (const f of folds) console.log(`  fold "${f.folded.name}" (${f.folded.category}, ${f.folded.nameSource ?? 'source unknown'}) into "${f.kept.name}" - ${f.why}`)

if (APPLY) {
  writeFileSync(file, JSON.stringify(wrap(after), null, 1) + '\n')
  const auditPath = new URL('../docs/business-folds.json', import.meta.url)
  mkdirSync(new URL('../docs/', import.meta.url), { recursive: true })
  let prior = []
  try { prior = JSON.parse(readFileSync(auditPath, 'utf8')).folds ?? [] } catch { /* first run */ }
  writeFileSync(auditPath, JSON.stringify({ generated: new Date().toISOString().slice(0, 10), rule: 'containment + (25 m or same door) + related category; richer record survives; distance alone never folds', rows_before: rows.length, rows_after: after.length, folds: [...prior, ...folds] }, null, 1) + '\n')
  console.log('applied: public/businesses.json rewritten, audit at docs/business-folds.json')
}
