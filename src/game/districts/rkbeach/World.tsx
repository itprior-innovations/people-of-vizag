'use client'

import * as THREE from 'three'
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'

const seaTime = { value: 0 }
// the scene's own haze colour, so the water's horizon dissolves into the same sky the rest of the
// district fades into instead of ending in a dark band against a pale one
const seaHaze = { value: new THREE.Color('#c9c8ce') }
import { C, UI } from '@/lib/palette'
import { BASE } from '../../layout'
import { lights, mat, texMat } from '../../materials'
import massingRaw from './massing.json'
import { LoveVizag } from './LoveVizag'
import { cyl, plane, rbox, sphere } from '../../geometry'
import { asphaltTex, paverTex, repeated, rng } from '../../textures'
import { daylight } from '../../scene/time'
import { Horizon } from './Horizon'
import { FarShore } from './FarShore'
import { SEA_REACH } from './sea'
import { Box, Cyl, Sign } from '../../world/kit'
import { Building } from '../../world/Building'
import { Bench, Railing } from '../../world/Park'
import { Scooter } from '../../world/Props'
import { Pedestrians } from './Pedestrians'
import { ShopUnit } from '../../world/ShopRow'
import { Background } from '../../world/Background'
import { StaticMerge } from '../../world/StaticMerge'
import { Portal } from '../../world/Portal'
import { AREAS, BUILDINGS, COAST, PALMS, POIS, PORTAL, ROADS, SUB, roadZ, type V2 } from './osm'
import { FRONTAGE_OSM, HEIGHT_AUDIT, LANE, MEDIAN, FOOTPATH, ROAD_LINE } from './frontage'
import { FrontageRow } from './Frontage'

const EXT = 120
const SEA = '#2E7EA6'
const SEA_FAR = '#256B93'
const SAND = '#E7D5A8'

/** Sand: a canvas of warm grains, drawn at runtime like every other texture here. */

/** Phase timing for the ready-time investigation. Every entry is one construction step and the
 *  milliseconds it took, read after the scene is ready. No profile reading, no inference. */
function phase(n: string, t0: number, extra?: Record<string, number>) {
  try {
    const W = window as unknown as { __phase?: unknown[] }
    ;(W.__phase ??= []).push({ n, ms: Math.round(performance.now() - t0), ...extra })
  } catch {}
}

function sandTex() {
  const __t = performance.now()
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = SAND
  g.fillRect(0, 0, 256, 256)
  const r = rng(909)
  // grain: the nearest two or three metres are the one place on a beach where grain should be
  // obvious, so the specks are bigger and stronger than the distance view needs, and there are
  // pebbles among them. Contrast is what makes it survive bilinear filtering up close.
  for (let i = 0; i < 7000; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,246,220,0.22)' : 'rgba(170,140,90,0.17)'
    const s2 = 1.1 + r() * 1.7
    g.fillRect(r() * 256, r() * 256, s2, s2)
  }
  for (let i = 0; i < 90; i++) {
    const dark = r() > 0.45
    g.fillStyle = dark ? 'rgba(120,96,58,0.30)' : 'rgba(255,250,232,0.26)'
    const s2 = 1.6 + r() * 1.1
    g.beginPath()
    g.ellipse(r() * 256, r() * 256, s2, s2 * (0.6 + r() * 0.5), r() * 3.14, 0, Math.PI * 2)
    g.fill()
  }
  // broad patches first: at ten metres a grain is smaller than a pixel, so without something
  // this size the beach reads as a flat ramp of colour
  for (let i = 0; i < 26; i++) {
    const x = r() * 256
    const y = r() * 256
    const rad = 18 + r() * 46
    const grd = g.createRadialGradient(x, y, 0, x, y, rad)
    const warm = r() > 0.5
    grd.addColorStop(0, warm ? 'rgba(255,244,214,0.10)' : 'rgba(166,136,88,0.10)')
    grd.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = grd
    g.beginPath()
    g.arc(x, y, rad, 0, Math.PI * 2)
    g.fill()
  }
  // wind ripples: one direction and one period (34 px is about 1.9 m at the 14 m repeat), each a
  // crest with a shadow under it. Two overlapping wobbly sets read as scuffs; a ridge with a
  // shadow reads as sand, and the period is what gives the near field its scale.
  let y = 0
  let k = 0
  while (y < 256) {
    // one axis, but the spacing and the angle drift from ridge to ridge the way real ripples do;
    // dead-even spacing across the whole tile reads as a ploughed field
    const tilt = (((k * 7) % 5) - 2) * 0.8
    const bow = (k % 2 ? 1 : -1) * (1.5 + (k % 3))
    for (const [dy, w, col] of [[0, 5, 'rgba(186,155,104,0.30)'], [-5, 3, 'rgba(255,247,224,0.22)']] as [number, number, string][]) {
      g.strokeStyle = col
      g.lineWidth = w
      g.beginPath()
      for (let x = 0; x <= 256; x += 8) {
        const u = x / 256
        g.lineTo(x, y + dy + Math.sin(x / 60 + k) * 1.6 + u * bow + u * tilt * 4)
      }
      g.stroke()
    }
    y += 26 + ((k * 13) % 9)
    k++
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  phase('tex:sandTex', __t)
  return t
}

function slab(x0: number, x1: number, z0: number, z1: number, m: THREE.Material, y = BASE) {
  return <mesh geometry={rbox(x1 - x0, y, z1 - z0, 0.03)} material={m} position={[(x0 + x1) / 2, y / 2, (z0 + z1) / 2]} receiveShadow />
}

/**
 * A coconut palm crown: nine fronds, each a rachis that arcs out and droops with leaflets hanging
 * off both sides, shortening toward the tip. One geometry shared by every palm in the district.
 */
function crownGeometry(): THREE.BufferGeometry {
  const pos: number[] = []
  const tri = (a: number[], b: number[], c: number[]) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
  const FRONDS = 13
  const SEG = 16
  for (let f = 0; f < FRONDS; f++) {
    const az = (f / FRONDS) * Math.PI * 2 + (f % 3) * 0.11
    const ca = Math.cos(az)
    const sa = Math.sin(az)
    const L = 3.2 + ((f * 5) % 7) * 0.13
    const lift = 1.35 + ((f * 3) % 5) * 0.06
    const fall = 2.4 + ((f * 2) % 4) * 0.12
    // The spine leaves the crown at about fifty degrees, arches over the top of the arc and then
    // hangs: a coconut frond is not a spoke. The blade hangs below the rib on both sides, and its
    // edge steps in and out every segment so the silhouette reads as leaflets rather than a strip.
    const at = (t: number, side: number, edge: boolean): number[] => {
      const r = t * L
      const y = lift * t - fall * t * t * t - (edge ? 0.16 + 0.22 * t : 0)
      const w = edge ? 0.34 * Math.sin(Math.PI * Math.pow(t, 0.62)) * (1 + 0.22 * ((Math.round(t * SEG) % 2) * 2 - 1)) : 0
      return [r * ca - side * w * sa, y, r * sa + side * w * ca]
    }
    for (let i = 1; i <= SEG; i++) {
      const t0 = (i - 1) / SEG
      const t1 = i / SEG
      for (const side of [-1, 1]) {
        tri(at(t0, 0, false), at(t0, side, true), at(t1, side, true))
        tri(at(t0, 0, false), at(t1, side, true), at(t1, 0, false))
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

/** A coconut palm: leaning trunk, a crown of drooping fronds, two coconuts. */
function PalmTree({ p, s = 1, seed }: { p: [number, number, number]; s?: number; seed: number }) {
  const { nutG, nutM, crown, leafM } = useMemo(() => {
    const leaf = mat(C.LEAF_MID, { rough: 0.92, grade: false })
    leaf.side = THREE.DoubleSide
    return { nutG: sphere(0.17, 8, 6), nutM: mat('#7A5A38', { rough: 0.85 }), crown: crownGeometry(), leafM: leaf }
  }, [])
  const r = rng(seed)
  const lean = (r() - 0.5) * 0.3
  const yaw = r() * Math.PI * 2
  return (
    <group position={p} scale={s} rotation={[0, yaw, 0]}>
      <group rotation={[lean, 0, lean * 0.7]}>
        <Cyl rt={0.13} rb={0.22} h={4.8} p={[0, 2.4, 0]} c={C.TRUNK} rough={0.9} seg={7} />
        {/* leaf scars: a palm trunk is ringed, and a bare taper reads as a lamppost */}
        {[0.9, 1.7, 2.5, 3.3, 4.0, 4.5].map((ry, i) => (
          <Cyl key={i} rt={0.152 - i * 0.006} rb={0.158 - i * 0.006} h={0.075} p={[0, ry, 0]} c={C.TRUNK} rough={0.98} seg={7} grade={false} />
        ))}
        <group position={[0, 4.75, 0]} rotation={[0, r() * Math.PI * 2, 0]} scale={[0.9 + r() * 0.25, 0.9 + r() * 0.2, 0.9 + r() * 0.25]}>
          <mesh geometry={crown} material={leafM} castShadow />
          <mesh geometry={nutG} material={nutM} position={[0.2, -0.12, 0.1]} />
          <mesh geometry={nutG} material={nutM} position={[-0.16, -0.14, -0.08]} />
        </group>
      </group>
    </group>
  )
}

/** INS Kursura (S20) — the submarine museum beached on RK Beach sand. */
function Submarine() {
  const { x, z, len, r: R, rot } = SUB
  const HULL = '#3B434C'
  const m = useMemo(
    () => ({
      // sheen on the flank, not just the shoulder: the environment's sky band lands here
      hull: Object.assign(mat(HULL, { rough: 0.28, metal: 0.18 }), { envMapIntensity: 1.0 }),
      // the casing is a separate painted surface on top of the boat, a clear value step from the hull
      casing: mat('#39414A', { rough: 0.46, metal: 0.08 }),
      seam: mat('#0D0F12', { rough: 0.45, metal: 0.2 }),
      seamLight: mat('#4A525C', { rough: 0.3, metal: 0.25 }),
      dark: mat('#4A525C', { rough: 0.6, metal: 0.08 }),
      bridge: mat('#20242A', { rough: 0.8 }),
      plinth: mat(C.CONCRETE_AGED, { rough: 0.9 }),
      hullG: cyl(R, R, len - 2 * R, 48),
      capG: sphere(R, 30, 20),
    }),
    [R, len],
  )
  const hy = R + 1.1 // hull centre height on its plinths
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      {/* hull along X, with bow and stern caps */}
      <mesh geometry={m.hullG} material={m.hull} rotation={[0, 0, Math.PI / 2]} position={[0, hy, 0]} castShadow receiveShadow />
      <mesh geometry={m.capG} material={m.hull} position={[(len - 2 * R) / 2, hy, 0]} scale={[1.5, 1, 1]} castShadow />
      <mesh geometry={m.capG} material={m.hull} position={[-(len - 2 * R) / 2, hy, 0]} scale={[1.5, 1, 1]} castShadow />
      {/* plate seams: longitudinal weld lines, tangent to the hull so they hug it the full length */}
      {[22, -22, 58, -58, 86, -86].map((deg) => {
        const t = (deg * Math.PI) / 180
        return (
          <group key={`seam${deg}`}>
            <Box s={[len - 2 * R + 3, 0.09, 0.17]} p={[0, hy + R * Math.cos(t), R * Math.sin(t)]} r={[t, 0, 0]} material={m.seam} shadow={false} />
            {/* the bead above each weld catches the light, which is what carries the line at
                distance; the dark groove alone disappears into the hull by about 40 m */}
            <Box
              s={[len - 2 * R + 3, 0.03, 0.05]}
              p={[0, hy + (R + 0.09) * Math.cos(t), (R + 0.09) * Math.sin(t)]}
              r={[t, 0, 0]}
              material={m.seamLight}
              shadow={false}
            />
          </group>
        )
      })}
      {/* deck casing: the flat walking deck along the spine, with its edge lip */}
      <Box s={[len - 17, 0.26, 1.9]} p={[0.5, hy + R - 0.04, 0]} material={m.casing} />
      <Box s={[len - 17, 0.12, 2.15]} p={[0.5, hy + R - 0.18, 0]} material={m.dark} />
      {/* deck rails: one continuous top rail each side of the casing */}
      {[-1, 1].map((sgn) => (
        <Box key={`rail${sgn}`} s={[len - 22, 0.07, 0.07]} p={[0.5, hy + R + 0.72, sgn * 0.9]} material={m.dark} shadow={false} />
      ))}
      {[-1, 1].map((sgn) =>
        Array.from({ length: 10 }, (_, i) => {
          const px = -33 + i * 7.3
          return (
            <Box
              key={`stan${sgn}-${i}`}
              s={[0.06, 0.6, 0.06]}
              p={[px, hy + R + 0.42, sgn * 0.9]}
              material={m.dark}
              shadow={false}
            />
          )
        }),
      )}
      {/* the sail: a fin forward of centre, bridge fairing on top, bridge opening in it.
          4.5 m above the deck casing, measured off a broadside photograph of the boat as she sits
          (sail top to deck line 207 px, hull crown to keel 365 px at the same station, so the sail is
          0.57 of the 8.0 m hull diameter). The old 2.4 m box put the top 2.2 m above the crown, which
          read as a hump on a long dark line rather than a sail, and gave the hull no vertical at all. */}
      <Box s={[5.4, 4.7, 1.55]} p={[-2.2, hy + R + 2.15, 0]} material={m.dark} radius={0.3} />
      <Box s={[3.3, 0.9, 1.3]} p={[-2.6, hy + R + 4.05, 0]} material={m.dark} radius={0.25} />
      <Box s={[1.5, 0.6, 1.5]} p={[-0.85, hy + R + 3.6, 0]} material={m.bridge} />
      {/* periscopes and snorkel, standing clear of the sail top instead of inside it */}
      <Cyl rt={0.07} rb={0.07} h={2.0} p={[-3.3, hy + R + 5.5, 0]} c={C.STEEL} metal={0.6} rough={0.4} grade={false} />
      <Cyl rt={0.06} rb={0.06} h={1.5} p={[-2.2, hy + R + 5.25, 0]} c={C.STEEL} metal={0.6} rough={0.4} grade={false} />
      <Cyl rt={0.09} rb={0.09} h={1.1} p={[-1.4, hy + R + 5.05, 0]} c={C.STEEL} metal={0.6} rough={0.4} grade={false} />
      {/* stern planes + rudder */}
      <Box s={[2.6, 0.18, 5.6]} p={[-len / 2 + 2.2, hy - 0.4, 0]} material={m.dark} />
      <Box s={[2.2, 3.2, 0.18]} p={[-len / 2 + 1.6, hy + 0.6, 0]} material={m.dark} />
      {/* three shafts and propellers, as she sits */}
      {[-0.78, 0, 0.78].map((pz) => (
        <group key={`prop${pz}`}>
          <Cyl rt={0.16} rb={0.16} h={1.5} p={[-len / 2 + 1.4, hy - 0.55, pz]} r={[0, 0, Math.PI / 2]} c={'#8C6B3F'} metal={0.5} rough={0.5} grade={false} shadow={false} />
          <Cyl rt={0.82} rb={0.82} h={0.1} p={[-len / 2 + 0.72, hy - 0.55, pz]} r={[0, 0, Math.PI / 2]} c={'#8C6B3F'} metal={0.5} rough={0.5} grade={false} seg={5} shadow={false} />
        </group>
      ))}
      {/* bow planes */}
      <Box s={[2.0, 0.16, 4.6]} p={[len / 2 - 3.4, hy + 0.2, 0]} material={m.dark} />
      {/* keel blocks: a run the length of the hull, tall enough to grip its curve rather than
          touch it at a tangent line (which is what made the boat read as hovering) */}
      {[-40, -34.4, -25.8, -17.2, -8.6, 0, 8.6, 17.2, 25.8, 34.4, 40].map((px) => (
        <Box key={px} s={[6.0, 1.5, 5.6]} p={[px, 0.75, 0]} material={m.plinth} />
      ))}
      {/* museum sign on two posts, facing the promenade (−Z) */}
      <group position={[-8, 0, -6]} rotation={[0, Math.PI, 0]}>
        <Cyl rt={0.06} rb={0.06} h={2.0} p={[-1.6, 1.0, 0]} c={C.GRILLE} grade={false} />
        <Cyl rt={0.06} rb={0.06} h={2.0} p={[1.6, 1.0, 0]} c={C.GRILLE} grade={false} />
        <Sign
          p={[0, 2.1, 0]}
          w={4.2}
          h={1.0}
          spec={{ title: 'INS KURSURA', kn: 'ఐఎన్ఎస్ కుర్సురా', sub: 'SUBMARINE MUSEUM · OPEN 2–8 PM', bg: '#1F3A5F', fg: '#FFF6E5' }}
          frame={C.STEEL}
        />
      </group>
    </group>
  )
}


// ---------- OSM-driven world -------------------------------------------------

function windowTex() {
  const __t = performance.now()
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#FFFFFF'
  g.fillRect(0, 0, 128, 128)
  g.fillStyle = 'rgba(0,0,0,0.10)'
  g.fillRect(0, 118, 128, 10) // floor band
  g.fillStyle = '#3B5568'
  g.fillRect(34, 26, 60, 62) // window
  g.fillStyle = 'rgba(255,255,255,0.35)'
  g.fillRect(34, 26, 60, 14)
  g.fillStyle = 'rgba(0,0,0,0.25)'
  g.fillRect(30, 20, 68, 6) // chajja
  g.fillRect(63, 26, 2, 62)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / 3.2, 1 / 3.2)
  t.anisotropy = 4
  phase('tex:windowTex', __t)
  return t
}

/** Facade map for the merged OSM walls: UVs are in metres, so one window bay every 3.6 m. */
function facadeMap() {
  const t = windowTex()
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / 3.6, 1 / 3.0)
  return t
}

function sandMap() {
  const t = sandTex()
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(1 / 14, 1 / 14)
  return t
}

const poly = (pts: V2[]) => new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))

