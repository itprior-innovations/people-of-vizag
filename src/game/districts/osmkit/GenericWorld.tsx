'use client'

import * as THREE from 'three'
import { Suspense, lazy, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Portal } from '../../world/Portal'
import { plane } from '../../geometry'
import { poly, ribbon, merged, flat, texFlat, windowTex, wallPlaster, sandMap } from './kit'
import type { DistrictData } from './data'
import { inPoly } from './data'
import type { V2 } from '../rkbeach/osm'
import { player } from '../../people/bodies'
import type { Zone } from '../dwarakanagar/zone'
import { Avatar, type AvatarState } from '../../characters/Avatar'
import { useGLTF } from '@react-three/drei'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { StreetKit } from './CoastExtras'
import { Box, Sign } from '../../world/kit'
import type { ZoneBoard, ZoneShelter } from '../dwarakanagar/zone'
import { ClockTower } from '../jagadamba/ClockTower'

/** The zone block plan (signboards, facades, Diamond Park, the bus station) loads only for the district that has one. */
const ZoneDetail = lazy(() => import('../dwarakanagar/ZoneDetail').then((m) => ({ default: m.ZoneDetail })))

/** Walker hair-cap colours (dark, natural). */

/** Saree/long-skirt tones for the women walkers. */

/** Dashed centre line and roadside tree positions along the bigger roads. */
function streetKit(data: DistrictData) {
  const dashes: V2[][] = []
  const trees: { x: number; z: number; s: number }[] = []
  let n = 0
  for (const r of data.roads) {
    if (!['primary', 'secondary', 'tertiary'].includes(r.k)) continue
    let acc = 0
    let treeAcc = 0
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1]
      const [bx, bz] = r.p[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 0.1) continue
      const ux = (bx - ax) / L
      const uz = (bz - az) / L
      for (let t = 0; t < L; t += 1) {
        acc += 1
        treeAcc += 1
        if (acc % 5 === 0) dashes.push([[ax + ux * t, az + uz * t], [ax + ux * Math.min(t + 2, L), az + uz * Math.min(t + 2, L)]])
        if (treeAcc >= 16) {
          treeAcc = 0
          n++
          const side = n % 2 ? 1 : -1
          const off = r.w / 2 + 4.5
          const x = ax + ux * t - uz * off * side
          const z = az + uz * t + ux * off * side
          if (!data.BUILDINGS.some((b) => x > b.bb[0] - 2 && x < b.bb[1] + 2 && z > b.bb[2] - 2 && z < b.bb[3] + 2) && !data.isSea(x, z)) trees.push({ x, z, s: 0.8 + ((n * 37) % 10) / 25 })
        }
      }
    }
  }
  return { dashes, trees: trees.slice(0, 1500) }
}

