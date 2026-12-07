'use client'

import * as THREE from 'three'
import { useMemo } from 'react'
import { Portal } from '../../world/Portal'
import { plane } from '../../geometry'
import { poly, ribbon, merged, flat, texFlat, windowTex, wallPlaster, sandMap } from './kit'
import type { DistrictData } from './data'
import type { V2 } from '../rkbeach/osm'

/** Renders any OSM district: footprints extruded, roads, parks, beach and sea. (c) OpenStreetMap contributors. */
export function GenericWorld({ data, portal }: { data: DistrictData; portal: { x: number; z: number; face: number } }) {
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
    const seaMat = new THREE.MeshStandardMaterial({ color: '#2E7EA6', roughness: 0.32, metalness: 0.15, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    const sandMat = new THREE.MeshStandardMaterial({ map: sandMap(), roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    return {
      sea,
      seaMat,
      sandMat,
      baseMat: texFlat('concrete_pavement_02', '#B8B2A3', 0, 7),
      paveMat: texFlat('concrete_pavement_02', '#C9C2B2', 3, 4),
      roadMat: texFlat('asphalt_02', '#8A8C90', 4, 5),
      pave: merged([...wide.map((r) => ribbon(r.p, r.w + 4, 0.02)), ...paths.map((r) => ribbon(r.p, r.w, 0.025))]),
      road: merged(roads.map((r) => ribbon(r.p, r.w, 0.04))),
      green: shape(['park', 'garden', 'pitch'], 0.015),
      pool: shape(['swimming_pool'], 0.035),
      beach: shape(['beach'], 0.011),
      sides: join(sideG),
      roofs: join(roofG),
      wall: wallPlaster(new THREE.MeshStandardMaterial({ map: windowTex(), vertexColors: true, roughness: 0.85 })),
      roof: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
    }
  }, [data])
  return (
    <>
      <mesh geometry={plane(9000, 9000)} material={g.baseMat} position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} />
      <mesh geometry={g.beach} material={g.sandMat} receiveShadow />
      <mesh geometry={g.green} material={flat('#7FA866', 2)} receiveShadow />
      <mesh geometry={g.pool} material={flat('#4FB0D0', 2, 0.3)} />
      <mesh geometry={g.pave} material={g.paveMat} receiveShadow />
      <mesh geometry={g.road} material={g.roadMat} receiveShadow />
      {g.sea && <mesh geometry={g.sea} material={g.seaMat} />}
      <mesh geometry={g.sides} material={g.wall} castShadow receiveShadow />
      <mesh geometry={g.roofs} material={g.roof} castShadow receiveShadow />
      <Portal pose={portal} />
    </>
  )
}