/** Flat ribbon along a polyline. */
function ribbon(pts: V2[], w: number, y: number): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  const h = w / 2
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const dx = bx - ax
    const dz = bz - az
    const L = Math.hypot(dx, dz) || 1
    const nx = (-dz / L) * h
    const nz = (dx / L) * h
    const o = pos.length / 3
    pos.push(ax + nx, y, az + nz, ax - nx, y, az - nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz)
    idx.push(o, o + 2, o + 1, o + 2, o + 3, o + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** Continuous strip along a polyline with shared joints. u = metres/6 along, v across (0 = seaward, 1 = landward). */
function ribbonUV(pts: V2[], w: number, y: number, dz = 0): THREE.BufferGeometry {
  const q = pts.map(([x, z]) => [x, z + dz] as V2)
  const h = w / 2
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  let run = 0
  // Mitred offset: at a bend, offset along the average normal and stretch it by
  // 1/cos(half angle) so the strip keeps its width and the segments meet without a
  // wedge. Without that stretch the shoreline reads as a staircase of steps.
  const normalAt = (i: number): [number, number] => {
    const dir = (k: number): [number, number] => {
      const a = q[Math.max(0, k - 1)]
      const b = q[Math.min(q.length - 1, k + 1)]
      const dx = b[0] - a[0]
      const dzz = b[1] - a[1]
      const L = Math.hypot(dx, dzz) || 1
      return [-dzz / L, dx / L]
    }
    const [ax, az] = dir(i)
    const [bx, bz] = dir(Math.min(q.length - 1, i + 1))
    const [px, pz] = dir(Math.max(0, i - 1))
    const mx = ax + (i === 0 ? 0 : (bx + px) / 2 - ax) * 0.5
    const mz = az + (i === 0 ? 0 : (bz + pz) / 2 - az) * 0.5
    const L = Math.hypot(mx, mz) || 1
    const ux = mx / L
    const uz = mz / L
    const cos = Math.max(0.35, ux * ax + uz * az)
    return [(ux * h) / cos, (uz * h) / cos]
  }
  for (let i = 0; i < q.length; i++) {
    const [nx, nz] = normalAt(i)
    if (i > 0) run += Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1])
    pos.push(q[i][0] + nx, y, q[i][1] + nz, q[i][0] - nx, y, q[i][1] - nz)
    uv.push(run / 6, 0, run / 6, 1)
    if (i > 0) {
      const o = (i - 1) * 2
      idx.push(o, o + 2, o + 1, o + 2, o + 3, o + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/**
 * A pool of lamp light on the carriageway, as a texture rather than a painted stripe.
 *
 * The band was drawing all along: a top-down frame shows it as a solid white wash across the whole
 * road. At eye level that reads as a lighter road, not as light, which is why it took a plan view to
 * see it. A pool has a shape - brightest under the lamp, falling away across the lane and along the
 * run - so it is drawn as one: soft in both axes, warm, repeating every 24 m, which is about the
 * spacing the poles stand at on Beach Road (measured off Street View, 40 m, so one pool in three
 * repeats falls between poles and reads as spill).
 */
function poolTex() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')!
  const img = g.createImageData(128, 64)
  for (let y = 0; y < 64; y++) {
    const v = y / 63
    const across = Math.pow(1 - Math.abs(v * 2 - 1), 1.8)
    for (let x = 0; x < 128; x++) {
      const u = x / 127
      const along = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(u * Math.PI * 2), 1.7)
      const a = across * along
      const i = (y * 128 + x) * 4
      img.data[i] = 255
      img.data[i + 1] = 232
      img.data[i + 2] = 196
      img.data[i + 3] = Math.round(a * 255)
    }
  }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.ClampToEdgeWrapping
  // ribbonUV advances u by 6 m per tile, so a quarter tile puts one pool every 24 m
  t.repeat.set(0.25, 1)
  return t
}

/** Soft edge texture: across the strip (v) fades like foam, wet sand or shallows. */
function edgeTex(kind: 'foam' | 'wet' | 'shallow') {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')!
  const r = rng(kind.length * 77)
  const col = kind === 'foam' ? '255,252,245' : kind === 'wet' ? '120,98,64' : '120,200,210'
  // The profile runs ACROSS the strip, so it has to live on the texture's V axis:
  // uv.y is across the ribbon and uv.x is the distance along it. Drawing the
  // profile on X repeated it every six metres of coastline and that is what read
  // as a staircase of flat water quads.
  for (let y = 0; y < 64; y++) {
    const v = y / 63 // 0 seaward .. 1 landward
    let a = 0
    if (kind === 'foam') a = Math.exp(-Math.pow((v - 0.35) / 0.2, 2)) * 0.85
    // the wet band has to read from the air as well as from the sand: half-strength brown over pale
    // sand disappeared in the aerial, and wet sand is the band that tells you where the sea ends
    if (kind === 'wet') a = Math.pow(1 - v, 1.2) * 0.82
    if (kind === 'shallow') a = Math.pow(v, 1.5) * 0.55
    for (let x = 0; x < 128; x++) {
      const n = kind === 'foam' ? 0.55 + r() * 0.45 : kind === 'shallow' ? 1 : 0.85 + r() * 0.15
      g.fillStyle = `rgba(${col},${(a * n).toFixed(3)})`
      g.fillRect(x, y, 1, 1)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

const edgeMat = (kind: 'foam' | 'wet' | 'shallow', layer: number) =>
  new THREE.MeshBasicMaterial({ map: edgeTex(kind), transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })

/** Offset a polyline sideways: + is landward on Beach Road, - is the sea side. */
function offsetLine(pts: V2[], d: number): V2[] {
  const out: V2[] = []
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(pts.length - 1, i + 1)]
    const dx = b[0] - a[0]
    const dz = b[1] - a[1]
    const L = Math.hypot(dx, dz) || 1
    out.push([pts[i][0] + (dz / L) * d, pts[i][1] - (dx / L) * d])
  }
  return out
}

/** Arc-length slice of a polyline: the part between s0 and s1 metres from its start. */
function arcSlice(pts: V2[], s0: number, s1: number): V2[] {
  const out: V2[] = []
  let run = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-4) continue
    const a0 = run
    const a1 = run + L
    run = a1
    if (a1 <= s0 || a0 >= s1) continue
    const t0 = Math.max(0, (s0 - a0) / L)
    const t1 = Math.min(1, (s1 - a0) / L)
    if (!out.length) out.push([ax + (bx - ax) * t0, az + (bz - az) * t0])
    out.push([ax + (bx - ax) * t1, az + (bz - az) * t1])
  }
  return out
}

/** Arc length of a polyline. */
function polyLen(pts: V2[]) {
  let n = 0
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  return n
}

/**
 * Painted kerb blocks. Beach Road paints its kerbs black and white in short blocks (2018 photographs
 * show black and yellow; every 2025 photograph is black and white, so the road was repainted), and from any
 * height it is the alternation that reads rather than either colour: a dashed line of warm paint
 * down both sides of the road. Two lists, so each colour is one merged mesh and one draw call.
 */
function kerbBlocks(pts: V2[], y0: number, h: number, seed = 1) {
  const a: THREE.BufferGeometry[] = []
  const b: THREE.BufferGeometry[] = []
  const len = polyLen(pts)
  const r = rng(seed)
  // A painted kerb is paint, not a texture: the blocks are roughly 0.6 m but never exactly, the gaps
  // drift, and a run stops where a shopfront pier or a gate breaks it. An identical block at an
  // identical pitch for 300 m is the one thing on this street that reads as wallpaper.
  let s = 0
  let k = 0
  while (s < len - 0.6) {
    const on = 0.5 + r() * 0.45
    const off = 0.3 + r() * 0.55
    if (r() < 0.07) {
      // a break in the run: a pier, a gate, a driveway mouth
      s += 1.6 + r() * 2.4
      continue
    }
    const seg = arcSlice(pts, s, s + on)
    // Paint on the vertical face of the kerb, not a ribbon lying on its top. A flat quad on a 13 cm
    // band reads as a loose tile from eye height while looking correct from above, which is exactly
    // how it was reported: right in plan, wrong at the kerb.
    if (seg.length >= 2) (k % 2 ? b : a).push(...wall(seg, h, 0.012, y0))
    s += on + off
    k++
  }
  return { a, b }
}

/** Arc length along a polyline of the point closest to a target, so a chainage can be placed on it. */
function arcNearest(pts: V2[], target: V2) {
  let best = Infinity
  let bestS = 0
  let run = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const dx = bx - ax
    const dz = bz - az
    const L2 = dx * dx + dz * dz
    const t = L2 ? Math.max(0, Math.min(1, ((target[0] - ax) * dx + (target[1] - az) * dz) / L2)) : 0
    const d = Math.hypot(ax + t * dx - target[0], az + t * dz - target[1])
    if (d < best) {
      best = d
      bestS = run + t * Math.sqrt(L2)
    }
    run += Math.sqrt(L2)
  }
  return bestS
}

/** A painted band on a wall face between two heights, with u running along the wall in metres. */
function bandQuads(pts: V2[], y0: number, y1: number, period: number) {
  const pos: number[] = []
  const uv: number[] = []
  let run = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-3) continue
    const u0 = run / period
    const u1 = (run + L) / period
    run += L
    pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az)
    uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  return g
}

/** The seawall's painted wave: a white band with a blue crest running along it, as the sea wall has. */
function waveTex() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = '#F2F2EE'
  g.fillRect(0, 0, 128, 64)
  g.fillStyle = '#1B4F9C'
  g.beginPath()
  g.moveTo(0, 64)
  for (let x = 0; x <= 128; x++) g.lineTo(x, 34 + Math.sin((x / 128) * Math.PI * 4) * 11)
  g.lineTo(128, 64)
  g.closePath()
  g.fill()
  const t = new THREE.CanvasTexture(c)
  t.wrapS = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** Panels along a run: alternating bays, so the wall reads as white and green panels under a cap. */
function panels(pts: V2[], h: number, w: number, step: number) {
  const white: THREE.BufferGeometry[] = []
  const green: THREE.BufferGeometry[] = []
  let n = 0
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-3) continue
    const bays = Math.max(1, Math.round(L / step))
    for (let k = 0; k < bays; k++) {
      const x0 = ax + ((bx - ax) * k) / bays
      const z0 = az + ((bz - az) * k) / bays
      const x1 = ax + ((bx - ax) * (k + 1)) / bays
      const z1 = az + ((bz - az) * (k + 1)) / bays
      const g = new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0) * 0.94, h, w)
      g.rotateY(-Math.atan2(z1 - z0, x1 - x0))
      g.translate((x0 + x1) / 2, h / 2, (z0 + z1) / 2)
      ;(n++ % 2 === 0 ? white : green).push(g)
    }
  }
  return { white, green }
}

