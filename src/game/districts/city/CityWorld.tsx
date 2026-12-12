'use client'

import * as THREE from 'three'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { boardable } from './boards'
import { roadReg, type VRoad } from './roadRegistry'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { poly, ribbon, merged, texFlat, windowTex, wallPlaster } from '../osmkit/kit'
import type { V2 } from '../rkbeach/osm'
import { bodies, player } from '../../people/bodies'
import { CITY_PEOPLE, CITY_WALK_CHARS, CITY_WALK_NAMES, CITY_WALK_ROLES } from './people'
import { keys, stick } from '../../player/input'
import { nearestRide, ride } from '../../ride'
import { tickBikeEngine } from '../../audio/bikeEngine'
import { ParkGreens } from './ParkGreens'
import { lights, litShare } from '../../materials'
import { Avatar, type AvatarState } from '../../characters/Avatar'
import { active } from '../active'
import type { AABB } from '../../layout'
import { registerTileSource } from '../tiles'

/** merged() drops vertex colours; buildings need them kept. */
function mergedColored(geoms: THREE.BufferGeometry[]) {
  const nonIdx = geoms.map((g) => (g.index ? g.toNonIndexed() : g))
  let n = 0
  for (const g of nonIdx) n += g.getAttribute('position').count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  const col = new Float32Array(n * 3)
  const uv = new Float32Array(n * 2)
  let o = 0
  for (const g of nonIdx) {
    pos.set(g.getAttribute('position').array as Float32Array, o * 3)
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3)
    col.set(g.getAttribute('color').array as Float32Array, o * 3)
    uv.set(g.getAttribute('uv').array as Float32Array, o * 2)
    o += g.getAttribute('position').count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  out.setAttribute('color', new THREE.BufferAttribute(col, 3))
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return out
}

// Whole-city streaming world: 500m OSM tiles around the player, 3x3 live at a time.
// Data (c) OpenStreetMap contributors, ODbL, fetched 2026-12-08.
// Building heights use OSM levels/height when tagged, otherwise they are INFERRED from the building type.

const TILE = 500
const withBasePath = (f: string) => (process.env.NEXT_PUBLIC_BASE_PATH || '') + f

type TileB = { p: V2[]; l: number | null; h: number | null; t: string; n: string; s?: string; i?: number }
type TileR = { k: string; w: number; n: string; p: V2[] }
/** A real pedestrian crossing: x, z, road bearing (deg), road width. */
type TileX = [number, number, number, number]
/** A landuse / water block: kind + outline. */
type TileU = { k: string; p: V2[] }
type TileJson = { b: TileB[]; r: TileR[]; o?: { n: string; k: string; x: number; z: number }[]; x?: TileX[]; u?: TileU[] }

const WALLS = ['#E8D9BC', '#E2B88A', '#C98F6E', '#B7CBB5', '#9DB9CC', '#E0C873', '#D8D2C4', '#C77B63', '#D8B3C4', '#EFE6CA', '#A8584A', '#7F9C8E', '#D9A441', '#8FA3B8', '#C9C2B2', '#BE6F4E']
/** Wall palettes by building subtype (JAGADAMBA-2). Old Vizag is painted plaster: shop rows in
    strong ochre and red, flats in pale pastels, hospital and school blocks near-white, godowns
    grey. Subtype comes from the OSM building tag, so a temple no longer gets a random office wall. */
const WALLS_BY_SUB: Record<string, string[]> = {
  retail: ['#E8D9BC', '#E0C873', '#C98F6E', '#D9A441', '#EFE6CA', '#C77B63'],
  commercial: ['#B7CBB5', '#9DB9CC', '#D8D2C4', '#C9C2B2', '#A8584A', '#E2B88A'],
  apartments: ['#E2B88A', '#D8B3C4', '#B7CBB5', '#9DB9CC', '#EFE6CA'],
  residential: ['#EFE6CA', '#E8D9BC', '#D8D2C4', '#C9C2B2', '#E0C873'],
  hospital: ['#F1F1EC', '#E4EDEF', '#E8E2D6'],
  school: ['#DCE6EE', '#E6DCC8', '#D8D2C4'],
  temple: ['#F0E2C8', '#E8C87A', '#C2570A'],
  church: ['#EDE6D8', '#E3DACB'],
  hotel: ['#E8D9BC', '#D8D2C4', '#E0C873'],
  industrial: ['#9AA3A6', '#8C9295', '#A8A296'],
  warehouse: ['#A8A296', '#9AA3A6'],
  kiosk: ['#C98F6E', '#E0C873'],
}
const SUB_ROOF: Record<string, string> = { temple: '#B4694A', church: '#8C8F94', industrial: '#7E8890', warehouse: '#8A9199', hospital: '#C9CBC4', school: '#B9BDB4' }
const hash = (i: number) => {
  let x = (i + 1) * 2654435761
  x ^= x >>> 15
  return ((x >>> 0) % 10007) / 10007
}

/** One tile's merged geometry: extruded footprints (vertex-coloured sides + roofs) and asphalt ribbons. */
function buildTileGeometry(d: TileJson) {
  const sideG: THREE.BufferGeometry[] = []
  const roofG: THREE.BufferGeometry[] = []
  d.b.forEach((b, i) => {
    const r = hash(i)
    const inferred = b.i === 1 || (!b.h && !b.l)
    let h = b.h ?? (b.l ? b.l * 3.2 : 0)
    if (!h) h = b.t === 'kiosk' ? 3 : b.t === 'house' ? 6.4 : b.t === 'apartments' ? 3.2 * (5 + Math.floor(r * 4)) : 3.2 * (2 + Math.floor(r * 3))
    const palette = (b.s && WALLS_BY_SUB[b.s]) || WALLS
    const wc = new THREE.Color(palette[Math.floor(hash(i + 77) * palette.length)])
    const f = 0.82 + hash(i * 3 + 5) * 0.28
    const col = new THREE.Color(Math.min(1, wc.r * f), Math.min(1, wc.g * f), Math.min(1, wc.b * f))
    const ROOFS = ['#9A9890', '#A8654A', '#7E8590', '#B7B2A6', '#8C6F5A', '#6F8A74']
    const roofBase = (b.s && SUB_ROOF[b.s]) || ROOFS[Math.floor(hash(i + 31) * ROOFS.length)]
    const roofCol = new THREE.Color(roofBase).lerp(col, 0.15)
    if (inferred) roofCol.multiplyScalar(0.96)
    let e: THREE.ExtrudeGeometry
    try {
      e = new THREE.ExtrudeGeometry(poly(b.p), { depth: h, bevelEnabled: false })
    } catch {
      return
    }
    e.rotateX(-Math.PI / 2)
    for (const grp of e.groups) {
      const part = new THREE.BufferGeometry()
      for (const name of ['position', 'normal', 'uv'] as const) {
        const a = e.getAttribute(name)
        part.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(grp.start * a.itemSize, (grp.start + grp.count) * a.itemSize), a.itemSize))
      }
      const c = grp.materialIndex === 0 ? roofCol : col
      const cols = new Float32Array(grp.count * 3)
      for (let k = 0; k < grp.count; k++) cols.set([c.r, c.g, c.b], k * 3)
      part.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      ;(grp.materialIndex === 0 ? roofG : sideG).push(part)
    }
    e.dispose()
  })
  const roadG: THREE.BufferGeometry[] = []
  for (const r of d.r) {
    if (r.p.length < 2) continue
    try {
      roadG.push(ribbon(r.p, r.w, ['footway', 'steps', 'cycleway', 'path'].includes(r.k) ? 0.07 : 0.06))
    } catch { /* skip degenerate */ }
  }
  return {
    sides: sideG.length ? mergedColored(sideG) : null,
    roofs: roofG.length ? mergedColored(roofG) : null,
    roads: roadG.length ? merged(roadG) : null,
  }
}


const area2 = (p: V2[]) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return Math.abs(a) / 2 }
const inP = (x: number, z: number, p: V2[]) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c } return c }
/** Walls: one box for near-rectangular footprints, 5m cells for L/U shapes. World coords (tile offset applied). */
function tileColliders(d: TileJson, ox: number, oz: number): AABB[] {
  const out: AABB[] = []
  for (const b of d.b) {
    const xs = b.p.map((q) => q[0] + ox), zs = b.p.map((q) => q[1] + oz)
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs)
    const bbA = (x1 - x0) * (z1 - z0)
    if (bbA < 1) continue
    if (area2(b.p) / bbA > 0.7 || bbA < 60) { out.push({ min: [x0, 0, z0], max: [x1, 30, z1] }); continue }
    const C = 5
    const wp = b.p.map((q) => [q[0] + ox, q[1] + oz] as V2)
    for (let z = z0; z < z1; z += C) for (let x = x0; x < x1; x += C) if (inP(x + C / 2, z + C / 2, wp)) out.push({ min: [x, 0, z], max: [x + C, 30, z + C] })
  }
  return out
}
/** White dashed centre lines on primary/secondary/tertiary/trunk roads. */
type Arm = { ux: number; uz: number; w: number; reach: number }
type Junction = { x: number; z: number; arms: Arm[] }
/** Shared OSM nodes where 3+ road arms meet = junctions (for markings and signals). */
function junctionNodes(d: TileJson): Junction[] {
  const drivable = d.r.filter((r) => ['primary', 'secondary', 'tertiary', 'trunk', 'residential'].includes(r.k) && r.p.length >= 2)
  const nodes = new Map<string, Junction>()
  for (const r of drivable) {
    const n = r.p.length
    const add = (vi: number, dir: number) => {
      const [x, z] = r.p[vi]
      const q = r.p[vi + dir]
      if (!q) return
      const dx = q[0] - x, dz = q[1] - z
      const L = Math.hypot(dx, dz)
      if (L < 1) return
      const key = x.toFixed(1) + '_' + z.toFixed(1)
      let nd = nodes.get(key)
      if (!nd) { nd = { x, z, arms: [] }; nodes.set(key, nd) }
      nd.arms.push({ ux: dx / L, uz: dz / L, w: r.w, reach: L })
    }
    add(0, 1)
    add(n - 1, -1)
    for (let i = 1; i < n - 1; i++) { add(i, 1); add(i, -1) }
  }
  const out: Junction[] = []
  for (const nd of nodes.values()) if (nd.arms.length >= 3) out.push(nd)
  return out.slice(0, 24)
}
/** Raised footpath ribbons along drivable roads (street-view pass): pale concrete, kerb step. */
function sidewalkGeo(d: TileJson) {
  const g: THREE.BufferGeometry[] = []
  for (const r of d.r) {
    if (!['primary', 'secondary', 'tertiary', 'trunk', 'residential'].includes(r.k) || r.p.length < 2) continue
    const off = r.w / 2 + 2.0
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 2) continue
      const ux = (bx - ax) / L, uz = (bz - az) / L
      for (const sg of [1, -1]) {
        g.push(ribbon([[ax - uz * off * sg, az + ux * off * sg], [bx - uz * off * sg, bz + ux * off * sg]], 3.6, 0.12))
      }
    }
  }
  return g.length ? merged(g) : null
}
const sidewalkMat = texFlat('concrete_pavement_02', '#C9BC9E', 0, 3)
const MARK_YELLOW = new THREE.Color('#E8B93E')
const MARK_WHITE = new THREE.Color('#E8E4DA')
/** ribbon + per-vertex paint + dummy uv so mergedColored keeps the colour */
function paintRibbon(pts: V2[], w: number, y: number, c: THREE.Color) {
  const g = ribbon(pts, w, y).toNonIndexed()
  const n = g.getAttribute('position').count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  return g
}
function markingGeo(d: TileJson) {
  const g: THREE.BufferGeometry[] = []
  const juncs = junctionNodes(d)
  const jx = (x: number, z: number) => juncs.some((nd) => Math.hypot(nd.x - x, nd.z - z) < 2)
  const TRIM = 7.5 // no paint inside the junction box: markings stop short of the node
  for (const r of d.r) {
    if (!['primary', 'secondary', 'tertiary', 'trunk', 'motorway'].includes(r.k)) continue
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 4) continue
      const ux = (bx - ax) / L, uz = (bz - az) / L
      const t0 = jx(ax, az) ? TRIM : 1
      const t1 = jx(bx, bz) ? L - TRIM : L - 1
      if (t1 - t0 < 2) continue
      const sx = ax + ux * t0, sz = az + uz * t0, ex = ax + ux * t1, ez = az + uz * t1
      const SL = t1 - t0
      // Indian style: solid YELLOW centre line on bigger roads, white lane dashes beyond it
      g.push(paintRibbon([[sx, sz], [ex, ez]], 0.24, 0.09, MARK_YELLOW))
      if (r.w >= 12) {
        for (const lo of [r.w / 4, -r.w / 4]) {
          for (let t = 1; t + 2 < SL; t += 7) {
            g.push(paintRibbon([[sx + ux * t - uz * lo, sz + uz * t + ux * lo], [sx + ux * Math.min(t + 3, SL) - uz * lo, sz + uz * Math.min(t + 3, SL) + ux * lo]], 0.18, 0.09, MARK_WHITE))
          }
        }
      }
      // edge lines: yellow no-parking lines along both sides of bigger roads
      const eo = r.w / 2 - 0.3
      for (const sg of [1, -1]) {
        g.push(paintRibbon([[sx - uz * eo * sg, sz + ux * eo * sg], [ex - uz * eo * sg, ez + ux * eo * sg]], 0.15, 0.085, MARK_YELLOW))
      }
    }
  }
  for (const nd of junctionNodes(d)) {
    for (const a of nd.arms) {
      if (a.reach < 11) continue
      const cx = -a.uz, cz = a.ux
      const hw = a.w / 2
      const sx = nd.x + a.ux * 4, sz = nd.z + a.uz * 4
      g.push(paintRibbon([[sx - cx * hw, sz - cz * hw], [sx + cx * hw, sz + cz * hw]], 0.45, 0.095, MARK_WHITE))
      for (let st = 5.5; st <= 9.5 && st < a.reach - 1; st += 1.35) {
        const zx = nd.x + a.ux * st, zz = nd.z + a.uz * st
        g.push(paintRibbon([[zx - cx * hw, zz - cz * hw], [zx + cx * hw, zz + cz * hw]], 0.7, 0.095, MARK_WHITE))
      }
    }
  }
  return g.length ? mergedColored(g) : null
}


/** A flat filled polygon (landuse blocks, water) painted a single colour, at height y. */
function paintPoly(p: V2[], y: number, c: THREE.Color) {
  const shape = new THREE.Shape(p.map(([x, z]) => new THREE.Vector2(x, -z)))
  const g = new THREE.ShapeGeometry(shape).toNonIndexed()
  g.rotateX(-Math.PI / 2)
  const n = g.getAttribute('position').count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  g.translate(0, y, 0)
  return g
}

/** Zebra crossings at the real OSM crossing nodes (JAGADAMBA-2): stripes run across the road, so
    they are laid perpendicular to the road bearing the tile carries. */
