'use client'

import { useEffect, useRef, type ReactElement } from 'react'
import { C } from '@/lib/palette'
import { BASE, FH } from '../../layout'
import * as THREE from 'three'
import { mat, roomGlassMat } from '../../materials'
import { Awning, Box, Cyl, Shutter, Sign } from '../../world/kit'
import { FRONTAGE, atS, ROAD_LEN, LANE, MEDIAN, FOOTPATH, type FrontagePlot } from './frontage'
import { AREAS } from './osm'
import { Scooter } from '../../world/Props'
import { farFacadeTex, rng, type SignSpec } from '../../textures'
import { planArrival } from '../active'

/**
 * Beach Road, built block by block: the landward row of the RK Beach frontage.
 * Every plot is a real footprint where OSM has one (own size, own position, own name
 * on the board) and a completed plot where it does not. Local +Z faces the road.
 *
 * Cost discipline: the row is 1.2 km long, so a plot is a painted block with floor
 * bands, two windows a floor on the street face, a parapet, and all the detail the
 * street actually shows at eye level - shopfront, board, awning, shutter, step,
 * compound wall and gate. Roughly 35 pieces a plot instead of the ~400 a full
 * kit Building costs, which is what keeps the district's merge inside a few seconds.
 */

const G = 3.5 // ground floor: shop height
const SHOP_DEPTH = 2.1 // how far the shop interior runs back from the street face

// Shopfront glazing is the one see-through surface on the row: the room behind it has to read
// through the glass, so it is drawn without a depth write and the mullions in front of it carry
// the frame. Everything else on the row stays opaque.
let shopGlass: THREE.MeshStandardMaterial | undefined
function shopGlassMat() {
  return (shopGlass ??= new THREE.MeshStandardMaterial({
    color: '#DCE8EC',
    roughness: 0.08,
    metalness: 0.2,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  }))
}

/** Shop soffit lights. Four warm tones at four strengths, picked per shop, so a row of shops reads
    as a row and not as one strip: same height, same idea, different light in each opening. */
const LIGHT = [
  { c: '#FFE7BE', e: '#FFC98A', i: 1.55 },
  { c: '#FFF0D2', e: '#FFD8A6', i: 1.2 },
  { c: '#F7E4C8', e: '#E9B87E', i: 1.75 },
  { c: '#FFEFD9', e: '#FFC06B', i: 1.0 },
]

/**
 * A board, drawn where the plot puts it, and reporting where it actually landed. The position comes
 * from the group's own world matrix after mount, not from a second copy of the transform maths: every
 * inference about where a board sits has cost a wrong arrival today.
 */
function BoardAt({ name, at, w, h, spec, frame }: { name: string; at: [number, number, number]; w: number; h: number; spec: SignSpec; frame: string }) {
  const ref = useRef<THREE.Group>(null)
  useEffect(() => {
    if (!ref.current) return
    const v = new THREE.Vector3()
    ref.current.getWorldPosition(v)
    const list = ((window as unknown as { __boardPos?: { name: string; x: number; y: number; z: number }[] }).__boardPos ??= [])
    list.push({ name, x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2) })
  }, [name])
  return (
    <group ref={ref} position={at}>
      <Sign p={[0, 0, 0]} w={w} h={h} spec={spec} frame={frame} />
    </group>
  )
}