function Trees({ list }: { list: { x: number; z: number; s: number }[] }) {
  const { trunk, crown, tm, cm } = useMemo(() => ({
    trunk: new THREE.CylinderGeometry(0.16, 0.22, 2.6, 6),
    crown: new THREE.IcosahedronGeometry(1.6, 1),
    tm: new THREE.MeshStandardMaterial({ color: '#6B4B2A', roughness: 1 }),
    cm: new THREE.MeshStandardMaterial({ color: '#4E8A3E', roughness: 0.95, flatShading: true }),
  }), [])
  const ref = useMemo(() => ({ t: null as THREE.InstancedMesh | null, c: null as THREE.InstancedMesh | null }), [])
  const set = (kind: 't' | 'c') => (m: THREE.InstancedMesh | null) => {
    if (!m || ref[kind] === m) return
    ref[kind] = m
    const d = new THREE.Object3D()
    list.forEach((p, i) => {
      const palm = i % 3 === 0 // every third roadside tree is a coconut palm: tall thin trunk, flat frond crown
      d.position.set(p.x, kind === 't' ? (palm ? 3.1 : 1.3) * p.s : (palm ? 6.4 : 3.6) * p.s, p.z)
      if (kind === 't') d.scale.set(p.s * (palm ? 0.8 : 1), p.s * (palm ? 2.4 : 1), p.s * (palm ? 0.8 : 1))
      else if (palm) d.scale.set(p.s * 1.5, p.s * 0.4, p.s * 1.5)
      else d.scale.setScalar(p.s)
      d.updateMatrix()
      m.setMatrixAt(i, d.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  }
  if (!list.length) return null
  return (
    <>
      <instancedMesh ref={set('t')} args={[trunk, tm, list.length]} castShadow frustumCulled={false} />
      <instancedMesh ref={set('c')} args={[crown, cm, list.length]} castShadow frustumCulled={false} />
    </>
  )
}

/** Moving traffic: buses, autos and bikes running up and down the bigger OSM roads (instanced, ~70 per district). */
function Traffic({ data }: { data: DistrictData }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const sim = useMemo(() => {
    const roads = data.roads.filter((r) => ['primary', 'secondary', 'tertiary'].includes(r.k) && r.p.length > 1).map((r) => {
      const cum = [0]
      for (let i = 1; i < r.p.length; i++) cum.push(cum[i - 1] + Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]))
      return { p: r.p, w: r.w, cum, len: cum[cum.length - 1] }
    }).filter((r) => r.len > 60 && r.p.some((q) => Math.hypot(q[0] - data.spawn[0], q[1] - data.spawn[1]) < 450))
    const kinds = [
      { l: 10, w: 2.5, h: 3.2, c: '#C8372D', sp: 6 }, // bus
      { l: 2.6, w: 1.4, h: 1.7, c: '#F2C230', sp: 7.5 }, // auto
      { l: 2, w: 0.7, h: 1.3, c: '#2E4A7D', sp: 9 }, // bike
    ]
    const v = roads.length ? Array.from({ length: 68 }, (_, i) => {
      const r = roads[(i * 7) % roads.length]
      const k = kinds[i % 3 === 0 ? 0 : i % 3]
      return { r, k, s: ((i * 97) % 1000) / 1000 * r.len, dir: i % 2 ? 1 : -1, speed: k.sp * (0.8 + ((i * 13) % 10) / 25) }
    }) : []
    return { v, geo: new THREE.BoxGeometry(1, 1, 1) }
  }, [data])
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.6 }), [])
  const d = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])
  useFrame((_, dt) => {
    const m = ref.current
    if (!m) return
    sim.v.forEach((a, i) => {
      a.s += a.dir * a.speed * Math.min(dt, 0.1)
      if (a.s > a.r.len) { a.s = a.r.len; a.dir = -1 } else if (a.s < 0) { a.s = 0; a.dir = 1 }
      let j = 1
      while (j < a.r.cum.length - 1 && a.r.cum[j] < a.s) j++
      const [ax, az] = a.r.p[j - 1]
      const [bx, bz] = a.r.p[j]
      const L = a.r.cum[j] - a.r.cum[j - 1] || 1
      const t = (a.s - a.r.cum[j - 1]) / L
      const ux = (bx - ax) / L
      const uz = (bz - az) / L
      const off = a.r.w / 4 * a.dir // keep to the left of travel
      d.position.set(ax + (bx - ax) * t - uz * off, a.k.h / 2 + 0.1, az + (bz - az) * t + ux * off)
      d.rotation.set(0, Math.atan2(-uz * a.dir, ux * a.dir), 0)
      d.scale.set(a.k.l, a.k.h, a.k.w)
      d.updateMatrix()
      m.setMatrixAt(i, d.matrix)
      m.setColorAt(i, col.set(a.k.c))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })
  if (!sim.v.length) return null
  return <instancedMesh ref={ref} args={[sim.geo, mat, sim.v.length]} frustumCulled={false} castShadow />
}


/** Moving cars: real CC0 KayKit city car models (sedan, hatchback, station wagon, taxi, police) as instanced meshes, one draw per model. */
const CAR_MODELS = ['car_sedan', 'car_hatchback', 'car_stationwagon', 'car_taxi', 'car_police']
const withBasePath = (f: string) => (process.env.NEXT_PUBLIC_BASE_PATH || '') + f
const CAR_URLS = CAR_MODELS.map((m) => withBasePath(`/models/vehicles/${m}.gltf`))
function carGeometry(scene: THREE.Group) {
  const geos: THREE.BufferGeometry[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const g = m.geometry.clone().applyMatrix4(o.matrixWorld)
    for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key)
    geos.push(g)
  })
  const merged = mergeGeometries(geos, false)!
  merged.computeBoundingBox()
  const bb = merged.boundingBox!
  const size = new THREE.Vector3()
  bb.getSize(size)
  const s = 4.3 / Math.max(size.x, size.z)
  merged.scale(s, s, s)
  merged.computeBoundingBox()
  merged.translate(0, -merged.boundingBox!.min.y + 0.02, 0)
  return merged
}
function TrafficCars({ data }: { data: DistrictData }) {
  const gltfs = useGLTF(CAR_URLS)
  const refs = useRef<(THREE.InstancedMesh | null)[]>([])
  const sim = useMemo(() => {
    const roads = data.roads.filter((r) => ['primary', 'secondary', 'tertiary'].includes(r.k) && r.p.length > 1).map((r) => {
      const cum = [0]
      for (let i = 1; i < r.p.length; i++) cum.push(cum[i - 1] + Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]))
      return { p: r.p, w: r.w, cum, len: cum[cum.length - 1] }
    }).filter((r) => r.len > 60 && r.p.some((q) => Math.hypot(q[0] - data.spawn[0], q[1] - data.spawn[1]) < 450))
      .map((r) => {
        let bi = 0, bd = 1e9
        r.p.forEach((q, k) => { const dd = Math.hypot(q[0] - data.spawn[0], q[1] - data.spawn[1]); if (dd < bd) { bd = dd; bi = k } })
        return { ...r, at: r.cum[bi], bd }
      }).sort((a, b) => a.bd - b.bd)
    const v = roads.length ? Array.from({ length: 34 }, (_, i) => {
      const close = i < 20
      const r = close ? roads[i % Math.min(roads.length, 4)] : roads[(i * 7 + 3) % roads.length]
      const s0v = close ? Math.max(0, Math.min(r.len, r.at + ((i * 23) % 90) - 45)) : ((i * 37) % 1000) / 1000 * r.len
      return { r, m: i % CAR_MODELS.length, s: s0v, dir: i % 2 ? 1 : -1, speed: 8 * (0.8 + ((i * 13) % 10) / 25) }
    }) : []
    return { v }
  }, [data])
  const models = useMemo(() => gltfs.map((g) => {
    const geo = carGeometry(g.scene)
    let mat: THREE.Material | undefined
    g.scene.traverse((o) => { const m = o as THREE.Mesh; if (!mat && m.isMesh) mat = m.material as THREE.Material })
    return { geo, mat: mat ?? new THREE.MeshStandardMaterial() }
  }), [gltfs])
  const d = useMemo(() => new THREE.Object3D(), [])
  useFrame((_, dt) => {
    sim.v.forEach((a, i) => {
      const m = refs.current[a.m]
      if (!m) return
      a.s += a.dir * a.speed * Math.min(dt, 0.1)
      if (a.s > a.r.len) { a.s = a.r.len; a.dir = -1 } else if (a.s < 0) { a.s = 0; a.dir = 1 }
      let j = 1
      while (j < a.r.cum.length - 1 && a.r.cum[j] < a.s) j++
      const [ax, az] = a.r.p[j - 1]
      const [bx, bz] = a.r.p[j]
      const L = a.r.cum[j] - a.r.cum[j - 1] || 1
      const t = (a.s - a.r.cum[j - 1]) / L
      const ux = (bx - ax) / L
      const uz = (bz - az) / L
      const off = a.r.w / 4 * a.dir // keep to the left of travel
      d.position.set(ax + (bx - ax) * t - uz * off, 0.02, az + (bz - az) * t + ux * off)
      d.rotation.set(0, Math.atan2(-uz * a.dir, ux * a.dir) + Math.PI / 2, 0)
      d.scale.setScalar(1)
      d.updateMatrix()
      const per = sim.v.filter((x) => x.m === a.m)
      m.setMatrixAt(per.indexOf(a), d.matrix)
    })
    refs.current.forEach((m) => { if (m) m.instanceMatrix.needsUpdate = true })
  })
  if (!sim.v.length) return null
  const counts = CAR_MODELS.map((_, mi) => sim.v.filter((x) => x.m === mi).length)
  return (
    <group>
      {models.map((mm, mi) => counts[mi] > 0 && (
        <instancedMesh key={mi} ref={(r) => { refs.current[mi] = r }} args={[mm.geo, mm.mat, counts[mi]]} frustumCulled={false} castShadow />
      ))}
    </group>
  )
}