function crossingGeo(d: TileJson) {
  const g: THREE.BufferGeometry[] = []
  for (const [x, z, bearing, w] of d.x ?? []) {
    const a = (bearing * Math.PI) / 180
    const ax = Math.sin(a), az = Math.cos(a)          // along the road
    const px = az, pz = -ax                            // across it
    const half = Math.max(2.5, w / 2 - 0.6)
    for (let s = -3.3; s <= 3.31; s += 1.1) {
      const cx = x + ax * s, cz = z + az * s
      if (cx < -2 || cx > TILE + 2 || cz < -2 || cz > TILE + 2) continue
      g.push(paintRibbon([[cx - px * half, cz - pz * half], [cx + px * half, cz + pz * half]], 0.55, 0.1, MARK_WHITE))
    }
  }
  return g.length ? mergedColored(g) : null
}

/** Landuse blocks (market, retail, industrial, railway, cemetery, water). Old Town is mostly
    market and godown land, and the fishing harbour is water, so these blocks carry the zone's
    character the buildings alone cannot. */
const LAND_COL: Record<string, string> = {
  retail: '#9A9081', commercial: '#9A9081', industrial: '#7E7A70', railway: '#6E6A61',
  cemetery: '#5E6B4A', grass: '#4E7A3C', park: '#4E7A3C', construction: '#9A8A6E',
  residential: '#8C8478', religious: '#9A8A6E', water: '#2E6E8E', reservoir: '#2E6E8E',
  basin: '#2E6E8E', harbour: '#2E6E8E', landfill: '#7E7A70', quarry: '#8C8478',
}
function landuseGeo(d: TileJson) {
  const g: THREE.BufferGeometry[] = []
  for (const u of d.u ?? []) {
    const hex = LAND_COL[u.k]
    if (!hex || u.p.length < 3) continue
    try {
      g.push(paintPoly(u.p, u.k === 'water' ? 0.045 : 0.028, new THREE.Color(hex)))
    } catch { /* self-intersecting outline */ }
  }
  return g.length ? mergedColored(g) : null
}

/** Ground-floor shopfronts on the road-facing wall of every retail/commercial building
    (JAGADAMBA-2). Shutter + awning along the nearest edge, so a shop row reads as shops from
    the street instead of a painted box. */
