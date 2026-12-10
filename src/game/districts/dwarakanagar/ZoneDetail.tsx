'use client'

import * as THREE from 'three'
import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import { ribbon, merged, texFlat, flat } from '../osmkit/kit'
import { inPoly, type DistrictData } from '../osmkit/data'
import type { V2 } from '../rkbeach/osm'
import { lights } from '../../materials'
import { fontVar } from '../../textures'
import type { Zone } from './zone'
import { ZONE_TE } from './zone'

// Dwaraka Nagar / Diamond Park / RTC Complex, block by block.
// Street-facing shop boards carry the real OSM shop names; facades get floors, balconies,
// chajjas, shutters and stair heads; the streets get footpaths, lamps, zebra crossings and
// lane boards; Diamond Park and the APSRTC Dwaraka bus station are built out.
// Data (c) OpenStreetMap contributors, ODbL.

const DRIVABLE = ['primary', 'secondary', 'tertiary', 'primary_link', 'tertiary_link', 'residential', 'unclassified', 'service']

function tint(g: THREE.BufferGeometry, c: THREE.Color) {
  const src = g.index ? g.toNonIndexed() : g
  const n = src.getAttribute('position').count
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
  }
  src.setAttribute('color', new THREE.BufferAttribute(col, 3))
  if (!src.getAttribute('uv')) src.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2))
  for (const k of Object.keys(src.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) src.deleteAttribute(k)
  return src
}

const col = (c: string | THREE.Color) => (typeof c === 'string' ? new THREE.Color(c) : c)

function box(w: number, h: number, d: number, x: number, y: number, z: number, ry: number, c: string | THREE.Color) {
  const g = new THREE.BoxGeometry(w, h, d)
  if (ry) g.rotateY(ry)
  g.translate(x, y, z)
  return tint(g, col(c))
}

function cyl(r0: number, r1: number, h: number, seg: number, x: number, y: number, z: number, c: string | THREE.Color) {
  const g = new THREE.CylinderGeometry(r0, r1, h, seg)
  g.translate(x, y, z)
  return tint(g, col(c))
}

function joinColored(list: THREE.BufferGeometry[]) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g))
  let n = 0
  for (const g of parts) n += g.getAttribute('position').count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  const uv = new Float32Array(n * 2)
  const cl = new Float32Array(n * 3)
  let o = 0
  for (const g of parts) {
    pos.set(g.getAttribute('position').array as Float32Array, o * 3)
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3)
    uv.set(g.getAttribute('uv').array as Float32Array, o * 2)
    cl.set(g.getAttribute('color').array as Float32Array, o * 3)
    o += g.getAttribute('position').count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  out.setAttribute('color', new THREE.BufferAttribute(cl, 3))
  out.computeBoundingSphere()
  return out
}

function distSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax
  const dz = bz - az
  const L2 = dx * dx + dz * dz || 1
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2))
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t))
}

// ---------------------------------------------------------------------------
// Signboards: one texture atlas, one draw call per atlas.
// ---------------------------------------------------------------------------

const CELL_W = 256
const CELL_H = 96
const ATLAS_COLS = 8
const ATLAS_ROWS = 20
const PER_ATLAS = ATLAS_COLS * ATLAS_ROWS

const CAT: [RegExp, string][] = [
  [/jewel|gold|silver/, '#7A1420'],
  [/clothes|fabric|saree|boutique|tailor|garment|textile|shoe|footwear|bag/, '#8E2436'],
  [/pharmacy|medical|chemist|hospital|clinic|dentist|optic|health|doctor/, '#0F6B4A'],
  [/bank|atm|finance|money|insurance|loan/, '#123C6B'],
  [/restaurant|fast_food|food|cafe|bakery|confection|beverage|sweet|juice/, '#8A2A16'],
  [/hotel|hostel|lodging|guest_house|resort/, '#5A2A6B'],
  [/electronic|computer|mobile|appliance|hardware|tyre|furniture|frame|paint|stationery|electrical/, '#1E4A5A'],
  [/supermarket|general|convenience|grocery|greengrocer|department|mall|variety/, '#2C5A2A'],
  [/school|college|coaching|education|library|institute/, '#4A3A7A'],
  [/temple|worship|church|mosque/, '#8A5A16'],
]
const catColor = (kind: string, name: string) => {
  const s = `${kind} ${name}`.toLowerCase()
  for (const [re, c] of CAT) if (re.test(s)) return c
  return '#1B2236'
}

type Spec = { t: string; te?: string; c: string }