/** Ground-floor shopfront: piers, lintel, open interior, shutter, board, awning, step. */
function ShopFront({ p }: { p: FrontagePlot }) {
  const shop = p.shop
  if (!shop) return null
  const w = p.w
  const zf = p.d / 2
  const bw = Math.min(w - 0.9, 6.6)
  const nGoods = Math.min(4, Math.max(2, Math.round(w / 3)))
  // which of the four soffit lights this shop gets, fixed by its own name so it never changes
  const li = (() => {
    let h = 0
    for (const ch of shop.sign.title) h = (h * 31 + ch.charCodeAt(0)) | 0
    return Math.abs(h) % LIGHT.length
  })()
  return (
    <group>
      <Box s={[0.6, G, 0.8]} p={[-w / 2 + 0.35, G / 2, zf - 0.4]} c={p.trim} />
      <Box s={[0.6, G, 0.8]} p={[w / 2 - 0.35, G / 2, zf - 0.4]} c={p.trim} />
      <Box s={[w, 0.62, 0.8]} p={[0, G - 0.31, zf - 0.4]} c={p.wall} />
      {/* the room: back wall two metres in, so the opening reads as a space rather than a panel,
          and it carries its own light because no street light reaches inside a recess this deep */}
      <Box
        s={[w - 1.35, 2.8, 0.14]}
        p={[0, 1.4, zf - 2.02]}
        c="#6E5340"
        grade={false}
        shadow={false}
        material={mat('#6E5340', { emissive: '#4A3527', emissiveIntensity: 0.8, rough: 0.95, grade: false })}
      />
      {/* the shop's own light: a warm soffit panel at the head of the opening, the brightest thing inside.
          It is inset a third of the plot from each edge and its warmth and strength vary shop by shop,
          because a row of identical panels at the same height reads down the street as one continuous
          band of light rather than as separate shops. The gap is the shop boundary; the difference in
          the light is what makes each one its own. */}
      <Box
        s={[Math.max(1.6, w - 3.2), 0.1, 0.9]}
        p={[0, 2.6, zf - 1.0]}
        c={LIGHT[li].c}
        grade={false}
        shadow={false}
        material={mat(LIGHT[li].c, {
          emissive: LIGHT[li].e,
          emissiveIntensity: LIGHT[li].i,
          grade: false,
        })}
      />
      {/* a doorway at the back and a silhouette at the counter: shapes to read inside, not texture */}
      <Box s={[1.0, 2.05, 0.1]} p={[-w / 2 + 1.6, 1.02, zf - 1.94]} c="#2A2320" grade={false} shadow={false} />
      <Box s={[0.36, 1.08, 0.3]} p={[w / 2 - 2.1, 0.54, zf - 1.55]} c="#241E1A" grade={false} shadow={false} />
      <Box s={[w - 1.5, 0.06, 2.2]} p={[0, 0.03, zf - 1.9]} c={C.KOTA} grade={false} shadow={false} />
      <Box s={[w - 2.4, 0.9, 0.55]} p={[0, 0.45, zf - 1.15]} c={C.WOOD} rough={0.7} />
      <Box s={[w - 2.3, 0.06, 0.62]} p={[0, 0.93, zf - 1.15]} c={C.WALL_WHITE} rough={0.4} grade={false} />
      {Array.from({ length: nGoods }, (_, i) => (
        <Box
          key={i}
          s={[0.34 + (i % 3) * 0.08, 0.24 + (i % 2) * 0.1, 0.34]}
          p={[-w / 2 + 1.6 + i * 1.35, 1.12, zf - 1.88]}
          c={shop.goods[i % shop.goods.length]}
          rough={0.6}
          grade={false}
          shadow={false}
        />
      ))}
      <Box s={[w - 1.35, 0.26, 0.3]} p={[0, G - 0.75, zf - 0.12]} c="#8E98A3" metal={0.3} rough={0.5} grade={false} />
      {/* glazing: a door at one end, one pane across the rest, mullions and a transom in front of it.
          A shopfront is glass you look through, not a hole across the whole frontage: the frames give
          the eye something at the opening to read the depth against. */}
      {(() => {
        const ow = w - 1.2
        const doorW = 1.05
        const glazedW = ow - doorW
        const mull = '#3F4548'
        const doorX = -ow / 2 + doorW / 2
        const bays = Math.max(2, Math.round(glazedW / 2.3))
        const parts: ReactElement[] = []
        parts.push(<Box key="gl" s={[glazedW, 2.35, 0.03]} p={[doorW / 2, 1.31, zf - 0.1]} material={shopGlassMat()} shadow={false} />)
        parts.push(<Box key="glh" s={[glazedW, 0.1, 0.09]} p={[doorW / 2, 2.5, zf - 0.06]} c={mull} metal={0.2} rough={0.5} grade={false} />)
        parts.push(<Box key="gls" s={[glazedW, 0.16, 0.14]} p={[doorW / 2, 0.14, zf - 0.06]} c={C.WALL_WHITE} rough={0.5} grade={false} />)
        parts.push(<Box key="glt" s={[glazedW, 0.07, 0.09]} p={[doorW / 2, 2.12, zf - 0.06]} c={mull} metal={0.2} rough={0.5} grade={false} />)
        for (let i = 0; i <= bays; i++) {
          const x = doorW / 2 - glazedW / 2 + (i * glazedW) / bays
          parts.push(<Box key={`m${i}`} s={[0.09, 2.42, 0.12]} p={[x, 1.35, zf - 0.06]} c={mull} metal={0.2} rough={0.5} grade={false} />)
        }
        parts.push(<Box key="door" s={[doorW - 0.08, 2.35, 0.07]} p={[doorX, 1.2, zf - 0.09]} c={C.WOOD} rough={0.65} />)
        parts.push(<Box key="doorv" s={[doorW - 0.42, 0.85, 0.03]} p={[doorX, 1.62, zf - 0.13]} material={shopGlassMat()} shadow={false} />)
        parts.push(<Box key="doorj" s={[0.09, 2.42, 0.12]} p={[doorX + doorW / 2, 1.35, zf - 0.06]} c={mull} metal={0.2} rough={0.5} grade={false} />)
        parts.push(<Box key="doorh" s={[0.05, 0.26, 0.06]} p={[doorX + doorW / 2 - 0.16, 1.02, zf - 0.15]} c="#B9BEC2" metal={0.7} rough={0.3} grade={false} />)
        return parts
      })()}
      {shop.shutter === 'half' && <Shutter p={[0, G - 1.15, zf - 0.05]} w={w - 1.35} h={1.0} />}
      {shop.shutter === 'closed' && <Shutter p={[0, 1.5, zf - 0.05]} w={w - 1.35} h={2.9} />}
      {/* One name or three: the frontage is split between them, because a building that holds three
          shops shows three boards side by side and one board in the middle would name a third of it. */}
      {(() => {
        const names = [shop.sign, ...(shop.more ?? [])]
        const usable = w - 1.2
        const slot = usable / names.length
        const sw = Math.min(slot - 0.25, 6.6)
        return names.map((sp, i) => (
          <Sign
            key={i}
            p={[-usable / 2 + slot * (i + 0.5), G + 0.72, zf + 0.04]}
            w={sw}
            h={1.12}
            spec={sp}
            frame={shop.real ? C.WALL_WHITE : C.GRILLE}
          />
        ))
      })()}
      {shop.awning && (
        <Awning p={[0, G - 0.05, zf + 0.42]} w={w - 1.0} depth={1.7} a={shop.real ? C.SIGN_RED : C.AUTO_GREEN} b={C.WALL_WHITE} drop={0.34} />
      )}
      <Box s={[w - 1.2, 0.16, 1.1]} p={[0, 0.08, zf + 0.6]} c={C.CONCRETE_AGED} grade={false} />
    </group>
  )
}

/** Low compound wall with a gate: what most of this row shows from the road. */
function Compound({ p }: { p: FrontagePlot }) {
  const w = p.w
  const zf = p.d / 2 + 0.7
  const h = 1.65
  const gate = Math.min(3.4, w * 0.4)
  const seg = (w - gate) / 2
  return (
    <group>
      {/* The compound walls on this road are painted bright red with white railings on top; the
          dated Matsyadarshini photo is the reference. Under a cool lamp pool the red must hold its
          R with G and B well under it, so the albedo stays saturated rather than dusty. */}
      <Box s={[seg, h, 0.24]} p={[-w / 2 + seg / 2, h / 2, zf]} c="#C0392B" rough={0.9} grade={false} />
      <Box s={[seg, h, 0.24]} p={[w / 2 - seg / 2, h / 2, zf]} c="#C0392B" rough={0.9} grade={false} />
      <Box s={[seg + 0.1, 0.12, 0.34]} p={[-w / 2 + seg / 2, h, zf]} c="#F2F2EE" grade={false} />
      <Box s={[seg + 0.1, 0.12, 0.34]} p={[w / 2 - seg / 2, h, zf]} c="#F2F2EE" grade={false} />
      <Box s={[0.34, h + 0.5, 0.34]} p={[-gate / 2 - 0.1, (h + 0.5) / 2, zf]} c={p.trim} />
      <Box s={[0.34, h + 0.5, 0.34]} p={[gate / 2 + 0.1, (h + 0.5) / 2, zf]} c={p.trim} />
      <Box s={[gate, 0.06, 0.08]} p={[0, 1.35, zf]} c={C.GRILLE} metal={0.4} rough={0.5} grade={false} />
      <Box s={[gate, 0.06, 0.08]} p={[0, 0.35, zf]} c={C.GRILLE} metal={0.4} rough={0.5} grade={false} />
    </group>
  )
}