/** Generic local pedestrians: CC0 Quaternius GLB avatars (same roster as the player) walking footpath edges near the spawn. Not real people. */
const WALKER_CHARS = ['designer', 'developer', 'founder', 'maker', 'creative', 'pm', 'rockstar', 'investor', 'hero', 'moonshot']
function Walkers({ data }: { data: DistrictData }) {
  const sim = useMemo(() => {
    const near = (q: V2) => Math.hypot(q[0] - data.spawn[0], q[1] - data.spawn[1]) < 260
    const roads = data.roads.filter((r) => r.p.length > 1 && r.p.some(near)).map((r) => {
      const cum = [0]
      for (let i = 1; i < r.p.length; i++) cum.push(cum[i - 1] + Math.hypot(r.p[i][0] - r.p[i - 1][0], r.p[i][1] - r.p[i - 1][1]))
      let bi = 0, bd = 1e9
      r.p.forEach((q, k) => { const dd = Math.hypot(q[0] - data.spawn[0], q[1] - data.spawn[1]); if (dd < bd) { bd = dd; bi = k } })
      return { p: r.p, w: r.w, cum, len: cum[cum.length - 1], bd, at: cum[bi] }
    }).filter((r) => r.len > 25).sort((a, b) => a.bd - b.bd)
    type Road = { p: V2[]; w: number; cum: number[]; len: number; bd: number; at: number }
    // Walkers 0-11 get re-anchored onto a crossing ring around the player's live position at runtime (see useFrame); the rest walk real road edges near the spawn.
    const v = roads.length ? Array.from({ length: 30 }, (_, i) => {
      const close = i < 24
      const r = close ? roads[i % Math.min(roads.length, 6)] : roads[(i * 11) % roads.length]
      const s0v = close ? Math.max(0, Math.min(r.len, r.at + ((i * 13) % 50) - 25)) : (((i * 53) % 1000) / 1000) * r.len
      return { r: r as Road, char: WALKER_CHARS[i % WALKER_CHARS.length], s: s0v, dir: i % 2 ? 1 : -1, sp: 1.0 + ((i * 7) % 10) / 14, h: 0.92 + ((i * 3) % 6) / 40, side: i % 3 === 0 ? -1 : 1, state: { current: { mode: 'walk', speed: 1.2, waveUntil: 0 } as AvatarState } }
    }) : []
    return { v }
  }, [data])
  const groups = useRef<(THREE.Group | null)[]>([])
  const anchor = useRef({ x: 0, z: 0, done: false })
  useFrame((st, dt) => {
    // Anchor 12 crossing walkers around where the player actually is (entry or after a teleport), 8-16 m out, all headings.
    if (player.pos) {
      const dx = player.pos.x - anchor.current.x
      const dz = player.pos.z - anchor.current.z
      if (!anchor.current.done || Math.hypot(dx, dz) > 60) {
        anchor.current = { x: player.pos.x, z: player.pos.z, done: true }
        for (let k = 0; k < 12 && k < sim.v.length; k++) {
          const th = (k / 12) * Math.PI * 2 + 0.35
          const rr = 9 + (k % 3) * 3
          const cx = anchor.current.x + Math.cos(th) * rr
          const cz = anchor.current.z + Math.sin(th) * rr
          const tx = -Math.sin(th)
          const tz = Math.cos(th)
          const a = sim.v[k]
          a.r = { p: [[cx - tx * 6, cz - tz * 6], [cx + tx * 6, cz + tz * 6]], w: 2, cum: [0, 12], len: 12, bd: 0, at: 6 }
          a.s = (k * 1.9) % 12
        }
      }
    }
    sim.v.forEach((a, i) => {
      const g = groups.current[i]
      if (!g) return
      a.s += a.dir * a.sp * Math.min(dt, 0.1)
      if (a.s > a.r.len) { a.s = a.r.len; a.dir = -1 } else if (a.s < 0) { a.s = 0; a.dir = 1 }
      let j = 1
      while (j < a.r.cum.length - 1 && a.r.cum[j] < a.s) j++
      const [ax, az] = a.r.p[j - 1]
      const [bx, bz] = a.r.p[j]
      const L = a.r.cum[j] - a.r.cum[j - 1] || 1
      const tt = (a.s - a.r.cum[j - 1]) / L
      const ux = (bx - ax) / L
      const uz = (bz - az) / L
      const off = (a.r.w / 2 + 1.2) * a.side
      const px = ax + (bx - ax) * tt - uz * off
      const pz = az + (bz - az) * tt + ux * off
      g.position.set(px, 0, pz)
      g.rotation.y = Math.atan2(ux * a.dir, uz * a.dir)
      g.scale.setScalar(a.h)
      a.state.current.speed = a.sp
    })
  })
  if (!sim.v.length) return null
  return (
    <group>
      {sim.v.map((a, i) => (
        <group key={i} ref={(g) => { groups.current[i] = g }}>
          <Avatar id={a.char} state={a.state} />
        </group>
      ))}
    </group>
  )
}