/** Loose rock below a parapet: flattened boulders scattered over the sand side. */
function rubble(pts: V2[], spread: number): THREE.BufferGeometry[] {
  const r = rng(31)
  const out: THREE.BufferGeometry[] = []
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 0.5) continue
    const n = Math.ceil(L / 1.5)
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n
      const s = 0.3 + r() * 0.5
      const g = new THREE.SphereGeometry(s, 6, 4)
      g.scale(1, 0.55, 1)
      g.translate(ax + (bx - ax) * t + (r() - 0.5) * spread, s * 0.3, az + (bz - az) * t + (r() - 0.5) * spread)
      out.push(g)
    }
  }
  return out
}

/** A continuous low wall along a polyline: one box per segment, overlapped at the joints so corners close. */
function paintBays(pts: V2[], h: number, off: number, bay: number) {
  const white: THREE.BufferGeometry[] = []
  const green: THREE.BufferGeometry[] = []
  const reveal: THREE.BufferGeometry[] = []
  // Stations one bay apart, so a bay is a quad and the paint changes at a station and nowhere else.
  const st: { x: number; z: number }[] = []
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-4) continue
    const n = Math.max(1, Math.round(L / bay))
    for (let k = 0; k < n; k++) st.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n })
  }
  const last = pts[pts.length - 1]
  st.push({ x: last[0], z: last[1] })
  // The normal at a station is mitred from the line either side of it, so a bay on a curve meets its
  // neighbour along a shared edge instead of leaving a wedge that shows the wall body behind.
  const nx: number[] = []
  const nz: number[] = []
  for (let i = 0; i < st.length; i++) {
    const a = st[Math.max(0, i - 1)]
    const b = st[Math.min(st.length - 1, i + 1)]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const L = Math.hypot(dx, dz) || 1
    nx.push(dz / L)
    nz.push(-dx / L)
  }
  // A box per bay gives every bay two side faces, and on a curve those faces open at the joints and
  // catch the sun as a pale divider between two paints. Flat quads have no side faces at all.
  // A painted panel is not a painted plane: where two panels meet there is a joint, and the joint is a
  // shadow because the paint stops short and the surface steps back a centimetre and a half. The bays
  // therefore stop 1 cm short of every station and a dark strip fills the gap, recessed. This is not the
  // pale divider that came out earlier: that one stood proud and caught the sun, this one sits back.
  const REVEAL = 0.01
  const DEPTH = 0.015
  const q = (list: THREE.BufferGeometry[], a: number[], b: number[], height: number, outward: boolean) => {
    const g = new THREE.BufferGeometry()
    const v = outward
      ? [b[0], 0, b[1], a[0], 0, a[1], a[0], height, a[1], b[0], 0, b[1], a[0], height, a[1], b[0], height, b[1]]
      : [a[0], 0, a[1], b[0], 0, b[1], b[0], height, b[1], a[0], 0, a[1], b[0], height, b[1], a[0], height, a[1]]
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    g.computeVertexNormals()
    list.push(g)
  }
  for (let i = 0; i + 1 < st.length; i++) {
    const seg = Math.hypot(st[i + 1].x - st[i].x, st[i + 1].z - st[i].z) || 1
    const t0 = REVEAL / seg
    const t1 = 1 - REVEAL / seg
    const at = (t: number, side: number) => {
      const px = st[i].x + (st[i + 1].x - st[i].x) * t
      const pz = st[i].z + (st[i + 1].z - st[i].z) * t
      const mx = nx[i] + (nx[i + 1] - nx[i]) * t
      const mz = nz[i] + (nz[i + 1] - nz[i]) * t
      const L = Math.hypot(mx, mz) || 1
      return [px + (mx / L) * side, pz + (mz / L) * side]
    }
    q(i % 2 === 0 ? white : green, at(t0, off), at(t1, off), h, off > 0)
    if (i > 0) {
      const back = off - Math.sign(off) * DEPTH
      q(reveal, at(0, back - REVEAL / 2), at(0, back + REVEAL / 2), h, off > 0)
    }
  }
  return { white, green, reveal }
}

function wall(pts: V2[], h: number, w: number, y = 0): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const len = Math.hypot(bx - ax, bz - az)
    if (len < 0.05) continue
    const g = new THREE.BoxGeometry(len + w, h, w)
    g.rotateY(-Math.atan2(bz - az, bx - ax))
    g.translate((ax + bx) / 2, y + h / 2, (az + bz) / 2)
    out.push(g)
  }
  return out
}

/** A painted railing on top of a wall: a post every `pitch` metres, two rails between them. */
function rail(pts: V2[], y0: number, h: number, pitch: number): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = []
  const st: V2[] = []
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-3) continue
    const n = Math.max(1, Math.round(L / pitch))
    for (let k = 0; k < n; k++) st.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n])
  }
  st.push(pts[pts.length - 1])
  for (const [x, z] of st) {
    const g = new THREE.BoxGeometry(0.07, h, 0.07)
    g.translate(x, y0 + h / 2, z)
    out.push(g)
  }
  for (let i = 1; i < st.length; i++) {
    const [ax, az] = st[i - 1]
    const [bx, bz] = st[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 0.05) continue
    for (const ry of [y0 + h - 0.03, y0 + h * 0.55]) {
      const g = new THREE.BoxGeometry(L, 0.06, 0.05)
      g.rotateY(-Math.atan2(bz - az, bx - ax))
      g.translate((ax + bx) / 2, ry, (az + bz) / 2)
      out.push(g)
    }
  }
  return out
}

/** The lit kerb ribbon: fades in with the city clock, additive so overlapping runs add up. */
function LampLine({ geometry }: { geometry: THREE.BufferGeometry }) {
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: poolTex(),
        color: '#FFE3B0',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
      }),
    [],
  )
  const was = useRef(-1)
  useFrame(() => {
    const on = lights.value
    // QA: the value the lamp line is actually driven by, and the built geometry's own box, so "the
    // pools do not show" can be answered with numbers instead of another guess.
    if (typeof window !== 'undefined') {
      const w = window as unknown as { __lights?: number; __lampBox?: unknown }
      w.__lights = on
      ;(w as unknown as { __lampMat?: unknown }).__lampMat = { opacity: mat.opacity, visible: mat.visible, side: mat.side, transparent: mat.transparent, inScene: !!geometry.attributes.position, count: geometry.attributes.position?.count ?? 0 }
      if (!w.__lampBox) {
        geometry.computeBoundingBox()
        const b = geometry.boundingBox
        w.__lampBox = b ? { min: [b.min.x, b.min.y, b.min.z].map((v) => +v.toFixed(1)), max: [b.max.x, b.max.y, b.max.z].map((v) => +v.toFixed(1)), tris: (geometry.index?.count ?? 0) / 3 } : 'none'
      }
    }
    if (on === was.current) return
    was.current = on
    // 0.38, not 1: at full additive strength the band saturated to white and read as a painted road
    // rather than as light lying on it
    mat.opacity = on * 0.55
  })
  return <mesh geometry={geometry} material={mat} renderOrder={2} />
}

/**
 * Paint that reads after dark. The lamp line throws far more light onto the kerb paint and the seawall
 * band than the moon throws on the road, so a purely lit material leaves them black in a night frame:
 * the paint is there and invisible. A little emissive, turned on with the city clock, is what makes a
 * yellow kerb block read as a yellow kerb block at 21:00 and an ordinary painted one at 15:00.
 */
function NightGlow({ mats }: { mats: [THREE.MeshStandardMaterial, number][] }) {
  const was = useRef(-1)
  useFrame(() => {
    const on = lights.value
    if (on === was.current) return
    was.current = on
    for (const [m, k] of mats) m.emissiveIntensity = on * k
  })
  return null
}

/**
 * Red brick paving in running bond, which is what the 2025 record shows along this footpath: "red
 * brick paving with a green-and-white painted kerb". The chequer this replaces belongs to one 2018
 * frame at the Convention Centre driveway, and the record's instruction is to model the 2025 state.
 *
 * Brick size is a CHOICE, not a measurement: the record gives no dimension. 0.4 m by 0.2 m is a
 * large-format paver, chosen so the bond reads at walking distance without aliasing at 120 m.
 */
function brickTex(a: string, b: string, rows = 4, cols = 2) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#6E5544' // the joint
  g.fillRect(0, 0, 128, 128)
  const bh = 128 / rows
  const bw = 128 / cols
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0
    for (let i = -1; i <= cols; i++) {
      g.fillStyle = (r + i) % 2 ? a : b
      g.fillRect(i * bw + off + 1.5, r * bh + 1.5, bw - 3, bh - 3)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 16
  return t
}

/** Beach Road's paving: red-and-cream chequer flags, or a painted black-and-white kerb band. */
function chequerTex(a: string, b: string, n = 2) {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const q = 64 / n
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      g.fillStyle = (x + y) % 2 ? a : b
      g.fillRect(x * q, y * q, q, q)
    }
  }
  g.strokeStyle = 'rgba(0,0,0,0.16)'
  g.lineWidth = 1
  for (let i = 0; i <= n; i++) {
    g.beginPath()
    g.moveTo(i * q, 0)
    g.lineTo(i * q, 64)
    g.stroke()
    g.beginPath()
    g.moveTo(0, i * q)
    g.lineTo(64, i * q)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 16 // paving is almost always seen at a grazing angle; 4 mips it into flat patches
  return t
}

/** A world-space tiled material from any texture, for the merged road ribbons (they carry no UVs). */
/** Beach Road's bearing: roadZ(x) = 105 - 0.524(x + 389), so the street runs atan2(-0.524, 1). */
const ROAD_ROT = Math.atan2(-0.524, 1)

/**
 * Injects a declaration into a shader stage once.
 *
 * Why: every material in this file that needs world-space coordinates did the same string
 * replacement by hand, and several of them stack on another handler (see weather(), which wraps
 * whatever onBeforeCompile was already there). Two handlers on one material then declared
 * `varying vec3 vW;` twice in the same stage, the fragment shader failed to compile with
 * "ERROR: 0:198: 'vW' : redefinition", and a MeshStandardMaterial on the beach world stopped
 * drawing correctly. One guarded injection used from every site means the next handler someone
 * adds is safe without them having to remember this.
 */
function withVarying(src: string, decl: string, extra = '') {
  return src.includes(decl) ? src : src.replace('#include <common>', `#include <common>\n${decl}${extra}`)
}

/** World position in the vertex stage: the varying plus its assignment, both only if absent. */
function worldVertex(src: string) {
  const v = withVarying(src, 'varying vec3 vW;')
  return v.includes('vW = (modelMatrix')
    ? v
    : v.replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
}