/** Terracotta pitched roof over the frontage row, sitting on the parapet line. */
function TileRoof({ p }: { p: FrontagePlot }) {
  const H = p.floors * FH + 0.9
  const pitch = 0.34
  const half = p.d / 2 + 0.35
  const L = half / Math.cos(pitch)
  const rise = half * Math.tan(pitch)
  return (
    <group>
      <Box s={[p.w + 0.7, 0.16, L]} p={[0, H + rise / 2, half / 2]} r={[pitch, 0, 0]} c={C.ROOF_TILE} />
      <Box s={[p.w + 0.7, 0.16, L]} p={[0, H + rise / 2, -half / 2]} r={[-pitch, 0, 0]} c={C.ROOF_TILE} />
      <Box s={[p.w + 0.8, 0.15, 0.5]} p={[0, H + rise, 0]} c={C.TERRACOTTA} grade={false} />
    </group>
  )
}

/**
 * One floor of the street face, built with depth rather than painted: a spandrel band standing
 * 60 mm proud of the wall, a head band above the opening, piers between the bays, and the pane
 * set back inside the reveal the piers and bands form. The wall behind is pulled back by `R`, so
 * a window is a hole with a shadowed reveal, not a dark rectangle lying on a flat wall.
 */
/** Deterministic 0..1 from a plot, a floor and a bay: the same window is always the same. */
function litHash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

function FloorFace({ p, yb, bays, pitch, winW, winH, sillH, R, doorBay }: {
  p: FrontagePlot
  yb: number
  bays: number
  pitch: number
  winW: number
  winH: number
  sillH: number
  R: number
  /** ground floor only: the bay that carries the door instead of a window, or -1 */
  doorBay: number
}) {
  const zf = p.d / 2
  const sillY = yb + sillH
  const headY = sillY + winH
  const pw = Math.max(0.45, Math.min(1.5, pitch - winW))
  const out: ReactElement[] = []
  // spandrel below the sills, standing proud of the face: the horizontal line the eye reads first
  out.push(<Box key="sp" s={[p.w, sillH, R + 0.06]} p={[0, yb + sillH / 2, zf - R / 2 + 0.03]} c={p.trim} grade={false} />)
  // head band from the window head up to the next floor line
  const headH = FH - sillH - winH
  if (headH > 0.1) out.push(<Box key="hd" s={[p.w, headH, R]} p={[0, headY + headH / 2, zf - R / 2]} c={p.wall} grade={false} />)
  for (let i = 0; i <= bays; i++) {
    const xc = Math.max(-p.w / 2 + pw / 2, Math.min(p.w / 2 - pw / 2, -p.w / 2 + i * pitch))
    out.push(<Box key={`p${i}`} s={[pw, winH, R]} p={[xc, sillY + winH / 2, zf - R / 2]} c={p.wall} grade={false} shadow={false} />)
  }
  for (let i = 0; i < bays; i++) {
    const bx = -p.w / 2 + (i + 0.5) * pitch
    const z = zf - R + 0.04
    if (i === doorBay) {
      const dw = Math.min(winW, 1.15)
      out.push(<Box key={`d${i}`} s={[dw, 2.15, 0.08]} p={[bx, yb + 1.08, z]} c={'#4A2E1E'} rough={0.7} grade={false} shadow={false} />)
      out.push(<Box key={`df${i}`} s={[dw + 0.22, 2.32, R - 0.02]} p={[bx, yb + 1.16, zf - R / 2 - 0.01]} c={p.trim} grade={false} shadow={false} />)
      out.push(<Box key={`d${i}g`} s={[dw, 2.15, 0.05]} p={[bx, yb + 1.08, zf - R / 2 + 0.01]} c={C.INTERIOR} grade={false} shadow={false} />)
    } else {
      // After dusk one window in eight has a room behind it: warm for most, a cool tube for one in
      // five of those, keyed to the plot, the floor and the bay so the same window is always the
      // same and the lit ones never fall into a pattern. A dark window stays dark, no grey fill.
      // One in eight, not half: a photo of this road at 22:06 shows the frontage almost entirely
      // dark, with two or three lit boards up the road carrying the eye. The lamps light the street.
      // every window has a room behind it and its own threshold; the hour decides how many are on,
      // so the row empties out through the night instead of holding one fixed half-lit pattern
      const lit = litHash(p.s * 13.7 + yb * 7.3 + bx * 3.1)
      const winMat = roomGlassMat(litHash(p.s * 3.1 + yb * 11.7 + bx * 5.3) > 0.9 ? 'tube' : 'warm')
      out.push(<Box key={`g${i}`} s={[winW, winH, 0.05]} p={[bx, sillY + winH / 2, z]} material={winMat} lit={lit} shadow={false} />)
      // frame: a sill that drips and a lintel that shades, both proud of the reveal
      out.push(<Box key={`s${i}`} s={[winW + 0.3, 0.09, 0.26]} p={[bx, sillY - 0.02, zf - R / 2 + 0.1]} c={p.trim} grade={false} shadow={false} />)
      if (p.trim !== p.wall) out.push(<Box key={`l${i}`} s={[winW + 0.24, 0.1, 0.2]} p={[bx, headY + 0.02, zf - R / 2 + 0.07]} c={p.trim} grade={false} shadow={false} />)
    }
  }
  return <>{out}</>
}