/** Name boards for OSM-named buildings near the spawn. Text comes straight from OSM name tags. */
function Signs({ data }: { data: DistrictData }) {
  const list = useMemo(() => {
    const clean = (n: string) => n.split(';')[0].trim().slice(0, 28)
    return data.BUILDINGS.filter((b) => b.name)
      .map((b) => ({ x: (b.bb[0] + b.bb[1]) / 2, z: (b.bb[2] + b.bb[3]) / 2, y: b.h + 2.5, t: clean(b.name) }))
      .sort((a, b) => Math.hypot(a.x - data.spawn[0], a.z - data.spawn[1]) - Math.hypot(b.x - data.spawn[0], b.z - data.spawn[1]))
      .slice(0, 40)
  }, [data])
  const sprites = useMemo(() => list.map((p) => {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 96
    const g = c.getContext('2d')!
    g.fillStyle = '#1B2236'
    g.fillRect(0, 0, 512, 96)
    g.fillStyle = '#F5B82E'
    g.fillRect(0, 88, 512, 8)
    g.fillStyle = '#FFFFFF'
    g.font = 'bold 44px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(p.t.toUpperCase(), 256, 44, 490)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }), [list])
  return (
    <>
      {list.map((p, i) => (
        <sprite key={i} position={[p.x, p.y, p.z]} scale={[8, 1.5, 1]}>
          <spriteMaterial map={sprites[i]} depthWrite={false} sizeAttenuation />
        </sprite>
      ))}
    </>
  )
}

/** Renders any OSM district: footprints extruded, roads, parks, beach and sea. (c) OpenStreetMap contributors. */
const seaTime = { value: 0 }
/** A bus shelter: two posts, a roof slab, a bench and the slat panel that carries the bay's name. */
function ZoneBusShelter({ s }: { s: ZoneShelter }) {
  const half = s.w / 2
  const posts: [number, number][] = [
    [-half + 0.2, -s.d / 2 + 0.2],
    [half - 0.2, -s.d / 2 + 0.2],
    [-half + 0.2, s.d / 2 - 0.2],
    [half - 0.2, s.d / 2 - 0.2],
  ]
  return (
    <group position={[s.x, 0, s.z]} rotation={[0, s.rot, 0]}>
      {posts.map(([px, pz], i) => (
        <Box key={`p${i}`} s={[0.09, s.h, 0.09]} p={[px, s.h / 2, pz]} c="#3A4149" metal={0.35} rough={0.5} grade={false} />
      ))}
      <Box s={[s.w, 0.12, s.d]} p={[0, s.h, 0]} c="#2B3138" rough={0.6} grade={false} />
      {/* the slat panel the bay's name is raised on */}
      <Box s={[s.w - 0.4, s.h - 0.5, 0.1]} p={[0, (s.h - 0.5) / 2 + 0.25, -s.d / 2 + 0.15]} c="#1B2025" rough={0.7} grade={false} />
      {Array.from({ length: 11 }).map((_, i) => (
        <Box
          key={`s${i}`}
          s={[0.07, s.h - 0.6, 0.04]}
          p={[-half + 0.5 + i * ((s.w - 1) / 10), (s.h - 0.6) / 2 + 0.3, -s.d / 2 + 0.21]}
          c="#333A41"
          rough={0.8}
          grade={false}
        />
      ))}
      <Box s={[s.w - 0.9, 0.08, 0.42]} p={[0, 0.46, -s.d / 2 + 0.5]} c="#4A5259" rough={0.7} grade={false} />
      <Box s={[s.w - 0.9, 0.06, 0.42]} p={[0, 0.86, -s.d / 2 + 0.5]} c="#4A5259" rough={0.7} grade={false} />
    </group>
  )
}

export function GenericWorld({ data, portal, zone }: { data: DistrictData; portal: { x: number; z: number; face: number }; zone?: Zone }) {
  useFrame((s) => {
    seaTime.value = s.clock.elapsedTime
  })
  const g = useMemo(() => {
    const roads = data.roads.filter((r) => !['footway', 'steps', 'cycleway', 'path'].includes(r.k))
    const paths = data.roads.filter((r) => ['footway', 'steps', 'cycleway', 'path'].includes(r.k))
    const wide = roads.filter((r) => ['primary', 'secondary', 'tertiary'].includes(r.k))
    const area = (k: string[]) => data.areas.filter((a) => k.includes(a.k))
    const rot = (x: THREE.BufferGeometry, y: number) => (x.rotateX(-Math.PI / 2), x.translate(0, y, 0), x)
    const C = data.coast
    let sea: THREE.BufferGeometry | null = null
    if (C.length > 2) {
      const [a, b] = [C[0], C[C.length - 1]]
      const dx = b[0] - a[0]
      const dz = b[1] - a[1]
      const L = Math.hypot(dx, dz) || 1
      const nx = (-dz / L) * 4000 // right of travel in x-east, z-south
      const nz = (dx / L) * 4000
      const ex = (dx / L) * 4000
      const ez = (dz / L) * 4000
      sea = rot(new THREE.ShapeGeometry(poly([[a[0] - ex, a[1] - ez], ...C, [b[0] + ex, b[1] + ez], [b[0] + ex + nx, b[1] + ez + nz], [a[0] - ex + nx, a[1] - ez + nz]] as V2[])), 0.03)
    }
    // Animated foam ribbon hugging the coastline: a strip from just landward of the
    // coast polyline to ~7m seaward, alpha pulsing along its length like surf.
    let foam: THREE.BufferGeometry | null = null
    if (C.length > 2) {
      const fpos: number[] = []
      const faT: number[] = []
      const faV: number[] = []
      const fidx: number[] = []
      let dist = 0
      for (let i = 0; i < C.length; i++) {
        const p = C[i]
        const q = C[Math.min(i + 1, C.length - 1)]
        const r = C[Math.max(i - 1, 0)]
        let ddx = q[0] - r[0]
        let ddz = q[1] - r[1]
        const LL = Math.hypot(ddx, ddz) || 1
        ddx /= LL
        ddz /= LL
        const fnx = -ddz // seaward side, matching the sea polygon above
        const fnz = ddx
        if (i > 0) dist += Math.hypot(p[0] - C[i - 1][0], p[1] - C[i - 1][1])
        fpos.push(p[0] - fnx * 1.5, 0, p[1] - fnz * 1.5)
        fpos.push(p[0] + fnx * 7, 0, p[1] + fnz * 7)
        faT.push(dist, dist)
        faV.push(0, 1)
        if (i > 0) {
          const b2 = i * 2
          fidx.push(b2 - 2, b2 - 1, b2, b2 - 1, b2 + 1, b2)
        }
      }
      const fg = new THREE.BufferGeometry()
      fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3))
      fg.setAttribute('aT', new THREE.Float32BufferAttribute(faT, 1))
      fg.setAttribute('aV', new THREE.Float32BufferAttribute(faV, 1))
      fg.setIndex(fidx)
      fg.translate(0, 0.045, 0)
      foam = fg
    }
    const kit = streetKit(data)
    const sideG: THREE.BufferGeometry[] = []
    const roofG: THREE.BufferGeometry[] = []
    for (const b of data.BUILDINGS) {
      const e = new THREE.ExtrudeGeometry(poly(b.p), { depth: b.h, bevelEnabled: false })
      e.rotateX(-Math.PI / 2)
      const col = new THREE.Color(b.color)
      const roofCol = new THREE.Color('#9A9890').lerp(col, 0.25)
      for (const grp of e.groups) {
        const part = new THREE.BufferGeometry()
        for (const name of ['position', 'normal', 'uv'] as const) {
          const a = e.getAttribute(name)
          part.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(grp.start * a.itemSize, (grp.start + grp.count) * a.itemSize), a.itemSize))
        }
        const c = grp.materialIndex === 0 ? roofCol : col
        const cols = new Float32Array(grp.count * 3)
        for (let i = 0; i < grp.count; i++) cols.set([c.r, c.g, c.b], i * 3)
        part.setAttribute('color', new THREE.BufferAttribute(cols, 3))
        ;(grp.materialIndex === 0 ? roofG : sideG).push(part)
      }
    }
    // Awnings: slanted canvas strips on the longest edge of OSM commercial buildings
    // (building=commercial only, nearest 140 to the spawn). Deterministic colours.
    const awnG: THREE.BufferGeometry[] = []
    const shopG: THREE.BufferGeometry[] = []
    const AWN = ['#C8402A', '#2F5D8C', '#3F8F6B', '#D9783A', '#E3B341', '#7A9CC6']
    const inZoneBox = (x: number, z: number) => !!zone && x > zone.bounds[0] && x < zone.bounds[1] && z > zone.bounds[2] && z < zone.bounds[3]
    // zone C: any building that really holds shops gets a frontage, not just tagged commercial ones;
    // zone D: buildings inside a ZoneDetail box are built in detail there, so skip them here
    const commercial = data.BUILDINGS.filter(
      (b) => (b.t === 'commercial' || b.shops.length > 0) && b.h >= 3.4 && !inZoneBox((b.bb[0] + b.bb[1]) / 2, (b.bb[2] + b.bb[3]) / 2),
    )
      .map((b, i) => ({ b, i, d: Math.hypot((b.bb[0] + b.bb[1]) / 2 - data.spawn[0], (b.bb[2] + b.bb[3]) / 2 - data.spawn[1]) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, 220)
    for (const { b, i } of commercial) {
      let bi = 0
      let bl = 0
      for (let k = 0; k < b.p.length; k++) {
        const q = b.p[k]
        const w = b.p[(k + 1) % b.p.length]
        const L = Math.hypot(w[0] - q[0], w[1] - q[1])
        if (L > bl) { bl = L; bi = k }
      }
      if (bl < 4) continue
      const q = b.p[bi]
      const w = b.p[(bi + 1) % b.p.length]
      const cx = b.p.reduce((s, p2) => s + p2[0], 0) / b.p.length
      const cz = b.p.reduce((s, p2) => s + p2[1], 0) / b.p.length
      let nx = -(w[1] - q[1]) / bl
      let nz = (w[0] - q[0]) / bl
      const mx = (q[0] + w[0]) / 2
      const mz = (q[1] + w[1]) / 2
      if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz }
      const y0 = Math.min(b.h - 0.4, 3.6)
      const y1 = y0 - 1.0
      const out = 2.0
      // striped canvas: segments along the front alternate colour / off-white
      const S = Math.max(3, Math.min(10, Math.floor(bl / 2.2)))
      const main = new THREE.Color(AWN[i % AWN.length])
      const pale = new THREE.Color('#F0E9DA')
      const pos = new Float32Array(S * 18)
      const cols = new Float32Array(S * 18)
      const nrm = new Float32Array(S * 18)
      const anx = nx * 0.45
      const anz = nz * 0.45
      for (let s = 0; s < S; s++) {
        const t0 = s / S
        const t1 = (s + 1) / S
        const ax0 = q[0] + (w[0] - q[0]) * t0
        const az0 = q[1] + (w[1] - q[1]) * t0
        const ax1 = q[0] + (w[0] - q[0]) * t1
        const az1 = q[1] + (w[1] - q[1]) * t1
        pos.set([
          ax0, y0, az0, ax1, y0, az1, ax1 + nx * out, y1, az1 + nz * out,
          ax0, y0, az0, ax1 + nx * out, y1, az1 + nz * out, ax0 + nx * out, y1, az0 + nz * out,
        ], s * 18)
        const c = s % 2 ? pale : main
        for (let k = 0; k < 6; k++) {
          cols.set([c.r, c.g, c.b], s * 18 + k * 3)
          nrm.set([anx, 0.89, anz], s * 18 + k * 3)
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(S * 12), 2))
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      awnG.push(geo)
      // shopfront band: solid-coloured ground floor just outside the wall line
      const SHOP = ['#B84A39', '#33608C', '#3E7D5E', '#C77A35', '#D9C9A8', '#5E5480']
      const sc = new THREE.Color(SHOP[i % SHOP.length])
      for (let k = 0; k < b.p.length; k++) {
        const e0 = b.p[k]
        const e1 = b.p[(k + 1) % b.p.length]
        const L = Math.hypot(e1[0] - e0[0], e1[1] - e0[1])
        if (L < 0.6) continue
        let bnx = -(e1[1] - e0[1]) / L
        let bnz = (e1[0] - e0[0]) / L
        const emx = (e0[0] + e1[0]) / 2
        const emz = (e0[1] + e1[1]) / 2
        if ((emx - cx) * bnx + (emz - cz) * bnz < 0) { bnx = -bnx; bnz = -bnz }
        const band = new THREE.BoxGeometry(L, 3.0, 0.12)
        band.rotateY(-Math.atan2(e1[1] - e0[1], e1[0] - e0[0]))
        band.translate(emx + bnx * 0.07, 1.5, emz + bnz * 0.07)
        const bc = new Float32Array(band.getAttribute('position').count * 3)
        for (let m = 0; m < bc.length / 3; m++) bc.set([sc.r, sc.g, sc.b], m * 3)
        band.setAttribute('color', new THREE.BufferAttribute(bc, 3))
        band.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((bc.length / 3) * 2), 2))
        shopG.push(band)
      }
    }
    // Shop name boards: the real shop names OSM maps inside these footprints, hung on the shopfront they
    // belong to. One canvas atlas plus one merged quad mesh, so a street of shops costs a single draw call.
    const boardG: THREE.BufferGeometry[] = []
    const boardNames: string[] = []
    {
      const withShops = data.BUILDINGS.filter((b) => b.shops.length > 0 && b.h >= 3.2)
        .map((b) => ({ b, d: Math.hypot((b.bb[0] + b.bb[1]) / 2 - data.spawn[0], (b.bb[2] + b.bb[3]) / 2 - data.spawn[1]) }))
        .sort((x, y) => x.d - y.d)
        .slice(0, 110)
      for (const { b } of withShops) {
        let bi = 0
        let bl = 0
        for (let k = 0; k < b.p.length; k++) {
          const q = b.p[k]
          const w = b.p[(k + 1) % b.p.length]
          const L = Math.hypot(w[0] - q[0], w[1] - q[1])
          if (L > bl) { bl = L; bi = k }
        }
        if (bl < 2.5) continue
        const q = b.p[bi]
        const w = b.p[(bi + 1) % b.p.length]
        const cx = b.p.reduce((s, p2) => s + p2[0], 0) / b.p.length
        const cz = b.p.reduce((s, p2) => s + p2[1], 0) / b.p.length
        let nx = -(w[1] - q[1]) / bl
        let nz = (w[0] - q[0]) / bl
        let flipped = false
        if (((q[0] + w[0]) / 2 - cx) * nx + ((q[1] + w[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; flipped = true }
        const y = Math.max(2.95, Math.min(3.5, b.h - 0.7))
        const names = b.shops.slice(0, 2)
        for (let si = 0; si < names.length; si++) {
          if (boardNames.length >= 96) break
          const wd = Math.min(bl * 0.8, 3.8)
          const hg = wd * 0.22
          const t0 = names.length > 1 ? (si === 0 ? 0.08 : 0.5) : 0.5 - wd / bl / 2
          let ax = q[0] + ((w[0] - q[0]) / bl) * wd * 0 + (w[0] - q[0]) * t0
          let az = q[1] + (w[1] - q[1]) * t0
          let bx = ax + ((w[0] - q[0]) / bl) * wd
          let bz = az + ((w[1] - q[1]) / bl) * wd
          // The quad is laid along the raw footprint edge, but the normal above may have been flipped
          // toward the centroid. When it was, the edge still runs the other way, so the triangles wind
          // against the normal they declare and the board reads mirrored from the street (SABARI MESS
          // showed as SSEM IRABAS). Order the quad along the tangent of the final normal instead:
          // with the edge swapped, A->B follows t = (nz, -nx), and cross(t, up) = n again.
          if (flipped) { const sx = ax, sz = az; ax = bx; az = bz; bx = sx; bz = sz }
          const off = 0.17
          const ax2 = ax + nx * off
          const az2 = az + nz * off
          const bx2 = bx + nx * off
          const bz2 = bz + nz * off
          const cell = boardNames.length
          const u0 = (cell % 4) / 4
          const v0 = 1 - (Math.floor(cell / 4) + 1) / 24
          const quad = new THREE.BufferGeometry()
          quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
            ax2, y, az2, bx2, y, bz2, bx2, y + hg, bz2,
            ax2, y, az2, bx2, y + hg, bz2, ax2, y + hg, az2,
          ]), 3))
          quad.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz]), 3))
          quad.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([
            u0, v0, u0 + 0.25, v0, u0 + 0.25, v0 + 1 / 24,
            u0, v0, u0 + 0.25, v0 + 1 / 24, u0, v0 + 1 / 24,
          ]), 2))
          const white = new Float32Array(18).fill(1)
          quad.setAttribute('color', new THREE.BufferAttribute(white, 3))
          boardG.push(quad)
          boardNames.push(names[si])
        }
      }
    }
    let boardAtlas: THREE.Texture | null = null
    if (boardNames.length && typeof document !== 'undefined') {
      const COLS = 4
      const ROWS = 24
      const CW = 512
      const CH = 112
      const cv = document.createElement('canvas')
      cv.width = COLS * CW
      cv.height = ROWS * CH
      const cx2 = cv.getContext('2d')!
      const BAR = ['#F5B82E', '#E0574A', '#3FA2C4', '#5FBF8A', '#B07AC8']
      boardNames.forEach((nm, i) => {
        const x = (i % COLS) * CW
        const yy = Math.floor(i / COLS) * CH
        cx2.fillStyle = '#0F1A2B'
        cx2.fillRect(x, yy, CW, CH)
        cx2.fillStyle = BAR[i % BAR.length]
        cx2.fillRect(x, yy + CH - 9, CW, 9)
        cx2.fillStyle = '#FFFFFF'
        cx2.font = 'bold 58px sans-serif'
        cx2.textAlign = 'center'
        cx2.textBaseline = 'middle'
        cx2.fillText(nm.toUpperCase(), x + CW / 2, yy + CH / 2 - 3, CW - 26)
      })
      const tex = new THREE.CanvasTexture(cv)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
      boardAtlas = tex
    }
    // Rooftop water tanks: the uniform flat tops read as unfinished; a dark tank
    // on ~45% of taller roofs (nearest 220 to the spawn) breaks the silhouette.
    const tankG: THREE.BufferGeometry[] = []
    const paraG: THREE.BufferGeometry[] = []
    {
      const tall = data.BUILDINGS.filter((b) => b.h >= 6)
        .map((b, i) => ({ b, i, d: Math.hypot((b.bb[0] + b.bb[1]) / 2 - data.spawn[0], (b.bb[2] + b.bb[3]) / 2 - data.spawn[1]) }))
        .sort((x, y) => x.d - y.d)
        .slice(0, 220)
      for (const { b, i } of tall) {
        if (((i * 2654435761) >>> 0) % 100 >= 45) continue
        let tx = b.p.reduce((s, p2) => s + p2[0], 0) / b.p.length
        let tz = b.p.reduce((s, p2) => s + p2[1], 0) / b.p.length
        if (!inPoly(tx, tz, b.p)) {
          tx = (tx + (b.bb[0] + b.bb[1]) / 2) / 2
          tz = (tz + (b.bb[2] + b.bb[3]) / 2) / 2
          if (!inPoly(tx, tz, b.p)) continue
        }
        const r = 0.7 + (((i * 37) % 10) / 10) * 0.4
        const tank = new THREE.CylinderGeometry(r, r, 1.2, 10)
        tank.translate(tx, b.h + 0.6, tz)
        tankG.push(tank)
      }
      // Parapets: a thin raised rim along each roof edge sharpens the flat tops.
      for (const { b } of tall) {
        for (let k = 0; k < b.p.length; k++) {
          const q = b.p[k]
          const w = b.p[(k + 1) % b.p.length]
          const L = Math.hypot(w[0] - q[0], w[1] - q[1])
          if (L < 0.6) continue
          const box = new THREE.BoxGeometry(L, 0.55, 0.3)
          box.rotateY(-Math.atan2(w[1] - q[1], w[0] - q[0]))
          box.translate((q[0] + w[0]) / 2, b.h + 0.28, (q[1] + w[1]) / 2)
          paraG.push(box)
        }
      }
    }
    const join = (arr: THREE.BufferGeometry[]) => {
      let n = 0
      for (const x of arr) n += x.getAttribute('position').count
      const out = new THREE.BufferGeometry()
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
        const buf = new Float32Array(n * size)
        let o = 0
        for (const x of arr) {
          const arrv = x.getAttribute(name).array as Float32Array
          buf.set(arrv, o)
          o += arrv.length
        }
        out.setAttribute(name, new THREE.BufferAttribute(buf, size))
      }
      return out
    }
    const shape = (k: string[], y: number) => merged(area(k).map((a) => rot(new THREE.ShapeGeometry(poly(a.p)), y)))
    const seaMat = new THREE.MeshStandardMaterial({ color: '#2E7EA6', roughness: 0.32, metalness: 0.15, dithering: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    seaMat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = seaTime
      // One guarded declaration, the same rule as the beach world: a material that gets a second
      // handler stacked on it must not declare vW twice or its fragment shader will not compile.
      sh.vertexShader = sh.vertexShader.includes('varying vec3 vW;')
        ? sh.vertexShader
        : sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      sh.fragmentShader = sh.fragmentShader.includes('varying vec3 vW;')
        ? sh.fragmentShader
        : sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform float uT;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float wv = 0.0;
          wv += sin(dot(vW.xz, vec2(0.93, 0.37)) * 0.31 + uT * 0.8) * 0.55;
          wv += sin(dot(vW.xz, vec2(-0.41, 0.91)) * 0.53 + uT * 1.1) * 0.4;
          wv += sin(dot(vW.xz, vec2(0.71, -0.71)) * 1.1 + uT * 1.7) * 0.28;
          wv += sin(dot(vW.xz, vec2(0.2, 0.98)) * 2.3 + uT * 2.4) * 0.16;
          wv += sin(dot(vW.xz, vec2(0.6, 0.8)) * 3.7 + uT * 3.1) * 0.08;
          wv += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.22;
          float far = clamp(distance(vW.xz, cameraPosition.xz) / 260.0, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb * 0.82, diffuseColor.rgb * 1.22 + vec3(0.02, 0.06, 0.06), smoothstep(-1.05, 1.35, wv));
          float sp = pow(max(wv - 0.55, 0.0), 2.0) * (1.0 - far * 0.7);
          diffuseColor.rgb += vec3(0.9, 0.95, 1.0) * sp * 0.55;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.78, 0.86), far * 0.35);`,
        )
    }
    const sandMat = new THREE.MeshStandardMaterial({ map: sandMap(), roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    // Standard material so the foam dims with the city's clock, like the sea.
    const foamMat = new THREE.MeshStandardMaterial({ color: '#F4FAFC', roughness: 0.85, dithering: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    foamMat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = seaTime
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aT; attribute float aV; varying float vFT; varying float vFV;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFT = aT; vFV = aV;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uT; varying float vFT; varying float vFV;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float fph = 0.5 + 0.5 * sin(uT * 1.15 - vFT * 0.055);
          float fph2 = 0.5 + 0.5 * sin(uT * 2.1 - vFT * 0.13 + 1.7);
          float fband = smoothstep(1.0, 0.08, vFV);
          diffuseColor.a *= fband * (0.16 + 0.5 * fph * fph + 0.18 * fph2);`,
        )
    }
    return {
      sea,
      seaMat,
      sandMat,
      foam,
      foamMat,
      baseMat: texFlat('concrete_pavement_02', '#B8B2A3', 0, 7),
      // one windowed wall for every filler patch: they share a size, so one repeat serves them all
      fillerWall: (() => {
        const t = windowTex()
        t.wrapS = t.wrapT = THREE.RepeatWrapping
        t.repeat.set(3.6, 2.1)
        t.anisotropy = 8
        return new THREE.MeshStandardMaterial({ map: t, color: '#B9AE96', roughness: 0.9 })
      })(),
      paveMat: texFlat('concrete_pavement_02', '#C9C2B2', 3, 4),
      roadMat: texFlat('asphalt_02', '#8A8C90', 4, 5),
      pave: merged([...wide.map((r) => ribbon(r.p, r.w + 4, 0.02)), ...paths.map((r) => ribbon(r.p, r.w, 0.025))]),
      kerb: merged(roads.filter((r) => r.w >= 6).map((r) => ribbon(r.p, r.w + 0.7, 0.03))),
      road: merged(roads.map((r) => ribbon(r.p, r.w, 0.04))),
      green: shape(['park', 'garden', 'pitch'], 0.015),
      pool: shape(['swimming_pool'], 0.035),
      beach: shape(['beach'], 0.011),
      trees: kit.trees,
      dash: kit.dashes.length ? merged(kit.dashes.map((d) => ribbon(d, 0.18, 0.07))) : null,
      sides: join(sideG),
      roofs: join(roofG),
      awnings: join(awnG),
      awnMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
      shops: join(shopG),
      shopMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      boards: join(boardG),
      boardMat: new THREE.MeshStandardMaterial({ map: boardAtlas, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
      tanks: merged(tankG),
      tankMat: new THREE.MeshStandardMaterial({ color: '#2B2B33', roughness: 0.7 }),
      paras: merged(paraG),
      paraMat: new THREE.MeshStandardMaterial({ color: '#8A887F', roughness: 0.95 }),
      wall: wallPlaster(new THREE.MeshStandardMaterial({ map: windowTex(), vertexColors: true, roughness: 0.85 })),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    }
  }, [data, zone])
  return (
    <>
      <mesh geometry={plane(9000, 9000)} material={g.baseMat} position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh geometry={g.beach} material={g.sandMat} receiveShadow />
      <mesh geometry={g.green} material={texFlat('concrete_pavement_02', '#7C8C60', 2, 3)} receiveShadow />
      <mesh geometry={g.pool} material={flat('#4FB0D0', 2, 0.3)} />
      <mesh geometry={g.pave} material={g.paveMat} receiveShadow />
      <mesh geometry={g.kerb} material={flat('#9E9A91', 4)} receiveShadow />
      <mesh geometry={g.road} material={g.roadMat} receiveShadow />
      {g.dash && <mesh geometry={g.dash} material={flat('#F2EFE6', 6)} />}
      <Trees list={g.trees} />
      <StreetKit data={data} />
      <Suspense fallback={null}><Walkers data={data} /></Suspense>
      <Traffic data={data} />
      <Suspense fallback={null}><TrafficCars data={data} /></Suspense>
      {!zone && <Signs data={data} />}
      {zone?.detail === 'dwaraka' && (
        <Suspense fallback={null}>
          <ZoneDetail data={data} zone={zone} />
        </Suspense>
      )}
      {zone?.boards?.map((b, i) => (
        <Sign key={`zb${i}`} p={[b.x, b.y, b.z]} r={[0, b.rot, 0]} w={b.w} h={b.h} spec={b.spec} frame={b.frame} />
      ))}
      {zone?.shelter && <ZoneBusShelter s={zone.shelter} />}
      {zone?.filler?.map((f, i) => (
        // Filler massing: the district's own windowed wall, plus a shutter band at ground level on
        // the road-facing side, so it reads as a closed building rather than a blank slab. No board,
        // no name, no goods: it still claims to be nothing. Its reason lives in the zone's filler
        // file, not in the mesh.
        <group key={`fill${i}`} position={[f.x, 0, f.z]}>
          <Box s={[f.w, f.h, f.d]} p={[0, f.h / 2, 0]} material={g.fillerWall} />
          <Box s={[f.w - 1.2, 2.6, 0.12]} p={[0, 1.3, f.d / 2 + 0.06]} c="#4A4A4C" rough={0.8} grade={false} />
          <Box s={[f.w - 1.2, 2.6, 0.12]} p={[0, 1.3, -f.d / 2 - 0.06]} c="#4A4A4C" rough={0.8} grade={false} />
        </group>
      ))}
      {zone?.monuments?.map((m, i) =>
        m.kind === 'clocktower' ? <ClockTower key={`mon${i}`} x={m.x} z={m.z} rot={m.rot ?? 0} /> : null,
      )}
      {g.sea && <mesh geometry={g.sea} material={g.seaMat} />}
      {g.foam && <mesh geometry={g.foam} material={g.foamMat} renderOrder={2} />}
      <mesh geometry={g.sides} material={g.wall} castShadow receiveShadow />
      <mesh geometry={g.roofs} material={g.roof} castShadow receiveShadow />
      <mesh geometry={g.awnings} material={g.awnMat} castShadow />
      <mesh geometry={g.shops} material={g.shopMat} />
      {g.boards && <mesh geometry={g.boards} material={g.boardMat} />}
      <mesh geometry={g.tanks} material={g.tankMat} castShadow />
      <mesh geometry={g.paras} material={g.paraMat} castShadow />
      <Portal pose={portal} />
    </>
  )
}