function drawCell(ctx: CanvasRenderingContext2D, x: number, y: number, spec: Spec) {
  const W = CELL_W
  const H = CELL_H
  const display = fontVar('--font-display') || 'sans-serif'
  const tel = fontVar('--font-kannada') || 'sans-serif'
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = spec.c
  ctx.fillRect(0, 0, W, H)
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, 'rgba(255,255,255,0.14)')
  g.addColorStop(0.55, 'rgba(255,255,255,0.02)')
  g.addColorStop(1, 'rgba(0,0,0,0.22)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.lineWidth = 3
  ctx.strokeRect(5, 5, W - 10, H - 10)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const title = spec.t.toUpperCase()
  const maxW = W - 26
  let size = spec.te ? 34 : 44
  ctx.font = `900 ${size}px ${display}`
  while (ctx.measureText(title).width > maxW && size > 12) {
    size -= 2
    ctx.font = `900 ${size}px ${display}`
  }
  const ty = spec.te ? H * 0.38 : H * 0.5
  ctx.fillStyle = 'rgba(0,0,0,0.35)'
  ctx.fillText(title, W / 2 + 2, ty + 2, maxW)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillText(title, W / 2, ty, maxW)
  if (spec.te) {
    let ts = 30
    ctx.font = `700 ${ts}px ${tel}`
    while (ctx.measureText(spec.te).width > maxW && ts > 11) {
      ts -= 2
      ctx.font = `700 ${ts}px ${tel}`
    }
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fillText(spec.te, W / 2 + 2, H * 0.76 + 2, maxW)
    ctx.fillStyle = '#F7D774'
    ctx.fillText(spec.te, W / 2, H * 0.76, maxW)
  }
  ctx.restore()
}

type Placement = { spec: number; x: number; z: number; y: number; w: number; h: number; ux: number; uz: number; nx: number; nz: number }

function signGeometry(list: Placement[], atlas: number, cols: number) {
  const pos: number[] = []
  const uv: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  for (const p of list) {
    const cell = p.spec - atlas * PER_ATLAS
    const cx = cell % ATLAS_COLS
    const cy = Math.floor(cell / ATLAS_COLS)
    const u0 = (cx * CELL_W) / (ATLAS_COLS * CELL_W)
    const u1 = ((cx + 1) * CELL_W) / (ATLAS_COLS * CELL_W)
    // canvas row 0 is the top of the texture, v runs bottom-up
    const v1 = 1 - (cy * CELL_H) / (ATLAS_ROWS * CELL_H)
    const v0 = 1 - ((cy + 1) * CELL_H) / (ATLAS_ROWS * CELL_H)
    const hw = p.w / 2
    const y0 = p.y - p.h / 2
    const y1 = p.y + p.h / 2
    const ox = p.nx * 0.18
    const oz = p.nz * 0.18
    const ax = p.x - p.ux * hw + ox
    const az = p.z - p.uz * hw + oz
    const bx = p.x + p.ux * hw + ox
    const bz = p.z + p.uz * hw + oz
    const o = pos.length / 3
    pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az)
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1)
    nor.push(p.nx, 0, p.nz, p.nx, 0, p.nz, p.nx, 0, p.nz, p.nx, 0, p.nz)
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  void cols
  return g
}

// ---------------------------------------------------------------------------