/** One block of the row. */
/**
 * The plot's own wall, with the window grid on it.
 *
 * The blocks on this row were painted in a flat colour and their windows were separate boxes stuck on
 * the face, so from across the road a plot read as an untextured panel - which is exactly what the
 * client pointed at. The far buildings already carried a window texture; this is the same idea for the
 * near row, tinted by the plot's own wall colour and repeated once per bay and per floor so the grid
 * lands at the plot's real rhythm instead of a fixed tile.
 *
 * One material per (colour, bays, floors): a shared texture whose repeat is mutated per plot would
 * give every plot the last plot's rhythm.
 */
const plotWallCache = new Map<string, THREE.MeshStandardMaterial>()
function plotWallMat(wall: string, bays: number, floors: number) {
  const k = `${wall}|${bays}|${floors}`
  const hit = plotWallCache.get(k)
  if (hit) return hit
  const tex = farFacadeTex(wall).clone()
  tex.needsUpdate = true
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(Math.max(1, bays / 2), Math.max(1, floors / 2))
  const m = new THREE.MeshStandardMaterial({ map: tex, color: wall, roughness: 0.82 })
  plotWallCache.set(k, m)
  return m
}

function Plot({ p }: { p: FrontagePlot }) {
  const H = p.floors * FH
  const y0 = p.stilt ? FH : 0
  const r = rng(p.seed)
  // per-plot proportions: no two blocks on this row share a bay rhythm, a sill line or a parapet
  const bays = Math.max(1, Math.min(7, Math.round(p.w / (p.plain ? 3.2 : 2.5 + r() * 0.7))))
  const pitch = p.w / bays
  const winW = Math.max(0.85, Math.min(1.9, pitch - (0.95 + r() * 0.5)))
  const winH = 1.25 + r() * 0.42
  const sillH = 0.84 + r() * 0.32
  const R = 0.17 + r() * 0.15 // how far the pane sits back inside its reveal
  const ph = 0.7 + r() * 0.48 // parapet height
  const doorBay = Math.floor(r() * bays)
  const face: ReactElement[] = []
  for (let f = p.stilt ? 1 : 0; f < p.floors; f++) {
    const ground = f === 0
    if (ground && p.shop) continue // the shopfront owns the ground floor
    face.push(<FloorFace key={`f${f}`} p={p} yb={f * FH} bays={bays} pitch={pitch} winW={winW} winH={winH} sillH={sillH} R={R} doorBay={ground ? doorBay : -1} />)
  }
  // balconies where the plot carries them: a slab and a solid parapet, in front of the face
  const bal: ReactElement[] = []
  if (p.balconies !== 'none' && p.floors > 1) {
    for (let f = 1; f < p.floors; f++) {
      if (p.balconies === 'alt' && f % 2 === 0) continue
      for (let i = 0; i < bays; i++) {
        if (bays > 2 && i % 2 === 1) continue
        const bx = -p.w / 2 + (i + 0.5) * pitch
        const bw = Math.min(pitch - 0.6, 2.7)
        bal.push(<Box key={`bs${f}-${i}`} s={[bw, 0.14, 1.05]} p={[bx, f * FH + 0.07, p.d / 2 + 0.5]} c={p.trim} grade={false} />)
        bal.push(<Box key={`bp${f}-${i}`} s={[bw, 0.8, 0.09]} p={[bx, f * FH + 0.54, p.d / 2 + 1.0]} c={p.wall} grade={false} />)
        bal.push(<Box key={`bt${f}-${i}`} s={[bw + 0.06, 0.07, 0.15]} p={[bx, f * FH + 0.97, p.d / 2 + 1.0]} c={p.trim} grade={false} shadow={false} />)
      }
    }
  }
  // ground floor without a shop: plinth, door step, and some bays shuttered or boarded
  const gnd: ReactElement[] = []
  // a quiet plot is where a temple, a hospital or a school stands: plinth and door, no shutters
  // and no boards. The flag comes from the shop-kind pass in frontage.ts.
  const quiet = !!(p as FrontagePlot & { quiet?: boolean }).quiet
  if (!p.shop && !p.stilt) {
    gnd.push(<Box key="pl" s={[p.w + 0.1, 0.3, R + 0.14]} p={[0, 0.15, p.d / 2 - R / 2 + 0.07]} c={C.CONCRETE_AGED} grade={false} />)
    const dx = -p.w / 2 + (doorBay + 0.5) * pitch
    gnd.push(<Box key="st" s={[1.5, 0.15, 0.75]} p={[dx, 0.075, p.d / 2 + 0.34]} c={C.CONCRETE_AGED} grade={false} />)
    for (let i = 0; i < bays && !quiet; i++) {
      if (i === doorBay) continue
      const bx = -p.w / 2 + (i + 0.5) * pitch
      const k = r()
      if (k < 0.34) gnd.push(<Shutter key={`sh${i}`} p={[bx, 1.42, p.d / 2 - R + 0.05]} w={winW + 0.1} h={2.6} />)
      else if (k < 0.48) {
        for (let b = 0; b < 3; b++)
          gnd.push(<Box key={`bd${i}-${b}`} s={[winW + 0.14, 0.3, 0.05]} p={[bx, 0.55 + b * 0.34, p.d / 2 - R + 0.05]} c={b % 2 ? C.WOOD : '#4A2E1E'} rough={0.85} grade={false} shadow={false} />)
      }
    }
  }
  return (
    <group position={[p.x, BASE, p.z]} rotation={[0, p.rot, 0]}>
      {/* the block itself, pulled back behind the face, floor bands and parapet. On a shop plot the
          block stops above the shopfront and the ground floor steps back to the shop's back wall: one
          box set back only by the reveal stands in front of the interior, the counter and the goods,
          and the opening reads as a closed shutter under a board. */}
      {p.board && !p.shop && (
        <BoardAt
          name={p.board.title}
          at={[0, G + 0.72, p.d / 2 + 0.04]}
          w={Math.min(p.w - 0.9, 6.6)}
          h={1.12}
          spec={p.board}
          frame={C.WALL_WHITE}
        />
      )}
      {p.shop ? (
        <>
          <Box s={[p.w, H - G, p.d - R]} p={[0, G + (H - G) / 2, -R / 2]} material={plotWallMat(p.wall, bays, p.floors)} />
          <Box s={[p.w, G - y0, p.d - SHOP_DEPTH]} p={[0, y0 + (G - y0) / 2, -SHOP_DEPTH / 2]} c={p.wall} />
        </>
      ) : (
        <Box s={[p.w, H - y0, p.d - R]} p={[0, y0 + (H - y0) / 2, -R / 2]} material={plotWallMat(p.wall, bays, p.floors)} />
      )}
      {Array.from({ length: p.floors - 1 }, (_, f) => (
        <Box key={f} s={[p.w + 0.24, 0.22, p.d + 0.24]} p={[0, (f + 1) * FH, 0]} c={p.trim} grade={false} />
      ))}
      {face}
      {bal}
      {gnd}
      {/* the roof deck: a concrete or tar tone that varies plot by plot, not one near-black across the
          row. From any height the roofs are most of the frame, and one flat black read as a model. */}
      <Box s={[p.w - 0.02, 0.06, p.d - 0.02]} p={[0, H + 0.03, 0]} c={deckTone(p)} rough={0.95} grade={false} shadow={false} />
      {/* parapet + roof clutter */}
      <Box s={[p.w, ph, 0.24]} p={[0, H + ph / 2, p.d / 2 - 0.12]} c={p.wall} grade={false} />
      <Box s={[p.w, ph, 0.24]} p={[0, H + ph / 2, -p.d / 2 + 0.12]} c={p.wall} grade={false} />
      <Box s={[0.24, ph, p.d - 0.48]} p={[p.w / 2 - 0.12, H + ph / 2, 0]} c={p.wall} grade={false} />
      <Box s={[0.24, ph, p.d - 0.48]} p={[-p.w / 2 + 0.12, H + ph / 2, 0]} c={p.wall} grade={false} />
      <Box s={[p.w + 0.12, 0.1, 0.34]} p={[0, H + ph + 0.05, p.d / 2 - 0.12]} c={p.trim} grade={false} shadow={false} />
      <Box s={[p.w + 0.12, 0.1, 0.34]} p={[0, H + ph + 0.05, -p.d / 2 + 0.12]} c={p.trim} grade={false} shadow={false} />
      {Array.from({ length: p.tanks }, (_, i) => (
        <Box key={`t${i}`} s={[1.1, 1.1, 1.1]} p={[p.w / 2 - 1.6 - i * 1.9, H + 0.55, -p.d / 2 + 1.6]} c={C.TANK} rough={0.7} />
      ))}
      {p.mumty && <Box s={[2.4, 2.2, 2.4]} p={[-p.w / 2 + 2.0, H + 1.1, -p.d / 2 + 1.9]} c={p.wall} />}
      {p.stilt && (
        <>
          <Box s={[0.5, FH, 0.5]} p={[-p.w / 2 + 0.5, FH / 2, p.d / 2 - 0.4]} c={p.trim} />
          <Box s={[0.5, FH, 0.5]} p={[p.w / 2 - 0.5, FH / 2, p.d / 2 - 0.4]} c={p.trim} />
        </>
      )}
      <ShopFront p={p} />
      {p.compound && <Compound p={p} />}
      {p.roof === 'tile' && <TileRoof p={p} />}
    </group>
  )
}