function texWorldMat(tex: THREE.Texture, tint: string, layer: number, metres: number, rot = 0) {
  // `rot` turns the world-space UV grid to follow the street instead of world XZ. Beach Road runs at
  // about 28 deg to the axes, so an unrotated grid cuts across the kerb diagonally and the paving
  // edge reads as a staircase of half-tiles rather than a laid edge.
  const rc = Math.cos(rot)
  const rs = Math.sin(rot)
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.94, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }
    sh.vertexShader = worldVertex(sh.vertexShader)
    sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;', '\nuniform sampler2D uTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec2 pUv = vec2(vW.x * ${rc.toFixed(4)} + vW.z * ${rs.toFixed(4)}, -vW.x * ${rs.toFixed(4)} + vW.z * ${rc.toFixed(4)}) / ${metres.toFixed(2)};\n diffuseColor.rgb *= texture2D(uTex, pUv).rgb * 1.25;`)
  }
  return m
}



/**
 * Parking bay strips inside a parking polygon, along the polygon's own long axis.
 *
 * The bug this replaces: the bays were laid out across each area's axis-aligned bounding box, and
 * Beach Road's parking areas are long diagonal strips, so their bounding box is a rectangle that
 * covers the carriageway, the footpath and the sand. From the air the paint came out as white
 * stripes every 2.8 m across the whole road. A bounding box standing in for a shape, the same class
 * as the others in docs/measured-not-assumed.md.
 *
 * Each strip is clipped to the polygon by sampling across it, so paint only lands where the area is.
 */
function bayStrips(p: V2[], inset = 1.6, pitch = 2.8, width = 0.2): THREE.BufferGeometry[] {
  let best = { len: 0, dx: 1, dz: 0 }
  for (let i = 0; i < p.length; i++) {
    const [ax, az] = p[i]
    const [bx, bz] = p[(i + 1) % p.length]
    const len = Math.hypot(bx - ax, bz - az)
    if (len > best.len) best = { len, dx: (bx - ax) / len, dz: (bz - az) / len }
  }
  const ux = best.dx, uz = best.dz
  const vx = -uz, vz = ux
  const us = p.map((q) => q[0] * ux + q[1] * uz)
  const vs = p.map((q) => q[0] * vx + q[1] * vz)
  const u0 = Math.min(...us) + inset
  const u1 = Math.max(...us) - inset
  const v0 = Math.min(...vs) + inset
  const v1 = Math.max(...vs) - inset
  if (u1 - u0 < pitch || v1 - v0 < 2) return []
  const inside = (x: number, z: number) => {
    let c = false
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, zi] = p[i]
      const [xj, zj] = p[j]
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
    }
    return c
  }
  const out: THREE.BufferGeometry[] = []
  const step = 0.5
  for (let u = u0; u <= u1 + 0.01; u += pitch) {
    let a: number | null = null
    for (let v = v0; v <= v1 + step; v += step) {
      const x = u * ux + v * vx
      const z = u * uz + v * vz
      const ok = v <= v1 && inside(x, z)
      if (ok && a === null) a = v
      if (!ok && a !== null) {
        const b = v - step
        const from = a
        a = null
        if (b - from < 1.0) continue
        const g = new THREE.PlaneGeometry(width, b - from)
        g.rotateX(-Math.PI / 2)
        g.rotateY(Math.atan2(ux, uz))
        const vm = (from + b) / 2
        g.translate(u * ux + vm * vx, 0.15, u * uz + vm * vz)
        out.push(g)
      }
    }
  }
  return out
}

/**
 * Parking bay paint, faded out with distance. The bays are 20 cm strips every 2.8 m, which is right
 * under your feet and sub-pixel at 140 m, where they alias into rows of white dots across every
 * parking area in the district. From the air the bays are invisible anyway, so they go.
 */
function bayPaint(m: THREE.MeshStandardMaterial) {
  m.transparent = true
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = worldVertex(sh.vertexShader)
    sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a *= 1.0 - smoothstep(70.0, 160.0, distance(vW.xz, cameraPosition.xz));')
  }
  return m
}

/** Flat paint on a big flat surface: the depth range here is kilometres wide, so polygon offset has to be pushed hard or the paint stipples into dashes. */
function deepOffset(m: THREE.MeshStandardMaterial) {
  m.polygonOffsetFactor = -4
  m.polygonOffsetUnits = -400
  return m
}

/** Push a polygon's corners outward from its centre, for a kerb ring around a flat area. */
function expand(pts: V2[], d: number): V2[] {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length
  return pts.map(([x, z]) => {
    const dx = x - cx
    const dz = z - cz
    const l = Math.hypot(dx, dz) || 1
    return [x + (dx / l) * d, z + (dz / l) * d] as V2
  })
}

function chaikin(pts: V2[], n = 3): V2[] {
  let q = pts
  for (let k = 0; k < n; k++) {
    const o: V2[] = [q[0]]
    for (let i = 0; i < q.length - 1; i++) {
      const a = q[i], b = q[i + 1]
      o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75])
    }
    o.push(q[q.length - 1])
    q = o
  }
  return q
}
const COAST_S = chaikin(COAST, 5)

function hedge(pts: V2[], h: number, w: number): THREE.BufferGeometry[] {
  // A clipped hedge is a solid with an even top and a leafy skin, not a row of bushes. The top
  // undulates a few centimetres along the run the way a trimmed hedge does, and the leaf detail comes
  // from the material. Clumps sitting on top of it read as eggs on a tray, so there are none.
  const st: { x: number; z: number }[] = []
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]
    const [bx, bz] = pts[i]
    const L = Math.hypot(bx - ax, bz - az)
    if (L < 1e-4) continue
    const n = Math.max(1, Math.round(L / 0.35))
    for (let k = 0; k < n; k++) st.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n })
  }
  const last = pts[pts.length - 1]
  st.push({ x: last[0], z: last[1] })
  const nx: number[] = []
  const nz: number[] = []
  for (let i = 0; i < st.length; i++) {
    const a = st[Math.max(0, i - 1)]
    const b = st[Math.min(st.length - 1, i + 1)]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const L = Math.hypot(dx, dz) || 1
    nx.push(dz / L)
    nz.push(-dx / L)
  }
  // The top has to move enough to read at four metres: two long waves, about 6 cm either way, so the
  // silhouette against the paving is a hedge line and not a box edge. And the run wanders a few
  // centimetres in plan, so the surface is not a constant distance from the camera.
  const top = (i: number) => h * (0.92 + 0.07 * Math.sin(i * 0.31) + 0.04 * Math.sin(i * 0.83 + 1.1))
  const wander = (i: number) => 0.045 * Math.sin(i * 0.57 + 0.4) + 0.025 * Math.sin(i * 1.9 + 2.2)
  const out: THREE.BufferGeometry[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3))
    g.computeVertexNormals()
    out.push(g)
  }
  for (let i = 0; i + 1 < st.length; i++) {
    const w0 = wander(i)
    const w1 = wander(i + 1)
    const f0x = st[i].x + nx[i] * (w / 2 + w0)
    const f0z = st[i].z + nz[i] * (w / 2 + w0)
    const b0x = st[i].x - nx[i] * (w / 2 - w0)
    const b0z = st[i].z - nz[i] * (w / 2 - w0)
    const f1x = st[i + 1].x + nx[i + 1] * (w / 2 + w1)
    const f1z = st[i + 1].z + nz[i + 1] * (w / 2 + w1)
    const b1x = st[i + 1].x - nx[i + 1] * (w / 2 - w1)
    const b1z = st[i + 1].z - nz[i + 1] * (w / 2 - w1)
    const h0 = top(i)
    const h1 = top(i + 1)
    quad([f1x, 0, f1z], [f0x, 0, f0z], [f0x, h0, f0z], [f1x, h1, f1z])
    quad([b0x, 0, b0z], [b1x, 0, b1z], [b1x, h1, b1z], [b0x, h0, b0z])
    quad([b0x, h0, b0z], [b1x, h1, b1z], [f1x, h1, f1z], [f0x, h0, f0z])
  }
  return out
}

function leafSkin(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vL;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvL = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vL;\nfloat lh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\nfloat ln(vec2 p){vec2 i=floor(p);vec2 f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(lh(i),lh(i+vec2(1.0,0.0)),f.x),mix(lh(i+vec2(0.0,1.0)),lh(i+vec2(1.0,1.0)),f.x),f.y);}',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Three scales at once, because one scale reads as green static however sharp it is: clumps at
        // about 8 cm, leaf detail at 3 cm, grain at 1 cm, and a dark term where the clumps meet so the
        // light has somewhere not to reach.
        float clump = ln(vL.xz * 12.0 + vL.y * 8.0);
        float leaf = ln(vL.xz * 34.0 + vL.y * 22.0) * 0.6 + ln(vL.xz * 90.0 + vL.y * 55.0) * 0.4;
        float gap = smoothstep(0.46, 0.06, clump);
        float shade = mix(0.56 + leaf * 0.52, 0.42 + leaf * 0.22, gap);
        float blotch = ln(vL.xz * 1.7 + vL.y * 0.9);
        diffuseColor.rgb *= shade * (0.94 + blotch * 0.10);`,
      )
  }
  return m
}

function merged(geoms: THREE.BufferGeometry[]) {
  // Only de-index what is indexed. Called on an already non-indexed geometry, three.js logs
  // "BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed" and hands back a copy
  // anyway, which is both a warning storm and a wasted allocation: a single load carried 199 of them.
  const nonIdx = geoms.map((g) => (g.index ? g.toNonIndexed() : g))
  let n = 0
  for (const g of nonIdx) n += g.getAttribute('position').count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  let o = 0
  for (const g of nonIdx) {
    pos.set(g.getAttribute('position').array as Float32Array, o * 3)
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3)
    o += g.getAttribute('position').count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  return out
}

function flat(color: string, layer: number, rough = 0.92) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })
}

/** CC0 Poly Haven texture (asphalt_02, concrete_pavement_02) mapped in world space so merged ribbons need no UVs. */
const texCache = new Map<string, THREE.Texture>()
function worldTex(name: string) {
  const __t = performance.now()
  let t = texCache.get(name)
  if (!t) {
    t = new THREE.TextureLoader().load(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/tex/${name}.jpg`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    // 16, not 4: these textures are sampled in world space on ground planes and kerb faces, which are
    // almost always seen at a grazing angle. At 4 the mip chain collapses the road to one flat tone
    // about 30 m out and the carriageway reads as a hole in the ground. Same fault as the paving.
    t.anisotropy = 16
    texCache.set(name, t)
  }
  phase('tex:worldTex', __t)
  return t
}
const WEATHER_GLSL = `#include <color_fragment>
  float wBase = smoothstep(0.34, 0.02, vW.y);
  float wTop = smoothstep(0.42, 0.66, vW.y);
  float wStreak = 0.93 + 0.07 * sin(vW.x * 2.7 + vW.z * 3.1 + sin(vW.x * 0.7) * 2.0);
  // mid-wall grime: patches that drift across the face, not a wash, so the eye reads a surface that has
  // been rained on for twenty years rather than a gradient someone painted on
  float wMot = 0.86 + 0.14 * (0.5 + 0.5 * sin(vW.x * 1.9 + vW.z * 2.6)) * (0.65 + 0.35 * sin(vW.y * 6.0 + vW.x * 0.8));
  diffuseColor.rgb *= (1.0 - 0.40 * wBase) * (1.0 - 0.34 * wTop) * wStreak * wMot;`

function weather(m: THREE.MeshStandardMaterial) {
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r)
    sh.vertexShader = worldVertex(sh.vertexShader)
    sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;')
      .replace('#include <color_fragment>', WEATHER_GLSL)
  }
  return m
}

function texVert(name: string, tint: string, layer: number, metres: number) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })
  const tex = worldTex(name)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }
    sh.vertexShader = worldVertex(sh.vertexShader)
    sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;', '\nuniform sampler2D uTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec2 uvV = vec2((vW.x + vW.z) * 0.7071, vW.y) / ${metres.toFixed(2)};\n diffuseColor.rgb *= texture2D(uTex, uvV).rgb * 1.5;`)
  }
  return m
}

function texFlat(name: string, tint: string, layer: number, metres: number) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })
  const tex = worldTex(name)
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }
    sh.vertexShader = worldVertex(sh.vertexShader)
    sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;', '\nuniform sampler2D uTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= texture2D(uTex, vW.xz / ${metres.toFixed(1)}).rgb * 1.5;`)
  }
  return m
}

/** Promenade paving: 45 by 30 cm slabs in a running bond, each its own shade, joints in shadow.
 *  A texture repeat cannot do this: at any repeat big enough to cover a 2 km ribbon the slabs come out
 *  metres across, and people stop looking like people standing on them. */
function slabPaving(tint: string, layer: number) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer })
  const tex = worldTex('concrete_pavement_02')
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }
    sh.vertexShader = worldVertex(sh.vertexShader)
    sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;', '\nuniform sampler2D uTex;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 cell = vec2(0.45, 0.30);
        vec2 g = vW.xz / cell;
        g.x += mod(floor(g.y), 2.0) * 0.5;
        vec2 id = floor(g);
        vec2 f = fract(g);
        float joint = smoothstep(0.0, 0.05, f.x) * smoothstep(1.0, 0.95, f.x) * smoothstep(0.0, 0.07, f.y) * smoothstep(1.0, 0.93, f.y);
        float shade = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
        float grain = texture2D(uTex, vW.xz / 1.3).r;
        vec3 slab = diffuseColor.rgb * (0.86 + 0.24 * shade) * (0.80 + 0.40 * grain);
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.40, slab, joint);`,
      )
  }
  return m
}

