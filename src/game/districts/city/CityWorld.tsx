'use client'

import * as THREE from 'three'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { poly, ribbon, merged } from '../osmkit/kit'
import type { V2 } from '../rkbeach/osm'
import { player } from '../../people/bodies'

/** merged() drops vertex colours; buildings need them kept. */
function mergedColored(geoms: THREE.BufferGeometry[]) {
  const nonIdx = geoms.map((g) => (g.index ? g.toNonIndexed() : g))
  let n = 0
  for (const g of nonIdx) n += g.getAttribute('position').count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  const col = new Float32Array(n * 3)
  let o = 0
  for (const g of nonIdx) {
    pos.set(g.getAttribute('position').array as Float32Array, o * 3)
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3)
    col.set(g.getAttribute('color').array as Float32Array, o * 3)
    o += g.getAttribute('position').count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  out.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return out
}

// Whole-city streaming world: 500m OSM tiles around the player, 3x3 live at a time.
// Data (c) OpenStreetMap contributors, ODbL, fetched 2026-12-08.
// Building heights use OSM levels/height when tagged, otherwise they are INFERRED from the building type.

const TILE = 500
const withBasePath = (f: string) => (process.env.NEXT_PUBLIC_BASE_PATH || '') + f

type TileB = { p: V2[]; l: number | null; h: number | null; t: string; n: string }
type TileR = { k: string; w: number; n: string; p: V2[] }
type TileJson = { b: TileB[]; r: TileR[] }

const WALLS = ['#E8D9BC', '#E2B88A', '#C98F6E', '#B7CBB5', '#9DB9CC', '#E0C873', '#D8D2C4', '#C77B63', '#D8B3C4', '#EFE6CA', '#A8584A', '#7F9C8E', '#D9A441', '#8FA3B8', '#C9C2B2', '#BE6F4E']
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
    const inferred = !b.h && !b.l
    let h = b.h ?? (b.l ? b.l * 3.2 : 0)
    if (!h) h = b.t === 'kiosk' ? 3 : b.t === 'house' ? 6.4 : b.t === 'apartments' ? 3.2 * (5 + Math.floor(r * 4)) : 3.2 * (2 + Math.floor(r * 3))
    const wc = new THREE.Color(WALLS[Math.floor(hash(i + 77) * WALLS.length)])
    const f = 0.82 + hash(i * 3 + 5) * 0.28
    const col = new THREE.Color(Math.min(1, wc.r * f), Math.min(1, wc.g * f), Math.min(1, wc.b * f))
    const roofCol = new THREE.Color('#9A9890').lerp(col, 0.25)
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
      roadG.push(ribbon(r.p, r.w, ['footway', 'steps', 'cycleway', 'path'].includes(r.k) ? 0.035 : 0.025))
    } catch { /* skip degenerate */ }
  }
  return {
    sides: sideG.length ? mergedColored(sideG) : null,
    roofs: roofG.length ? mergedColored(roofG) : null,
    roads: roadG.length ? merged(roadG) : null,
  }
}

const tileCache = new Map<string, Promise<TileJson | null>>()
function loadTile(key: string): Promise<TileJson | null> {
  let p = tileCache.get(key)
  if (!p) {
    p = fetch(withBasePath(`/tiles/${key}.json`))
      .then((r) => (r.ok ? (r.json() as Promise<TileJson>) : null))
      .catch(() => null)
    tileCache.set(key, p)
  }
  return p
}

const sideMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
const roadMat = new THREE.MeshStandardMaterial({ color: '#3A3F45', roughness: 0.98 })

function Tile({ tkey }: { tkey: string }) {
  const [geo, setGeo] = useState<ReturnType<typeof buildTileGeometry> | null>(null)
  const [tx, tz] = tkey.split('_').map(Number)
  useEffect(() => {
    let live = true
    void loadTile(tkey).then((d) => {
      if (!live || !d) return
      setGeo(buildTileGeometry(d))
    })
    return () => { live = false }
  }, [tkey])
  if (!geo) return null
  return (
    <group position={[tx * TILE, 0, tz * TILE]}>
      {geo.sides && <mesh geometry={geo.sides} material={sideMat} castShadow receiveShadow />}
      {geo.roofs && <mesh geometry={geo.roofs} material={roofMat} receiveShadow />}
      {geo.roads && <mesh geometry={geo.roads} material={roadMat} receiveShadow />}
    </group>
  )
}

/** City ground: warm dust on land, open sea east of the Beach Road line. Coarse, refined per-tile later. */
function CityGround() {
  const g = useMemo(() => {
    const land = new THREE.PlaneGeometry(60000, 60000)
    land.rotateX(-Math.PI / 2)
    return land
  }, [])
  return (
    <>
      <mesh geometry={g} position={[6000, -0.05, -5000]} receiveShadow>
        <meshStandardMaterial color="#A9A084" roughness={1} />
      </mesh>
      <mesh position={[22000, 0.02, -5000]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[16000, 60000]} />
        <meshStandardMaterial color="#2E6E8E" roughness={0.55} metalness={0.1} />
      </mesh>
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
      {keys.map((k) => <Tile key={k} tkey={k} />)}
    </>
  )
}
