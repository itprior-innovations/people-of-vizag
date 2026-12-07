'use client'

import * as THREE from 'three'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { C, UI } from '@/lib/palette'
import { BASE } from '../../layout'
import { mat, texMat } from '../../materials'
import { cyl, plane, rbox, sphere } from '../../geometry'
import { asphaltTex, paverTex, repeated, rng } from '../../textures'
import { Box, Cyl, Sign } from '../../world/kit'
import { Building } from '../../world/Building'
import { Bench, Railing } from '../../world/Park'
import { Scooter } from '../../world/Props'
import { ShopUnit } from '../../world/ShopRow'
import { Background } from '../../world/Background'
import { StaticMerge } from '../../world/StaticMerge'
import { Portal } from '../../world/Portal'
import { PROM_END, RAIL_GAPS, RAIL_Z, RK_BENCHES, RK_FILLERS, RK_PALMS, RK_PORTAL, RK_SHOPS, RK_SHOP_Z, ROAD, SHORE, SUBMARINE } from './layout'

const EXT = 120
const SEA = '#2E7EA6'
const SEA_FAR = '#256B93'
const SAND = '#E7D5A8'

/** Sand: a canvas of warm grains, drawn at runtime like every other texture here. */
function sandTex() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = SAND
  g.fillRect(0, 0, 256, 256)
  const r = rng(909)
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = r() > 0.5 ? 'rgba(255,246,220,0.16)' : 'rgba(170,140,90,0.12)'
    g.fillRect(r() * 256, r() * 256, 1.6, 1.6)
  }
  // faint wind ripples
  g.strokeStyle = 'rgba(180,150,100,0.10)'
  g.lineWidth = 2
  for (let y = 10; y < 256; y += 18) {
    g.beginPath()
    for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x / 22 + y) * 3)
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function slab(x0: number, x1: number, z0: number, z1: number, m: THREE.Material, y = BASE) {
  return <mesh geometry={rbox(x1 - x0, y, z1 - z0, 0.03)} material={m} position={[(x0 + x1) / 2, y / 2, (z0 + z1) / 2]} receiveShadow />
}