/** CC0 worn_plaster_wall (Poly Haven) as a world-space grain over the window texture. */
function wallPlaster(m: THREE.MeshStandardMaterial) {
  const tex = worldTex('worn_plaster_wall')
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTex = { value: tex }
    sh.vertexShader = worldVertex(sh.vertexShader)
    sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;', '\nuniform sampler2D uTex;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n vec3 g = texture2D(uTex, vec2(vW.x + vW.z, vW.y) / 4.0).rgb;\n diffuseColor.rgb *= mix(vec3(1.0), g * 1.35, 0.4);`)
  }
  return m
}

function OsmGround() {
  useFrame((s) => {
    seaTime.value = s.clock.elapsedTime
    const f = s.scene.fog
    if (f) seaHaze.value.copy(f.color)
  })
  const m = useMemo(() => {
    const roads = ROADS.filter((r) => r.k !== 'footway' && r.k !== 'steps' && r.k !== 'cycleway')
    const paths = ROADS.filter((r) => r.k === 'footway' || r.k === 'steps' || r.k === 'cycleway')
    const wide = roads.filter((r) => r.k === 'primary' || r.k === 'tertiary')
    const beach = roads.filter((r) => r.k === 'primary')
    const area = (k: string[]) => AREAS.filter((a) => k.includes(a.k) && a.p.length > 3)
    const sandG = AREAS.filter((a) => a.k === "beach").map((a) => new THREE.ShapeGeometry(poly(a.p)))
    const rot = (g: THREE.BufferGeometry, y: number) => (g.rotateX(-Math.PI / 2), g.translate(0, y, 0), g)
    // The water has to reach as far as anything that stands on it. The far-shore band runs to 5 km
    // and the sea used to stop at 4, so the outer kilometre of shore floated past the water's edge:
    // the first thing a client sees looking seaward. The reach is the camera's far plane, so the
    // water fills the horizon and no shore cell can sit beyond it. FarShore asserts the same number.
    const seaShape = poly([...COAST, [COAST[COAST.length - 1][0], SEA_REACH], [COAST[0][0], SEA_REACH]])
    const seaGeo = rot(new THREE.ShapeGeometry(seaShape), 0.03)
    // How far each sea vertex is from the shoreline, in metres. The deep-water gradient is a
    // property of the water's geography, not of where the camera happens to stand: measuring it from
    // the camera made the whole bay one flat pale wash from the air, which is the frame that matters.
    {
      const pos = seaGeo.getAttribute('position')
      const shore = new Float32Array(pos.count)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const z = pos.getZ(i)
        let best = Infinity
        for (let j = 1; j < COAST.length; j++) {
          const ax = COAST[j - 1][0]
          const az = COAST[j - 1][1]
          const bx = COAST[j][0]
          const bz = COAST[j][1]
          const dx = bx - ax
          const dz = bz - az
          const L2 = dx * dx + dz * dz || 1
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
          const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t))
          if (d < best) best = d
        }
        shore[i] = best
      }
      seaGeo.setAttribute('aShore', new THREE.BufferAttribute(shore, 1))
    }
    const sandMat = new THREE.MeshStandardMaterial({ map: sandMap(), roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    // Keep the shore-depth gradient. Distance fog then feathers the rendered edge of the bay
    // into the same haze as the sky; it does not change near water.
    const sea = new THREE.MeshStandardMaterial({ color: SEA, roughness: 0.32, metalness: 0.15, side: THREE.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    // QA: &seatest=1 kills the specular on the water and nothing else. One property, two frames: if
    // the bright wedge over the sea goes with it, the wedge is a highlight at a grazing angle and the
    // fix belongs in this material; if it stays, it is geometry or the texture and the picker is right.
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('seatest')) {
      sea.roughness = 1
      sea.metalness = 0
    }
    sea.onBeforeCompile = (sh) => {
      sh.uniforms.uT = seaTime
      sh.uniforms.uHaze = seaHaze
      sh.vertexShader = withVarying(sh.vertexShader, 'varying vec3 vW;', '\nattribute float aShore;\nvarying float vShore;').replace('#include <project_vertex>', '#include <project_vertex>\n' + (sh.vertexShader.includes('vW = (modelMatrix') ? '' : 'vW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n') + (sh.vertexShader.includes('vShore = aShore;') ? '' : 'vShore = aShore;'))
      sh.uniforms.uWaveAmp = { value: 0.45 }
      sh.fragmentShader = withVarying(sh.fragmentShader, 'varying vec3 vW;', '\nvarying float vShore;\nuniform float uT;\nuniform vec3 uHaze;\nuniform float uWaveAmp;\n' +
        // The slope of the same wave field the colour uses, as an analytic gradient: water reads as
        // water because the sun's glint moves across it, and a still normal can only ever show a
        // painted sea. Three of the five near waves carry the glint; the swell is too long to bend it.
        'vec2 waveGrad(vec2 p, float t, float fade) {\n' +
        '  vec2 g = vec2(0.0);\n' +
        '  g += vec2(0.93, 0.37) * cos(dot(p, vec2(0.93, 0.37)) * 0.31 + t * 0.8) * 0.31 * 0.55 * fade;\n' +
        '  g += vec2(-0.41, 0.91) * cos(dot(p, vec2(-0.41, 0.91)) * 0.53 + t * 1.1) * 0.53 * 0.40 * fade;\n' +
        '  g += vec2(0.71, -0.71) * cos(dot(p, vec2(0.71, -0.71)) * 1.1 + t * 1.7) * 1.10 * 0.28 * fade;\n' +
        '  return g;\n' +
        '}')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float wv = 0.0;
          float camD = distance(vW.xz, cameraPosition.xz);
          // The fine waves are what make water read up close, but past a few tens of metres their
          // period is smaller than a pixel and five of them interfere into a regular lattice, which
          // is the checkerboard the landing showed. They fade out with distance; a slow swell does
          // not, so the sea keeps its shape far away without the grid.
          float nearFade = 1.0 - smoothstep(18.0, 220.0, camD);
          // From the air the mid-frequency waves tile into a visible crosshatch: their period is a
          // few pixels up there, so they beat against each other into a regular lattice. They carry
          // the surface at street level and nothing from 140 m, so they fade out entirely with
          // altitude and the long swell carries the water from height.
          float airFade = 1.0 - smoothstep(150.0, 700.0, camD);
          // the two mid-frequency terms fade with distance as well: at 300 m their period is a few
          // pixels and they beat against each other into a regular lattice, which read as a moire
          // grid across the bay. The swell below carries the surface out there instead.
          wv += sin(dot(vW.xz, vec2(0.93, 0.37)) * 0.31 + uT * 0.8) * 0.55 * mix(0.18, 1.0, nearFade) * airFade;
          wv += sin(dot(vW.xz, vec2(-0.41, 0.91)) * 0.53 + uT * 1.1) * 0.4 * mix(0.18, 1.0, nearFade) * airFade;
          wv += sin(dot(vW.xz, vec2(0.71, -0.71)) * 1.1 + uT * 1.7) * 0.28 * mix(0.35, 1.0, nearFade) * airFade;
          wv += sin(dot(vW.xz, vec2(0.2, 0.98)) * 2.3 + uT * 2.4) * 0.16 * nearFade;
          wv += sin(dot(vW.xz, vec2(0.6, 0.8)) * 3.7 + uT * 3.1) * 0.08 * nearFade;
          // a swell whose period is tens of metres, so the surface has scale instead of an even weave
          wv += sin(dot(vW.xz, vec2(0.021, 0.017)) + uT * 0.09) * 0.5;
          wv += sin(dot(vW.xz, vec2(-0.013, 0.026)) + uT * 0.05) * 0.3;
          // distance from the SHORE, not from the camera: from 140 m up the bay has to deepen
          // out to sea the way a bay does, instead of all of it sitting at one camera distance
          // the ramp is kilometres, not a couple of hundred metres: the bay deepens across the whole
          // of it, and a short ramp left every visible metre of water at the deep colour, which is
          // the flat wash this was meant to cure
          float far = clamp(vShore / 3000.0, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.82, diffuseColor.rgb * 1.22 + vec3(0.02, 0.06, 0.06), smoothstep(-0.9, 1.2, wv));
          float sp = pow(max(wv - 0.55, 0.0), 2.0) * (1.0 - far * 0.7);
          diffuseColor.rgb += vec3(0.9, 0.95, 1.0) * sp * 0.55;
          // shore to horizon: the water deepens with distance instead of washing to one flat tone,
          // and the band just off the sand stays lighter, which is where the shallows are.
          float deep = smoothstep(0.0, 1.0, far);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.78, 0.86), (1.0 - deep) * 0.22);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.40, 0.53), deep * 0.85);
          // and at the far edge the water takes the scene's own haze, so the horizon dissolves into
          // the sky instead of ending in a dark line that reads as a painted backdrop
          diffuseColor.rgb = mix(diffuseColor.rgb, uHaze, smoothstep(1200.0, 3600.0, vShore) * 0.92);`,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `#include <normal_fragment_begin>
          // The surface tilts with the waves, so the sun breaks on it and the glint travels. The
          // tilt fades with distance for the same reason the fine waves do: past a couple of
          // hundred metres their slope is under a pixel and would only alias.
          float nFade = 1.0 - smoothstep(18.0, 260.0, distance(vW.xz, cameraPosition.xz));
          vec2 wG = waveGrad(vW.xz, uT, nFade) * uWaveAmp;
          vec3 nW = normalize(vec3(-wG.x, 1.0, -wG.y));
          normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`,
        )
    }
    // The promenade sits on the seaward edge of the footpath, in metres from the road centre, and rides
    // the same offset line the footpath ribbon uses so it cannot drift off the paving it belongs to.
    const EDGE = MEDIAN / 2 + LANE + FOOTPATH + 0.25
    // 0.70 m, derived from the man sitting on the parapet in the 2019 photo (vizag_02): the wall is
    // 0.8 of his seated head-to-seat span, which puts it at about 0.70 m. It is a proportion read off a
    // photograph, not a measured dimension, and it is what lets people sit on it and lean on it.
    const PROM_H = 0.7
    const prom = beach.reduce((a, b) => (a.p[0][0] < b.p[0][0] ? a : b)).p
    const promRun = (s0: number, s1: number, d: number) => offsetLine(arcSlice(prom, s0, s1), d)
    // The median planting is not one green ribbon: it runs in clumps of uneven length with bare soil
    // between them, and soil breaks through the clumps themselves, so it reads as planting rather than
    // as a strip of astroturf. Seeds are fixed, so the layout is the same on every build.
    const medianRuns = (() => {
      const green: THREE.BufferGeometry[] = []
      const patch: THREE.BufferGeometry[] = []
      beach.forEach((r, ri) => {
        const rnd = rng(ri * 7919 + Math.round(Math.abs(r.p[0][0])))
        let run = 0
        for (let i = 1; i < r.p.length; i++) run += Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1])
        let s = 3 + rnd() * 5
        while (s + 3 < run) {
          const len = 4 + rnd() * 6
          const end = Math.min(run, s + len)
          green.push(ribbon(arcSlice(r.p, s, end), MEDIAN - 0.1, 0.24))
          const n = len > 6 ? 2 : 1
          for (let k = 0; k < n; k++) {
            const ps = s + (len * (k + 0.35 + rnd() * 0.3)) / n
            const pl = 0.7 + rnd() * 0.5
            if (ps + pl < end) patch.push(ribbon(arcSlice(r.p, ps, ps + pl), 0.7 + rnd() * 0.5, 0.26))
          }
          s = end + 2.5 + rnd() * 4
        }
      })
      return { green, patch }
    })()
    // The painted kerbs. Two colours, not one: the 2025 imagery shows green and white at the museum
    // end and black and white beyond about 780 m, and the 2018 frames show black and yellow at the
    // Convention Centre driveway, so this road repaints its kerbs and the two stretches do not match.
    // Modelled as the 2025 state, split at the chainage the record gives rather than faded across.
    const KERB_GREEN_TO = 780 // metres of arc from INS Kursura, chainage 0 of the record
    const KERB_HALF = 0.2 // the kerb band is 0.4 m wide; its face is this far off its centreline
    const FOOT_PAVER_FROM = 900 // grey and red pavers from here to the southwest end
    // Same anchor as SUB: the OSM grounds centre, way 635582175. The old hard-coded pair,
    // (83.330296, 17.7176256), was an unverified point 60 m off and belonged to no OSM object.
    const KURSURA: V2 = [SUB.x, SUB.z]
    const kbGreen: THREE.BufferGeometry[] = []
    const kbDark: THREE.BufferGeometry[] = []
    const kbWhite: THREE.BufferGeometry[] = []
    beach.forEach((r, i) => {
      const L = polyLen(r.p)
      const s0 = arcNearest(r.p, KURSURA)
      const cut = Math.max(0, Math.min(L, s0 + KERB_GREEN_TO))
      const parts: [V2[], boolean][] = [
        [cut > 1 ? arcSlice(r.p, 0, cut) : [], true],
        [cut < L - 1 ? arcSlice(r.p, cut, L) : [], false],
      ]
      parts.forEach(([seg, green], j) => {
        if (seg.length < 2) return
        for (const [k, side] of [MEDIAN / 2 + LANE + 0.12, -(MEDIAN / 2 + LANE + 0.12)].entries()) {
          // The face line: the kerb's own road-side face, 6 mm proud so the paint never z-fights it.
          const face = side - Math.sign(side) * (KERB_HALF + 0.006)
          const kb = kerbBlocks(offsetLine(seg, face), 0.02, 0.10, 101 + i * 17 + j * 7 + k * 3)
          ;(green ? kbGreen : kbDark).push(...kb.a)
          kbWhite.push(...kb.b)
        }
      })
    })
    const footParts = (() => {
      const near: THREE.BufferGeometry[] = []
      const southWest: THREE.BufferGeometry[] = []
      beach.forEach((r) => {
        const L = polyLen(r.p)
        const s0 = arcNearest(r.p, KURSURA)
        const cut = Math.max(0, Math.min(L, s0 + FOOT_PAVER_FROM))
        const parts: [V2[], boolean][] = [
          [cut > 1 ? arcSlice(r.p, 0, cut) : [], false],
          [cut < L - 1 ? arcSlice(r.p, cut, L) : [], true],
        ]
        for (const [seg, sw] of parts) {
          if (seg.length < 2) continue
          // Inner edge exactly at the kerb's outer edge. The old 0.25 rode 5 cm over the kerb band and,
          // being 2 cm higher, buried the outer half of every painted block under the brick.
          for (const side of [MEDIAN / 2 + LANE + FOOTPATH / 2 + KERB_HALF, -(MEDIAN / 2 + LANE + FOOTPATH / 2 + KERB_HALF)]) {
            ;(sw ? southWest : near).push(ribbon(offsetLine(seg, side), FOOTPATH, 0.15))
          }
        }
      })
      return { near, southWest }
    })()

    return {
      sand: [...sandG, new THREE.ShapeGeometry(poly([...COAST.filter((q) => q[0] > -700 && q[0] < 700), ...[700, 400, 0, -400, -700].map((x) => [x, roadZ(x) + 9] as V2)]))].map((g) => rot(g, 0.011)),
      sandMat,
      baseMat: texFlat('concrete_pavement_02', '#B8B2A3', 0, 7),
      // The ground the visitor walks on, given the same night treatment as the kerb paint: at 21:14 the
      // promenade paving and the brick footpath were the darkest large surfaces in the frame, which is
      // what 'night is dark on the ground' looks like when the buildings and windows are already lit.
      paveMat: Object.assign(texFlat('concrete_pavement_02', '#C9C2B2', 3, 4), { emissive: new THREE.Color('#C9C2B2'), emissiveIntensity: 0 }),
      roadMat: texFlat('asphalt_02', '#8A8C90', 4, 5),
      primaryMat: texFlat('asphalt_02', '#7A7C80', 5, 5),
      // Terracotta flags, chequered the way the street is laid, not a flat tint: from a standing eye
      // height a flat terracotta sits at the same tone as the asphalt a kerb away, and the footpath
      // read as more road. The pattern is what tells paving from carriageway at any angle.
      // 0.45 m flags, not 1.2 m: at 2.4 m per tile the near paving filled the bottom third of the
      // title frame with metre-wide quads that read as missing tiles. The grid is turned to the
      // road's own bearing (atan2 of roadZ's slope) so the flags run with the kerb.
      // Red brick, tonal variation only: the record says "red brick paving", and alternating a red
      // with a pale brick turned the bond into a chequer at a glance, which is the pattern we are
      // replacing. The grey-and-red mix belongs to the southwest stretch alone (below).
      footMat: Object.assign(texWorldMat(brickTex('#8E4A32', '#7E422C'), '#FFFFFF', 6, 0.8, ROAD_ROT), { emissive: new THREE.Color('#8E4A32'), emissiveIntensity: 0 }),
      // grey and red pavers, the southwest stretch: greyer and cooler, with red units laid through it
      footSWMat: texWorldMat(brickTex('#9C9A94', '#A8532F'), '#FFFFFF', 6, 0.8, ROAD_ROT),
      // plain paving at the kerb: no alternating pattern, which at this scale reads as a racing kerb
      edgeMat: texFlat('concrete_pavement_02', '#E6E2D8', 7, 2), // the white edging band
      kerbMat: texFlat('concrete_pavement_02', '#3A3A3A', 8, 2),
      medianCurbMat: texFlat('concrete_pavement_02', '#CFC7B6', 5, 3),
      // muted and dusted toward the soil: a saturated green here reads as a toy lawn
      medianMat: flat('#6B6A54', 6, 0.95),
      medianSoilMat: flat('#8A7C63', 5),
      medianPatchMat: flat('#857458', 8, 0.95),
      sea: seaGeo,
      seaMat: sea,
      foam: ribbonUV(COAST_S, 3.2, 0.05, -0.2),
      wet: ribbonUV(COAST_S, 26, 0.045, -11),
      shallow: ribbonUV(COAST_S, 12, 0.04, 6),
      foamMat: edgeMat('foam', 8),
      wetMat: edgeMat('wet', 6),
      shallowMat: edgeMat('shallow', 7),
      pave: merged([...wide.filter((r) => r.k !== 'primary').map((r) => ribbon(r.p, r.w + 5, 0.14)), ...paths.map((r) => ribbon(r.p, r.w, 0.145))]),
      road: merged(roads.filter((r) => r.k !== 'primary').map((r) => ribbon(r.p, r.w, 0.04))),
      // Beach Road: two carriageways, a raised planted median, painted kerbs and chequer footpaths
      lanes: merged(beach.flatMap((r) => [ribbon(offsetLine(r.p, MEDIAN / 2 + LANE / 2), LANE, 0.05), ribbon(offsetLine(r.p, -(MEDIAN / 2 + LANE / 2)), LANE, 0.05)])),
      medianCurb: merged(beach.map((r) => ribbon(r.p, MEDIAN + 0.36, 0.15))),
      // planting broken into runs with bare soil between them, so the verge is not one green ribbon
      medianSoil: merged(beach.map((r) => ribbon(r.p, MEDIAN - 0.1, 0.225))),
      median: merged(medianRuns.green),
      medianPatch: merged(medianRuns.patch),
      // The footpath is not one paving either. The 2025 imagery has red brick through most of the
      // block and grey and red pavers near the southwest end, so the ribbon is split at the chainage
      // the record gives and laid in two materials rather than one chequer for 2.2 km.
      foot: merged(footParts.near),
      footSW: merged(footParts.southWest),
      // A kerb with a face, not a stripe: 0.13 m of solid so the road meets the pavement at an edge.
      kerb: merged(beach.flatMap((r) => [...wall(offsetLine(r.p, MEDIAN / 2 + LANE + 0.12), 0.13, 0.4), ...wall(offsetLine(r.p, -(MEDIAN / 2 + LANE + 0.12)), 0.13, 0.4)])),
      // painted black and white in 0.6 m blocks on both kerbs, sitting 8 mm proud of the concrete
      kerbPaintA: merged(kbWhite),
      kerbPaintB: merged(kbDark),
      kerbPaintG: merged(kbGreen),
      footEdge: merged(beach.flatMap((r) => [ribbon(offsetLine(r.p, MEDIAN / 2 + LANE + 0.9), 1.1, 0.035), ribbon(offsetLine(r.p, -(MEDIAN / 2 + LANE + 0.9)), 1.1, 0.035)])),
      // The lamp light as a line, not as discs: one ribbon along each kerb, wide enough to cover the
      // carriageway edge and the footpath beside it, so from any height the street reads as a
      // continuous ribbon of light with the junctions brighter. Additive and unlit, faded in with the
      // city clock, so it costs no lights and no shadow work.
      // One geometry per road side, with UVs, and no merged() in the path: merged copies position and
      // normal only, so a textured band could never have survived it. `ribbonUV` also advances u with
      // distance, which is what lets the pool texture repeat along the road.
      lampLine: beach.flatMap((r) => [
        ribbonUV(offsetLine(r.p, MEDIAN / 2 + LANE * 0.5), LANE, 0.06),
        ribbonUV(offsetLine(r.p, -(MEDIAN / 2 + LANE * 0.5)), LANE, 0.06),
      ]),
      // The planted areas: a bed with a kerb around it, not a green sheet laid on the paving. A flat
      // polygon at 1.5 cm seen at eye level read as a torn surface with holes in it, because there was
      // no edge to tell the eye where the planting stops and the paving starts.
      green: merged(area(['park', 'garden', 'pitch']).map((a) => rot(new THREE.ShapeGeometry(poly(a.p)), 0.1))),
      parkKerb: merged(area(['park', 'garden', 'pitch']).flatMap((a) => wall([...a.p, a.p[0]], 0.14, 0.26))),
      // the promenade edge: a low parapet where the paving meets the sand, so the sea is not pasted on the road.
      // The beach polygon is a ring: the coast leg runs out to the far end, then the inland leg comes back.
      // The promenade edge in three runs, placed where the dated 2019 photos put them along this stretch:
      // panels and a cap by the submarine museum (s 150-300), plain beveled concrete about 100 m on
      // (s 300-600), then a paver and slab band with a low kerb and an earth strip past that, by YMCA
      // (s 600 on). The white and green panels are real; the green is kept muted so it does not read as a toy.
      // The wall stands on the sand edge with the promenade paving inland of it, which is the order the
      // 2019 photos show: paving, wall, then hedge and rock down onto the beach. It used to stand at the
      // inland edge of the paving, leaving three metres of paving beyond the cap with nothing at the drop.
      // the wall body is one continuous run and the paint is flat quads laid on its two faces, one bay
      // per quad at a 1.1 m pitch measured off the photo. Boxes per bay gave every bay side faces, and
      // on a curve those opened at the joints and caught the sun as a pale divider between two paints.
      promPanelBack: merged(wall(promRun(150, 300, -(EDGE + 3.3)), PROM_H, 0.29)),
      promPanelW: merged([...paintBays(promRun(150, 300, -(EDGE + 3.3)), PROM_H, 0.15, 1.1).white, ...paintBays(promRun(150, 300, -(EDGE + 3.3)), PROM_H, -0.15, 1.1).white]),
      promPanelG: merged([...paintBays(promRun(150, 300, -(EDGE + 3.3)), PROM_H, 0.15, 1.1).green, ...paintBays(promRun(150, 300, -(EDGE + 3.3)), PROM_H, -0.15, 1.1).green]),
      // 2 cm of dark at every bay boundary, stepped back into the wall, so two paints never touch and
      // never leave a pale strip between them either
      promPanelReveal: merged([...paintBays(promRun(150, 300, -(EDGE + 3.3)), PROM_H, 0.15, 1.1).reveal, ...paintBays(promRun(150, 300, -(EDGE + 3.3)), PROM_H, -0.15, 1.1).reveal]),
      promCap: merged(wall(promRun(150, 300, -(EDGE + 3.3)), 0.12, 0.46, PROM_H)),
      // the railing along the sea wall: white posts every 1.8 m and two rails, on the cap of the two
      // runs that carry a parapet. The stretch had none, so the sea edge read as a low kerb.
      promRail: merged(rail(promRun(150, 600, -(EDGE + 3.3)), PROM_H, 1.0, 1.8)),
      promConc: merged(wall(promRun(300, 600, -(EDGE + 3.3)), PROM_H, 0.45)),
      // the wave band on the concrete run, both faces, 0.26 to 0.60 m up the wall
      promWave: merged([
        bandQuads(promRun(300, 600, -(EDGE + 3.3 + 0.226)), 0.26, 0.6, 2.4),
        bandQuads(promRun(300, 600, -(EDGE + 3.3 - 0.226)), 0.26, 0.6, 2.4),
      ]),
      promConcTop: merged(wall(promRun(300, 600, -(EDGE + 3.3)), 0.08, 0.52, PROM_H)),
      // the paving the wall stands on, for the two runs that had none: without it the wall would stand
      // 3.3 m out on bare sand, because the paver and slab bands only start at s 600
      promApron: merged([ribbon(promRun(150, 600, -(EDGE + 1.7)), 3.2, 0.12)]),
      promRock: merged(rubble(promRun(300, 600, -(EDGE + 3.95)), 2.6)),
      // the hedge the 2019 photo shows at the foot of the panel run, on the sand side of the wall:
      // bare earth first, then the hedge band, then rock and sand. It is not flush against the wall,
      // and the ground in front of it is what stops it reading as part of the wall.
      promHedgeEarth: merged([ribbon(promRun(150, 300, -(EDGE + 4.2)), 1.8, 0.13)]),
      promHedge: merged(hedge(promRun(152, 298, -(EDGE + 5.1)), 0.5, 0.9)),
      // the two bands tile from EDGE+0.10 out to EDGE+3.30 rather than overlapping: the slab used to be
      // declared 3.2 m wide with half of it lying under the pavers, so its drawn width was a fiction.
      // The 2019 photo of this stretch shows the pale slab wider than the paver band, about 1.4 to 1.
      promPave: merged([ribbon(promRun(600, 2200, -(EDGE + 0.775)), 1.35, 0.12)]),
      promSlab: merged([ribbon(promRun(600, 2200, -(EDGE + 2.375)), 1.85, 0.13)]),
      promKerb: merged(wall(promRun(600, 2200, -(EDGE + 3.42)), 0.2, 0.3)),
      // 0.02, not 0.10. At 0.10 this band floated 5 cm above the road surface and 9 cm above the sand,
      // and where the pave ribbon did not cover it a flat brown strip showed over the carriageway from
      // eye height. A bare-earth verge is ground, not a slab: it sits just above the sand.
      promEarth: merged([ribbon(promRun(600, 2200, -(EDGE + 4.85)), 2.5, 0.02)]),
      // measured off the 2019 photo (vizag_02): cream renders (106,92,71) hue 36 sat 33 against the
      // reference's hue 35 sat 32, green renders (70,107,41) hue 93 sat 62 against (72,107,41) hue 92
      // sat 62. Flat fills, because a texture repeat on a 0.3 m thick wall showed a stretched slice.
      promPanelWMat: weather(flat('#FFE3AE', 5) as THREE.MeshStandardMaterial),
      promPanelGMat: weather(flat('#ACFF64', 5) as THREE.MeshStandardMaterial),
      // the cap is 0.46 m wide, so a 3 m world repeat showed a 15% slice of the texture stretched along
      // the run and the stone read as rust. Finer repeat, cooler stone.
      promCapMat: texFlat('concrete_pavement_02', '#D5D1C6', 6, 0.8),
      promRailMat: mat('#F2F2EE', { metal: 0.35, rough: 0.45, grade: false }),
      promConcMat: weather(texVert('concrete_pavement_02', '#C6BFB0', 5, 0.9)),
      promWaveMat: (() => {
        const t = waveTex()
        return new THREE.MeshStandardMaterial({
          map: t,
          roughness: 0.9,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -7,
          polygonOffsetUnits: -7,
          emissive: '#FFFFFF',
          emissiveMap: t,
          emissiveIntensity: 0,
        })
      })(),
      // the yellow blocks carry the alternation; the black ones stay dark, which is what makes it read
      // black and white, not black and yellow: the yellow scheme is a 2018 photograph, and the
      // 2025 photographs of the same road at three chainages are all black and white on the median
      // and on the footpath edge. The road was repainted; there is no yellow section today.
      kerbPaintAMat: Object.assign(flat('#F2F0EA', 9), { emissive: new THREE.Color('#F2F0EA'), emissiveIntensity: 0 }),
      kerbPaintBMat: flat('#1C1C1C', 9),
      // the green the kerbs are actually painted: a municipal green, not a grass green
      kerbPaintGMat: flat('#2F6B4A', 9),
      promConcTopMat: texFlat('concrete_pavement_02', '#CAC3B2', 6, 3),
      promApronMat: slabPaving('#C4BDAD', 12),
      promRockMat: flat('#4B4741', 4),
      promPaveMat: slabPaving('#9A6A4E', 15),
      promSlabMat: slabPaving('#C6BFB0', 14),
      promKerbMat: texFlat('concrete_pavement_02', '#B3AC9C', 5, 2),
      // Textured, not a flat fill. A 2.5 m band of one colour running 1.6 km reads as a hole in the
      // ground at walking distance however correct its position is; the hedge's own earth band was
      // already treated this way.
      promEarthMat: texFlat('concrete_pavement_02', '#6B5A44', 13, 1.1),
      // a clipped hedge, not a painted panel: darker and cooler than the panel green, with leaf-scale
      // noise in the shader so the two never read as the same surface
      promHedgeMat: leafSkin(flat('#486747', 4) as THREE.MeshStandardMaterial),
      promHedgeEarthMat: texFlat('concrete_pavement_02', '#6B5A44', 13, 1.1),
      parking: merged(area(['parking']).map((a) => rot(new THREE.ShapeGeometry(poly(a.p)), 0.13))),
      parkingMat: texWorldMat(worldTex('asphalt_02'), '#C2B9A4', 3, 7),
      // a kerbed edge and painted bays, so a car park reads as a car park and not a slab dropped on the sand
      parkingKerb: merged(area(['parking']).map((a) => {
        const ring = new THREE.Shape(expand(a.p, 1.0).map(([x, z]) => new THREE.Vector2(x, -z)))
        // hole wound the other way round, or the triangulator fills it in instead of cutting it out
        ring.holes.push(new THREE.Path(a.p.slice().reverse().map(([x, z]) => new THREE.Vector2(x, -z))))
        return rot(new THREE.ShapeGeometry(ring), 0.09)
      })),
      parkingKerbMat: texFlat('concrete_pavement_02', '#B4AC98', 4, 3),
      parkingBays: merged(area(['parking']).flatMap((a) => bayStrips(a.p))),
      parkingBayMat: bayPaint(deepOffset(flat('#DDD6C2', 9))),
      // the wall body behind the paint, and the dark reveal between two bays: both belong to the
      // panel run, and they live here so this patch touches nothing the material patch touches
      promPanelBackMat: texFlat('concrete_pavement_02', '#A8A296', 5, 0.9),
      promPanelRevealMat: flat('#4A463E', 5, 0.95),
      pool: merged(area(['swimming_pool']).map((a) => rot(new THREE.ShapeGeometry(poly(a.p)), 0.035))),
    }
  }, [])
  return (
    <>
      <mesh geometry={plane(9000, 9000)} material={m.baseMat} position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      {m.sand.map((g, i) => (
        <mesh key={i} geometry={g} material={m.sandMat} receiveShadow />
      ))}
      <mesh geometry={m.green} material={flat('#77805D', 2)} receiveShadow />
      <mesh geometry={m.parkKerb} material={flat('#B9B3A6', 3, 0.85)} receiveShadow castShadow />
      <mesh geometry={m.promEarth} material={m.promEarthMat} receiveShadow />
      <mesh geometry={m.promApron} material={m.promApronMat} receiveShadow />
      <mesh geometry={m.promRock} material={m.promRockMat} receiveShadow />
      <mesh geometry={m.promHedgeEarth} material={m.promHedgeEarthMat} receiveShadow />
      <mesh geometry={m.promHedge} material={m.promHedgeMat} receiveShadow />
      <mesh geometry={m.promPave} material={m.promPaveMat} receiveShadow />
      <mesh geometry={m.promSlab} material={m.promSlabMat} receiveShadow />
      <mesh geometry={m.promKerb} material={m.promKerbMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promConc} material={m.promConcMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promWave} material={m.promWaveMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promConcTop} material={m.promConcTopMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promPanelBack} material={m.promPanelBackMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promPanelReveal} material={m.promPanelRevealMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promPanelW} material={m.promPanelWMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promPanelG} material={m.promPanelGMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promCap} material={m.promCapMat} receiveShadow />
      <mesh name="prom-edge" geometry={m.promRail} material={m.promRailMat} castShadow />
      <mesh geometry={m.parking} material={m.parkingMat} receiveShadow />
      <mesh geometry={m.parkingBays} material={m.parkingBayMat} receiveShadow />
      <mesh geometry={m.parkingKerb} material={m.parkingKerbMat} receiveShadow />
      <mesh geometry={m.pool} material={flat('#4FB0D0', 2, 0.3)} />
      <mesh geometry={m.pave} material={m.paveMat} receiveShadow />
      <mesh geometry={m.foot} material={m.footMat} receiveShadow />
      <mesh geometry={m.footSW} material={m.footSWMat} receiveShadow />
      <mesh geometry={m.footEdge} material={m.edgeMat} receiveShadow />
      {m.lampLine.map((g, i) => (
        <LampLine key={i} geometry={g} />
      ))}
      <mesh geometry={m.kerb} material={m.kerbMat} receiveShadow />
      <mesh geometry={m.kerbPaintA} material={m.kerbPaintAMat} receiveShadow />
      <mesh geometry={m.kerbPaintB} material={m.kerbPaintBMat} receiveShadow />
      <mesh geometry={m.kerbPaintG} material={m.kerbPaintGMat} receiveShadow />
      <NightGlow mats={[[m.kerbPaintAMat, 0.6], [m.promWaveMat, 0.5], [m.paveMat, 0.16], [m.footMat, 0.2]]} />
      <mesh geometry={m.medianCurb} material={m.medianCurbMat} receiveShadow />
      <mesh geometry={m.medianSoil} material={m.medianSoilMat} receiveShadow />
      <mesh geometry={m.median} material={m.medianMat} receiveShadow />
      <mesh geometry={m.medianPatch} material={m.medianPatchMat} receiveShadow />
      <mesh geometry={m.lanes} material={m.primaryMat} receiveShadow />
      <mesh geometry={m.road} material={m.roadMat} receiveShadow />
      {/* main's sea tint is kept; the single primary ribbon is not, because the two carriageway
          ribbons above already paint the same ground at the same height with the same material */}
      <SeaTint mat={m.seaMat} />
      <mesh geometry={m.sea} material={m.seaMat} />
      <mesh geometry={m.wet} material={m.wetMat} />
      <mesh geometry={m.shallow} material={m.shallowMat} />
      <mesh geometry={m.foam} material={m.foamMat} />
      <mesh geometry={plane(9000, 3000)} material={mat(SEA_FAR, { rough: 0.4, metal: 0.1, grade: false })} position={[1500, 0.02, 2400]} rotation={[-Math.PI / 2, 0, 0]} />
    </>
  )
}