type Front = { x: number; z: number; a: number; len: number; nx: number; nz: number }
function shopfrontList(d: TileJson): Front[] {
  const out: Front[] = []
  const roadPts: V2[] = []
  for (const r of d.r) {
    if (!['primary', 'secondary', 'tertiary', 'trunk', 'residential', 'living_street', 'pedestrian', 'unclassified'].includes(r.k)) continue
    for (let i = 0; i < r.p.length; i += 2) roadPts.push(r.p[i])
  }
  if (!roadPts.length) return out
  d.b.forEach((b, bi) => {
    const sub = b.s ?? (b.t === 'commercial' ? 'commercial' : '')
    if (!['retail', 'commercial', 'hotel'].includes(sub)) return
    if (!b.h || b.h < 4.5) return
    const xs = b.p.map((q) => q[0]), zs = b.p.map((q) => q[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
    if (area2(b.p) < 45) return
    let best = { d: 1e9, x: 0, z: 0, a: 0, len: 0 }
    for (let i = 0; i < b.p.length; i++) {
      const [ax, az] = b.p[i]
      const [bx, bz] = b.p[(i + 1) % b.p.length]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 2.5) continue
      const mx = (ax + bx) / 2, mz = (az + bz) / 2
      let nd = 1e9
      for (const q of roadPts) {
        const dd = Math.hypot(q[0] - mx, q[1] - mz)
        if (dd < nd) nd = dd
      }
      if (nd < best.d) best = { d: nd, x: mx, z: mz, a: Math.atan2(bz - az, bx - ax), len: Math.min(L, 16) }
    }
    if (best.d > 34 || best.len < 3) return
    const nx0 = best.x - cx, nz0 = best.z - cz
    const nl = Math.hypot(nx0, nz0) || 1
    out.push({ x: best.x, z: best.z, a: best.a, len: best.len, nx: nx0 / nl, nz: nz0 / nl })
    if (hash(bi * 17 + 5) < 0.25) out.push({ x: best.x, z: best.z, a: best.a, len: best.len, nx: nx0 / nl, nz: nz0 / nl })
  })
  return out.slice(0, 90)
}

/** Rooftop water tanks (JAGADAMBA-2): the black Sintex tank on every Vizag roof above four
    floors. One instanced cylinder, so the whole tile costs a draw call. */
function roofList(d: TileJson) {
  const out: { x: number; z: number; y: number; s: number }[] = []
  d.b.forEach((b, i) => {
    if (!b.h || b.h < 6.2) return
    if (area2(b.p) < 55) return
    if (hash(i * 13 + 3) < 0.4) return
    const xs = b.p.map((q) => q[0]), zs = b.p.map((q) => q[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
    out.push({ x: cx + (hash(i * 5) - 0.5) * 3, z: cz + (hash(i * 11) - 0.5) * 3, y: b.h, s: 0.8 + hash(i * 7) * 0.5 })
  })
  return out.slice(0, 140)
}

/** Roadside trees (every third a coconut palm) along drivable roads, skipping spots inside footprints. Tile-local coords. */
const treeTrunk = new THREE.CylinderGeometry(0.16, 0.22, 2.6, 6)
const treeCrown = new THREE.IcosahedronGeometry(1.6, 1)
const trunkMat = new THREE.MeshStandardMaterial({ color: '#6B4B2A', roughness: 1 })
const crownMat = new THREE.MeshStandardMaterial({ color: '#4E8A3E', roughness: 0.95, flatShading: true })
function treeList(d: TileJson) {
  const boxes = d.b.map((b) => { const xs = b.p.map((q) => q[0]), zs = b.p.map((q) => q[1]); return [Math.min(...xs) - 2, Math.max(...xs) + 2, Math.min(...zs) - 2, Math.max(...zs) + 2] })
  const out: { x: number; z: number; s: number; palm: boolean }[] = []
  let n = 0
  for (const r of d.r) {
    if (!['primary', 'secondary', 'tertiary', 'residential', 'trunk'].includes(r.k)) continue
    let acc = 0
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 0.5) continue
      const ux = (bx - ax) / L, uz = (bz - az) / L
      for (let t = 0; t < L; t += 1) {
        acc += 1
        if (acc < 15) continue
        acc = 0
        n++
        const side = n % 2 ? 1 : -1
        const off = r.w / 2 + 3.5
        const x = ax + ux * t - uz * off * side, z = az + uz * t + ux * off * side
        if (boxes.some((q) => x > q[0] && x < q[1] && z > q[2] && z < q[3])) continue
        out.push({ x, z, s: 0.8 + ((n * 37) % 10) / 25, palm: n % 3 === 0 })
      }
    }
  }
  return out.slice(0, 220)
}
function TileTrees({ list }: { list: { x: number; z: number; s: number; palm: boolean }[] }) {
  const set = (kind: 't' | 'c') => (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const o = new THREE.Object3D()
    list.forEach((p, i) => {
      o.position.set(p.x, kind === 't' ? (p.palm ? 3.1 : 1.3) * p.s : (p.palm ? 6.4 : 3.6) * p.s, p.z)
      if (kind === 't') o.scale.set(p.s * (p.palm ? 0.8 : 1), p.s * (p.palm ? 2.4 : 1), p.s * (p.palm ? 0.8 : 1))
      else if (p.palm) o.scale.set(p.s * 1.5, p.s * 0.4, p.s * 1.5)
      else o.scale.setScalar(p.s)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }
  if (!list.length) return null
  return (
    <>
      <instancedMesh ref={set('t')} args={[treeTrunk, trunkMat, list.length]} frustumCulled={false} />
      <instancedMesh ref={set('c')} args={[treeCrown, crownMat, list.length]} frustumCulled={false} />
    </>
  )
}

/** Name boards from OSM name tags (real shop/brand names as mapped). Nearest 10 named buildings per tile. */
const signCache = new Map<string, THREE.CanvasTexture>()
function signTex(t: string, logoSrc?: string) {
  const key = logoSrc ? `${t}|${logoSrc}` : t
  let tx = signCache.get(key)
  if (tx) return tx
  const c = document.createElement('canvas')
  c.width = 512; c.height = 96
  const g = c.getContext('2d')!
  const draw = (img?: HTMLImageElement) => {
    g.fillStyle = '#1B2236'; g.fillRect(0, 0, 512, 96)
    g.fillStyle = '#F5B82E'; g.fillRect(0, 88, 512, 8)
    let tx0 = 256, tw = 496, align: CanvasTextAlign = 'center'
    if (img) {
      // real logo (verified source) on a white chip at the left, name beside it
      g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(8, 10, 76, 76, 10); g.fill()
      const sc = Math.min(64 / img.width, 64 / img.height)
      g.drawImage(img, 46 - (img.width * sc) / 2, 48 - (img.height * sc) / 2, img.width * sc, img.height * sc)
      tx0 = 96; tw = 404; align = 'left'
    }
    const fs = t.length > 30 ? 26 : t.length > 20 ? 32 : t.length > 14 ? 38 : 44
    g.fillStyle = '#FFFFFF'; g.font = `bold ${fs}px sans-serif`; g.textAlign = align; g.textBaseline = 'middle'
    g.fillText(t.toUpperCase(), align === 'left' ? tx0 : 256, 44, tw)
  }
  draw()
  tx = new THREE.CanvasTexture(c)
  tx.colorSpace = THREE.SRGBColorSpace
  if (logoSrc) {
    const img = new Image()
    img.onload = () => { draw(img); tx!.needsUpdate = true }
    img.src = withBasePath(`/${logoSrc}`)
  }
  signCache.set(key, tx)
  return tx
}
function TileSigns({ list, ox, oz }: { list: { x: number; z: number; y: number; t: string }[]; ox: number; oz: number }) {
  // Distance-gated: signs past ~140m are unreadable but each sprite is a draw call + a
  // canvas texture, so only the near set renders. Re-picked on a 600ms throttle.
  const [near, setNear] = useState(list)
  const tick = useRef(0)
  useFrame(() => {
    if (!player.pos) return
    const now = Date.now()
    if (now - tick.current < 600) return
    tick.current = now
    const px = player.pos.x
    const pz = player.pos.z
    const next = list.filter((p) => Math.hypot(p.x + ox - px, p.z + oz - pz) < 140)
    setNear((prev) => (prev.length === next.length && prev.every((p, i) => p === next[i]) ? prev : next))
  })
  return (
    <>
      {near.map((p, i) => (
        <sprite key={i} position={[p.x, p.y, p.z]} scale={[8, 1.5, 1]}>
          <spriteMaterial map={signTex(p.t)} depthWrite={false} />
        </sprite>
      ))}
    </>
  )
}
function signList(d: TileJson) {
  // Shop-front boards: real OSM names on the road-facing side of the building, at awning height.
  return d.b.filter((b) => b.n).slice(0, 10).map((b) => {
    const xs = b.p.map((q) => q[0]), zs = b.p.map((q) => q[1])
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
    let rad = 6
    for (const q of b.p) rad = Math.max(rad, Math.hypot(q[0] - cx, q[1] - cz))
    let bx = 0, bz = -1, bd = 1e9
    for (const r of d.r) for (const q of r.p) {
      const dd = Math.hypot(q[0] - cx, q[1] - cz)
      if (dd < bd) { bd = dd; bx = q[0] - cx; bz = q[1] - cz }
    }
    const L = Math.hypot(bx, bz) || 1
    const off = Math.min(rad + 1.2, bd)
    return { x: cx + (bx / L) * off, z: cz + (bz / L) * off, y: 4.8, t: b.n.split(';')[0].trim().slice(0, 44) }
  })
}

/** Landmark name boards from the peer-sourced Vizag landmark CSV (OSM ODbL + Wikipedia CC BY-SA, UNVERIFIED). */
type Lm = { n: string; c: string; x: number; z: number }
let lmCache: Promise<Lm[]> | null = null
const loadLandmarks = () => (lmCache ??= fetch(withBasePath('/landmarks.json')).then((r) => (r.ok ? r.json() : [])).catch(() => []))
function LandmarkBoards() {
  const [all, setAll] = useState<Lm[]>([])
  const [near, setNear] = useState<Lm[]>([])
  const sprites = useRef<(THREE.Sprite | null)[]>([])
  useEffect(() => { loadLandmarks().then(setAll) }, [])
  useFrame(() => {
    if (!player.pos || !all.length) return
    const px = player.pos.x, pz = player.pos.z
    const key = `${Math.floor(px / 150)}_${Math.floor(pz / 150)}_${all.length}`
    if ((LandmarkBoards as any)._k !== key) {
      ;(LandmarkBoards as any)._k = key
      setNear(all.filter((l) => Math.hypot(l.x - px, l.z - pz) < 350))
    }
    // Cap screen-space size: world width scales with distance so the full name always fits the frame.
    near.forEach((l, i) => {
      const sp = sprites.current[i]
      if (!sp) return
      const d = Math.hypot(l.x + 8 - px, l.z + 8 - pz)
      const w = Math.min(12, Math.max(3.2, d * 0.3))
      sp.scale.set(w, w * 2.4 / 13, 1)
      sp.position.y = Math.min(6.8, Math.max(3, 1.8 + d * 0.22))
    })
  })
  return (
    <>
      {near.map((l, i) => (
        <group key={i} position={[l.x + 8, 0, l.z + 8]}>
          <mesh position={[0, 3, 0]} material={poleMat}>
            <cylinderGeometry args={[0.09, 0.12, 6, 6]} />
          </mesh>
          <sprite ref={(r) => { sprites.current[i] = r }} position={[0, 6.8, 0]} scale={[12, 2.2, 1]} renderOrder={10}>
            <spriteMaterial map={signTex(l.n)} depthWrite={false} depthTest={false} />
          </sprite>
        </group>
      ))}
    </>
  )
}

/** Real shop/amenity name boards from OSM nodes (ODbL), fetched for the Jagadamba area.
    Fascia-style boards at awning height on slim poles; distance-capped so names never clip. */
type Shop = { n: string; k: string; x: number; z: number }
let shopCache: Promise<Shop[]> | null = null
const loadShops = () => (shopCache ??= fetch(withBasePath('/shops_jagadamba.json')).then((r) => (r.ok ? r.json() : [])).catch(() => []))
type LogoMap = Record<string, { src: string }>
let logoCache: Promise<LogoMap> | null = null
const loadLogos = () => (logoCache ??= fetch(withBasePath('/logos.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({})))
/** Street-stall kit: under the small shop boards, a kiosk counter + striped awning + goods
    crates, so the named shops read as street commerce. Nearest few only, draw-call capped. */
const stallBox = new THREE.BoxGeometry(1, 1, 1)
const stallPost = new THREE.CylinderGeometry(0.04, 0.05, 1, 6)
const stallWood = new THREE.MeshStandardMaterial({ color: '#8A6A48', roughness: 0.8 })
const stallDark = new THREE.MeshStandardMaterial({ color: '#2E2A24', roughness: 0.8 })
const goodsMats = ['#D94F30', '#E8B93B', '#4F8F3F', '#D9D3C5', '#7A4A2B'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }))
const awnCache = new Map<string, THREE.CanvasTexture>()
function awningTex(seed: string) {
  let t = awnCache.get(seed)
  if (t) return t
  const combos: [string, string][] = [['#C8372D', '#F2EDE2'], ['#2F6B3A', '#F2EDE2'], ['#28518F', '#E8B93B'], ['#D97B29', '#F2EDE2']]
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0
  const [a, b] = combos[Math.abs(h) % combos.length]
  const cv = document.createElement('canvas')
  cv.width = 64; cv.height = 32
  const g = cv.getContext('2d')!
  for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? a : b; g.fillRect(i * 8, 0, 8, 32) }
  t = new THREE.CanvasTexture(cv)
  awnCache.set(seed, t)
  return t
}
const STALL_KINDS = new Set(['bakery', 'fast_food', 'restaurant', 'cafe', 'clothes', 'shoes', 'books', 'gift', 'mobile_phone', 'stationery', 'tailor', 'bar', 'pet', 'furniture', 'appliance', 'electrical', 'car_parts', 'motorcycle_repair', 'optician', 'copyshop', 'tattoo'])
function StallKit({ q, d }: { q: Shop; d: number }) {
  const awn = useMemo(() => new THREE.MeshStandardMaterial({ map: awningTex(q.n), roughness: 0.7, side: THREE.DoubleSide }), [q.n])
  const goods = useMemo(() => {
    let h = 7
    for (const c of q.n) h = (h * 31 + c.charCodeAt(0)) | 0
    return [goodsMats[Math.abs(h) % 5], goodsMats[Math.abs(h >> 3) % 5], goodsMats[Math.abs(h >> 5) % 5]]
  }, [q.n])
  const fade = d > 50 ? 0 : 1
  if (!fade) return null
  return (
    <group position={[1.9, 0, 0.6]}>
      <mesh geometry={stallBox} material={stallWood} position={[0, 0.55, 0]} scale={[2.2, 1.0, 1.1]} />
      <mesh geometry={stallBox} material={stallDark} position={[0, 1.08, 0]} scale={[2.3, 0.08, 1.2]} />
      <mesh geometry={stallBox} material={awn} position={[0, 1.75, 0.75]} rotation={[0.42, 0, 0]} scale={[2.5, 0.05, 1.3]} />
      <mesh geometry={stallPost} material={stallDark} position={[1.1, 1.15, 1.25]} scale={[1, 1.5, 1]} />
      <mesh geometry={stallPost} material={stallDark} position={[-1.1, 1.15, 1.25]} scale={[1, 1.5, 1]} />
      <mesh geometry={stallBox} material={goods[0]} position={[-0.6, 1.25, 0]} scale={[0.5, 0.28, 0.5]} />
      <mesh geometry={stallBox} material={goods[1]} position={[0.1, 1.22, 0.1]} scale={[0.42, 0.22, 0.42]} />
      <mesh geometry={stallBox} material={goods[2]} position={[0.75, 1.26, -0.05]} scale={[0.46, 0.3, 0.46]} />
    </group>
  )
}
function ShopBoards() {
  const [all, setAll] = useState<Shop[]>([])
  const [near, setNear] = useState<Shop[]>([])
  const [logos, setLogos] = useState<LogoMap>({})
  const sprites = useRef<(THREE.Sprite | null)[]>([])
  useEffect(() => { loadShops().then(setAll); loadLogos().then(setLogos) }, [])
  useFrame(() => {
    if (!player.pos || !all.length) return
    const px = player.pos.x, pz = player.pos.z
    const key = `${Math.floor(px / 120)}_${Math.floor(pz / 120)}_${all.length}`
    if ((ShopBoards as any)._k !== key) {
      ;(ShopBoards as any)._k = key
      setNear(boardable(all)
        .filter((q) => Math.hypot(q.x - px, q.z - pz) < 170)
        .sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz))
        .slice(0, 48))
    }
    near.forEach((q, i) => {
      const sp = sprites.current[i]
      if (!sp) return
      const d = Math.hypot(q.x - px, q.z - pz)
      const big = /mall|multiplex|cinema|hospital|shopping/i.test(q.n)
      const w = Math.min(big ? 10 : 7, Math.max(2.6, d * 0.24))
      sp.scale.set(w, w * 0.19, 1)
      sp.position.y = Math.min(big ? 6.5 : 4.6, Math.max(3, 2.2 + d * 0.1))
    })
  })
  return (
    <>
      {near.map((q, i) => (
        <group key={i} position={[q.x, 0, q.z]}>
          <mesh position={[0, 1.6, 0]} material={poleMat}>
            <cylinderGeometry args={[0.06, 0.09, 3.2, 6]} />
          </mesh>
          <sprite ref={(r) => { sprites.current[i] = r }} position={[0, 3.4, 0]} scale={[5.5, 1.05, 1]} renderOrder={9}>
            <spriteMaterial map={signTex(q.n.split(';')[0].trim().slice(0, 30), logos[q.n]?.src)} depthWrite={false} />
          </sprite>
          {i < 8 && STALL_KINDS.has(q.k) && <StallKit q={q} d={Math.hypot(q.x - (player.pos?.x ?? 0), q.z - (player.pos?.z ?? 0))} />}
        </group>
      ))}
    </>
  )
}

/** Fill an InstancedMesh from a list with a per-item transform. */
function instancer<T>(list: T[], fn: (o: THREE.Object3D, item: T) => void) {
  return (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const o = new THREE.Object3D()
    list.forEach((it, i) => {
      fn(o, it)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }
}

/** Ground-floor shopfronts: a dark shutter band and a striped awning along the road-facing wall of
    every retail/commercial building in the tile (JAGADAMBA-2). Two instanced meshes per tile. */
const frontGeo = new THREE.BoxGeometry(1, 1, 1)
const frontShutter = new THREE.MeshStandardMaterial({ color: '#6B675E', roughness: 0.85, metalness: 0.15 })
const tankGeo = new THREE.CylinderGeometry(0.85, 0.85, 1.3, 10)
const tankMat = new THREE.MeshStandardMaterial({ color: '#22252A', roughness: 0.7 })
function TileShopfronts({ list }: { list: Front[] }) {
  const awn = useMemo(() => new THREE.MeshStandardMaterial({ map: awningTex('shopfront'), roughness: 0.8, side: THREE.DoubleSide }), [])
  if (!list.length) return null
  return (
    <>
      <instancedMesh
        ref={instancer(list, (o, p) => {
          o.position.set(p.x + p.nx * 0.22, 1.7, p.z + p.nz * 0.22)
          o.rotation.set(0, -p.a, 0)
          o.scale.set(p.len, 3.4, 0.3)
        })}
        args={[frontGeo, frontShutter, list.length]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={instancer(list, (o, p) => {
          o.position.set(p.x + p.nx * 0.95, 3.45, p.z + p.nz * 0.95)
          o.rotation.set(0, -p.a, 0)
          o.scale.set(p.len + 0.4, 0.09, 1.7)
        })}
        args={[frontGeo, awn, list.length]}
        frustumCulled={false}
      />
    </>
  )
}

/** Rooftop water tanks on the taller blocks. */
function TileRoofTanks({ list }: { list: { x: number; z: number; y: number; s: number }[] }) {
  if (!list.length) return null
  return (
    <instancedMesh
      ref={instancer(list, (o, p) => {
        o.position.set(p.x, p.y + 0.65, p.z)
        o.rotation.set(0, 0, 0)
        o.scale.setScalar(p.s)
      })}
      args={[tankGeo, tankMat, list.length]}
      frustumCulled={false}
    />
  )
}

/**
 * Street lamps along primary/secondary/tertiary roads, ~35m apart, alternating sides.
 *
 * A lamp is one object, so its parts share one transform. The head used to be a separate plate on
 * the top of a 7 cm pole: at 30 m the pole is a pixel and a half wide while the plate is still six,
 * so the heads read as dark slabs floating in the sky with nothing holding them up (seven of them
 * in a 390 frame at the bus bay). The pole is now thick enough to see at that distance, the head is
 * a luminaire rather than a billboard, a short arm carries it over the road, and the pole, arm and
 * head are baked into two geometries drawn with exactly the same per-instance matrix, so a head can
 * never drift off its pole again.
 */
const LAMP_H = 6.6
const lampPost = (() => {
  const pole = new THREE.CylinderGeometry(0.1, 0.15, LAMP_H, 6)
  pole.translate(0, LAMP_H / 2, 0)
  const arm = new THREE.BoxGeometry(0.1, 0.1, 0.5)
  arm.translate(0, LAMP_H - 0.12, 0.25)
  return mergeGeometries([pole, arm])!
})()
const lampLuminaire = (() => {
  const head = new THREE.BoxGeometry(0.34, 0.12, 0.56)
  head.translate(0, LAMP_H - 0.18, 0.5)
  return head
})()
const poleMat = new THREE.MeshStandardMaterial({ color: '#4A4F55', roughness: 0.8 })
const headMat = new THREE.MeshStandardMaterial({ color: '#FFE9B0', emissive: '#FFD27A', emissiveIntensity: 0.6, roughness: 0.5 })
function lampList(d: TileJson) {
  const out: { x: number; z: number; r: number }[] = []
  let n = 0
  for (const r of d.r) {
    if (!['primary', 'secondary', 'tertiary', 'trunk'].includes(r.k)) continue
    let acc = 20
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1], [bx, bz] = r.p[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 0.5) continue
      const ux = (bx - ax) / L, uz = (bz - az) / L
      for (let t = 0; t < L; t += 1) {
        acc += 1
        if (acc < 35) continue
        acc = 0
        n++
        const side = n % 2 ? 1 : -1
        const off = r.w / 2 + 1.2
        // r is the heading of the arm: the pole stands beside the road, so the arm points at the
        // carriageway. Local +z maps to (sin r, cos r), and the road is at (uz*side, -ux*side).
        out.push({ x: ax + ux * t - uz * off * side, z: az + uz * t + ux * off * side, r: Math.atan2(uz * side, -ux * side) })
      }
    }
  }
  return out.slice(0, 120)
}
/** Traffic signals at junction arms (street-view pass): pole + head + cycling R/A/G. */
const sigPole = new THREE.CylinderGeometry(0.07, 0.09, 4.6, 8)
const sigHead = new THREE.BoxGeometry(0.34, 1.05, 0.24)
const sigLamp = new THREE.SphereGeometry(0.13, 10, 8)
const sigPoleMat = new THREE.MeshStandardMaterial({ color: '#3A3D42', roughness: 0.6, metalness: 0.4 })
const sigHeadMat = new THREE.MeshStandardMaterial({ color: '#16181C', roughness: 0.5 })
const sigRed = new THREE.MeshStandardMaterial({ color: '#3B0F0C', emissive: '#FF2A1E', emissiveIntensity: 0.05 })
const sigAmb = new THREE.MeshStandardMaterial({ color: '#3B2C0C', emissive: '#FFB51E', emissiveIntensity: 0.05 })
const sigGrn = new THREE.MeshStandardMaterial({ color: '#0C3B18', emissive: '#27E05A', emissiveIntensity: 0.05 })
// Additive halos around the active lamp so a signal reads from a street away, day and night.
const sigGlowGeo = new THREE.SphereGeometry(0.3, 10, 8)
// Headlight pools on the asphalt for the rideable vehicles (night only, additive).
const beamGeo = new THREE.PlaneGeometry(7, 4.6).rotateX(-Math.PI / 2)
const beamBikeGeo = new THREE.PlaneGeometry(4.5, 2.6).rotateX(-Math.PI / 2)
const sigGlowR = new THREE.MeshBasicMaterial({ color: '#FF2A1E', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
const sigGlowA = new THREE.MeshBasicMaterial({ color: '#FFB51E', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
const sigGlowG = new THREE.MeshBasicMaterial({ color: '#27E05A', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
function TileSignals({ d }: { d: Junction[] }) {
  const posts: { x: number; z: number; ry: number }[] = []
  for (const nd of d) for (const a of nd.arms) {
    if (a.reach < 11) continue
    const px = nd.x + a.ux * 3.2 - a.uz * (a.w / 2 + 0.7)
    const pz = nd.z + a.uz * 3.2 + a.ux * (a.w / 2 + 0.7)
    posts.push({ x: px, z: pz, ry: Math.atan2(-a.ux, -a.uz) })
  }
  useFrame((st) => {
    // 12s cycle: green 0-5s, amber 5-6.5s, red 6.5-12s (all junctions share a phase for now)
    const t = st.clock.elapsedTime % 12
    sigGrn.emissiveIntensity = t < 5 ? 2.4 : 0.05
    sigAmb.emissiveIntensity = t >= 5 && t < 6.5 ? 2.4 : 0.05
    sigRed.emissiveIntensity = t >= 6.5 ? 2.4 : 0.05
    const glow = (on: boolean) => (on ? 0.35 + lights.value * 0.5 : 0)
    sigGlowG.opacity = glow(t < 5)
    sigGlowA.opacity = glow(t >= 5 && t < 6.5)
    sigGlowR.opacity = glow(t >= 6.5)
  })
  const set = (kind: 'pole' | 'head' | 'r' | 'a' | 'g') => (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const o = new THREE.Object3D()
    posts.forEach((q, i) => {
      if (kind === 'pole') o.position.set(q.x, 2.3, q.z)
      else {
        const dy = kind === 'head' ? 0 : kind === 'r' ? 0.32 : kind === 'a' ? 0 : -0.32
        const ox = Math.sin(q.ry) * 0.15, oz = Math.cos(q.ry) * 0.15
        o.position.set(q.x + (kind === 'head' ? 0 : ox), 4.35 + dy, q.z + (kind === 'head' ? 0 : oz))
      }
      o.rotation.set(0, q.ry, 0)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }
  if (!posts.length) return null
  return (
    <>
      <instancedMesh ref={set('pole')} args={[sigPole, sigPoleMat, posts.length]} frustumCulled={false} />
      <instancedMesh ref={set('head')} args={[sigHead, sigHeadMat, posts.length]} frustumCulled={false} />
      <instancedMesh ref={set('r')} args={[sigLamp, sigRed, posts.length]} frustumCulled={false} />
      <instancedMesh ref={set('a')} args={[sigLamp, sigAmb, posts.length]} frustumCulled={false} />
      <instancedMesh ref={set('g')} args={[sigLamp, sigGrn, posts.length]} frustumCulled={false} />
      <instancedMesh ref={set('r')} args={[sigGlowGeo, sigGlowR, posts.length]} frustumCulled={false} />
      <instancedMesh ref={set('a')} args={[sigGlowGeo, sigGlowA, posts.length]} frustumCulled={false} />
      <instancedMesh ref={set('g')} args={[sigGlowGeo, sigGlowG, posts.length]} frustumCulled={false} />
    </>
  )
}

function TileLamps({ list }: { list: { x: number; z: number; r: number }[] }) {
  useFrame(() => { headMat.emissiveIntensity = lights.value * 3.4 })
  // One matrix per lamp, given to both meshes: the pole and the head cannot come apart.
  const set = (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const o = new THREE.Object3D()
    list.forEach((l, i) => {
      o.position.set(l.x, 0, l.z)
      o.rotation.set(0, l.r, 0)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }
  if (!list.length) return null
  return (
    <>
      <instancedMesh ref={set} args={[lampPost, poleMat, list.length]} frustumCulled={false} />
      <instancedMesh ref={set} args={[lampLuminaire, headMat, list.length]} frustumCulled={false} />
    </>
  )
}

/** Junction nodes (world metres) from streamed tiles, so walkers can cross at junctions. */
const juncReg = new Map<string, { x: number; z: number }[]>()

function registerRoads(key: string, d: TileJson, ox: number, oz: number) {
  const list: VRoad[] = []
  for (const r of d.r) {
    if (!['primary', 'secondary', 'tertiary', 'trunk', 'residential'].includes(r.k) || r.p.length < 2) continue
    const p = r.p.map((q) => [q[0] + ox, q[1] + oz] as V2)
    const cum = [0]
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
    if (cum[cum.length - 1] > 25) list.push({ p, w: r.w, cum, len: cum[cum.length - 1] })
  }
  roadReg.set(key, list)
}

const CAR_MODELS = ['car_sedan', 'car_hatchback', 'car_stationwagon', 'car_taxi', 'car_police']
const CAR_URLS = CAR_MODELS.map((m) => withBasePath(`/models/vehicles/${m}.gltf`))
function carGeo(scene: THREE.Group) {
  const geos: THREE.BufferGeometry[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const g = m.geometry.clone().applyMatrix4(o.matrixWorld)
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key)
    geos.push(g)
  })
  const mg = mergeGeometries(geos, false)!
  mg.computeBoundingBox()
  const size = new THREE.Vector3()
  mg.boundingBox!.getSize(size)
  const s = 4.3 / Math.max(size.x, size.z)
  mg.scale(s, s, s)
  mg.computeBoundingBox()
  mg.translate(0, -mg.boundingBox!.min.y + 0.02, 0)
  return mg
}

/** Pedestrians: CC0 Quaternius avatars walking the road edges near the player (pavement side, off the carriageway). Not real people. */
const WALK_CHARS = CITY_WALK_CHARS
/** Floating name + role tags over the walkers (PoB/GTA-style plates). DEMO people, not real residents. */
const WALK_NAMES = CITY_WALK_NAMES
const WALK_ROLES = CITY_WALK_ROLES
function makeNameTag(name: string, role: string) {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 96
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(8,10,14,0.66)'
  g.beginPath()
  const rr = (g as CanvasRenderingContext2D & { roundRect?: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect
  if (rr) rr.call(g, 6, 10, 244, 76, 14); else g.rect(6, 10, 244, 76)
  g.fill()
  g.textAlign = 'center'
  g.fillStyle = '#FFFFFF'
  g.font = '700 30px system-ui, sans-serif'
  g.fillText(name, 128, 45)
  g.fillStyle = '#FFC24B'
  g.font = '600 19px system-ui, sans-serif'
  g.fillText(role, 128, 71)
  const tex = new THREE.CanvasTexture(c)
  tex.anisotropy = 2
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  s.scale.set(1.9, 0.71, 1)
  s.position.y = 2.15
  return s
}
type Walk = { r: VRoad | null; s: number; dir: number; sp: number; h: number; side: number; char: string; state: { current: AvatarState }; scare: number; sx: number; sz: number; cross: { path: V2[]; d: number; total: number; keep?: boolean } | null; lastCross: number }
function CityWalkers() {
  const N = 24
  const groups = useRef<(THREE.Group | null)[]>([])
  const tags = useMemo(() => Array.from({ length: N }, (_, i) => makeNameTag(WALK_NAMES[i], (WALK_ROLES[WALK_CHARS[i % WALK_CHARS.length]] ?? 'LOCAL').toUpperCase())), [])
  // walkers are focusable: publish their positions as bodies so E VIEW PROFILE works
  const walkerVecs = useMemo(() => Array.from({ length: N }, () => new THREE.Vector3()), [])
  useEffect(() => {
    return () => {
      for (let i = 0; i < N; i++) bodies.delete(CITY_PEOPLE[i].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const walks = useRef<Walk[]>(Array.from({ length: N }, (_, i) => ({
    r: null, s: 0, dir: i % 2 ? 1 : -1, sp: 0.9 + ((i * 7) % 10) / 12,
    h: 0.92 + ((i * 3) % 6) / 40, side: i % 2 ? 1 : -1, char: WALK_CHARS[i % WALK_CHARS.length],
    state: { current: { mode: 'walk', speed: 1.1, waveUntil: 0 } as AvatarState },
    scare: 0, sx: 0, sz: 0, cross: null, lastCross: 0,
  })))
  const anchor = useRef({ x: 1e9, z: 1e9 })
  // QA-only: &pedsdemo=<face> parks the 9 ring walkers in a wedge in front of that
  // camera heading so a composed screenshot shows a crowd; normal play is unaffected
  const demo = useRef<number | null>(null)
  const pin = useRef<number | null>(null)
  if (demo.current === null && typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search)
    const v = q.get('pedsdemo')
    demo.current = v === null ? -999 : parseFloat(v) || 0
    const pn = q.get('pednear')
    pin.current = pn === null ? -999 : parseFloat(pn) || 0
  }
  useFrame((st, dt) => {
    if (!player.pos) return
    const px = player.pos.x, pz = player.pos.z
    const dm = demo.current as number
    if (dm > -900) {
      const t = st.clock.elapsedTime
      for (let k = 0; k < 9 && k < walks.current.length; k++) {
        const g = groups.current[k]
        if (!g) continue
        const a = walks.current[k]
        const rad = 8 + (k % 3) * 3.2
        const th = dm + Math.sin(t * (0.25 + (k % 4) * 0.11) + k * 2.1) * 0.2
        g.position.set(px + Math.sin(th) * rad, 0, pz + Math.cos(th) * rad)
        const sg = k % 2 ? 1 : -1
        g.rotation.y = th + (Math.PI / 2) * sg
        g.scale.setScalar(a.h)
        a.state.current.speed = a.sp
      }
    }
    if (Math.hypot(px - anchor.current.x, pz - anchor.current.z) > 70 || roadReg.size !== (anchor.current as unknown as { rs?: number }).rs) {
      ;(anchor.current as unknown as { rs?: number }).rs = roadReg.size
      anchor.current = { ...(anchor.current as object), x: px, z: pz }
      const near: { r: VRoad; d: number }[] = []
      for (const l of roadReg.values()) for (const r of l) {
        let bd = 1e9
        for (const q of r.p) bd = Math.min(bd, Math.hypot(q[0] - px, q[1] - pz))
        if (bd < 200) near.push({ r, d: bd })
      }
      near.sort((x, y) => x.d - y.d)
      const pool = near.slice(0, 6)
      if (pool.length) walks.current.forEach((a, i) => {
        // two thirds of walkers on the three nearest streets so the pavement around the player always has people
        const r = (i % 3 === 2 && pool.length > 3 ? pool[3 + (i % (pool.length - 3))] : pool[i % Math.min(3, pool.length)]).r
        a.r = r
        let bi = 0, bd = 1e9
        r.p.forEach((q, k) => { const dd = Math.hypot(q[0] - px, q[1] - pz); if (dd < bd) { bd = dd; bi = k } })
        a.s = Math.max(0, Math.min(r.len, r.cum[bi] + ((i * 13) % 60) - 30))
      })
      // six walkers cross a ring around the player (12-15m out, all headings), so people
      // are near the player from any view, like the osmkit districts do
      for (let k = 0; k < 9 && k < walks.current.length; k++) {
        const th = (k / 9) * Math.PI * 2 + 0.5
        const rr = 12 + (k % 2) * 3
        const cx = px + Math.cos(th) * rr
        const cz = pz + Math.sin(th) * rr
        const tx = -Math.sin(th), tz = Math.cos(th)
        const a = walks.current[k]
        a.r = { p: [[cx - tx * 7, cz - tz * 7], [cx + tx * 7, cz + tz * 7]], w: 2, cum: [0, 14], len: 14 }
        a.s = (k * 2.3) % 14
      }
    }
    // QA-only: &pednear=<face> pins walker 0 two metres in front, stock still, for profile QA
    if ((pin.current as number) > -900) {
      const g0 = groups.current[0]
      if (g0) {
        const th = pin.current as number
        g0.position.set(px + Math.sin(th) * 2, 0, pz + Math.cos(th) * 2)
        g0.rotation.y = th + Math.PI
        walks.current[0].state.current.speed = 0
        walks.current[0].state.current.mode = 'idle'
      }
    }
    walks.current.forEach((a, i) => {
      if ((pin.current as number) > -900 && i === 0) return
      if (dm > -900 && i < 9) return
      const g = groups.current[i]
      if (!g || !a.r) return
      const r = a.r
      if (a.cross) {
        // mid-crossing: walk the path through the junction zebra, no sidewalk offset
        a.cross.d += a.sp * Math.min(dt, 0.1)
        const path = a.cross.path
        let rem = Math.min(a.cross.d, a.cross.total)
        let seg = 0
        while (seg < path.length - 2) {
          const sl = Math.hypot(path[seg + 1][0] - path[seg][0], path[seg + 1][1] - path[seg][1])
          if (rem <= sl) break
          rem -= sl
          seg++
        }
        const A = path[seg]
        const B = path[seg + 1]
        const sl = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1
        const t = Math.min(1, rem / sl)
        g.position.set(A[0] + (B[0] - A[0]) * t, 0, A[1] + (B[1] - A[1]) * t)
        g.rotation.y = Math.atan2(B[0] - A[0], B[1] - A[1])
        if (a.cross.d >= a.cross.total) {
          const keep = a.cross.keep
          a.cross = null
          a.side = -a.side
          if (!keep) a.dir = -a.dir
          a.lastCross = st.clock.elapsedTime
        }
      } else {
        a.s += a.dir * a.sp * Math.min(dt, 0.1)
        const end = a.s > r.len ? 1 : a.s < 0 ? -1 : 0
        if (end) {
          a.s = end > 0 ? r.len : 0
          // crosswalk-aware: reaching a junction, often cross the road over the zebra
          // and come back on the opposite sidewalk instead of a plain U-turn
          const ep = end > 0 ? r.p[r.p.length - 1] : r.p[0]
          let jn: { x: number; z: number } | null = null
          if (r.len > 40 && st.clock.elapsedTime - a.lastCross > 20) {
            for (const l of juncReg.values()) {
              for (const q of l) {
                if (Math.hypot(q.x - ep[0], q.z - ep[1]) < 14) { jn = q; break }
              }
              if (jn) break
            }
          }
          if (jn && ((i * 31 + Math.floor(st.clock.elapsedTime)) % 10) < 6) {
            const offMag = r.w / 2 + 1.3
            const np = end > 0 ? r.p[r.p.length - 2] : r.p[1]
            let ux = ep[0] - np[0]
            let uz = ep[1] - np[1]
            const ul = Math.hypot(ux, uz) || 1
            ux /= ul
            uz /= ul
            const p3: V2 = [ep[0] + -uz * offMag * -a.side, ep[1] + ux * offMag * -a.side]
            const path: V2[] = [[g.position.x, g.position.z], [jn.x, jn.z], p3]
            let total = 0
            for (let k = 0; k < path.length - 1; k++) total += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1])
            a.cross = { path, d: 0, total }
            ;((window as unknown as { __walk?: { started: number; active: number } }).__walk ??= { started: 0, active: 0 }).started++
          } else {
            a.dir = -a.dir
          }
        }
      }
      if (!a.cross) {
        let j = 1
        while (j < r.cum.length - 1 && r.cum[j] < a.s) j++
        const [ax, az] = r.p[j - 1]
        const [bx, bz] = r.p[j]
        const L = r.cum[j] - r.cum[j - 1] || 1
        const tt = (a.s - r.cum[j - 1]) / L
        const ux = (bx - ax) / L, uz = (bz - az) / L
        const off = (r.w / 2 + 1.3) * a.side
        g.position.set(ax + (bx - ax) * tt - uz * off, 0, az + (bz - az) * tt + ux * off)
        g.rotation.y = Math.atan2(ux * a.dir, uz * a.dir)
        // mid-block: passing a junction, sometimes cross over the zebra and keep walking
        // the same direction on the opposite sidewalk (checked a few times a second per walker)
        if (r.len > 20 && st.clock.elapsedTime - a.lastCross > 20 && (Math.floor(st.clock.elapsedTime * 2) * 7 + i * 13) % 31 === 0) {
          let jn2: { x: number; z: number } | null = null
          for (const l of juncReg.values()) {
            for (const q of l) {
              if (Math.hypot(q.x - g.position.x, q.z - g.position.z) < 9) { jn2 = q; break }
            }
            if (jn2) break
          }
          if (jn2 && ((i * 17 + Math.floor(st.clock.elapsedTime)) % 10) < 4) {
            const path: V2[] = [[g.position.x, g.position.z], [jn2.x, jn2.z], [2 * jn2.x - g.position.x, 2 * jn2.z - g.position.z]]
            let total = 0
            for (let k = 0; k < path.length - 1; k++) total += Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1])
            a.cross = { path, d: 0, total, keep: true }
            ;((window as unknown as { __walk?: { started: number; active: number } }).__walk ??= { started: 0, active: 0 }).started++
          }
        }
      }
      g.scale.setScalar(a.h)
      a.state.current.speed = a.sp
      // GTA-style startle: sprint or ride through a crowd and people hop aside and watch you
      const fast = ride.mounted ? Math.abs(ride.v) > 6 : player.anim === 'run'
      const scareR = ride.mounted ? 3.0 : 1.8
      const ddx = g.position.x - px
      const ddz = g.position.z - pz
      const dd = Math.hypot(ddx, ddz)
      if (fast && dd < scareR && a.scare <= 0) {
        a.scare = 1.5
        a.sx = ddx / (dd || 1)
        a.sz = ddz / (dd || 1)
      }
      if (a.scare > 0) {
        a.scare -= dt
        g.position.x += a.sx * dt * 2.4
        g.position.z += a.sz * dt * 2.4
        g.rotation.y = Math.atan2(px - g.position.x, pz - g.position.z)
        a.state.current.speed = 2.2
      }
    })
    // name tag LOD: visible within 34m of the player, fading from 22m
    for (let i = 0; i < N; i++) {
      const g = groups.current[i]
      const tag = tags[i]
      if (!g) continue
      walkerVecs[i].copy(g.position)
      bodies.set(CITY_PEOPLE[i].id, walkerVecs[i])
      const d = Math.hypot(g.position.x - px, g.position.z - pz)
      tag.visible = d < 34
      if (tag.visible) (tag.material as THREE.SpriteMaterial).opacity = d < 22 ? 1 : Math.max(0, 1 - (d - 22) / 12)
    }
    const wdbg = ((window as unknown as { __walk?: { started: number; active: number; junc?: number; minD?: number } }).__walk ??= { started: 0, active: 0 })
    {
      wdbg.active = walks.current.filter((a) => a.cross).length
      let jn = 0
      for (const l of juncReg.values()) jn += l.length
      wdbg.junc = jn
      const w0 = walks.current.find((a) => a.r && a.r.len > 20)
      if (w0 && w0.r) {
        const g0 = groups.current[walks.current.indexOf(w0)]
        if (g0) {
          let md = 1e9
          for (const l of juncReg.values()) for (const q of l) md = Math.min(md, Math.hypot(q.x - g0.position.x, q.z - g0.position.z))
          wdbg.minD = Math.round(md)
        }
      }
    }
  })
  return (
    <group>
      {walks.current.map((a, i) => (
        <group key={i} ref={(g) => { groups.current[i] = g }}>
          <Avatar id={a.char} state={a.state} />
          <primitive object={tags[i]} />
        </group>
      ))}
    </group>
  )
}

/** The player's own motorbike: parked near spawn, R to mount/dismount.
    Player.tsx runs the arcade physics while mounted; this renders the bike and the prompt. */
function makePrompt(text: string) {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(8,10,14,0.72)'
  g.beginPath()
  const rr = (g as CanvasRenderingContext2D & { roundRect?: (x: number, y: number, w: number, h: number, r: number) => void }).roundRect
  if (rr) rr.call(g, 8, 6, 240, 52, 12); else g.rect(8, 6, 240, 52)
  g.fill()
  g.textAlign = 'center'
  g.fillStyle = '#FFC24B'
  g.font = '700 26px system-ui, sans-serif'
  g.fillText(text, 128, 41)
  const tex = new THREE.CanvasTexture(c)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
  s.scale.set(1.7, 0.43, 1)
  s.position.y = 1.9
  return s
}
/**
 * Keep a world-space prompt inside the frame.
 *
 * These prompts are sprites at a fixed world size, so near the edge of the screen they run off
 * it: at 390 the bike's "R  RIDE" hint showed only "R R" against the right edge. Project the
 * sprite, and when its centre is outside the safe area slide it back along the camera's right
 * axis by exactly the world distance the overshoot covers at that depth.
 */
const _v = new THREE.Vector3()
const _p = new THREE.Vector3()
const _right = new THREE.Vector3()
function keepPromptInFrame(sp: THREE.Sprite, cam: THREE.Camera, margin = 0.04) {
  const parent = sp.parent
  if (!parent || !(cam instanceof THREE.PerspectiveCamera)) return
  sp.getWorldPosition(_v)
  _p.copy(_v).project(cam)
  const depth = _v.distanceTo(cam.position)
  const halfH = Math.tan((cam.fov * Math.PI) / 360) * depth
  const halfW = halfH * cam.aspect
  // The label's own half-width in NDC at this depth: a centre-only test lets the text run off
  // the edge even when the centre is inside the frame, which is what "R RID" at 390 was.
  const ndcHalf = halfW > 0 ? sp.scale.x / 2 / halfW : 0
  const limit = Math.max(0, 1 - margin - ndcHalf)
  const over = Math.abs(_p.x) - limit
  if (over <= 0) return
  const shift = Math.sign(_p.x) * over * halfW
  _right.setFromMatrixColumn(cam.matrixWorld, 0).normalize()
  _v.addScaledVector(_right, -shift)
  parent.worldToLocal(_v)
  sp.position.copy(_v)
}

function RideBike() {
  const grp = useRef<THREE.Group>(null)
  const lean = useRef<THREE.Group>(null)
  const rider = useRef<THREE.Group>(null)
  const promptRide = useMemo(() => makePrompt('R  RIDE'), [])
  const promptOff = useMemo(() => makePrompt('R  GET OFF'), [])
  const wantToggle = useRef(false)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyR' && !e.repeat) wantToggle.current = true
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
  const mats = useMemo(() => ({
    frame: new THREE.MeshStandardMaterial({ color: '#C23333', roughness: 0.38, metalness: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1E1E1E', roughness: 0.7 }),
    wheel: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#C9CFD6', roughness: 0.3, metalness: 0.85 }),
    rider: new THREE.MeshStandardMaterial({ color: '#3A3F46', roughness: 0.8 }),
    helmet: new THREE.MeshStandardMaterial({ color: '#2E3138', roughness: 0.3, metalness: 0.2 }),
    head: new THREE.MeshStandardMaterial({ color: '#111111', emissive: '#FFF3C8', emissiveIntensity: 3 }),
    tail: new THREE.MeshStandardMaterial({ color: '#111111', emissive: '#C01710', emissiveIntensity: 1.8 }),
    beam: new THREE.MeshBasicMaterial({ color: '#FFE9B8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  }), [])
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const wedge = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const v = new Float32Array([
      -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5,
      -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.02, -0.5, 0.5, 0.02, 0.5,
    ])
    g.setAttribute('position', new THREE.BufferAttribute(v, 3))
    g.setIndex([0, 2, 1, 0, 3, 2, 0, 4, 5, 0, 5, 3, 1, 6, 7, 1, 7, 2, 0, 1, 6, 0, 6, 4, 3, 5, 7, 3, 7, 2, 4, 6, 7, 4, 7, 5])
    g.computeVertexNormals()
    return g
  }, [])
  const wheelGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 16).rotateX(Math.PI / 2), [])
  const cylX = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 10).rotateZ(Math.PI / 2), [])
  const sphere = useMemo(() => new THREE.SphereGeometry(1, 12, 9), [])
  const cam = useThree()
  useFrame(() => {
    const g = grp.current
    tickBikeEngine()
    if (!g || !player.pos) return
    // park the bike once, on the pavement beside spawn
    if (!ride.placed) {
      ride.px = active.def.spawn.x + 2.8
      ride.pz = active.def.spawn.z + 1.6
      ride.h = active.def.spawn.face
      ride.placed = true
    }
    const fEdge = wantToggle.current
    wantToggle.current = false
    if (ride.mounted && ride.kind === 'bike') {
      g.position.set(player.pos.x, player.pos.y, player.pos.z)
      g.rotation.y = ride.h
      // lean into the turn (the lean group rolls about the travel axis)
      const steerIn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x
      if (lean.current) lean.current.rotation.z = steerIn * 0.28 * Math.min(Math.abs(ride.v) / 8, 1)
      mats.beam.opacity = lights.value * 0.22
      if (rider.current) rider.current.visible = true
      if (fEdge && Math.abs(ride.v) < 2) {
        // dismount: step off to the left, bike stays here
        ride.mounted = false
        ride.px = player.pos.x
        ride.pz = player.pos.z
        player.pos.x -= Math.cos(ride.h) * 1.1
        player.pos.z += Math.sin(ride.h) * 1.1
        ride.v = 0
      }
      promptRide.visible = false
      promptOff.visible = Math.abs(ride.v) < 2
    } else {
      g.position.set(ride.px, 0, ride.pz)
      g.rotation.y = ride.h
      if (lean.current) lean.current.rotation.z = 0
      mats.beam.opacity = 0
      if (rider.current) rider.current.visible = false
      const d = Math.hypot(player.pos.x - ride.px, player.pos.z - ride.pz)
      promptRide.visible = !ride.mounted && d < 5
      promptOff.visible = false
      if (!ride.mounted && fEdge && nearestRide(player.pos.x, player.pos.z) === 'bike') {
        ride.mounted = true
        ride.kind = 'bike'
        ride.h = player.facing
        ride.v = 0
      }
    }
    // Back to the bike's own head height every frame, then inside the frame if it would run off.
    promptRide.position.set(0, 1.9, 0)
    promptOff.position.set(0, 1.9, 0)
    if (promptRide.visible) keepPromptInFrame(promptRide, cam.camera)
    if (promptOff.visible) keepPromptInFrame(promptOff, cam.camera)
  })
  return (
    <group ref={grp}>
      {/* meshes are built with local X forward; physics forward is (sin h, cos h), so yaw the content -90deg */}
      <group ref={lean}>
        <group rotation={[0, -Math.PI / 2, 0]}>
      {/* Hero/Honda-class commuter proportions: 1.24m wheelbase, 18in wheels, 0.79m seat */}
      <mesh geometry={wheelGeo} material={mats.wheel} position={[0.62, 0.28, 0]} scale={[0.28, 0.28, 0.09]} />
      <mesh geometry={wheelGeo} material={mats.chrome} position={[0.62, 0.28, 0]} scale={[0.13, 0.13, 0.095]} />
      <mesh geometry={wheelGeo} material={mats.wheel} position={[-0.62, 0.28, 0]} scale={[0.28, 0.28, 0.11]} />
      <mesh geometry={wheelGeo} material={mats.chrome} position={[-0.62, 0.28, 0]} scale={[0.13, 0.13, 0.115]} />
      {/* raked front fork + fenders */}
      <mesh geometry={box} material={mats.chrome} position={[0.56, 0.6, 0.05]} rotation={[0, 0, -0.21]} scale={[0.04, 0.72, 0.035]} />
      <mesh geometry={box} material={mats.chrome} position={[0.56, 0.6, -0.05]} rotation={[0, 0, -0.21]} scale={[0.04, 0.72, 0.035]} />
      <mesh geometry={box} material={mats.frame} position={[0.62, 0.6, 0]} scale={[0.44, 0.045, 0.17]} />
      <mesh geometry={box} material={mats.frame} position={[-0.64, 0.56, 0]} rotation={[0, 0, 0.14]} scale={[0.46, 0.045, 0.18]} />
      {/* engine, frame spine, exhaust */}
      <mesh geometry={box} material={mats.dark} position={[0, 0.42, 0]} scale={[0.44, 0.26, 0.26]} />
      <mesh geometry={box} material={mats.frame} position={[0.06, 0.58, 0]} rotation={[0, 0, 0.35]} scale={[0.7, 0.07, 0.08]} />
      <mesh geometry={cylX} material={mats.chrome} position={[-0.18, 0.26, 0.14]} scale={[0.72, 0.03, 0.03]} />
      <mesh geometry={cylX} material={mats.chrome} position={[-0.6, 0.28, 0.15]} scale={[0.36, 0.075, 0.075]} />
      {/* fuel tank, side panels, stepped seat, tail cowl */}
      <mesh geometry={wedge} material={mats.frame} position={[0.15, 0.74, 0]} rotation={[0, 0, -0.06]} scale={[0.5, 0.24, 0.27]} />
      <mesh geometry={box} material={mats.frame} position={[-0.35, 0.6, 0.12]} scale={[0.3, 0.16, 0.03]} />
      <mesh geometry={box} material={mats.frame} position={[-0.35, 0.6, -0.12]} scale={[0.3, 0.16, 0.03]} />
      <mesh geometry={box} material={mats.dark} position={[-0.3, 0.77, 0]} rotation={[0, 0, 0.03]} scale={[0.62, 0.09, 0.25]} />
      <mesh geometry={box} material={mats.frame} position={[-0.66, 0.68, 0]} rotation={[0, 0, 0.12]} scale={[0.32, 0.09, 0.17]} />
      {/* handlebar, mirrors, round headlamp */}
      <mesh geometry={box} material={mats.dark} position={[0.5, 0.95, 0]} scale={[0.05, 0.14, 0.05]} />
      <mesh geometry={box} material={mats.dark} position={[0.52, 1.03, 0]} scale={[0.035, 0.035, 0.56]} />
      <mesh geometry={box} material={mats.wheel} position={[0.52, 1.03, 0.32]} scale={[0.05, 0.05, 0.1]} />
      <mesh geometry={box} material={mats.wheel} position={[0.52, 1.03, -0.32]} scale={[0.05, 0.05, 0.1]} />
      <mesh geometry={box} material={mats.dark} position={[0.54, 1.12, 0.25]} rotation={[0.3, 0, 0]} scale={[0.015, 0.13, 0.015]} />
      <mesh geometry={box} material={mats.dark} position={[0.54, 1.12, -0.25]} rotation={[-0.3, 0, 0]} scale={[0.015, 0.13, 0.015]} />
      <mesh geometry={box} material={mats.dark} position={[0.55, 1.19, 0.28]} scale={[0.025, 0.07, 0.1]} />
      <mesh geometry={box} material={mats.dark} position={[0.55, 1.19, -0.28]} scale={[0.025, 0.07, 0.1]} />
      <mesh geometry={cylX} material={mats.frame} position={[0.62, 0.9, 0]} scale={[0.14, 0.115, 0.115]} />
      <mesh geometry={cylX} material={mats.head} position={[0.7, 0.9, 0]} scale={[0.03, 0.1, 0.1]} />
      <mesh geometry={box} material={mats.tail} position={[-0.84, 0.66, 0]} scale={[0.04, 0.07, 0.1]} />
      {/* kickstand down while parked */}
      <mesh geometry={box} material={mats.dark} position={[-0.1, 0.18, 0.16]} rotation={[0.35, 0, 0]} scale={[0.03, 0.36, 0.03]} />
      <group ref={rider}>
        {/* seated commuter pose: knees bent to the pegs, arms to the bars */}
        <mesh geometry={box} material={mats.rider} position={[-0.26, 1.22, 0]} rotation={[0, 0, -0.18]} scale={[0.32, 0.5, 0.26]} />
        <mesh geometry={sphere} material={mats.helmet} position={[-0.2, 1.58, 0]} scale={[0.15, 0.15, 0.15]} />
        <mesh geometry={box} material={mats.rider} position={[0.14, 1.21, 0.18]} rotation={[0, 0, -0.53]} scale={[0.83, 0.09, 0.09]} />
        <mesh geometry={box} material={mats.rider} position={[0.14, 1.21, -0.18]} rotation={[0, 0, -0.53]} scale={[0.83, 0.09, 0.09]} />
        <mesh geometry={box} material={mats.rider} position={[-0.14, 0.83, 0.13]} rotation={[0, 0, -0.62]} scale={[0.4, 0.11, 0.11]} />
        <mesh geometry={box} material={mats.rider} position={[-0.14, 0.83, -0.13]} rotation={[0, 0, -0.62]} scale={[0.4, 0.11, 0.11]} />
        <mesh geometry={box} material={mats.rider} position={[0.04, 0.55, 0.13]} rotation={[0, 0, -1.45]} scale={[0.35, 0.09, 0.09]} />
        <mesh geometry={box} material={mats.rider} position={[0.04, 0.55, -0.13]} rotation={[0, 0, -1.45]} scale={[0.35, 0.09, 0.09]} />
        <mesh geometry={box} material={mats.dark} position={[0.1, 0.36, 0.14]} scale={[0.2, 0.08, 0.09]} />
        <mesh geometry={box} material={mats.dark} position={[0.1, 0.36, -0.14]} scale={[0.2, 0.08, 0.09]} />
      </group>
      <mesh geometry={beamBikeGeo} material={mats.beam} position={[3.4, 0.07, 0]} />
        </group>
      </group>
      <primitive object={promptRide} />
      <primitive object={promptOff} />
    </group>
  )
}

/** A parked car you can drive (R), same arcade layer as the bike with heavier tuning. */
function RideCar() {
  const grp = useRef<THREE.Group>(null)
  const promptRide = useMemo(() => makePrompt('R  DRIVE'), [])
  const promptOff = useMemo(() => makePrompt('R  GET OUT'), [])
  const wantToggle = useRef(false)
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'KeyR' && !e.repeat) wantToggle.current = true
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])
  const mats = useMemo(() => ({
    body: new THREE.MeshStandardMaterial({ color: '#E8E8E6', roughness: 0.3, metalness: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ color: '#18222E', roughness: 0.12, metalness: 0.7 }),
    wheel: new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }),
    chrome: new THREE.MeshStandardMaterial({ color: '#C9CFD6', roughness: 0.3, metalness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: '#1E1E1E', roughness: 0.7 }),
    plate: new THREE.MeshStandardMaterial({ color: '#F2F2EE', roughness: 0.5 }),
    head: new THREE.MeshStandardMaterial({ color: '#111111', emissive: '#FFF3C8', emissiveIntensity: 3 }),
    tail: new THREE.MeshStandardMaterial({ color: '#111111', emissive: '#C01710', emissiveIntensity: 1.8 }),
    beam: new THREE.MeshBasicMaterial({ color: '#FFE9B8', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  }), [])
  const box = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const wheelGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 16).rotateX(Math.PI / 2), [])
  useFrame(() => {
    const g = grp.current
    if (!g || !player.pos) return
    // park the car once, on the far side of spawn from the bike
    if (!ride.carPlaced) {
      // QA-only: &carat drops the car right in front of the player for screenshots
      const qa = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('carat')
      ride.carPx = active.def.spawn.x + (qa ? Math.sin(active.def.spawn.face) * 2.6 : -3.4)
      ride.carPz = active.def.spawn.z + (qa ? Math.cos(active.def.spawn.face) * 2.6 : 2.2)
      ride.carH = active.def.spawn.face
      ride.carPlaced = true
    }
    const fEdge = wantToggle.current
    wantToggle.current = false
    if (ride.mounted && ride.kind === 'car') {
      g.position.set(player.pos.x, player.pos.y, player.pos.z)
      g.rotation.y = ride.h
      mats.beam.opacity = lights.value * 0.26
      promptRide.visible = false
      promptOff.visible = Math.abs(ride.v) < 2
      if (fEdge && Math.abs(ride.v) < 2) {
        // get out: step off to the left, car stays here
        ride.mounted = false
        ride.carPx = player.pos.x
        ride.carPz = player.pos.z
        ride.carH = ride.h
        player.pos.x -= Math.cos(ride.h) * 1.7
        player.pos.z += Math.sin(ride.h) * 1.7
        ride.v = 0
      }
    } else {
      g.position.set(ride.carPx, 0, ride.carPz)
      g.rotation.y = ride.carH
      mats.beam.opacity = 0
      const d = Math.hypot(player.pos.x - ride.carPx, player.pos.z - ride.carPz)
      promptRide.visible = !ride.mounted && d < 5
      promptOff.visible = false
      if (!ride.mounted && fEdge && nearestRide(player.pos.x, player.pos.z) === 'car') {
        ride.mounted = true
        ride.kind = 'car'
        ride.h = ride.carH
        ride.v = 0
      }
    }
  })
  return (
    <group ref={grp}>
      {/* local X is forward, same convention as the traffic */}
      <group rotation={[0, -Math.PI / 2, 0]}>
      {/* Swift-class hatchback: 2.3m wheelbase, sloped hood, real glasshouse */}
      <mesh geometry={box} material={mats.body} position={[0, 0.58, 0]} scale={[3.7, 0.5, 1.7]} />
      <mesh geometry={box} material={mats.body} position={[1.35, 0.72, 0]} rotation={[0, 0, -0.07]} scale={[1.15, 0.24, 1.62]} />
      <mesh geometry={box} material={mats.dark} position={[1.88, 0.4, 0]} scale={[0.2, 0.3, 1.72]} />
      <mesh geometry={box} material={mats.dark} position={[-1.88, 0.4, 0]} scale={[0.2, 0.3, 1.72]} />
      <mesh geometry={box} material={mats.dark} position={[1.92, 0.62, 0]} scale={[0.06, 0.16, 0.72]} />
      {/* windshield, roof, rear glass, side glass, pillars */}
      <mesh geometry={box} material={mats.glass} position={[0.72, 1.08, 0]} rotation={[0, 0, 0.52]} scale={[0.06, 0.6, 1.5]} />
      <mesh geometry={box} material={mats.body} position={[-0.15, 1.42, 0]} scale={[1.75, 0.1, 1.5]} />
      <mesh geometry={box} material={mats.glass} position={[-0.96, 1.12, 0]} rotation={[0, 0, -0.58]} scale={[0.06, 0.6, 1.0]} />
      <mesh geometry={box} material={mats.body} position={[-0.95, 1.1, 0.72]} rotation={[0, 0, 0.3]} scale={[0.12, 0.55, 0.1]} />
      <mesh geometry={box} material={mats.body} position={[-0.95, 1.1, -0.72]} rotation={[0, 0, 0.3]} scale={[0.12, 0.55, 0.1]} />
      <mesh geometry={box} material={mats.glass} position={[-0.02, 1.12, 0.78]} scale={[0.78, 0.42, 0.05]} />
      <mesh geometry={box} material={mats.glass} position={[-0.02, 1.12, -0.78]} scale={[0.78, 0.42, 0.05]} />
      <mesh geometry={box} material={mats.glass} position={[-0.72, 1.12, 0.78]} scale={[0.42, 0.42, 0.05]} />
      <mesh geometry={box} material={mats.glass} position={[-0.72, 1.12, -0.78]} scale={[0.42, 0.42, 0.05]} />
      <mesh geometry={box} material={mats.body} position={[0.42, 1.12, 0.79]} scale={[0.09, 0.5, 0.06]} />
      <mesh geometry={box} material={mats.body} position={[0.42, 1.12, -0.79]} scale={[0.09, 0.5, 0.06]} />
      <mesh geometry={box} material={mats.body} position={[-0.44, 1.12, 0.79]} scale={[0.08, 0.5, 0.06]} />
      <mesh geometry={box} material={mats.body} position={[-0.44, 1.12, -0.79]} scale={[0.08, 0.5, 0.06]} />
      {/* wheels + hubs */}
      <mesh geometry={wheelGeo} material={mats.wheel} position={[1.15, 0.3, 0.79]} scale={[0.3, 0.3, 0.2]} />
      <mesh geometry={wheelGeo} material={mats.chrome} position={[1.15, 0.3, 0.8]} scale={[0.16, 0.16, 0.21]} />
      <mesh geometry={wheelGeo} material={mats.wheel} position={[1.15, 0.3, -0.79]} scale={[0.3, 0.3, 0.2]} />
      <mesh geometry={wheelGeo} material={mats.chrome} position={[1.15, 0.3, -0.8]} scale={[0.16, 0.16, 0.21]} />
      <mesh geometry={wheelGeo} material={mats.wheel} position={[-1.15, 0.3, 0.79]} scale={[0.3, 0.3, 0.2]} />
      <mesh geometry={wheelGeo} material={mats.chrome} position={[-1.15, 0.3, 0.8]} scale={[0.16, 0.16, 0.21]} />
      <mesh geometry={wheelGeo} material={mats.wheel} position={[-1.15, 0.3, -0.79]} scale={[0.3, 0.3, 0.2]} />
      <mesh geometry={wheelGeo} material={mats.chrome} position={[-1.15, 0.3, -0.8]} scale={[0.16, 0.16, 0.21]} />
      {/* wheel arch trims + roof spoiler lip */}
      <mesh geometry={box} material={mats.dark} position={[1.15, 0.62, 0.84]} scale={[0.72, 0.07, 0.05]} />
      <mesh geometry={box} material={mats.dark} position={[1.15, 0.62, -0.84]} scale={[0.72, 0.07, 0.05]} />
      <mesh geometry={box} material={mats.dark} position={[-1.15, 0.62, 0.84]} scale={[0.72, 0.07, 0.05]} />
      <mesh geometry={box} material={mats.dark} position={[-1.15, 0.62, -0.84]} scale={[0.72, 0.07, 0.05]} />
      <mesh geometry={box} material={mats.body} position={[-1.06, 1.45, 0]} rotation={[0, 0, 0.12]} scale={[0.24, 0.05, 1.3]} />
      {/* lamps, mirrors, plates, handles */}
      <mesh geometry={box} material={mats.head} position={[1.84, 0.76, 0.58]} scale={[0.14, 0.14, 0.34]} />
      <mesh geometry={box} material={mats.head} position={[1.84, 0.76, -0.58]} scale={[0.14, 0.14, 0.34]} />
      <mesh geometry={box} material={mats.dark} position={[1.92, 0.32, 0.55]} scale={[0.06, 0.08, 0.16]} />
      <mesh geometry={box} material={mats.dark} position={[1.92, 0.32, -0.55]} scale={[0.06, 0.08, 0.16]} />
      <mesh geometry={box} material={mats.tail} position={[-1.86, 0.84, 0.64]} scale={[0.05, 0.24, 0.16]} />
      <mesh geometry={box} material={mats.tail} position={[-1.86, 0.84, -0.64]} scale={[0.05, 0.24, 0.16]} />
      <mesh geometry={box} material={mats.body} position={[0.5, 1.02, 0.9]} scale={[0.07, 0.11, 0.15]} />
      <mesh geometry={box} material={mats.body} position={[0.5, 1.02, -0.9]} scale={[0.07, 0.11, 0.15]} />
      <mesh geometry={box} material={mats.plate} position={[1.96, 0.5, 0]} scale={[0.03, 0.13, 0.42]} />
      <mesh geometry={box} material={mats.plate} position={[-1.96, 0.55, 0]} scale={[0.03, 0.13, 0.42]} />
      <mesh geometry={box} material={mats.dark} position={[0.2, 0.78, 0.86]} scale={[0.18, 0.03, 0.03]} />
      <mesh geometry={box} material={mats.dark} position={[0.2, 0.78, -0.86]} scale={[0.18, 0.03, 0.03]} />
      <mesh geometry={box} material={mats.dark} position={[-0.6, 0.78, 0.86]} scale={[0.18, 0.03, 0.03]} />
      <mesh geometry={box} material={mats.dark} position={[-0.6, 0.78, -0.86]} scale={[0.18, 0.03, 0.03]} />
      <mesh geometry={beamGeo} material={mats.beam} position={[5.6, 0.08, 0]} />
      </group>
      <primitive object={promptRide} />
      <primitive object={promptOff} />
    </group>
  )
}

/** Indian city traffic, all code-built to real proportions (original geometry, no stock models):
    hatchbacks/sedans, Bajaj-style auto-rickshaws, motorbikes with riders, APSRTC-style buses.
    Every part is one InstancedMesh; vehicles are placed per frame from the road sim. Local X is forward. */
const MAXV = 40
function Vehicles() {
  const parts = useRef<Record<string, THREE.InstancedMesh | null>>({})
  const boxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  const wheelGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 0.6, 12).rotateX(Math.PI / 2), [])
  // wedge: box whose top slopes down toward +X (hoods, tanks) - kills the pure-box read
  const wedgeGeo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const v = new Float32Array([
      -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5,
      -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5, 0.08, -0.5, 0.5, 0.08, 0.5,
    ])
    g.setAttribute('position', new THREE.BufferAttribute(v, 3))
    g.setIndex([0, 2, 1, 0, 3, 2, 0, 4, 5, 0, 5, 3, 1, 6, 7, 1, 7, 2, 0, 1, 6, 0, 6, 4, 3, 5, 7, 3, 7, 2, 4, 6, 7, 4, 7, 5])
    g.computeVertexNormals()
    return g
  }, [])
  // rounded loaf tube: squashed full cylinder reads as the auto's canvas canopy from any angle
  const canopyGeo = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 12).rotateZ(Math.PI / 2), [])
  const cowlGeo = useMemo(() => new THREE.SphereGeometry(1, 10, 8), [])
  const bodyMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.35, metalness: 0.25 }), [])
  const glassMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#16222E', roughness: 0.18, metalness: 0.35 }), [])
  const autoYellow = useMemo(() => new THREE.MeshStandardMaterial({ color: '#F2C230', roughness: 0.55 }), [])
  const autoBlack = useMemo(() => new THREE.MeshStandardMaterial({ color: '#1E1E1E', roughness: 0.7 }), [])
  const canvasMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2E2A24', roughness: 0.85 }), [])
  const busMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#C8372D', roughness: 0.55 }), [])
  const truckMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#D97B29', roughness: 0.6 }), [])
  const truckBedMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5C4A33', roughness: 0.8 }), [])
  const headMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#111111', emissive: '#FFF3C8', emissiveIntensity: 3 }), [])
  const tailMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#111111', emissive: '#FF2A1A', emissiveIntensity: 2.4 }), [])
  const wheelMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.9 }), [])
  const bikeMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#22384E', roughness: 0.45, metalness: 0.2 }), [])
  const riderMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3A3F46', roughness: 0.8 }), [])
  const helmetMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2E3138', roughness: 0.35 }), [])
  const tmp = useMemo(() => new THREE.Object3D(), [])
  const mm = useMemo(() => new THREE.Matrix4(), [])
  const CAR_COLORS = useMemo(() => ['#F2F2F0', '#C9CED4', '#C23333', '#3E6BB5', '#E4DCC8', '#7FA8A0', '#E8E8E8', '#B9BEC4'].map((c) => new THREE.Color(c)), [])
  const put = (part: string, idx: number, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rz = 0) => {
    const inst = parts.current[part]
    if (!inst) return
    tmp.position.set(cx, cy, cz); tmp.rotation.set(0, 0, rz); tmp.scale.set(sx, sy, sz); tmp.updateMatrix()
    mm.multiplyMatrices(o.matrix, tmp.matrix)
    inst.setMatrixAt(idx, mm)
  }
  /** Hatchback ~4m: colored shell, sloped hood, slanted windshield + rear glass, dark side band, roof, bumpers, 4 wheels, lit lamps. */
  const carParts = (i: number) => {
    put('carBody', i, 0, 0.58, 0, 3.8, 0.5, 1.7)
    put('carHood', i, 1.32, 0.7, 0, 1.1, 0.22, 1.6, -0.06)
    put('carGlassF', i, 0.68, 1.04, 0, 0.06, 0.62, 1.44, 0.5)
    put('carGlassB', i, -0.25, 1.08, 0, 1.35, 0.32, 1.52)
    put('carGlassR', i, -1.2, 1.04, 0, 0.06, 0.55, 1.35, -0.55)
    put('carRoof', i, -0.28, 1.3, 0, 1.6, 0.08, 1.5)
    put('carPillar', i * 4, 0.4, 1.1, 0.74, 0.08, 0.48, 0.06)
    put('carPillar', i * 4 + 1, 0.4, 1.1, -0.74, 0.08, 0.48, 0.06)
    put('carPillar', i * 4 + 2, -0.95, 1.1, 0.74, 0.09, 0.46, 0.06)
    put('carPillar', i * 4 + 3, -0.95, 1.1, -0.74, 0.09, 0.46, 0.06)
    put('carArch', i * 4, 1.32, 0.6, 0.84, 0.66, 0.07, 0.05)
    put('carArch', i * 4 + 1, 1.32, 0.6, -0.84, 0.66, 0.07, 0.05)
    put('carArch', i * 4 + 2, -1.32, 0.6, 0.84, 0.66, 0.07, 0.05)
    put('carArch', i * 4 + 3, -1.32, 0.6, -0.84, 0.66, 0.07, 0.05)
    parts.current.carBody?.setColorAt(i, CAR_COLORS[i % CAR_COLORS.length])
    parts.current.carHood?.setColorAt(i, CAR_COLORS[i % CAR_COLORS.length])
    parts.current.carRoof?.setColorAt(i, CAR_COLORS[i % CAR_COLORS.length])
    put('carBump', i * 2, 1.92, 0.42, 0, 0.16, 0.26, 1.72)
    put('carBump', i * 2 + 1, -1.92, 0.42, 0, 0.16, 0.26, 1.72)
    put('carWheel', i * 4, 1.32, 0.33, 0.8, 0.33, 0.33, 0.34)
    put('carWheel', i * 4 + 1, 1.32, 0.33, -0.8, 0.33, 0.33, 0.34)
    put('carWheel', i * 4 + 2, -1.32, 0.33, 0.8, 0.33, 0.33, 0.34)
    put('carWheel', i * 4 + 3, -1.32, 0.33, -0.8, 0.33, 0.33, 0.34)
    put('carLightF', i * 2, 1.9, 0.66, 0.55, 0.1, 0.13, 0.3)
    put('carLightF', i * 2 + 1, 1.9, 0.66, -0.55, 0.1, 0.13, 0.3)
    put('carLightR', i * 2, -1.92, 0.7, 0.6, 0.08, 0.22, 0.16)
    put('carLightR', i * 2 + 1, -1.92, 0.7, -0.6, 0.08, 0.22, 0.16)
  }
  /** Bajaj auto-rickshaw ~2.6m: black lower, yellow upper, dark canvas canopy, slanted windshield, driver, 3 wheels. */
  const autoParts = (i: number) => {
    put('autoLow', i, 0, 0.52, 0, 2.5, 0.45, 1.3)
    put('autoUp', i, -0.12, 1.0, 0, 2.25, 0.42, 1.26)
    put('autoTop', i, -0.2, 1.38, 0, 2.3, 0.34, 0.62)
    put('autoCowl', i, 1.08, 0.78, 0, 0.36, 0.34, 0.58)
    put('autoPillar', i * 2, 0.72, 1.18, 0.52, 0.05, 0.42, 0.05)
    put('autoPillar', i * 2 + 1, 0.72, 1.18, -0.52, 0.05, 0.42, 0.05)
    put('autoGlass', i, 0.95, 1.0, 0, 0.07, 0.5, 1.1, 0.32)
    put('autoDriver', i, 0.32, 1.0, 0, 0.3, 0.48, 0.26, -0.08)
    put('autoHelmet', i, 0.38, 1.34, 0, 0.18, 0.2, 0.2)
    put('autoBar', i, 0.64, 0.95, 0, 0.05, 0.06, 0.5)
    put('autoWheel', i * 3, 0.88, 0.28, 0, 0.28, 0.28, 0.26)
    put('autoWheel', i * 3 + 1, -0.74, 0.28, 0.58, 0.28, 0.28, 0.26)
    put('autoWheel', i * 3 + 2, -0.74, 0.28, -0.58, 0.28, 0.28, 0.26)
    put('autoLightF', i, 1.26, 0.6, 0, 0.08, 0.12, 0.2)
  }
  /** Motorbike with rider: two thin wheels, tank, seat, bar, lamps, torso + helmet. */
  const bikeParts = (i: number) => {
    put('bikeWheel', i * 2, 0.72, 0.3, 0, 0.3, 0.3, 0.1)
    put('bikeWheel', i * 2 + 1, -0.72, 0.3, 0, 0.3, 0.3, 0.1)
    put('bikeFrame', i, 0, 0.52, 0, 1.15, 0.12, 0.1)
    put('bikeTank', i, 0.18, 0.72, 0, 0.48, 0.2, 0.22)
    put('bikeSeat', i, -0.38, 0.76, 0, 0.6, 0.09, 0.24)
    put('bikeBar', i, 0.6, 1.0, 0, 0.08, 0.1, 0.52)
    put('bikeLamp', i, 0.74, 0.84, 0, 0.07, 0.1, 0.14)
    put('bikeTail', i, -0.74, 0.7, 0, 0.05, 0.08, 0.12)
    put('riderBody', i, -0.22, 1.16, 0, 0.34, 0.62, 0.28, -0.1)
    put('riderHead', i, -0.16, 1.62, 0, 0.2, 0.22, 0.22)
  }
  /** Tata-class cargo truck ~7.4m: orange cab with slanted windshield, open wooden bed with side rails, 6 wheels. */
  const truckParts = (i: number) => {
    put('truckCab', i, 2.5, 1.3, 0, 1.9, 1.8, 2.3)
    put('truckGlass', i, 3.42, 1.55, 0, 0.08, 0.85, 2.05, 0.18)
    put('truckBed', i, -0.95, 1.0, 0, 4.8, 0.28, 2.3)
    put('truckRail', i * 2, -0.95, 1.55, 1.08, 4.8, 0.85, 0.1)
    put('truckRail', i * 2 + 1, -0.95, 1.55, -1.08, 4.8, 0.85, 0.1)
    put('truckGate', i, -3.32, 1.55, 0, 0.1, 0.85, 2.25)
    put('truckWheel', i * 6, 2.6, 0.5, 1.05, 0.5, 0.5, 0.4)
    put('truckWheel', i * 6 + 1, 2.6, 0.5, -1.05, 0.5, 0.5, 0.4)
    put('truckWheel', i * 6 + 2, -0.1, 0.5, 1.05, 0.5, 0.5, 0.4)
    put('truckWheel', i * 6 + 3, -0.1, 0.5, -1.05, 0.5, 0.5, 0.4)
    put('truckWheel', i * 6 + 4, -2.4, 0.5, 1.05, 0.5, 0.5, 0.4)
    put('truckWheel', i * 6 + 5, -2.4, 0.5, -1.05, 0.5, 0.5, 0.4)
    put('truckLight', i * 2, 3.47, 0.8, 0.8, 0.12, 0.22, 0.3)
    put('truckLight', i * 2 + 1, 3.47, 0.8, -0.8, 0.12, 0.22, 0.3)
    put('truckTail', i * 2, -3.42, 0.9, 0.9, 0.08, 0.25, 0.18)
    put('truckTail', i * 2 + 1, -3.42, 0.9, -0.9, 0.08, 0.25, 0.18)
  }
  /** City bus ~9m: body, full window band, windshield, lamps, 4 wheels. */
  const busParts = (i: number) => {
    put('busBody', i, 0, 1.7, 0, 9, 2.6, 2.4)
    put('busGlass', i, -0.2, 2.05, 0, 8.2, 0.85, 2.44)
    put('busGlass', i + MAXV, 4.42, 1.95, 0, 0.18, 1.0, 2.2)
    put('busWheel', i * 4, 3.0, 0.45, 1.05, 0.45, 0.45, 0.45)
    put('busWheel', i * 4 + 1, 3.0, 0.45, -1.05, 0.45, 0.45, 0.45)
    put('busWheel', i * 4 + 2, -3.0, 0.45, 1.05, 0.45, 0.45, 0.45)
    put('busWheel', i * 4 + 3, -3.0, 0.45, -1.05, 0.45, 0.45, 0.45)
    put('busLight', i * 2, 4.5, 0.9, 0.8, 0.08, 0.16, 0.3)
    put('busLight', i * 2 + 1, 4.5, 0.9, -0.8, 0.08, 0.16, 0.3)
    put('busTail', i * 2, -4.5, 1.0, 0.9, 0.08, 0.2, 0.16)
    put('busTail', i * 2 + 1, -4.5, 1.0, -0.9, 0.08, 0.2, 0.16)
  }
  const sim = useRef<{ r: VRoad; kind: number; s: number; dir: number; sp: number }[]>([])
  const built = useRef('')
  const o = useMemo(() => new THREE.Object3D(), [])
  // QA-only: &cardemo=<face> stages a car, an auto and a bike in front of that camera heading
  const cardemo = useRef<number>(-999)
  if (cardemo.current === -999 && typeof window !== 'undefined') {
    const v = new URLSearchParams(window.location.search).get('cardemo')
    cardemo.current = v === null ? -998 : parseFloat(v) || 0
  }
  useFrame((st, dt) => {
    if (!player.pos) return
    const px = player.pos.x, pz = player.pos.z
    const sig = `${Math.floor(px / 250)}_${Math.floor(pz / 250)}_${roadReg.size}`
    if (sig !== built.current) {
      built.current = sig
      const near: VRoad[] = []
      for (const l of roadReg.values()) for (const r of l) if (r.p.some((q) => Math.hypot(q[0] - px, q[1] - pz) < 320)) near.push(r)
      near.sort((a, b) => b.w - a.w)
      const v: typeof sim.current = []
      for (let i = 0; i < MAXV && near.length; i++) {
        const r = near[(i * 5) % Math.min(near.length, 40)]
        // Indian traffic mix: 40% cars, 20% autos, 30% bikes, 10% buses; bikes a touch faster
        const kind = i % 10 < 4 ? 0 : i % 10 < 6 ? 1 : i % 10 < 9 ? 2 : i % 20 < 10 ? 3 : 4
        v.push({ r, kind, s: (((i * 97) % 1000) / 1000) * r.len, dir: i % 2 ? 1 : -1, sp: (kind === 2 ? 8 : kind >= 3 ? 5.5 : 6) + ((i * 13) % 10) * 0.7 })
      }
      sim.current = v
      // paint the car palette once per rebuild (instanceColor is per-index)
      for (let i = 0; i < MAXV; i++) {
        parts.current.carBody?.setColorAt(i, CAR_COLORS[i % CAR_COLORS.length])
        parts.current.carHood?.setColorAt(i, CAR_COLORS[i % CAR_COLORS.length])
        parts.current.carRoof?.setColorAt(i, CAR_COLORS[i % CAR_COLORS.length])
        for (let k = 0; k < 4; k++) parts.current.carPillar?.setColorAt(i * 4 + k, CAR_COLORS[i % CAR_COLORS.length])
      }
      if (parts.current.carBody?.instanceColor) parts.current.carBody.instanceColor.needsUpdate = true
      if (parts.current.carRoof?.instanceColor) parts.current.carRoof.instanceColor.needsUpdate = true
      if (parts.current.carPillar?.instanceColor) parts.current.carPillar.instanceColor.needsUpdate = true
    }
    const cnt = [0, 0, 0, 0, 0]
    for (const a of sim.current) {
      a.s += a.dir * a.sp * Math.min(dt, 0.1)
      if (a.s > a.r.len) { a.s = a.r.len; a.dir = -1 } else if (a.s < 0) { a.s = 0; a.dir = 1 }
      let j = 1
      while (j < a.r.cum.length - 1 && a.r.cum[j] < a.s) j++
      const [ax, az] = a.r.p[j - 1], [bx, bz] = a.r.p[j]
      const L = a.r.cum[j] - a.r.cum[j - 1] || 1
      const t = (a.s - a.r.cum[j - 1]) / L
      const ux = (bx - ax) / L, uz = (bz - az) / L
      const off = (a.r.w / 4) * a.dir * (a.kind === 2 ? 0.9 : 1)
      o.position.set(ax + (bx - ax) * t - uz * off, 0.02, az + (bz - az) * t + ux * off)
      o.rotation.set(0, Math.atan2(-uz * a.dir, ux * a.dir), 0); o.scale.setScalar(1); o.updateMatrix()
      if (a.kind === 0) carParts(cnt[0]++)
      else if (a.kind === 1) autoParts(cnt[1]++)
      else if (a.kind === 2) bikeParts(cnt[2]++)
      else if (a.kind === 3) busParts(cnt[3]++)
      else truckParts(cnt[4]++)
    }
    if (cardemo.current > -900) {
      const t = st.clock.elapsedTime
      const fx = Math.sin(cardemo.current), fz = Math.cos(cardemo.current)
      const rx = fz, rz = -fx
      const stage = [
        { d: 9, lat: -1.1 + Math.sin(t * 0.4) * 0.6, yaw: Math.atan2(fz, -fx), k: 0 },
        { d: 13, lat: 1.1 + Math.sin(t * 0.3 + 2) * 0.6, yaw: Math.atan2(-fz, fx), k: 0 },
        { d: 11, lat: 2.6, yaw: Math.atan2(fx, fz) + Math.PI / 2, k: 1 },
        { d: 8, lat: 3.4, yaw: Math.atan2(fx, fz) + Math.PI / 2, k: 2 },
        { d: 18, lat: -0.5, yaw: Math.atan2(fz, -fx), k: 4 },
      ]
      for (const c of stage) {
        o.position.set(px + fx * c.d + rx * c.lat, 0.02, pz + fz * c.d + rz * c.lat)
        o.rotation.set(0, c.yaw, 0); o.scale.setScalar(1); o.updateMatrix()
        if (c.k === 0) carParts(cnt[0]++)
        else if (c.k === 1) autoParts(cnt[1]++)
        else if (c.k === 4) truckParts(cnt[4]++)
        else bikeParts(cnt[2]++)
      }
    }
    const P = parts.current
    const set = (k: string, n: number) => { const m = P[k]; if (m) { m.count = n; m.instanceMatrix.needsUpdate = true } }
    set('carBody', cnt[0]); set('carGlassB', cnt[0]); set('carGlassF', cnt[0]); set('carGlassR', cnt[0]); set('carHood', cnt[0]); set('carRoof', cnt[0]); set('carWheel', cnt[0] * 4); set('carBump', cnt[0] * 2); set('carPillar', cnt[0] * 4); set('carArch', cnt[0] * 4)
    set('autoLow', cnt[1]); set('autoUp', cnt[1]); set('autoTop', cnt[1]); set('autoCowl', cnt[1]); set('autoPillar', cnt[1] * 2); set('autoGlass', cnt[1]); set('autoWheel', cnt[1] * 3); set('autoDriver', cnt[1]); set('autoHelmet', cnt[1]); set('autoBar', cnt[1])
    set('bikeWheel', cnt[2] * 2); set('bikeFrame', cnt[2]); set('bikeTank', cnt[2]); set('bikeSeat', cnt[2]); set('bikeBar', cnt[2]); set('bikeLamp', cnt[2]); set('bikeTail', cnt[2]); set('riderBody', cnt[2]); set('riderHead', cnt[2])
    set('busBody', cnt[3]); set('busGlass', cnt[3] * 2); set('busWheel', cnt[3] * 4); set('busLight', cnt[3] * 2); set('busTail', cnt[3] * 2)
    set('truckCab', cnt[4]); set('truckGlass', cnt[4]); set('truckBed', cnt[4]); set('truckRail', cnt[4] * 2); set('truckGate', cnt[4]); set('truckWheel', cnt[4] * 6); set('truckLight', cnt[4] * 2); set('truckTail', cnt[4] * 2)
    set('carLightF', cnt[0] * 2); set('carLightR', cnt[0] * 2); set('autoLightF', cnt[1])
  })
  const im = (part: string, geo: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow = false) => (
    <instancedMesh key={part} ref={(r) => { parts.current[part] = r }} args={[geo, mat, n]} frustumCulled={false} castShadow={shadow} />
  )
  return (
    <group>
      {im('carBody', boxGeo, bodyMat, MAXV, true)}
      {im('carHood', wedgeGeo, bodyMat.clone(), MAXV)}
      {im('carGlassB', boxGeo, glassMat, MAXV)}
      {im('carGlassF', boxGeo, glassMat, MAXV)}
      {im('carGlassR', boxGeo, glassMat, MAXV)}
      {im('carRoof', boxGeo, bodyMat.clone(), MAXV)}
      {im('carPillar', boxGeo, bodyMat.clone(), MAXV * 4)}
      {im('carArch', boxGeo, autoBlack, MAXV * 4)}
      {im('carBump', boxGeo, autoBlack, MAXV * 2)}
      {im('carWheel', wheelGeo, wheelMat, MAXV * 4)}
      {im('carLightF', boxGeo, headMat, MAXV * 4)}
      {im('carLightR', boxGeo, tailMat, MAXV * 2)}
      {im('autoLightF', boxGeo, headMat, MAXV)}
      {im('autoLow', boxGeo, autoBlack, MAXV, true)}
      {im('autoUp', boxGeo, autoYellow, MAXV, true)}
      {im('autoTop', canopyGeo, canvasMat, MAXV)}
      {im('autoCowl', cowlGeo, autoYellow, MAXV)}
      {im('autoPillar', boxGeo, autoBlack, MAXV * 2)}
      {im('autoGlass', boxGeo, glassMat, MAXV)}
      {im('autoDriver', boxGeo, riderMat, MAXV)}
      {im('autoHelmet', boxGeo, helmetMat, MAXV)}
      {im('autoBar', boxGeo, autoBlack, MAXV)}
      {im('autoWheel', wheelGeo, wheelMat, MAXV * 3)}
      {im('bikeWheel', wheelGeo, wheelMat, MAXV * 2)}
      {im('bikeFrame', boxGeo, bikeMat, MAXV)}
      {im('bikeTank', wedgeGeo, bikeMat, MAXV, true)}
      {im('bikeSeat', boxGeo, autoBlack, MAXV)}
      {im('bikeBar', boxGeo, bikeMat, MAXV)}
      {im('bikeLamp', boxGeo, headMat, MAXV)}
      {im('bikeTail', boxGeo, tailMat, MAXV)}
      {im('riderBody', boxGeo, riderMat, MAXV)}
      {im('riderHead', boxGeo, helmetMat, MAXV)}
      {im('busBody', boxGeo, busMat, MAXV, true)}
      {im('busGlass', boxGeo, glassMat, MAXV * 2)}
      {im('busWheel', wheelGeo, wheelMat, MAXV * 4)}
      {im('busLight', boxGeo, headMat, MAXV * 2)}
      {im('busTail', boxGeo, tailMat, MAXV * 2)}
      {im('truckCab', boxGeo, truckMat, MAXV, true)}
      {im('truckGlass', boxGeo, glassMat, MAXV)}
      {im('truckBed', boxGeo, truckBedMat, MAXV)}
      {im('truckRail', boxGeo, truckBedMat, MAXV * 2)}
      {im('truckGate', boxGeo, truckBedMat, MAXV)}
      {im('truckWheel', wheelGeo, wheelMat, MAXV * 6)}
      {im('truckLight', boxGeo, headMat, MAXV * 2)}
      {im('truckTail', boxGeo, tailMat, MAXV * 2)}
    </group>
  )
}