/** Beach Road's lamp columns: tall dark poles with a flat disc head, standing on the median. */
function Lamp({ x, z, rot }: { x: number; z: number; rot: number }) {
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      <Box s={[0.42, 0.3, 0.42]} p={[0, 0.15, 0]} c={C.CONCRETE_AGED} grade={false} />
      <Cyl rt={0.11} rb={0.17} h={9.2} p={[0, 4.7, 0]} c="#2C3036" rough={0.55} metal={0.25} />
      <Cyl rt={0.62} rb={0.5} h={0.16} p={[0, 9.36, 0]} c="#33383F" rough={0.5} metal={0.3} />
      <Cyl rt={0.44} rb={0.44} h={0.07} p={[0, 9.24, 0]} c="#FFF3D0" grade={false} />
    </group>
  )
}

/** A thatched kiosk on the footpath: four posts, a counter and a palm-thatch roof. Nothing dug in. */
function Kiosk({ x, z, rot }: { x: number; z: number; rot: number }) {
  const R = 1.9
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b], i) => (
        <Box key={i} s={[0.09, 2.25, 0.09]} p={[a * (R - 0.35), 1.12, b * (R - 0.35)]} c={C.TRUNK} rough={0.85} />
      ))}
      <Box s={[R * 1.6, 0.9, 0.5]} p={[0, 0.45, R - 0.45]} c={C.WOOD} rough={0.8} />
      <Box s={[R * 1.55, 0.06, 0.58]} p={[0, 0.92, R - 0.45]} c={C.WALL_WHITE} grade={false} />
      <Box s={[R * 2.1, 0.14, R * 1.7]} p={[0, 2.3, 0]} r={[0.12, 0, 0]} c="#B98A46" rough={0.95} />
      <Box s={[R * 1.6, 0.1, R * 1.2]} p={[0, 2.5, -0.15]} c="#A9782F" rough={0.95} />
    </group>
  )
}

/** A vendor cart: a shallow body on two wheels with a canvas canopy. */
function Cart({ x, z, rot }: { x: number; z: number; rot: number }) {
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      <Box s={[1.9, 0.55, 1.0]} p={[0, 0.75, 0]} c={C.STEEL} rough={0.6} metal={0.2} />
      <Box s={[1.95, 0.07, 1.05]} p={[0, 1.04, 0]} c={C.WALL_WHITE} grade={false} />
      <Cyl rt={0.34} rb={0.34} h={0.09} p={[0.5, 0.34, 0.55]} r={[Math.PI / 2, 0, 0]} c="#2E3238" rough={0.7} />
      <Cyl rt={0.34} rb={0.34} h={0.09} p={[0.5, 0.34, -0.55]} r={[Math.PI / 2, 0, 0]} c="#2E3238" rough={0.7} />
      <Box s={[0.07, 1.5, 0.07]} p={[-0.85, 1.6, 0.4]} c={C.STEEL} metal={0.3} rough={0.5} />
      <Box s={[0.07, 1.5, 0.07]} p={[-0.85, 1.6, -0.4]} c={C.STEEL} metal={0.3} rough={0.5} />
      <Box s={[2.0, 0.08, 1.2]} p={[-0.2, 2.32, 0]} c={C.AUTO_GREEN} rough={0.9} />
      {[0, 1, 2].map((i) => (
        <Box key={i} s={[0.36, 0.2, 0.34]} p={[-0.6 + i * 0.55, 1.18, 0.1]} c={[C.KERB_YELLOW, C.FLAME, C.LEAF_MID][i]} grade={false} shadow={false} />
      ))}
    </group>
  )
}