// QA-only: &conf=1 paints every building by how its height was arrived at, from heights.json.
// Green measured, amber derived from levels, red inferred from the neighbourhood model, purple
// unmatched. The frame exists so a reader can see what is measured and what is assumed.
// Roof tones, picked per building from its own footprint so the same block always gets the same
// roof. An aerial is mostly roof: one black tone across every block is what made the city read as
// a model. Concrete, tar, weathered grey, terrace brick and the odd pale terrace, none of them black.
const ROOF_TONES = ['#9A9790', '#6E6E72', '#8C8A83', '#B9B3A4', '#7F7A6C', '#A2705A', '#616669', '#B4AE9F']
function roofTone(b: { p: number[][]; h: number }) {
  let h1 = 0
  for (const [x, z] of b.p) h1 = (h1 * 31 + Math.round(x * 3) + Math.round(z * 7) + Math.round(b.h * 11)) | 0
  return ROOF_TONES[Math.abs(h1) % ROOF_TONES.length]
}

const CONF_COLOUR: Record<string, string> = { measured: '#2E7D32', derived_levels: '#F2A03D', inferred: '#C0392B', unmatched: '#7B4FA0' }

function OsmBuildings() {
  const __t0 = performance.now()
  const confMode = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('conf') === '1'
  const { sides, roofs, mat: wallMat } = useMemo(() => {
    const sideG: THREE.BufferGeometry[] = []
    const roofG: THREE.BufferGeometry[] = []
    for (let bi = 0; bi < BUILDINGS.length; bi++) {
      if (FRONTAGE_OSM.has(bi)) continue // built in detail by FrontageRow
      const b = BUILDINGS[bi]
      let pts = b.p
      // ExtrudeGeometry wants a consistent winding
      const shape = poly(pts)
      const g = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false })
      g.rotateX(-Math.PI / 2)
      const col = confMode ? new THREE.Color(CONF_COLOUR[b.conf] ?? '#888888') : new THREE.Color(b.color)
      const roofCol = confMode ? col.clone().multiplyScalar(1.12) : new THREE.Color(roofTone(b))
      for (const grp of g.groups) {
        const part = new THREE.BufferGeometry()
        for (const name of ['position', 'normal', 'uv'] as const) {
          const a = g.getAttribute(name)
          part.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(grp.start * a.itemSize, (grp.start + grp.count) * a.itemSize), a.itemSize))
        }
        const c = grp.materialIndex === 0 ? roofCol : col
        const cols = new Float32Array(grp.count * 3)
        for (let i = 0; i < grp.count; i++) cols.set([c.r, c.g, c.b], i * 3)
        part.setAttribute('color', new THREE.BufferAttribute(cols, 3))
        ;(grp.materialIndex === 0 ? roofG : sideG).push(part)
      }
      // A parapet lip round the roof edge. From the air a bare extruded box reads as an untextured
      // block: the lip gives every roof an edge, a shadow line and a little relief, which is most of
      // what separates a city from a pile of blocks at 140 m.
      // Rooftop plant: a stair head and the black water tanks that stand on nearly every Vizag
      // terrace. At 140 m a parapet lip is two pixels and reads as nothing; these are metres across
      // and they are what actually tells you a roof is a roof.
      let minX = Infinity
      let maxX = -Infinity
      let minZ = Infinity
      let maxZ = -Infinity
      let area = 0
      for (let i = 0; i < pts.length; i++) {
        const [ax, az] = pts[i]
        const [bx, bz] = pts[(i + 1) % pts.length]
        minX = Math.min(minX, ax)
        maxX = Math.max(maxX, ax)
        minZ = Math.min(minZ, az)
        maxZ = Math.max(maxZ, az)
        area += ax * bz - bx * az
      }
      area = Math.abs(area) / 2
      const cx = (minX + maxX) / 2
      const cz = (minZ + maxZ) / 2
      const seed = Math.abs(Math.round(cx * 7 + cz * 13)) % 97
      const addBox = (g: THREE.BufferGeometry, c: THREE.Color) => {
        const ng = g.index ? g.toNonIndexed() : g
        const n = ng.getAttribute('position').count
        const cols = new Float32Array(n * 3)
        for (let k = 0; k < n; k++) cols.set([c.r, c.g, c.b], k * 3)
        ng.setAttribute('color', new THREE.BufferAttribute(cols, 3))
        roofG.push(ng)
      }
      if (area > 180 && maxX - minX > 6 && maxZ - minZ > 6) {
        // stair head, set off centre so it does not read as a chimney on every block
        const sw = 2.6
        const sd = 2.2
        const sh = 2.4
        const sx = cx + ((seed % 5) - 2) * 0.18 * (maxX - minX) * 0.25
        const sz = cz + ((seed % 3) - 1) * 0.18 * (maxZ - minZ) * 0.25
        const stair = new THREE.BoxGeometry(sw, sh, sd)
        stair.translate(sx, b.h + sh / 2, sz)
        addBox(stair, col.clone().multiplyScalar(0.92))
        // water tanks: black cylinders, one on a mid roof, two on a big one
        const tanks = area > 500 ? 2 : 1
        for (let t = 0; t < tanks; t++) {
          const r = 0.9 + ((seed + t * 17) % 5) * 0.12
          const hgt = 1.5 + ((seed + t * 11) % 4) * 0.18
          const tx = cx + (t === 0 ? -0.28 : 0.3) * (maxX - minX) * 0.35
          const tz = cz + (t === 0 ? 0.3 : -0.26) * (maxZ - minZ) * 0.35
          const tank = new THREE.CylinderGeometry(r, r, hgt, 10)
          tank.translate(tx, b.h + hgt / 2, tz)
          addBox(tank, new THREE.Color('#2B2C31'))
        }
      }
      const lip = 0.55
      const thick = 0.3
      const lipCol = roofCol.clone().multiplyScalar(0.82)
      for (let i = 0; i < pts.length; i++) {
        const ax = pts[i][0]
        const az = pts[i][1]
        const bx = pts[(i + 1) % pts.length][0]
        const bz = pts[(i + 1) % pts.length][1]
        const len = Math.hypot(bx - ax, bz - az)
        if (len < 0.8) continue
        const box = new THREE.BoxGeometry(len, lip, thick).toNonIndexed()
        box.rotateY(-Math.atan2(bz - az, bx - ax))
        box.translate((ax + bx) / 2, b.h + lip / 2, (az + bz) / 2)
        const n = box.getAttribute('position').count
        const cols = new Float32Array(n * 3)
        for (let k = 0; k < n; k++) cols.set([lipCol.r, lipCol.g, lipCol.b], k * 3)
        box.setAttribute('color', new THREE.BufferAttribute(cols, 3))
        roofG.push(box)
      }
    }
    const join = (arr: THREE.BufferGeometry[]) => {
      let n = 0
      for (const g of arr) n += g.getAttribute('position').count
      const out = new THREE.BufferGeometry()
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
        const buf = new Float32Array(n * size)
        let o = 0
        for (const g of arr) {
          const a = g.getAttribute(name).array as Float32Array
          buf.set(a, o)
          o += a.length
        }
        out.setAttribute(name, new THREE.BufferAttribute(buf, size))
      }
      return out
    }
    return {
      sides: join(sideG),
      roofs: join(roofG),
      mat: {
        // ExtrudeGeometry writes UVs in METRES, so a texture with the default repeat of 1 tiles once
        // per metre: at any distance those windows average out to the flat grey the opening frame
        // showed. One window bay every 3.6 m and one storey every 3.0 m is what a Vizag street wall
        // actually repeats at, and it is the difference between a wall and a box.
        wall: wallPlaster(
          new THREE.MeshStandardMaterial({ map: facadeMap(), vertexColors: true, roughness: 0.85 }),
        ),
        roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
      },
    }
  }, [confMode])
  phase('osm:buildings (extrude + merge)', __t0, { buildings: BUILDINGS.length })
  return (
    <>
      <mesh geometry={sides} material={wallMat.wall} castShadow receiveShadow />
      <mesh geometry={roofs} material={wallMat.roof} castShadow receiveShadow />
      {MASSING && <Massing />}
      {/* LOVE VIZAG: position from the street record, which lists it at (678, -463) on the inland
          footpath, 52 m in front of the TU-142 Museum at (685, -515). Facing the road and the sea. */}
      <LoveVizag x={678} z={-463} rot={0} />
    </>
  )
}