const tileCache = new Map<string, Promise<TileJson | null>>()
/** Tiles whose data is actually in hand, so an arrival can ask before it moves anyone. */
const tileLoaded = new Set<string>()
function loadTile(key: string): Promise<TileJson | null> {
  let p = tileCache.get(key)
  if (!p) {
    p = fetch(withBasePath(`/tiles/${key}.json`))
      .then((r) => (r.ok ? (r.json() as Promise<TileJson>) : null))
      .catch(() => null)
      .then((d) => {
        if (d) tileLoaded.add(key)
        return d
      })
    tileCache.set(key, p)
  }
  return p
}
registerTileSource({
  keyAt: (x, z) => `${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`,
  resident: (x, z) => tileLoaded.has(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`),
  ensure: (x, z) => loadTile(`${Math.floor(x / TILE)}_${Math.floor(z / TILE)}`).then((d) => !!d),
  // Only the streamed city has tiles: another district asking must not fetch a file that is not there.
  applies: () => (active.def as { id?: string } | null)?.id === 'cityvizag',
})

const sideMat = wallPlaster(new THREE.MeshStandardMaterial({ map: windowTex(), vertexColors: true, roughness: 0.85 }))
// NIGHT WINDOWS: the same shared lights value as the lamps (lighting sets it from the clock).
// vMapUv is in metres (windowTex repeats every 3.2m), so each 3.2m cell is one room: ~38% lit,
// warm bulbs or white tube light, only the window glass of the texture emits.
{
  const prev = sideMat.onBeforeCompile as (sh: never, r: unknown) => void
  sideMat.onBeforeCompile = (sh, r) => {
    prev(sh as never, r)
    sh.uniforms.uLights = lights
    sh.uniforms.uLitShare = litShare
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLights;\nuniform float uLitShare;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  // vMapUv is already in texture space (windowTex repeat 1/3.2 is applied in the vertex
  // shader): one unit of vMapUv is one 3.2m room cell, so the mask divides by nothing.
  vec2 cell = floor(vMapUv);
  vec2 f = fract(vMapUv);
  float inWin = step(0.27, f.x) * step(f.x, 0.73) * step(0.31, f.y) * step(f.y, 0.80);
  float hsh = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
  // how many rooms are lit is the hour's business, not a constant: 35% early evening, 2% after midnight
  float lit = step(1.0 - uLitShare, hsh);
  vec3 room = mix(vec3(1.0, 0.72, 0.42) * 1.05, vec3(0.82, 0.88, 0.90) * 0.8, step(0.82, hsh));
  totalEmissiveRadiance += room * (inWin * lit) * uLights;
}`)
  }
  sideMat.customProgramCacheKey = () => 'osm-night-windows'
}
const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
const markMat = new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })
// Landuse / water blocks sit just above the ground plane, below the road ribbons.
const landMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
const roadMat = texFlat('asphalt_02', '#2E3134', 4, 5)
// REAL ROAD WEAR (design audit vs Vizag street photos): tar repair patches, darker wheel
// tracks where the traffic runs, and dust gathering at the edges. aLat/aLen come from ribbon().
{
  const prev = roadMat.onBeforeCompile as (sh: never, r: unknown) => void
  roadMat.onBeforeCompile = (sh, r) => {
    prev(sh as never, r)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLat;\nattribute float aLen;\nvarying float vLat;\nvarying float vLen;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLat = aLat;\nvLen = aLen;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLat;\nvarying float vLen;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float ph = fract(sin(dot(floor(vW.xz / 9.0), vec2(12.9898, 78.233))) * 43758.5453);
  diffuseColor.rgb *= 1.0 - 0.20 * step(0.78, ph); // tar repair patches
  float tr = exp(-pow((abs(vLat * 2.0 - 1.0) - 0.45) * 3.5, 2.0));
  diffuseColor.rgb *= 1.0 + 0.14 * tr; // polished wheel tracks read lighter on black asphalt
  float edge = smoothstep(0.62, 0.98, abs(vLat * 2.0 - 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.38, 0.31), edge * 0.3); // dusty edges
}`)
  }
  roadMat.customProgramCacheKey = () => 'road-wear'
}
const groundMat = texFlat('concrete_pavement_02', '#B9AE92', 0, 3)

function Tile({ tkey }: { tkey: string }) {
  const [geo, setGeo] = useState<(ReturnType<typeof buildTileGeometry> & { marks: THREE.BufferGeometry | null; walks: THREE.BufferGeometry | null; junc: Junction[]; trees: ReturnType<typeof treeList>; lamps: ReturnType<typeof lampList>; signs: ReturnType<typeof signList>; cross: THREE.BufferGeometry | null; land: THREE.BufferGeometry | null; fronts: ReturnType<typeof shopfrontList>; tanks: ReturnType<typeof roofList> }) | null>(null)
  const [tx, tz] = tkey.split('_').map(Number)
  useEffect(() => {
    let live = true
    let mine: AABB[] = []
    void loadTile(tkey).then((d) => {
      if (!live || !d) return
      setGeo({ ...buildTileGeometry(d), marks: markingGeo(d), walks: sidewalkGeo(d), junc: junctionNodes(d), trees: treeList(d), lamps: lampList(d), signs: signList(d), cross: crossingGeo(d), land: landuseGeo(d), fronts: shopfrontList(d), tanks: roofList(d) })
      registerRoads(tkey, d, tx * TILE, tz * TILE)
      juncReg.set(tkey, junctionNodes(d).map((j) => ({ x: j.x + tx * TILE, z: j.z + tz * TILE })))
      mine = tileColliders(d, tx * TILE, tz * TILE)
      const arr = active.def.colliders
      for (const c of mine) arr.push(c)
    })
    return () => {
      live = false
      roadReg.delete(tkey)
      juncReg.delete(tkey)
      if (mine.length) { const set = new Set(mine); const arr = active.def.colliders; for (let i = arr.length - 1; i >= 0; i--) if (set.has(arr[i])) arr.splice(i, 1) }
    }
  }, [tkey, tx, tz])
  if (!geo) return null
  return (
    <group position={[tx * TILE, 0, tz * TILE]}>
      {geo.land && <mesh geometry={geo.land} material={landMat} receiveShadow />}
      {geo.sides && <mesh geometry={geo.sides} material={sideMat} castShadow receiveShadow />}
      {geo.roofs && <mesh geometry={geo.roofs} material={roofMat} receiveShadow />}
      {geo.roads && <mesh geometry={geo.roads} material={roadMat} receiveShadow />}
      {geo.marks && <mesh geometry={geo.marks} material={markMat} />}
      {geo.cross && <mesh geometry={geo.cross} material={markMat} />}
      {geo.walks && <mesh geometry={geo.walks} material={sidewalkMat} />}
      <TileShopfronts list={geo.fronts} />
      <TileRoofTanks list={geo.tanks} />
      <TileSignals d={geo.junc} />
      <TileTrees list={geo.trees} />
      <TileLamps list={geo.lamps} />
      <TileSigns list={geo.signs} ox={tx * TILE} oz={tz * TILE} />
    </group>
  )
}

/** City ground: warm dust on land, open sea east of the Beach Road line. Coarse, refined per-tile later. */
let coastCache: Promise<[number, number][] | null> | null = null
const loadCoast = () =>
  (coastCache ??= fetch(withBasePath('/coast.json'))
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null))

function CityGround() {
  const g = useMemo(() => {
    const land = new THREE.PlaneGeometry(60000, 60000)
    land.rotateX(-Math.PI / 2)
    return land
  }, [])
  const [seaGeo, setSeaGeo] = useState<THREE.ShapeGeometry | null>(null)
  useEffect(() => {
    loadCoast().then((chain) => {
      if (!chain || chain.length < 3) return
      // Sea = OSM coastline polyline closed far to the east. Data (c) OSM contributors, ODbL.
      const shape = new THREE.Shape()
      shape.moveTo(chain[0][0], -chain[0][1])
      for (let i = 1; i < chain.length; i++) shape.lineTo(chain[i][0], -chain[i][1])
      shape.lineTo(45000, -chain[chain.length - 1][1])
      shape.lineTo(45000, -chain[0][1])
      shape.closePath()
      const geo = new THREE.ShapeGeometry(shape)
      geo.rotateX(-Math.PI / 2)
      setSeaGeo(geo)
    })
  }, [])
  return (
    <>
      <mesh geometry={g} position={[6000, -0.05, -5000]} receiveShadow>
        <primitive object={groundMat} attach="material" />
      </mesh>
      {seaGeo ? (
        <mesh geometry={seaGeo} position={[0, 0.02, 0]}>
          <meshStandardMaterial color="#2E6E8E" roughness={0.55} metalness={0.1} />
        </mesh>
      ) : (
        <mesh position={[22000, 0.02, -5000]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[16000, 60000]} />
          <meshStandardMaterial color="#2E6E8E" roughness={0.55} metalness={0.1} />
        </mesh>
      )}
    </>
  )
}

export function CityWorld() {
  const [keys, setKeys] = useState<string[]>([])
  const cur = useRef('')
  useFrame(() => {
    if (!player.pos) return
    const tx = Math.floor(player.pos.x / TILE)
    const tz = Math.floor(player.pos.z / TILE)
    const c = `${tx}_${tz}`
    if (c === cur.current) return
    cur.current = c
    const ks: string[] = []
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) ks.push(`${tx + dx}_${tz + dz}`)
    setKeys(ks)
  })
  return (
    <>
      <CityGround />
      <Suspense fallback={null}><Vehicles /></Suspense>
      <Suspense fallback={null}><CityWalkers /></Suspense>
      <RideBike />
      <RideCar />
      <LandmarkBoards />
      <ShopBoards />
      <Suspense fallback={null}><ParkGreens /></Suspense>
      {keys.map((k) => <Tile key={k} tkey={k} />)}
    </>
  )
}
