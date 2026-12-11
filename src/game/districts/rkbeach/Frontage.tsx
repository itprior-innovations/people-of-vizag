'use client'

import type { ReactElement } from 'react'
import { C } from '@/lib/palette'
import { BASE, FH } from '../../layout'
import { glassMat } from '../../materials'
import { Awning, Box, Cyl, Shutter, Sign } from '../../world/kit'
import { FRONTAGE, atS, ROAD_LEN, type FrontagePlot } from './frontage'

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

/** Ground-floor shopfront: piers, lintel, open interior, shutter, board, awning, step. */
function ShopFront({ p }: { p: FrontagePlot }) {
  const shop = p.shop
  if (!shop) return null
  const w = p.w
  const zf = p.d / 2
  const bw = Math.min(w - 0.9, 6.6)
  const nGoods = Math.min(4, Math.max(2, Math.round(w / 3)))
  return (
    <group>
      <Box s={[0.6, G, 0.8]} p={[-w / 2 + 0.35, G / 2, zf - 0.4]} c={p.trim} />
      <Box s={[0.6, G, 0.8]} p={[w / 2 - 0.35, G / 2, zf - 0.4]} c={p.trim} />
      <Box s={[w, 0.62, 0.8]} p={[0, G - 0.31, zf - 0.4]} c={p.wall} />
      <Box s={[w - 1.3, 2.75, 0.14]} p={[0, 1.45, zf - 0.95]} c={C.INTERIOR} rough={0.95} grade={false} shadow={false} />
      <Box s={[w - 1.5, 0.06, 2.4]} p={[0, 0.03, zf - 2.0]} c={C.KOTA} grade={false} shadow={false} />
      <Box s={[w - 2.2, 0.9, 0.55]} p={[0, 0.45, zf - 1.5]} c={C.WOOD} rough={0.7} />
      <Box s={[w - 2.1, 0.06, 0.62]} p={[0, 0.93, zf - 1.5]} c={C.WALL_WHITE} rough={0.4} grade={false} />
      {Array.from({ length: nGoods }, (_, i) => (
        <Box
          key={i}
          s={[0.34 + (i % 3) * 0.08, 0.24 + (i % 2) * 0.1, 0.34]}
          p={[-w / 2 + 1.6 + i * 1.35, 1.06, zf - 1.6]}
          c={shop.goods[i % shop.goods.length]}
          rough={0.6}
          grade={false}
          shadow={false}
        />
      ))}
      <Box s={[w - 1.35, 0.26, 0.3]} p={[0, G - 0.75, zf - 0.12]} c="#8E98A3" metal={0.3} rough={0.5} grade={false} />
      {shop.shutter === 'half' && <Shutter p={[0, G - 1.15, zf - 0.05]} w={w - 1.35} h={1.0} />}
      {shop.shutter === 'closed' && <Shutter p={[0, 1.5, zf - 0.05]} w={w - 1.35} h={2.9} />}
      <Sign p={[0, G + 0.72, zf + 0.04]} w={bw} h={1.12} spec={shop.sign} frame={shop.real ? C.WALL_WHITE : C.GRILLE} />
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
      <Box s={[seg, h, 0.24]} p={[-w / 2 + seg / 2, h / 2, zf]} c={p.wall} />
      <Box s={[seg, h, 0.24]} p={[w / 2 - seg / 2, h / 2, zf]} c={p.wall} />
      <Box s={[seg + 0.1, 0.12, 0.34]} p={[-w / 2 + seg / 2, h, zf]} c={p.trim} grade={false} />
      <Box s={[seg + 0.1, 0.12, 0.34]} p={[w / 2 - seg / 2, h, zf]} c={p.trim} grade={false} />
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

/** One block of the row. */
function Plot({ p }: { p: FrontagePlot }) {
  const H = p.floors * FH
  const y0 = p.stilt ? FH : 0
  const bays = Math.max(1, Math.round(p.w / 4))
  const win: ReactElement[] = []
  for (let f = 1; f < p.floors; f++) {
    for (let i = 0; i < bays; i++) {
      const bx = -p.w / 2 + ((i + 0.5) * p.w) / bays
      win.push(<Box key={`g${f}-${i}`} s={[1.25, 1.45, 0.1]} p={[bx, f * FH + 1.7, p.d / 2 + 0.02]} material={glassMat()} shadow={false} />)
      win.push(<Box key={`s${f}-${i}`} s={[1.65, 0.1, 0.34]} p={[bx, f * FH + 0.92, p.d / 2 + 0.14]} c={p.trim} grade={false} shadow={false} />)
    }
  }
  return (
    <group position={[p.x, BASE, p.z]} rotation={[0, p.rot, 0]}>
      {/* the block itself, floor bands and parapet */}
      <Box s={[p.w, H - y0, p.d]} p={[0, y0 + (H - y0) / 2, 0]} c={p.wall} />
      {Array.from({ length: p.floors - 1 }, (_, f) => (
        <Box key={f} s={[p.w + 0.24, 0.22, p.d + 0.24]} p={[0, (f + 1) * FH, 0]} c={p.trim} grade={false} />
      ))}
      {win}
      {/* parapet + roof clutter */}
      <Box s={[p.w, 0.9, 0.22]} p={[0, H + 0.45, p.d / 2 - 0.11]} c={p.wall} grade={false} />
      <Box s={[p.w, 0.9, 0.22]} p={[0, H + 0.45, -p.d / 2 + 0.11]} c={p.wall} grade={false} />
      <Box s={[0.22, 0.9, p.d - 0.44]} p={[p.w / 2 - 0.11, H + 0.45, 0]} c={p.wall} grade={false} />
      <Box s={[0.22, 0.9, p.d - 0.44]} p={[-p.w / 2 + 0.11, H + 0.45, 0]} c={p.wall} grade={false} />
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

/** Street lamp on the landward footpath, like the ones that line Beach Road. */
function Lamp({ x, z, rot }: { x: number; z: number; rot: number }) {
  return (
    <group position={[x, BASE, z]} rotation={[0, rot, 0]}>
      <Box s={[0.34, 0.24, 0.34]} p={[0, 0.12, 0]} c={C.CONCRETE_AGED} grade={false} />
      <Cyl rt={0.09} rb={0.13} h={7.4} p={[0, 3.7, 0]} c="#BDB2A0" rough={0.8} />
      <Box s={[0.1, 0.1, 1.7]} p={[0, 7.3, 0.85]} c={C.GRILLE} metal={0.4} rough={0.5} grade={false} />
      <Box s={[0.3, 0.14, 0.62]} p={[0, 7.24, 1.7]} c="#FFF3D0" grade={false} />
    </group>
  )
}

export function FrontageRow() {
  const lamps: { x: number; z: number; rot: number }[] = []
  for (let s = 12; s < Math.min(ROAD_LEN, 1300); s += 28) {
    const a = atS(s)
    lamps.push({ x: a.x + a.nx * 9.4, z: a.z + a.nz * 9.4, rot: Math.atan2(-a.nx, -a.nz) })
  }
  return (
    <>
      {FRONTAGE.map((p) => (
        <Plot key={`${p.s}-${p.x}`} p={p} />
      ))}
      {lamps.map((l, i) => (
        <Lamp key={i} x={l.x} z={l.z} rot={l.rot} />
      ))}
    </>
  )
}