/** A two-wheeler parked along the footpath edge. */
function ParkedBike({ x, z, rot, color }: { x: number; z: number; rot: number; color: string }) {
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      <Cyl rt={0.3} rb={0.3} h={0.08} p={[0.58, 0.3, 0]} r={[0, 0, Math.PI / 2]} c="#2E3238" rough={0.7} />
      <Cyl rt={0.3} rb={0.3} h={0.08} p={[-0.58, 0.3, 0]} r={[0, 0, Math.PI / 2]} c="#2E3238" rough={0.7} />
      <Box s={[1.1, 0.3, 0.34]} p={[0, 0.62, 0]} c={color} rough={0.5} metal={0.2} />
      <Box s={[0.42, 0.2, 0.3]} p={[-0.16, 0.9, 0]} c="#23262B" rough={0.7} />
      <Box s={[0.5, 0.1, 0.36]} p={[-0.05, 1.02, 0]} c="#23262B" rough={0.7} />
      <Box s={[0.06, 0.55, 0.06]} p={[0.52, 0.8, 0]} c={C.STEEL} metal={0.5} rough={0.4} />
      <Box s={[0.06, 0.06, 0.62]} p={[0.52, 1.06, 0]} c={C.STEEL} metal={0.5} rough={0.4} />
      <Box s={[0.42, 0.06, 0.3]} p={[-0.5, 0.86, 0]} c={C.WOOD} rough={0.8} />
    </group>
  )
}

/** A plain parked car for the Beach Road car parks: body, cabin, glass band, four wheels. */
function LotCar({ x, z, rot, color }: { x: number; z: number; rot: number; color: string }) {
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      <Box s={[1.78, 0.62, 4.2]} p={[0, 0.62, 0]} c={color} rough={0.42} metal={0.25} />
      <Box s={[1.62, 0.56, 2.15]} p={[0, 1.19, -0.15]} c={color} rough={0.42} metal={0.25} />
      <Box s={[1.66, 0.4, 2.0]} p={[0, 1.2, -0.15]} c="#2B3742" rough={0.25} metal={0.4} grade={false} />
      <Box s={[1.5, 0.1, 0.9]} p={[0, 1.52, -0.2]} c={color} rough={0.45} />
      <Box s={[1.8, 0.18, 0.14]} p={[0, 0.5, 2.1]} c="#3A3D42" rough={0.6} />
      <Box s={[1.8, 0.18, 0.14]} p={[0, 0.5, -2.1]} c="#3A3D42" rough={0.6} />
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <Cyl key={`${sx}${sz}`} rt={0.33} rb={0.33} h={0.22} p={[sx * 0.86, 0.33, sz * 1.36]} r={[0, 0, Math.PI / 2]} c="#22252A" rough={0.85} />
        )),
      )}
    </group>
  )
}

/**
 * RK Beach Run bus bay: the curved slatted canopy the 2024 photos show, with bench seating and
 * planters under it, on the seaward footpath. Local +Z faces the road.
 * Nothing here is borrowed from another district: no twin-arm poles, no railings.
 */
function BusBay({ x, z, rot }: { x: number; z: number; rot: number }) {
  const LEN = 13
  const slats = 27
  const posts = [-5.4, -1.8, 1.8, 5.4]
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      {/* kerb slab the bay sits on */}
      <Box s={[LEN + 1.6, 0.1, 3.9]} p={[0, 0.05, 0.15]} c={C.CONCRETE_AGED} rough={0.95} />
      {posts.map((px) => (
        <group key={px}>
          <Box s={[0.16, 2.95, 0.16]} p={[px, 1.48, -1.35]} c="#3A4046" rough={0.5} metal={0.35} grade={false} />
          <Box s={[0.13, 2.7, 0.13]} p={[px, 1.35, 1.25]} c="#3A4046" rough={0.5} metal={0.35} grade={false} />
        </group>
      ))}
      {/* the canopy: a shallow arc of timber slats, high in the middle, dropping at both ends */}
      {Array.from({ length: slats }, (_, i) => {
        const t = (i / (slats - 1) - 0.5) * 2 // -1 .. 1
        const cx = (t * LEN) / 2
        const y = 3.28 - 0.62 * t * t
        const slope = Math.atan((-2 * 0.62 * t * 2) / LEN)
        return <Box key={i} s={[0.3, 0.09, 3.5]} p={[cx, y, -0.05]} r={[0, 0, slope]} c={i % 2 ? C.WOOD : '#B08450'} rough={0.85} grade={false} />
      })}
      {/* two purlins under the slats */}
      {[-1.15, 0.95].map((pz) => (
        <Box key={pz} s={[LEN, 0.14, 0.14]} p={[0, 2.72, pz]} c="#3A4046" rough={0.5} metal={0.35} grade={false} />
      ))}
      {/* back panel and the route board */}
      <Box s={[LEN - 0.6, 1.15, 0.06]} p={[0, 1.2, -1.42]} c="#9FB0B8" rough={0.3} metal={0.3} grade={false} />
      <Sign
        p={[-3.2, 2.05, -1.4]}
        w={2.6}
        h={0.72}
        spec={{ title: 'RK BEACH RUN', kn: 'ఆర్‌కే బీచ్ రన్', sub: 'APSRTC', bg: C.WALL_WHITE, fg: '#1E3A5F' }}
        frame="#3A4046"
        depth={0.06}
      />
      {/* benches facing the road */}
      {[-3.6, 0, 3.6].map((bx) => (
        <group key={bx}>
          <Box s={[2.5, 0.1, 0.5]} p={[bx, 0.62, -0.85]} c={C.WOOD} rough={0.8} />
          <Box s={[2.5, 0.5, 0.09]} p={[bx, 0.86, -1.12]} r={[-0.16, 0, 0]} c={C.WOOD} rough={0.8} />
          {[-1, 1].map((sx) => (
            <Box key={sx} s={[0.09, 0.6, 0.45]} p={[bx + sx * 1.0, 0.3, -0.9]} c="#3A4046" rough={0.5} metal={0.3} grade={false} />
          ))}
        </group>
      ))}
      {/* planters at both ends, and one between the benches */}
      {[-6.9, 6.9, 1.9].map((px) => (
        <group key={px}>
          <Box s={[1.5, 0.62, 1.5]} p={[px, 0.31, 1.0]} c={C.CONCRETE_AGED} rough={0.95} />
          <Box s={[1.34, 0.46, 1.34]} p={[px, 0.82, 1.0]} c={C.LEAF_MID} rough={0.95} />
        </group>
      ))}
    </group>
  )
}