const POI_STYLE: Record<string, { te: string; bg: string; fg: string }> = {
  cafe: { te: 'కేఫ్', bg: '#1F5A4A', fg: '#FFF6E5' },
  restaurant: { te: 'రెస్టారెంట్', bg: C.SIGN_RED, fg: C.WALL_BUTTER },
  fast_food: { te: 'ఫాస్ట్ ఫుడ్', bg: C.FLAME, fg: '#FFF6E5' },
  ice_cream: { te: 'ఐస్ క్రీమ్', bg: '#B64E7A', fg: '#FFF6E5' },
  bank: { te: 'బ్యాంక్', bg: '#1F3A5F', fg: '#FFF6E5' },
  artwork: { te: 'కళ', bg: '#6A4A8A', fg: '#FFF6E5' },
}

function PoiSigns() {
  const list = POIS.filter((p) => POI_STYLE[p.k] && Math.abs(p.x) < 430 && Math.abs(p.z) < 430).slice(0, 24)
  return (
    <>
      {list.map((p, i) => {
        const st = POI_STYLE[p.k]
        // face the road
        const face = Math.atan2(0.46, 0.887) + Math.PI / 2 + (p.z < roadZ(p.x) ? Math.PI : 0)
        return (
          <group key={i} position={[p.x, 0, p.z]} rotation={[0, face, 0]}>
            <Cyl rt={0.06} rb={0.06} h={2.6} p={[0, 1.3, 0]} c={C.GRILLE} grade={false} />
            <Sign p={[0, 2.5, 0.06]} w={3} h={0.8} spec={{ title: p.n.toUpperCase().slice(0, 24), kn: st.te, sub: p.k.replace('_', ' ').toUpperCase(), bg: st.bg, fg: st.fg }} frame={C.STEEL} />
          </group>
        )
      })}
    </>
  )
}

/** The sea reads the same clock the sky does: nearly black at 5 AM, blue at noon. */
function SeaTint({ mat }: { mat: THREE.MeshStandardMaterial }) {
  const base = useMemo(() => new THREE.Color(SEA), [])
  useFrame(() => {
    const night = daylight.look.night
    mat.color.copy(base).multiplyScalar(1 - 0.82 * night)
  })
  return null
}

/**
 * Kali Temple, RK Beach. Rebuilt from the dedicated temple record, not from the line in the street
 * block.
 *
 * Measured, and used as the plan: the precinct runs 104.4 m east-west by 54.5 m north-south between
 * 17.71212 and 17.712609 N and 83.318567 and 83.319552 E, which is x -523.4 to -418.9 and z 99.2 to
 * 153.6 in this district's frame. The shrine stands 47.4 m back from the road centreline, leaving a
 * forecourt about 30 m deep between the frontage wall and the plinth. The temple block itself is
 * 56.8 m by 39.3 m, so the building is far larger on its plot than the first pass was.
 *
 * Height: no published figure. The record's approximation is 15 to 18 m to the finial, read against
 * the parapet of the five-storey block behind, with a 4 m error band. This sits at about 17 m, inside
 * that range, and the sanctum is sized from the presiding image: a four-foot standing Kali on a
 * marble pedestal, so a garbha griha that holds a 1.2 m image plus the small Kali and the two idols.
 *
 * Nine pinnacles, never minarets: one account mentions three minarets and contradicts the navaratna
 * form in every other source.
 *
 * Deliberately NOT built, because the record leaves them unverified: the gate (position, and whether
 * there is one or more), the flagstaff, the steps and porch from the road to the sanctum, where the
 * office, priests' quarters and kitchen sit, and whether the forecourt is raised. The approach stays
 * empty until he photographs it. The opening in the wall below is the forecourt's parking access,
 * not a claimed gate.
 */