function RKGround() {
  const road = texMat('asphalt', () => repeated(asphaltTex(), (EXT * 2) / 10, (EXT * 2) / 10), { rough: 0.92, vary: true })
  const walk = texMat('rk-pavers', () => repeated(paverTex(), EXT, 4), { rough: 0.9 })
  const sand = texMat('rk-sand', () => repeated(sandTex(), 60, 20), { rough: 1 })
  const paint = mat(C.ROAD_PAINT, { rough: 0.9, grade: false })
  const marks: [number, number, number, number][] = [] // x, z, w, l
  for (let x = -EXT; x < EXT; x += 6) marks.push([x, 0, 3, 0.16]) // centre dashes
  for (let i = -3; i <= 3; i++) {
    marks.push([-30 + i * 1.2, -4.5, 0.6, 2.6]) // zebra to the portal plaza
    marks.push([8 + i * 1.2, 4.5, 0.6, 2.6]) // zebra to the beach steps
  }
  return (
    <>
      <mesh geometry={plane(1600, 1600)} material={mat('#C9B489', { grade: false })} position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      {/* Beach Road */}
      <mesh geometry={plane(EXT * 2, ROAD * 2)} material={road} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
      {/* promenade */}
      {slab(-EXT, EXT, ROAD, PROM_END, walk)}
      {/* city side sidewalk */}
      {slab(-EXT, EXT, -ROAD - 3, -ROAD, walk)}
      {/* the sand, sloping gently to the water */}
      {slab(-EXT, EXT, PROM_END, SHORE + 1.5, sand)}
      {/* the Bay of Bengal */}
      <mesh geometry={plane(1600, 320)} material={mat(SEA, { rough: 0.32, metal: 0.15, grade: false })} position={[0, 0.04, SHORE + 160]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh geometry={plane(1600, 500)} material={mat(SEA_FAR, { rough: 0.4, metal: 0.1, grade: false })} position={[0, 0.02, SHORE + 560]} rotation={[-Math.PI / 2, 0, 0]} />
      {/* foam line where the water meets the sand */}
      <mesh geometry={plane(1600, 1.4)} material={mat('#F6F3E8', { rough: 0.7, grade: false })} position={[0, 0.09, SHORE + 0.9]} rotation={[-Math.PI / 2, 0, 0]} />
      {marks.map(([x, z, w, l], i) => (
        <mesh key={i} geometry={plane(w, l)} material={paint} position={[x, 0.012, z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
      ))}
      {/* two ships on the horizon */}
      <group position={[150, 0, SHORE + 240]}>
        <Box s={[26, 3.4, 4]} p={[0, 1.4, 0]} c="#3A4756" shadow={false} grade={false} />
        <Box s={[6, 3.6, 3.4]} p={[-6, 4.6, 0]} c="#435062" shadow={false} grade={false} />
      </group>
      <group position={[-190, 0, SHORE + 300]}>
        <Box s={[18, 2.6, 3.4]} p={[0, 1, 0]} c="#46536A" shadow={false} grade={false} />
      </group>
    </>
  )
}

/** Black-and-yellow painted kerbs along Beach Road. */
function KerbLines({ runs }: { runs: [number, number, number, number][] }) {
  const ref = useRef<THREE.InstancedMesh>(null!)
  const segs = useMemo(() => {
    const out: { x: number; z: number; rot: number; yellow: boolean }[] = []
    for (const [x0, z0, x1, z1] of runs) {
      const len = Math.hypot(x1 - x0, z1 - z0)
      const n = Math.floor(len)
      const rot = Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n
        out.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, rot, yellow: k % 2 === 0 })
      }
    }
    return out
  }, [runs])
  const material = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 }), [])
  useLayoutEffect(() => {
    const m = new THREE.Matrix4()
    const yellow = new THREE.Color(C.KERB_YELLOW)
    const black = new THREE.Color(C.KERB_BLACK)
    segs.forEach((s, i) => {
      m.makeRotationY(s.rot).setPosition(s.x, 0.12, s.z)
      ref.current.setMatrixAt(i, m)
      ref.current.setColorAt(i, s.yellow ? yellow : black)
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
  }, [segs])
  return <instancedMesh ref={ref} args={[rbox(0.96, 0.24, 0.3), material, segs.length]} castShadow receiveShadow />
}

const KERBS: [number, number, number, number][] = [
  [-60, ROAD + 0.13, 60, ROAD + 0.13],
  [-60, -ROAD - 0.13, 60, -ROAD - 0.13],
]

/** A low-poly coconut palm: leaning trunk, drooping fronds, two coconuts. */
function PalmTree({ p, s = 1, seed }: { p: [number, number, number]; s?: number; seed: number }) {
  const { nutG, nutM } = useMemo(() => ({ nutG: sphere(0.17, 8, 6), nutM: mat('#7A5A38', { rough: 0.85 }) }), [])
  const r = rng(seed)
  const lean = (r() - 0.5) * 0.3
  const yaw = r() * Math.PI * 2
  const fronds = Array.from({ length: 7 }, (_, i) => i)
  return (
    <group position={p} scale={s} rotation={[0, yaw, 0]}>
      <group rotation={[lean, 0, lean * 0.7]}>
        <Cyl rt={0.13} rb={0.22} h={4.8} p={[0, 2.4, 0]} c={C.TRUNK} rough={0.9} seg={7} />
        <group position={[0, 4.75, 0]}>
          {fronds.map((i) => {
            const a = (i / fronds.length) * Math.PI * 2 + r() * 0.35
            const droop = 0.45 + r() * 0.35
            return (
              <group key={i} rotation={[0, a, 0]}>
                <Box s={[2.7, 0.07, 0.6]} p={[1.3, -0.4, 0]} r={[0, 0, -droop]} c={i % 2 ? C.LEAF_MID : C.LEAF_DEEP} shadow={false} />
                <Box s={[1.4, 0.06, 0.4]} p={[2.6, -0.95, 0]} r={[0, 0, -droop - 0.5]} c={C.LEAF_MID} shadow={false} />
              </group>
            )
          })}
          <mesh geometry={nutG} material={nutM} position={[0.2, -0.12, 0.1]} />
          <mesh geometry={nutG} material={nutM} position={[-0.16, -0.14, -0.08]} />
        </group>
      </group>
    </group>
  )
}

/** INS Kursura (S20) — the submarine museum beached on RK Beach sand. */
function Submarine() {
  const { x, z, len, r: R } = SUBMARINE
  const HULL = '#343A42'
  const m = useMemo(
    () => ({
      hull: mat(HULL, { rough: 0.5, metal: 0.4 }),
      dark: mat('#262B31', { rough: 0.55, metal: 0.35 }),
      plinth: mat(C.CONCRETE_AGED, { rough: 0.9 }),
      hullG: cyl(R, R, len - 2 * R, 24),
      capG: sphere(R, 20, 14),
    }),
    [R, len],
  )
  const hy = R + 1.1 // hull centre height on its plinths
  return (
    <group position={[x, BASE, z]}>
      {/* hull along X, with bow and stern caps */}
      <mesh geometry={m.hullG} material={m.hull} rotation={[0, 0, Math.PI / 2]} position={[0, hy, 0]} castShadow receiveShadow />
      <mesh geometry={m.capG} material={m.hull} position={[(len - 2 * R) / 2, hy, 0]} scale={[1.5, 1, 1]} castShadow />
      <mesh geometry={m.capG} material={m.hull} position={[-(len - 2 * R) / 2, hy, 0]} scale={[1.5, 1, 1]} castShadow />
      {/* the sail (conning tower) with periscope masts */}
      <Box s={[5.2, 2.1, 1.8]} p={[-1.5, hy + R - 0.3 + 1.0, 0]} material={m.dark} />
      <Box s={[3.6, 0.9, 1.5]} p={[-1.7, hy + R + 1.75, 0]} material={m.dark} />
      <Cyl rt={0.07} rb={0.07} h={1.6} p={[-2.4, hy + R + 2.9, 0]} c={C.STEEL} metal={0.6} rough={0.4} grade={false} />
      <Cyl rt={0.06} rb={0.06} h={1.1} p={[-1.2, hy + R + 2.6, 0]} c={C.STEEL} metal={0.6} rough={0.4} grade={false} />
      {/* stern planes + rudder */}
      <Box s={[2.6, 0.18, 5.6]} p={[-len / 2 + 2.2, hy - 0.4, 0]} material={m.dark} />
      <Box s={[2.2, 3.2, 0.18]} p={[-len / 2 + 1.6, hy + 0.6, 0]} material={m.dark} />
      {/* bow planes */}
      <Box s={[2.0, 0.16, 4.6]} p={[len / 2 - 3.4, hy + 0.2, 0]} material={m.dark} />
      {/* plinth blocks it rests on */}
      {[-8, -2.5, 3, 8.5].map((px) => (
        <Box key={px} s={[1.6, 1.1, 4.4]} p={[px, 0.55, 0]} material={m.plinth} />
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

export function RKBeachWorld() {
  return (
    <>
      <StaticMerge>
        <RKGround />
        <Submarine />
        {RK_SHOPS.map((s) => (
          <ShopUnit key={s.x} {...s} z={RK_SHOP_Z} />
        ))}
        {RK_FILLERS.map((b) => (
          <Building key={b.seed} {...b} />
        ))}
        {RK_PALMS.map((t) => (
          <PalmTree key={t.seed} p={[t.x, t.z > PROM_END ? BASE : BASE, t.z]} s={t.s} seed={t.seed} />
        ))}
        {RK_BENCHES.map((b) => (
          <Bench key={b.x} p={[b.x, b.z]} rot={0} />
        ))}
        {/* promenade railing with the two beach-access gaps */}
        {(() => {
          const runs: [[number, number], [number, number]][] = []
          let start = -60
          for (const [g0, g1] of RAIL_GAPS) {
            runs.push([[start, RAIL_Z], [g0, RAIL_Z]])
            start = g1
          }
          runs.push([[start, RAIL_Z], [60, RAIL_Z]])
          return runs.map(([a, b], i) => <Railing key={i} from={a} to={b} />)
        })()}
        <Scooter x={-26} z={-8.6} rot={Math.PI / 2} color={C.BMTC_BLUE} />
        <Scooter x={4.6} z={-8.4} rot={Math.PI + 0.1} color={C.FLAME} />
        <Background seed={313} metro={null} />
      </StaticMerge>
      <KerbLines runs={KERBS} />
      <Portal pose={RK_PORTAL} />
    </>
  )
}