/**
 * Four-head signal mast at the bus-bay junction: one pole, one arm over the carriageway,
 * four heads hanging from it, each with red, amber and green. Local +Z faces the road.
 */
function SignalMast({ x, z, rot }: { x: number; z: number; rot: number }) {
  const heads = [1.3, 2.6, 3.9, 5.2]
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      <Box s={[0.72, 0.34, 0.72]} p={[0, 0.17, 0]} c={C.CONCRETE_AGED} rough={0.95} />
      <Cyl rt={0.12} rb={0.17} h={6.9} p={[0, 3.5, 0]} c="#2E3339" rough={0.5} metal={0.3} />
      {/* arm out over the carriageway, with a brace back to the pole */}
      <Box s={[0.16, 0.16, 6.1]} p={[0, 6.62, 3.0]} c="#2E3339" rough={0.5} metal={0.3} grade={false} />
      <Box s={[0.1, 0.1, 2.4]} p={[0, 6.05, 1.05]} r={[0.42, 0, 0]} c="#2E3339" rough={0.5} metal={0.3} grade={false} />
      {heads.map((hz) => (
        <group key={hz} position={[0, 0, hz]}>
          <Box s={[0.1, 0.42, 0.1]} p={[0, 6.3, 0]} c="#2E3339" rough={0.5} metal={0.3} grade={false} />
          <Box s={[0.34, 1.02, 0.3]} p={[0, 5.62, 0]} c="#1F2429" rough={0.6} grade={false} />
          <Box s={[0.4, 0.06, 0.36]} p={[0, 6.15, 0]} c="#1F2429" rough={0.6} grade={false} />
          {(['#C0392B', '#D9A32B', '#2E8B57'] as const).map((col, i) => (
            <Cyl key={col} rt={0.11} rb={0.11} h={0.05} p={[-0.18, 5.94 - i * 0.3, 0]} r={[0, 0, Math.PI / 2]} c={col} rough={0.35} grade={false} />
          ))}
        </group>
      ))}
      {/* controller cabinet at the base */}
      <Box s={[0.52, 1.1, 0.42]} p={[0.62, 0.55, -0.35]} c="#8C9499" rough={0.6} metal={0.2} grade={false} />
    </group>
  )
}

/** The row, plus the street's light furniture: median lamps, hedge, kiosks, carts, parked bikes. */
/** Roof-deck tone for a plot: stable for the same plot, varied along the row. */
const DECK_TONES = ['#9A9790', '#6E6E72', '#8C8A83', '#B9B3A4', '#7F7A6C', '#A2705A']
function deckTone(p: { w: number; d: number; floors: number }) {
  const h = (Math.round(p.w * 7) + Math.round(p.d * 13) + p.floors * 31) | 0
  return DECK_TONES[Math.abs(h) % DECK_TONES.length]
}

/**
 * QA: &boardprobe=1 asks, for every board in the row, how far back a body has to stand before the
 * arrival rules accept it, and why they refuse when they do. The board's own position on the plot's
 * street face is the target, not the dataset's place node: that was the mistake the Ibaco block cost
 * us a day on. Runs after the district is registered, because planArrival needs active.def.
 */
function useBoardProbe() {
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('boardprobe')) return
    const t = setTimeout(() => {
      const out = FRONTAGE.filter((p) => p.board || p.shop).map((p) => {
        const sn = Math.sin(p.rot)
        const c = Math.cos(p.rot)
        const lz = p.d / 2 + 0.04
        const bx = p.x + lz * sn
        const bz = p.z + lz * c
        const name = (p.board as { title?: string } | null)?.title ?? (p.shop?.sign as { title?: string } | undefined)?.title ?? '?'
        const tried: { back: number; ok: boolean; why: string | null; x: number; z: number }[] = []
        let first: { back: number; x: number; z: number } | null = null
        for (const back of [2, 4, 6, 8, 10, 12, 15, 20, 25, 30]) {
          const sx = bx + sn * back
          const sz = bz + c * back
          const a = planArrival(sx, sz, bx, bz, 0)
          tried.push({ back, ok: a.ok, why: a.ok ? null : a.reason, x: +sx.toFixed(1), z: +sz.toFixed(1) })
          if (a.ok && !first) {
            first = { back, x: +sx.toFixed(1), z: +sz.toFixed(1) }
            break
          }
        }
        // What a lower clearance floor would accept, so the size of the group a rule change would
        // touch is a measurement rather than an argument. QA only: nothing in the app passes a floor.
        const atFloor = (floor: number) => {
          for (const back of [2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30]) {
            const a = planArrival(bx + sn * back, bz + c * back, bx, bz, 0, floor)
            if (a.ok) return back
          }
          return null
        }
        return {
          name,
          board: [+bx.toFixed(1), +bz.toFixed(1)],
          first,
          tried,
          floor4: first ? null : atFloor(4),
          floor3: first ? null : atFloor(3),
          lastWhy: tried.length ? tried[tried.length - 1].why : null,
          allClearance: tried.length > 0 && tried.every((t) => t.why === 'there is no room to stand clear of a wall at that place'),
        }
      })
      ;(window as unknown as { __boardprobe?: unknown }).__boardprobe = out
    }, 1500)
    return () => clearTimeout(t)
  }, [])
}