export function ZoneDetail({ data, zone }: { data: DistrictData; zone: Zone }) {
  const g = useMemo(() => {
    const [zx0, zx1, zz0, zz1] = zone.bounds
    const inZone = (x: number, z: number) => x > zx0 && x < zx1 && z > zz0 && z < zz1
    const roadSegs: { ax: number; az: number; bx: number; bz: number; w: number; k: string }[] = []
    for (const r of data.roads) {
      if (!DRIVABLE.includes(r.k)) continue
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1]
        const [bx, bz] = r.p[i]
        if (!inZone(ax, az) && !inZone(bx, bz)) continue
        roadSegs.push({ ax, az, bx, bz, w: r.w, k: r.k })
      }
    }

    // ---- street-facing front of every building in the zone
    type Front = { ax: number; az: number; bx: number; bz: number; len: number; nx: number; nz: number; ux: number; uz: number; d: number }
    let flipped = 0
    const fronts: Front[][] = data.BUILDINGS.map((b) => {
      const cx = (b.bb[0] + b.bb[1]) / 2
      const cz = (b.bb[2] + b.bb[3]) / 2
      const out: Front[] = []
      if (!inZone(cx, cz) || b.h < 3) return out
      for (let k = 0; k < b.p.length; k++) {
        const [ax, az] = b.p[k]
        const [bx, bz] = b.p[(k + 1) % b.p.length]
        const len = Math.hypot(bx - ax, bz - az)
        if (len < 3.4) continue
        const mx = (ax + bx) / 2
        const mz = (az + bz) / 2
        let nx = -(bz - az) / len
        let nz = (bx - ax) / len
        if ((mx - cx) * nx + (mz - cz) * nz < 0) {
          nx = -nx
          nz = -nz
          flipped++
        }
        let d = 1e9
        for (const s of roadSegs) {
          const dd = distSeg(mx, mz, s.ax, s.az, s.bx, s.bz) - s.w / 2
          if (dd < d) d = dd
        }
        if (d > 9) continue
        out.push({ ax, az, bx, bz, len, nx, nz, ux: nz, uz: -nx, d })
      }
      return out.sort((p, q) => p.d - q.d).slice(0, 3)
    })

    // ---- signs: real OSM names on the front of the building they sit in
    const specs: Spec[] = []
    const addSpec = (s: Spec) => {
      specs.push(s)
      return specs.length - 1
    }
    const landmark = {
      dwaraka: addSpec({ t: 'DWARAKA NAGAR', te: ZONE_TE.dwaraka, c: '#123C6B' }),
      park: addSpec({ t: 'DIAMOND PARK', te: ZONE_TE.diamondPark, c: '#2C5A2A' }),
      rtc: addSpec({ t: 'APSRTC DWARAKA BUS STATION', te: ZONE_TE.rtc, c: '#8A2A16' }),
      busStand: addSpec({ t: 'BUS STAND', te: ZONE_TE.busStation, c: '#8A2A16' }),
      rtcRoad: addSpec({ t: 'RTC COMPLEX ROAD', c: '#123C6B' }),
    }

    const byFront = new Map<string, { list: { n: string; k: string; te?: string }[]; bi: number; fi: number }>()
    for (const p of zone.pois) {
      let bi = -1
      let fi = -1
      let bd = 28
      for (let i = 0; i < data.BUILDINGS.length; i++) {
        if (!fronts[i].length) continue
        const b = data.BUILDINGS[i]
        const d = Math.hypot(p.x - (b.bb[0] + b.bb[1]) / 2, p.z - (b.bb[2] + b.bb[3]) / 2)
        if (d < bd) {
          bd = d
          bi = i
          fi = 0
        }
      }
      if (bi < 0) continue
      // nearest front of that building to the shop itself
      let fd = 1e9
      fronts[bi].forEach((f, k) => {
        const d = distSeg(p.x, p.z, f.ax, f.az, f.bx, f.bz)
        if (d < fd) {
          fd = d
          fi = k
        }
      })
      const key = `${bi}:${fi}`
      const ent = byFront.get(key) ?? { list: [], bi, fi }
      if (ent.list.length < 3) ent.list.push({ n: p.n, k: p.k, te: p.te })
      byFront.set(key, ent)
    }

    const placements: Placement[] = []
    const backs: THREE.BufferGeometry[] = []
    const awns: THREE.BufferGeometry[] = []
    const AWN = ['#C8402A', '#2F5D8C', '#3F8F6B', '#D9783A', '#E3B341', '#7A9CC6']
    for (const { list, bi, fi } of byFront.values()) {
      const f = fronts[bi][fi]
      const b = data.BUILDINGS[bi]
      const n = list.length
      const usable = Math.min(f.len * 0.94, n * 7.2)
      const step = usable / n
      for (let k = 0; k < n; k++) {
        const p = list[k]
        const t = 0.5 + ((k - (n - 1) / 2) * step) / f.len
        const cx = f.ax + (f.bx - f.ax) * t
        const cz = f.az + (f.bz - f.az) * t
        const w = Math.max(1.9, Math.min(step - 0.35, 6.4))
        const h = Math.max(0.78, Math.min(1.3, w * 0.27))
        const y = Math.min(3.5, Math.max(2.9, b.h * 0.42))
        const spec = addSpec({ t: p.n, te: p.te, c: catColor(p.k, p.n) })
        placements.push({ spec, x: cx, z: cz, y, w, h, ux: f.ux, uz: f.uz, nx: f.nx, nz: f.nz })
        backs.push(box(w + 0.18, h + 0.18, 0.08, cx + f.nx * 0.12, y, cz + f.nz * 0.12, Math.atan2(f.ux, f.uz) - Math.PI / 2, '#20242C'))
        // striped canvas awning over each shop front, under its board
        const awnC = AWN[(bi + k) % AWN.length]
        const ay = y - h / 2 - 0.16
        awns.push(box(w * 0.98, 0.09, 1.15, cx + f.nx * 0.62, ay, cz + f.nz * 0.62, Math.atan2(f.ux, f.uz) - Math.PI / 2, awnC))
        awns.push(box(w * 0.98, 0.1, 0.1, cx + f.nx * 1.16, ay - 0.12, cz + f.nz * 1.16, Math.atan2(f.ux, f.uz) - Math.PI / 2, '#EDE6D6'))
      }
    }

    // ---- lane boards where each Dwaraka Nagar lane meets the main road
    const laneSeen = new Set<string>()
    for (const r of data.roads) {
      const nm = r.n || ''
      if (!/lane/i.test(nm) || !/dwaraka|dwarka/i.test(nm)) continue
      const key = nm.toLowerCase()
      if (laneSeen.has(key)) continue
      let at = -1
      for (let i = 1; i < r.p.length; i++) {
        if (inZone(r.p[i][0], r.p[i][1])) {
          at = i
          break
        }
      }
      if (at < 0) continue
      laneSeen.add(key)
      const [ax, az] = r.p[at - 1]
      const [bx, bz] = r.p[at]
      const L = Math.hypot(bx - ax, bz - az) || 1
      const ux = (bx - ax) / L
      const uz = (bz - az) / L
      const off = r.w / 2 + 1.7
      const num = (nm.match(/(\d+)/) || [])[1]
      const label = nm.replace(/\s+/g, ' ').replace(/dwaraka nagar/i, 'DWARAKA NAGAR').toUpperCase()
      const spec = addSpec({ t: label, te: num ? `${num}వ లేన్` : undefined, c: '#4A3A7A' })
      // on the footpath, board face across the lane
      placements.push({ spec, x: bx - uz * off, z: bz + ux * off, y: 3.2, w: 3.4, h: 0.95, ux, uz, nx: -uz, nz: ux })
    }

    // ---- landmark boards: Diamond Park gate, the bus station, the district board
    const parkC = zone.park
      ? zone.park.reduce((a, p) => [a[0] + p[0] / zone.park!.length, a[1] + p[1] / zone.park!.length], [0, 0] as [number, number])
      : ([-151, 296] as [number, number])
    placements.push({ spec: landmark.park, x: zone.gate.x, z: zone.gate.z, y: 4.2, w: 5.4, h: 1.2, ux: Math.cos(zone.gate.face), uz: -Math.sin(zone.gate.face), nx: Math.sin(zone.gate.face), nz: Math.cos(zone.gate.face) })
    const [tx0, tx1, tz0, tz1] = zone.terminal
    // Face south onto the apron, so u runs -x: n = u x up = (0,-1) keeps the board readable from the forecourt.
    placements.push({ spec: landmark.rtc, x: (tx0 + tx1) / 2 + 10, z: tz0 + 0.6, y: 5.6, w: 16, h: 2.0, ux: -1, uz: 0, nx: 0, nz: -1 })
    placements.push({ spec: landmark.busStand, x: tx0 + 12, z: tz0 + 0.6, y: 5.6, w: 5, h: 1.6, ux: -1, uz: 0, nx: 0, nz: -1 })
    placements.push({ spec: landmark.dwaraka, x: zone.gate.x + 3.2, z: zone.gate.z - 14, y: 3.6, w: 6.0, h: 1.4, ux: 0, uz: -1, nx: 1, nz: 0 })
    placements.push({ spec: landmark.rtcRoad, x: 46, z: 588, y: 3.4, w: 4.4, h: 1.0, ux: -1, uz: 0, nx: 0, nz: -1 })

    // ---- facade detail: floors, chajjas, balconies, shutters, AC units, stair heads
    const facade: THREE.BufferGeometry[] = []
    const SHUT = ['#8E8C84', '#5E6A70', '#7A6A58', '#4E5A64', '#6B7A6E']
    facade.push(...awns)
    const WALL = ['#D8CBB0', '#C9A98A', '#B9C6B4', '#C8B6C6', '#D9D3C2', '#BFA98E']
    data.BUILDINGS.forEach((b, i) => {
      const f = fronts[i][0]
      const cx = (b.bb[0] + b.bb[1]) / 2
      const cz = (b.bb[2] + b.bb[3]) / 2
      if (!inZone(cx, cz)) return
      const floors = Math.max(1, Math.floor(b.h / 3.2))
      const seed = ((i * 2654435761) >>> 0) % 1000
      if (f) {
        // ground-floor shutter band: every street front in the zone is a shop
        const sc = SHUT[seed % SHUT.length]
        facade.push(box(Math.min(f.len * 0.94, f.len - 0.6), 2.75, 0.06, (f.ax + f.bx) / 2 + f.nx * 0.03, 1.42, (f.az + f.bz) / 2 + f.nz * 0.03, Math.atan2(f.ux, f.uz) - Math.PI / 2, sc))
        // lintel over the shops
        facade.push(box(Math.min(f.len * 0.96, f.len), 0.28, 0.26, (f.ax + f.bx) / 2 + f.nx * 0.12, 2.95, (f.az + f.bz) / 2 + f.nz * 0.12, Math.atan2(f.ux, f.uz) - Math.PI / 2, '#E4DCCB'))
        for (let fl = 1; fl < floors; fl++) {
          const y = fl * 3.2
          if (y + 1.9 > b.h) break
          // window sill / chajja
          facade.push(box(f.len * 0.9, 0.12, 0.4, (f.ax + f.bx) / 2 + f.nx * 0.2, y + 2.05, (f.az + f.bz) / 2 + f.nz * 0.2, Math.atan2(f.ux, f.uz) - Math.PI / 2, '#E7DFCE'))
          // balcony on some floors of the taller blocks
          if (b.h >= 9.4 && (seed + fl) % 3 === 0) {
            const bl = Math.min(f.len * 0.62, 5.2)
            facade.push(box(bl, 0.14, 0.95, (f.ax + f.bx) / 2 + f.nx * 0.5, y + 0.06, (f.az + f.bz) / 2 + f.nz * 0.5, Math.atan2(f.ux, f.uz) - Math.PI / 2, '#D5CDBC'))
            const railY = y + 0.55
            facade.push(box(bl, 0.07, 0.07, (f.ax + f.bx) / 2 + f.nx * 0.95, railY + 0.5, (f.az + f.bz) / 2 + f.nz * 0.95, Math.atan2(f.ux, f.uz) - Math.PI / 2, '#2E3A42'))
            for (let k = -2; k <= 2; k++) {
              const off = (k / 2) * (bl / 2 - 0.2)
              facade.push(box(0.06, 0.95, 0.06, (f.ax + f.bx) / 2 + f.ux * off + f.nx * 0.95, y + 0.5, (f.az + f.bz) / 2 + f.uz * off + f.nz * 0.95, 0, '#2E3A42'))
            }
          }
          if ((seed + fl * 7) % 4 === 0) {
            const off = (((seed + fl) % 5) - 2) * (f.len / 9)
            facade.push(box(0.78, 0.52, 0.46, (f.ax + f.bx) / 2 + f.ux * off + f.nx * 0.34, y + 1.5, (f.az + f.bz) / 2 + f.uz * off + f.nz * 0.34, Math.atan2(f.ux, f.uz) - Math.PI / 2, '#C9C7C0'))
          }
        }
      }
      // stair head / lift room on the roof
      if (b.h >= 6.2) {
        const wc = WALL[seed % WALL.length]
        const shx = cx + (seed % 5 - 2) * 0.6
        const shz = cz + (seed % 3 - 1) * 0.6
        if (inPoly(shx, shz, b.p)) facade.push(box(2.5, 2.3, 2.2, shx, b.h + 1.15, shz, ((seed % 4) * Math.PI) / 2, wc))
      }
    })

    // ---- footpaths along the zone's roads
    const walk: THREE.BufferGeometry[] = []
    for (const r of data.roads) {
      if (!DRIVABLE.includes(r.k) || r.w < 5.5) continue
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1]
        const [bx, bz] = r.p[i]
        if (!inZone(ax, az) && !inZone(bx, bz)) continue
        const L = Math.hypot(bx - ax, bz - az)
        if (L < 2) continue
        const ux = (bx - ax) / L
        const uz = (bz - az) / L
        const off = r.w / 2 + 1.75
        for (const sg of [1, -1]) {
          walk.push(ribbon([[ax - uz * off * sg, az + ux * off * sg], [bx - uz * off * sg, bz + ux * off * sg]], 3.1, 0.115))
        }
      }
    }

    // ---- road paint: zebra crossings at the zone junctions
    const paint: THREE.BufferGeometry[] = []
    const junc = new Map<string, { x: number; z: number; arms: { ux: number; uz: number; w: number; reach: number }[] }>()
    for (const s of roadSegs) {
      const add = (x: number, z: number, dx: number, dz: number) => {
        const L = Math.hypot(dx, dz)
        if (L < 1) return
        const key = x.toFixed(1) + '_' + z.toFixed(1)
        const nd = junc.get(key) ?? { x, z, arms: [] }
        nd.arms.push({ ux: dx / L, uz: dz / L, w: s.w, reach: L })
        junc.set(key, nd)
      }
      add(s.ax, s.az, s.bx - s.ax, s.bz - s.az)
      add(s.bx, s.bz, s.ax - s.bx, s.az - s.bz)
    }
    const WHITE = new THREE.Color('#E8E4DA')
    let junctions = 0
    for (const nd of junc.values()) {
      if (nd.arms.length < 3) continue
      if (junctions > 14) break
      junctions++
      for (const a of nd.arms) {
        if (a.reach < 11) continue
        const cx = -a.uz
        const cz = a.ux
        const hw = a.w / 2
        for (let st = 5.4; st <= 9.4; st += 1.35) {
          const zx = nd.x + a.ux * st
          const zz = nd.z + a.uz * st
          const geo = ribbon([[zx - cx * hw, zz - cz * hw], [zx + cx * hw, zz + cz * hw]], 0.72, 0.09)
          paint.push(tint(geo, WHITE))
        }
      }
    }

    // ---- street lamps, bins, bus shelters, autos
    const poles: THREE.BufferGeometry[] = []
    const heads: THREE.BufferGeometry[] = []
    const metal = '#3A3D42'
    let lampN = 0
    for (const r of data.roads) {
      if (!['primary', 'secondary', 'tertiary'].includes(r.k)) continue
      let acc = 24
      for (let i = 1; i < r.p.length; i++) {
        const [ax, az] = r.p[i - 1]
        const [bx, bz] = r.p[i]
        if (!inZone(ax, az) && !inZone(bx, bz)) continue
        const L = Math.hypot(bx - ax, bz - az)
        if (L < 0.5) continue
        const ux = (bx - ax) / L
        const uz = (bz - az) / L
        for (let t = 0; t < L; t += 1) {
          acc += 1
          if (acc < 32) continue
          acc = 0
          lampN++
          const side = lampN % 2 ? 1 : -1
          const off = r.w / 2 + 1.1
          const x = ax + ux * t - uz * off * side
          const z = az + uz * t + ux * off * side
          if (!inZone(x, z)) continue
          poles.push(cyl(0.09, 0.12, 7.4, 7, x, 3.7, z, metal))
          poles.push(box(1.9, 0.1, 0.12, x - uz * side * 0.95, 7.35, z + ux * side * 0.95, Math.atan2(ux, uz) + Math.PI / 2, metal))
          heads.push(box(0.55, 0.16, 0.3, x - uz * side * 1.85, 7.28, z + ux * side * 1.85, Math.atan2(ux, uz) + Math.PI / 2, '#F2E6C8'))
        }
      }
    }
    // bus shelters on RTC Complex Road, facing the terminal
    for (const [sx, sz] of [[40, 640], [110, 640]] as [number, number][]) {
      poles.push(box(0.14, 2.6, 0.14, sx - 3.4, 1.3, sz, 0, metal))
      poles.push(box(0.14, 2.6, 0.14, sx + 3.4, 1.3, sz, 0, metal))
      poles.push(box(0.14, 2.6, 0.14, sx, 1.3, sz, 0, metal))
      poles.push(box(8.2, 0.16, 2.1, sx, 2.66, sz, 0, '#5A6470'))
      poles.push(box(6.6, 0.5, 0.5, sx, 0.55, sz + 0.5, 0, '#8A6A3A'))
      poles.push(box(7.4, 1.5, 0.1, sx, 1.5, sz - 1.0, 0, '#7A8794'))
    }
    // parked autos by the terminal
    for (let i = 0; i < 5; i++) {
      const ax = tx0 - 16 - (i % 3) * 4.5
      const az = tz0 + 8 + Math.floor(i / 3) * 5
      poles.push(box(1.35, 1.15, 2.5, ax, 0.75, az, 0, '#E8C22E'))
      poles.push(box(1.3, 0.85, 1.5, ax, 1.6, az - 0.35, 0, '#1E2A32'))
    }

    // ---- Diamond Park: hedge, paths, fountain, benches, lamps, gate
    const parkGreen: THREE.BufferGeometry[] = []
    const parkPave: THREE.BufferGeometry[] = []
    const parkStone: THREE.BufferGeometry[] = []
    if (zone.park && zone.park.length > 2) {
      const P = zone.park
      for (let k = 0; k < P.length; k++) {
        const [ax, az] = P[k]
        const [bx, bz] = P[(k + 1) % P.length]
        const L = Math.hypot(bx - ax, bz - az)
        if (L < 1) continue
        parkGreen.push(box(L, 1.15, 0.95, (ax + bx) / 2, 0.58, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), '#3E6B33'))
      }
      const [pcx, pcz] = parkC
      parkPave.push(ribbon([[pcx - 40, pcz], [pcx + 40, pcz]], 3.0, 0.14))
      parkPave.push(ribbon([[pcx, pcz - 34], [pcx, pcz + 34]], 3.0, 0.14))
      // fountain at the centre
      parkStone.push(cyl(3.4, 3.6, 0.75, 16, pcx, 0.38, pcz, '#CFC7B4'))
      parkStone.push(cyl(2.9, 2.9, 0.12, 16, pcx, 0.66, pcz, '#4FB0D0'))
      parkStone.push(cyl(0.35, 0.5, 2.1, 10, pcx, 1.6, pcz, '#CFC7B4'))
      parkStone.push(cyl(1.2, 1.2, 0.16, 12, pcx, 2.7, pcz, '#CFC7B4'))
      // benches around the paths
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2
        const bx = pcx + Math.cos(a) * 13
        const bz = pcz + Math.sin(a) * 13
        if (!inPoly(bx, bz, P)) continue
        parkStone.push(box(1.9, 0.1, 0.5, bx, 0.5, bz, -a, '#8A6A3A'))
        parkStone.push(box(0.12, 0.5, 0.5, bx - Math.cos(a) * 0.8, 0.25, bz - Math.sin(a) * 0.8, -a, '#5A4A32'))
        parkStone.push(box(0.12, 0.5, 0.5, bx + Math.cos(a) * 0.8, 0.25, bz + Math.sin(a) * 0.8, -a, '#5A4A32'))
      }
      // park lamps
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.4
        const lx = pcx + Math.cos(a) * 22
        const lz = pcz + Math.sin(a) * 22
        if (!inPoly(lx, lz, P)) continue
        poles.push(cyl(0.08, 0.1, 3.4, 6, lx, 1.7, lz, '#2E3A42'))
        heads.push(box(0.4, 0.22, 0.4, lx, 3.5, lz, 0, '#F7E6B8'))
      }
      // gate pillars and arch
      const gf = zone.gate.face
      const gx = zone.gate.x
      const gz = zone.gate.z
      const gpx = Math.cos(gf)
      const gpz = -Math.sin(gf)
      for (const sd of [1, -1]) {
        parkStone.push(box(1.1, 4.0, 1.1, gx + gpx * 3.0 * sd, 2.0, gz + gpz * 3.0 * sd, gf, '#D9D2BE'))
        parkStone.push(box(1.4, 0.25, 1.4, gx + gpx * 3.0 * sd, 4.1, gz + gpz * 3.0 * sd, gf, '#B9B09A'))
      }
      parkStone.push(box(7.4, 0.32, 0.5, gx, 4.9, gz, gf, '#B9B09A'))
    }

    // ---- RTC Complex: the OSM footprints already carry the terminal's platform buildings, so the
    // forecourt gets bay markings, standing buses, queue rails and the station board.
    const term: THREE.BufferGeometry[] = []
    const bayLines: THREE.BufferGeometry[] = []
    for (let x = tx0 + 8; x < tx1 - 4; x += 12) {
      bayLines.push(tint(ribbon([[x, tz0 - 13], [x, tz0 + 2]], 0.22, 0.09), WHITE))
    }
    // Standing on the open stretch of apron in front of the terminal, clear of the platform footprints.
    const buses: [number, number][] = [
      [300, 566],
      [318, 566],
      [336, 566],
    ]
    buses.forEach(([bx, bz], i) => {
      const busC = i % 3 === 0 ? '#C8372D' : i % 3 === 1 ? '#2E6EA6' : '#C86A1E'
      term.push(box(10.4, 2.6, 2.5, bx, 1.55, bz, 0, busC))
      term.push(box(9.4, 0.95, 2.56, bx, 2.35, bz, 0, '#1E2A32'))
      term.push(box(10.2, 0.18, 2.4, bx, 2.95, bz, 0, '#E8E4DA'))
      for (const dx of [-3.6, 3.6]) {
        for (const dz of [-1.2, 1.2]) term.push(cyl(0.5, 0.5, 0.3, 10, bx + dx, 0.5, bz + dz, '#1A1A1E'))
      }
    })
    for (let i = 0; i < 5; i++) {
      const qx = tx0 + 10 + i * 5
      term.push(cyl(0.05, 0.06, 1.0, 6, qx, 0.5, tz0 - 3.4, '#8E959C'))
      term.push(box(5, 0.06, 0.06, qx + 2.5, 0.95, tz0 - 3.4, 0, '#8E959C'))
    }

    // ---- atlas textures (client only)
    const atlases: THREE.CanvasTexture[] = []
    const nAtlas = Math.max(1, Math.ceil(specs.length / PER_ATLAS))
    for (let a = 0; a < nAtlas; a++) {
      const c = document.createElement('canvas')
      c.width = ATLAS_COLS * CELL_W
      c.height = ATLAS_ROWS * CELL_H
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#101318'
      ctx.fillRect(0, 0, c.width, c.height)
      for (let i = 0; i < PER_ATLAS; i++) {
        const spec = specs[a * PER_ATLAS + i]
        if (!spec) break
        const cx = (i % ATLAS_COLS) * CELL_W
        const cy = Math.floor(i / ATLAS_COLS) * CELL_H
        drawCell(ctx, cx, cy, spec)
      }
      const t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      t.anisotropy = 4
      atlases.push(t)
    }

    const signGeos = atlases.map((_, a) => signGeometry(placements.filter((p) => Math.floor(p.spec / PER_ATLAS) === a), a, ATLAS_COLS))

    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('zonedebug')) {
      console.log('[zone] signs', placements.length, 'atlases', atlases.length, 'fronts', byFront.size, 'facadeBoxes', facade.length, 'pois', zone.pois.length, 'term', term.length, 'flippedFronts', flipped)
    }
    return {
      signs: signGeos,
      atlases,
      backs: backs.length ? joinColored(backs) : null,
      facade: facade.length ? joinColored(facade) : null,
      walk: walk.length ? merged(walk) : null,
      walkMat: texFlat('concrete_pavement_02', '#C9BC9E', 0, 3),
      paint: paint.length ? joinColored(paint) : null,
      poles: poles.length ? joinColored(poles) : null,
      heads: heads.length ? joinColored(heads) : null,
      parkGreen: parkGreen.length ? joinColored(parkGreen) : null,
      parkPave: parkPave.length ? merged(parkPave) : null,
      parkStone: parkStone.length ? joinColored(parkStone) : null,
      term: term.length ? joinColored(term) : null,
      bayLines: bayLines.length ? joinColored(bayLines) : null,
      counts: { signs: placements.length, fronts: byFront.size, specs: specs.length },
    }
  }, [data, zone])

  const signMats = useMemo(
    () =>
      g.atlases.map(
        (t) =>
          new THREE.MeshStandardMaterial({
            map: t,
            emissiveMap: t,
            emissive: new THREE.Color('#FFFFFF'),
            emissiveIntensity: 0.1,
            roughness: 0.72,
            metalness: 0.05,
            side: THREE.FrontSide,
          }),
      ),
    [g.atlases],
  )
  const headMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#F2E6C8', emissive: new THREE.Color('#FFE3A8'), emissiveIntensity: 0.05, roughness: 0.6 }), [])
  const vc = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }), [])

  useFrame(() => {
    const on = lights.value
    for (const m of signMats) m.emissiveIntensity = 0.1 + on * 1.15
    headMat.emissiveIntensity = 0.05 + on * 2.4
  })

  return (
    <group>
      {g.walk && <mesh geometry={g.walk} material={g.walkMat} receiveShadow />}
      {g.bayLines && <mesh geometry={g.bayLines} material={vc} />}
      {g.paint && <mesh geometry={g.paint} material={vc} />}
      {g.facade && <mesh geometry={g.facade} material={vc} castShadow receiveShadow />}
      {g.backs && <mesh geometry={g.backs} material={vc} castShadow />}
      {g.poles && <mesh geometry={g.poles} material={vc} castShadow />}
      {g.heads && <mesh geometry={g.heads} material={headMat} />}
      {g.parkGreen && <mesh geometry={g.parkGreen} material={vc} castShadow receiveShadow />}
      {g.parkPave && <mesh geometry={g.parkPave} material={flat('#D8D2C0', 2)} receiveShadow />}
      {g.parkStone && <mesh geometry={g.parkStone} material={vc} castShadow receiveShadow />}
      {g.term && <mesh geometry={g.term} material={vc} castShadow receiveShadow frustumCulled={false} />}
      {g.signs.map((geo, i) => (
        <mesh key={i} geometry={geo} material={signMats[i]} />
      ))}
    </group>
  )
}

export default ZoneDetail
