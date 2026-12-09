'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { player } from '../../people/bodies'
import { withBasePath } from './basePath'

/** STREET-1: park greens + benches from OSM (ODbL). leisure=park/garden ways render as
    flat grass polygons near the player; amenity=bench renders as simple wooden benches. */
type Park = { n: string | null; pts: [number, number][] }
type Data = { parks: Park[]; benches: [number, number][] }
let cache: Promise<Data> | null = null
const load = () => (cache ??= fetch(withBasePath('/parks.json')).then((r) => (r.ok ? r.json() : { parks: [], benches: [] })).catch(() => ({ parks: [], benches: [] })))

const RENDER_R = 380 // park centroid within this range renders
const MAX_PARKS = 14

function parkGeometry(pts: [number, number][]) {
  const shape = new THREE.Shape()
  shape.moveTo(pts[0][0], -pts[0][1])
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1])
  shape.closePath()
  const g = new THREE.ShapeGeometry(shape)
  g.rotateX(-Math.PI / 2)
  return g
}

function Bench({ x, z, rot }: { x: number; z: number; rot: number }) {
  const wood = useMemo(() => new THREE.MeshLambertMaterial({ color: '#7a5230' }), [])
  const iron = useMemo(() => new THREE.MeshLambertMaterial({ color: '#2c2c30' }), [])
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <mesh position={[0, 0.45, 0]} material={wood}><boxGeometry args={[1.7, 0.07, 0.5]} /></mesh>
      <mesh position={[0, 0.72, -0.22]} rotation={[-0.18, 0, 0]} material={wood}><boxGeometry args={[1.7, 0.42, 0.06]} /></mesh>
      <mesh position={[-0.7, 0.22, 0]} material={iron}><boxGeometry args={[0.07, 0.45, 0.45]} /></mesh>
      <mesh position={[0.7, 0.22, 0]} material={iron}><boxGeometry args={[0.07, 0.45, 0.45]} /></mesh>
    </group>
  )
}

export function ParkGreens() {
  const [data, setData] = useState<Data | null>(null)
  const [picked, setPicked] = useState<Park[]>([])
  const [benches, setBenches] = useState<[number, number][]>([])
  const tick = useRef(0)

  useEffect(() => {
    load().then(setData)
  }, [])

  const grass = useMemo(() => new THREE.MeshLambertMaterial({ color: '#41763a', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), [])

  const geos = useMemo(() => {
    const m = new Map<Park, THREE.ShapeGeometry>()
    for (const p of picked) m.set(p, parkGeometry(p.pts))
    return m
  }, [picked])

  useFrame(() => {
    if (!data || !player.pos) return
    const now = Date.now()
    if (now - tick.current < 700) return
    tick.current = now
    const px = player.pos.x
    const pz = player.pos.z
    const near = data.parks
      .map((p) => {
        let cx = 0
        let cz = 0
        for (const [x, z] of p.pts) {
          cx += x
          cz += z
        }
        cx /= p.pts.length
        cz /= p.pts.length
        return { p, d: Math.hypot(cx - px, cz - pz) }
      })
      .filter((e) => e.d < RENDER_R)
      .sort((a, b) => a.d - b.d)
      .slice(0, MAX_PARKS)
      .map((e) => e.p)
    setPicked((prev) => (prev.length === near.length && prev.every((p, i) => p === near[i]) ? prev : near))
    setBenches(data.benches.filter(([x, z]) => Math.hypot(x - px, z - pz) < 220))
  })

  return (
    <group>
      {picked.map((p, i) => (
        <mesh key={i} geometry={geos.get(p)} material={grass} position={[0, 0.06, 0]} receiveShadow />
      ))}
      {benches.map(([x, z], i) => (
        <Bench key={i} x={x} z={z} rot={(i % 4) * (Math.PI / 2)} />
      ))}
    </group>
  )
}