/** Beach Road's centreline z at a given x, interpolated from the frontage road line. */
function roadZAtX(x: number): number {
  for (let i = 1; i < ROAD_LINE.length; i++) {
    const [ax, az] = ROAD_LINE[i - 1]
    const [bx, bz] = ROAD_LINE[i]
    if (Math.abs(bx - ax) > 1e-6 && x >= Math.min(ax, bx) && x <= Math.max(ax, bx)) {
      return az + ((bz - az) * (x - ax)) / (bx - ax)
    }
  }
  return NaN
}

function Temple() {
  const cream = '#EFE7D6'
  const creamDeep = '#E2D7C2'
  const red = '#8E3B2E'
  const gold = '#C9A227'
  const wallGreen = '#2F6B4F'
  const ROOF = 11.4
  // footpathZ: the inland edge of the footpath at a given world x, from the road line and the
  // district's own lane/median/footpath widths. Measured, not chosen.
  const footpathZ = (x: number) => roadZAtX(x) - (MEDIAN / 2 + LANE + FOOTPATH + 0.25)
  // Placed on the mapped building footprint centre (17.7123057 N, 83.3188333 E through the district
  // transform), not the grounds centre. The grounds polygon still sets the plot: the plinth and the
  // forecourt run inside z 99.2 to 153.6. The block used to stand at the grounds centre (-498.2,
  // 115.9), which put the shrine 17.3 m north of its own footprint. The 47.4 m back-from-road
  // figure was derived from that old position, so it gave way to the trace.
  const TEMPLE_X = -495.1
  const TEMPLE_Z = 132.9
  const forecourtShape = useMemo(() => {
    const shape = new THREE.Shape()
    const x0 = TEMPLE_X - 20
    const x1 = TEMPLE_X + 20
    const innerZ = TEMPLE_Z + 17 // the plinth's road-side face
    shape.moveTo(x0 - TEMPLE_X, -(innerZ - TEMPLE_Z))
    shape.lineTo(x1 - TEMPLE_X, -(innerZ - TEMPLE_Z))
    const n = 8
    for (let i = 0; i <= n; i++) {
      const x = x1 + ((x0 - x1) * i) / n
      shape.lineTo(x - TEMPLE_X, -(footpathZ(x) - TEMPLE_Z))
    }
    shape.lineTo(x0 - TEMPLE_X, -(innerZ - TEMPLE_Z))
    const g = new THREE.ShapeGeometry(shape)
    g.rotateX(-Math.PI / 2)
    return g
  }, [])
  const forecourtMat = useMemo(() => new THREE.MeshStandardMaterial({ color: C.CONCRETE_AGED, roughness: 0.95 }), [])
  // [x, z, height, top radius, bottom radius] - centre tallest, then the axes, then the corners.
  const spires: [number, number, number, number, number][] = [
    [0, 0, 4.6, 0.66, 2.1],
    [-5.2, 0, 3.4, 0.58, 1.7],
    [5.2, 0, 3.4, 0.58, 1.7],
    [0, -4.6, 3.4, 0.58, 1.7],
    [0, 4.6, 3.4, 0.58, 1.7],
    [-5.2, -4.6, 2.8, 0.5, 1.5],
    [5.2, -4.6, 2.8, 0.5, 1.5],
    [-5.2, 4.6, 2.8, 0.5, 1.5],
    [5.2, 4.6, 2.8, 0.5, 1.5],
  ]
  return (
    <group position={[TEMPLE_X, 0, TEMPLE_Z]}>
      {/* The forecourt meets the street.
          It used to be a 40 x 30 m rectangle at a fixed z, and Beach Road runs diagonally here, so the
          paving fell 12 m short of the footpath at the west end (the bare wedge) and overshot into the
          street at the east end. The outer edge now follows the road's own footpath line, interpolated
          from the frontage road line, so the precinct meets the pavement along its whole frontage. */}
      <mesh geometry={forecourtShape} material={forecourtMat} position={[0, 0.06, 0]} receiveShadow />
      {/* the line from the pavement to the door: a pale stone band, so the way in is obvious */}
      <Box
        s={[3.4, 0.02, footpathZ(TEMPLE_X) - (TEMPLE_Z + 17)]}
        p={[0, 0.15, (footpathZ(TEMPLE_X) + (TEMPLE_Z + 17)) / 2 - TEMPLE_Z]}
        c="#DED6C6"
        shadow={false}
      />
      {[-12, -6, 6, 12].map((x) => (
        <Box key={x} s={[0.12, 0.02, 5.0]} p={[x, 0.14, 34]} c="#EDEAE2" shadow={false} />
      ))}
      {/* green-and-white boundary wall along the frontage, on the footpath line, parking access open.
          Painted masonry, not a hedge: a white painted face, a green plinth band and a coping that
          overhangs, which is what stops a plain green box reading as planting. */}
      {[0, 1].map((i) => [i ? TEMPLE_X + 10.2 : TEMPLE_X - 20, i ? TEMPLE_X + 20 : TEMPLE_X - 9.8] as [number, number]).map(([xa, xb], i) => {
        // 2 m back from the footpath edge and 1.35 m high: at 1.9 m on the edge it hid the temple
        // from the pavement, and a boundary wall is not a screen
        const za = footpathZ(xa) - 2.0
        const zb = footpathZ(xb) - 2.0
        const L = Math.hypot(xb - xa, zb - za)
        const yaw = -Math.atan2(zb - za, xb - xa)
        const cx = (xa + xb) / 2 - TEMPLE_X
        const cz = (za + zb) / 2 - TEMPLE_Z
        return (
          <group key={i} position={[cx, 0, cz]} rotation={[0, yaw, 0]}>
            <Box s={[L, 1.35, 0.42]} p={[0, 0.675, 0]} c="#EFEDE6" />
            <Box s={[L, 0.42, 0.5]} p={[0, 0.21, 0]} c={wallGreen} shadow={false} />
            <Box s={[L + 0.24, 0.13, 0.6]} p={[0, 1.41, 0]} c="#D8D2C4" shadow={false} />
          </group>
        )
      })}
      {/* red P at the frontage */}
      <Cyl rt={0.06} rb={0.06} h={2.4} p={[13.4, 1.2, 41.0]} c={C.STEEL} metal={0.4} />
      <Box s={[0.9, 1.1, 0.12]} p={[13.4, 2.6, 41.0]} c="#B3261E" shadow={false} />
      <Box s={[0.34, 0.62, 0.14]} p={[13.4, 2.66, 40.95]} c="#FFFFFF" shadow={false} />

      {/* plinth, and the shrine standing on it */}
      <Box s={[48, 1.0, 34]} p={[0, 0.5, 0]} c={C.CONCRETE_AGED} />
      <Box s={[36, 1.4, 26]} p={[0, 1.7, 0]} c={red} shadow={false} />
      <Box s={[35.6, 4.4, 25.6]} p={[0, 4.6, 0]} c={cream} />
      <Box s={[36.6, 0.45, 26.6]} p={[0, 7.0, 0]} c={creamDeep} shadow={false} />
      {/* pilasters along the front, between the openings */}
      {[-15.2, -9.2, -3.2, 3.2, 9.2, 15.2].map((x) => (
        <Box key={x} s={[0.7, 4.4, 0.7]} p={[x, 4.6, 12.9]} c={creamDeep} />
      ))}
      {/* the sanctum storey */}
      <Box s={[20, 4.2, 15]} p={[0, 9.3, 0]} c={cream} />
      <Box s={[21, 0.4, 16]} p={[0, ROOF - 0.15, 0]} c={creamDeep} shadow={false} />
      {/* arched entrance: recess, then the sanctum lit behind it */}
      <Box s={[4.6, 5.2, 0.4]} p={[0, 3.9, 12.85]} c="#2A211C" shadow={false} />
      <Box s={[3.2, 4.4, 0.12]} p={[0, 3.6, 13.1]} c="#E8B267" shadow={false} />
      <Box s={[5.2, 0.4, 0.5]} p={[0, 6.7, 12.85]} c={creamDeep} shadow={false} />
      {/* the board over the door */}
      <Sign
        p={[0, 7.9, 12.9]}
        w={8.0}
        h={1.5}
        spec={{ title: 'KALI TEMPLE', kn: 'కాళీ దేవాలయం', sub: 'SRI KALIMATHA · RK BEACH', bg: '#7A2B2B', fg: '#FFF6E5' }}
        frame={C.STEEL}
      />
      {/* nine pinnacles: drum, ridged shaft, gold finial */}
      {spires.map(([x, z, h, rt, rb], i) => (
        <group key={i}>
          <Box s={[rb * 2.3, 0.7, rb * 2.3]} p={[x, ROOF + 0.35, z]} c={cream} />
          <Cyl rt={rt} rb={rb} h={h} p={[x, ROOF + 0.7 + h / 2, z]} c={cream} />
          <Cyl rt={rt * 1.18} rb={rt * 1.18} h={0.26} p={[x, ROOF + 0.7 + h + 0.12, z]} c={creamDeep} shadow={false} />
          <mesh geometry={sphere(rt * 0.95, 12, 10)} position={[x, ROOF + 1.0 + h, z]} material={mat(gold, { metal: 0.6, rough: 0.35 })} />
          <Cyl rt={0.05} rb={0.11} h={0.85} p={[x, ROOF + 1.85 + h, z]} c={gold} metal={0.6} />
        </group>
      ))}
    </group>
  )
}



/** Inland massing on the stretch OSM leaves empty: one block per named street-record entry.
 *  Why it exists and what is a choice are in ./massing.json, per block. */
// QA: ?massing=0 drops the procedural patches, so a frame can say whether they are what is on screen.
const MASSING = typeof location === 'undefined' || new URLSearchParams(location.search).get('massing') !== '0'

function Massing() {
  const data = massingRaw as unknown as { patches: { x: number; z: number; w: number; d: number; h: number; rot: number; tint: string }[] }
  // one material per patch, because the window repeat has to follow the block's own size: a single
  // shared material stretched one window across a 34 m museum frontage and read as a bare slab.
  const mats = useMemo(() => {
    const base = windowTex()
    return data.patches.map((f) => {
      const t = base.clone()
      t.needsUpdate = true
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(Math.max(1, Math.round(f.w / 3.6)), Math.max(1, Math.round(f.h / 2.1)))
      return new THREE.MeshStandardMaterial({ map: t, roughness: 0.86, color: f.tint })
    })
  }, [data])
  // Forecourt: bare earth between the road and the blocks is what made the stretch read as blocks
  // dropped on a plain, so each block gets paving from its road face to the footpath edge, with a
  // verge strip on the road side of that paving.
  const paveMat = useMemo(() => mat('#C9C2B2', { rough: 0.95 }), [])
  const vergeMat = useMemo(() => mat('#7C8557', { rough: 0.98, grade: false }), [])
  const fore = useMemo(() => {
    const roadZ = (x: number) => 105 - 0.524 * (x + 389)
    return data.patches
      .map((f) => {
        const half = (Math.abs(Math.sin(f.rot)) * f.d + Math.abs(Math.cos(f.rot)) * f.w) / 2
        const front = f.z + half
        const edge = roadZ(f.x) - 13
        const depth = edge - front
        if (depth < 2) return null
        return { x: f.x, z: (front + edge) / 2, w: f.w + 2, d: depth, rot: f.rot, vd: Math.min(4, depth * 0.35) }
      })
      .filter((v): v is { x: number; z: number; w: number; d: number; rot: number; vd: number } => !!v)
  }, [data])
  return (
    <>
      {fore.map((f, i) => (
        <mesh key={`p${i}`} position={[f.x, 0.035, f.z]} rotation={[-Math.PI / 2, 0, f.rot]} receiveShadow>
          <planeGeometry args={[f.w, f.d]} />
          <primitive object={paveMat} attach="material" />
        </mesh>
      ))}
      {fore.map((f, i) => (
        <mesh key={`v${i}`} position={[f.x, 0.04, f.z + f.d / 2 - f.vd / 2]} rotation={[-Math.PI / 2, 0, f.rot]} receiveShadow>
          <planeGeometry args={[f.w, f.vd]} />
          <primitive object={vergeMat} attach="material" />
        </mesh>
      ))}
      {data.patches.map((f, i) => (
        <Box key={i} s={[f.w, f.h, f.d]} p={[f.x, f.h / 2, f.z]} r={[0, f.rot, 0]} material={mats[i]} />
      ))}
    </>
  )
}

/**
 * The district is 1.2 km of geometry and it takes tens of seconds to build on a slow phone. It takes
 * no props, so a parent re-render must not rebuild it: without memo, every store change while the
 * page was loading re-rendered this whole tree, which is why the district was built three times
 * before the first frame (marks at 12.6 s, 17.8 s and 52.6 s).
 */
export const RKBeachWorld = memo(function RKBeachWorld() {
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  // QA: ?comp=1 exposes the scene, the camera and the frontage height audit so a probe can price what
  // is actually inside the frustum and say where every storey on the row came from.
  useEffect(() => {
    if (typeof window === 'undefined' || !new URLSearchParams(window.location.search).has('comp')) return
    const w = window as unknown as { __scene?: unknown; __camera?: unknown; __heights?: unknown }
    w.__scene = scene
    w.__camera = camera
    w.__heights = HEIGHT_AUDIT
  }, [scene, camera])
  // first render of the district: the gap between this mark and scene:ready is geometry, materials
  // and the first drawn frames
  try {
    performance.mark('district:first-render')
  } catch {}
  return (
    <>
      <Horizon />
      <FarShore />
      <OsmGround />
      <OsmBuildings />
      <StaticMerge>
        <FrontageRow />
        <Submarine />
        <Temple />
        {PALMS.map((t) => (
          <PalmTree key={t.seed} p={[t.x, BASE, t.z]} s={t.s} seed={t.seed} />
        ))}
        <PoiSigns />
      </StaticMerge>
      {/* Walkers are held back: the component loads its character models after the scene is
          ready, and in every frame I shot tonight the promenade was empty. A street with invisible
          pedestrians is a street with a load cost and no people, so it stays out until one frame
          shows them walking. */}
      {/* <Pedestrians /> */}
      <Portal pose={PORTAL} />
    </>
  )
})