export function FrontageRow() {
  useBoardProbe()
  const lamps: { x: number; z: number; rot: number }[] = []
  const hedge: { x: number; z: number; rot: number }[] = []
  const kiosks: { x: number; z: number; rot: number }[] = []
  const carts: { x: number; z: number; rot: number }[] = []
  const bikes: { x: number; z: number; rot: number; color: string }[] = []
  const LIMIT = Math.min(ROAD_LEN, 1300)
  // bus bay on the seaward footpath, and the signal mast at the junction it serves
  const bayAt = atS(508)
  const bay = {
    x: bayAt.x - bayAt.nx * (MEDIAN / 2 + LANE + FOOTPATH / 2 + 0.6),
    z: bayAt.z - bayAt.nz * (MEDIAN / 2 + LANE + FOOTPATH / 2 + 0.6),
    rot: bayAt.rot + Math.PI,
  }
  const mastAt = atS(531)
  const mast = {
    x: mastAt.x - mastAt.nx * (MEDIAN / 2 + LANE + 1.0),
    z: mastAt.z - mastAt.nz * (MEDIAN / 2 + LANE + 1.0),
    rot: mastAt.rot + Math.PI,
  }
  const r = rng(4242)
  const COLS = [C.SIGN_RED, C.BMTC_BLUE, '#2E3238', C.AUTO_GREEN, C.WALL_BUTTER]
  for (let s = 12; s < LIMIT; s += 30) {
    const a = atS(s)
    lamps.push({ x: a.x, z: a.z, rot: a.rot })
  }
  for (let s = 18; s < LIMIT; s += 9.5) {
    const a = atS(s)
    const off = MEDIAN / 2 + LANE + FOOTPATH + 0.8
    hedge.push({ x: a.x + a.nx * off, z: a.z + a.nz * off, rot: a.rot })
  }
  for (let s = 40; s < LIMIT; s += 118) {
    const a = atS(s)
    const off = MEDIAN / 2 + LANE + FOOTPATH - 1.0
    kiosks.push({ x: a.x + a.nx * off, z: a.z + a.nz * off, rot: a.rot + Math.PI })
  }
  for (let s = 96; s < LIMIT; s += 63) {
    const a = atS(s)
    const off = MEDIAN / 2 + LANE + FOOTPATH - 1.6
    carts.push({ x: a.x + a.nx * off, z: a.z + a.nz * off, rot: a.rot + Math.PI / 2 + (r() - 0.5) * 0.4 })
  }
  for (let s = 26; s < LIMIT; s += 21) {
    const a = atS(s)
    const off = MEDIAN / 2 + LANE + FOOTPATH - 0.45
    bikes.push({ x: a.x + a.nx * off, z: a.z + a.nz * off, rot: a.rot + Math.PI / 2 + (r() - 0.5) * 0.25, color: COLS[Math.floor(r() * COLS.length)] })
  }
  // the two Beach Road parking lots OSM carries: dress them with parked two-wheelers
  const lotBikes: { x: number; z: number; rot: number; color: string }[] = []
  const lotCars: { x: number; z: number; rot: number; color: string }[] = []
  const CAR_COLS = ['#D8D3C6', '#8C9298', '#5A6B77']
  for (const a of AREAS.filter((q) => q.k === 'parking')) {
    const xs = a.p.map((q) => q[0])
    const zs = a.p.map((q) => q[1])
    const x0 = Math.min(...xs)
    const x1 = Math.max(...xs)
    const z0 = Math.min(...zs)
    const z1 = Math.max(...zs)
    const cx = (x0 + x1) / 2
    const cz = (z0 + z1) / 2
    if (Math.abs(cx) > 600 || Math.abs(cz) > 430) continue
    const wide = x1 - x0
    const deep = z1 - z0
    const alongX = wide >= deep
    const n = Math.min(10, Math.max(3, Math.floor((alongX ? wide : deep) / 2.4)))
    for (let i = 0; i < n; i++) {
      const t2 = (i + 0.5) / n - 0.5
      const px = alongX ? cx + t2 * wide * 0.8 : cx + deep * 0.18
      const pz = alongX ? cz + deep * 0.18 : cz + t2 * deep * 0.8
      lotBikes.push({ x: px, z: pz, rot: alongX ? 0.2 : Math.PI / 2 + 0.2, color: COLS[i % COLS.length] })
    }
    // three cars parked in the bays, on the far side of the lot from the bikes
    for (let i = 0; i < 3; i++) {
      const t2 = (i + 0.5) / 3 - 0.5
      lotCars.push({
        x: alongX ? cx + t2 * wide * 0.7 : cx - deep * 0.2,
        z: alongX ? cz - deep * 0.2 : cz + t2 * deep * 0.7,
        rot: alongX ? Math.PI / 2 : 0,
        color: CAR_COLS[i % CAR_COLS.length],
      })
    }
  }

  return (
    <>
      {lotBikes.map((b, i) => (
        <Scooter key={`lot${i}`} x={b.x} z={b.z} rot={b.rot} color={b.color} />
      ))}
      {lotCars.map((c, i) => (
        <LotCar key={`lotcar${i}`} x={c.x} z={c.z} rot={c.rot} color={c.color} />
      ))}
      {FRONTAGE.map((p) => (
        <Plot key={`${p.s}-${p.x}`} p={p} />
      ))}
      {lamps.map((l, i) => (
        <Lamp key={`l${i}`} x={l.x} z={l.z} rot={l.rot} />
      ))}
      {hedge.map((h, i) => (
        <Box key={`h${i}`} s={[6.2, 0.72, 0.62]} p={[h.x, BASE + 0.36, h.z]} r={[0, h.rot, 0]} c={C.LEAF_MID} rough={0.95} />
      ))}
      {kiosks.map((k, i) => (
        <Kiosk key={`k${i}`} x={k.x} z={k.z} rot={k.rot} />
      ))}
      {carts.map((c, i) => (
        <Cart key={`c${i}`} x={c.x} z={c.z} rot={c.rot} />
      ))}
      {bikes.map((b, i) => (
        <ParkedBike key={`b${i}`} x={b.x} z={b.z} rot={b.rot} color={b.color} />
      ))}
      {/* the RK Beach Run bus bay and the four-head signal mast at its junction */}
      <BusBay x={bay.x} z={bay.z} rot={bay.rot} />
      <SignalMast x={mast.x} z={mast.z} rot={mast.rot} />
    </>
  )
}
