'use client'

import * as THREE from 'three'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { applySurfaceKind, surfaceKind } from '../materials'

/**
 * The city is authored as thousands of small kit pieces. Once mounted, this
 * bakes every static mesh into one merged mesh per material PER CHUNK of the map,
 * so the GPU sees a few hundred draw calls instead of thousands — and, because each
 * chunk is small, everything behind the camera or outside the sun's shadow box is
 * skipped instead of drawn every frame.
 */
const CHUNK = 240 // metres: bigger chunks mean fewer merged meshes and fewer draws, at the cost of drawing more of the street when only part of it is in view

/**
 * Plain painted materials differ only by colour. Those are baked into vertex colours
 * and share one material per surface type, so a chunk costs a handful of draws
 * instead of one per paint colour.
 */
function surfaceKey(m: THREE.Material): string | null {
  const s = m as THREE.MeshStandardMaterial
  if (s.type !== 'MeshStandardMaterial' || s.map || s.emissiveMap || s.vertexColors || s.transparent || s.opacity < 1) return null
  if (s.emissive.getHex() !== 0 || !s.depthWrite || s.polygonOffset) return null
  // painted walls and lit-room glass keep their shader on the merged copy
  return `surface|${s.roughness}|${s.metalness}|${s.envMapIntensity}|${s.side}|${s.flatShading}|${surfaceKind(s)}`
}
const surfaces = new Map<string, THREE.MeshStandardMaterial>()
function surfaceMaterial(key: string, like: THREE.MeshStandardMaterial) {
  let m = surfaces.get(key)
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: like.roughness,
      metalness: like.metalness,
      envMapIntensity: like.envMapIntensity,
      side: like.side,
      flatShading: like.flatShading,
    })
    applySurfaceKind(m, surfaceKind(like))
    surfaces.set(key, m)
  }
  return m
}
// Dev-only: every kit piece's bounds before merging, for finding coplanar faces that z-fight.
type Piece = { box: THREE.Box3; mat: string; color: string; aligned: boolean; type: string; normal?: number[]; tris: number }
const debugPieces: Piece[] | null =
  process.env.NODE_ENV !== 'production' && typeof window !== 'undefined'
    ? (((window as unknown as { __dobPieces?: Piece[] }).__dobPieces = []) as Piece[])
    : null

export function StaticMerge({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null!)
  const [merged, setMerged] = useState<THREE.Mesh[]>([])

  useLayoutEffect(() => {
    const t0 = performance.now()
    try { performance.mark('merge:bake:start') } catch {}
    const root = ref.current
    root.updateMatrixWorld(true)
    const inv = root.matrixWorld.clone().invert()
    const tmp = new THREE.Matrix4()
    const groups = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>()
    const sources: THREE.Object3D[] = []

    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return
      if (Array.isArray(m.material) || m.userData.noMerge) return
      m.geometry.boundingSphere ?? m.geometry.computeBoundingSphere()
      const center = m.geometry.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld)
      // huge pieces (ground, roads) stay whole; everything else goes to its map chunk
      const big = m.geometry.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis() > CHUNK
      const cell = big ? 'all' : `${Math.floor(center.x / CHUNK)},${Math.floor(center.z / CHUNK)}`
      const surface = surfaceKey(m.material)
      // castShadow is deliberately NOT part of the key: a piece that does not cast and a piece that
      // does share a material and a chunk, and the merged mesh casts for both. Splitting them doubled
      // the mesh count for a shadow difference of a few centimetres on a kerb.
      const key = `${surface ?? m.material.uuid}|${cell}`
      let g = groups.get(key)
      if (!g) {
        const mat = surface ? surfaceMaterial(surface, m.material as THREE.MeshStandardMaterial) : m.material
        g = { mat, cast: true, geos: [] }
        groups.set(key, g)
      }
      // plain copy: RoundedBoxGeometry.clone() first builds a whole default rounded box
      // (~0.2 ms each × 11k pieces = seconds of frozen screen on every district swap)
      const geo = new THREE.BufferGeometry().copy(m.geometry)
      geo.applyMatrix4(tmp.multiplyMatrices(inv, m.matrixWorld))
      if (surface) {
        // bake this piece's paint colour into its vertices (linear, like material.color)
        const col = (m.material as THREE.MeshStandardMaterial).color
        const n = geo.getAttribute('position').count
        const arr = new Float32Array(n * 3)
        for (let i = 0; i < n; i++) (arr[i * 3] = col.r), (arr[i * 3 + 1] = col.g), (arr[i * 3 + 2] = col.b)
        geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
      }
      if (debugPieces) {
        geo.computeBoundingBox()
        const e = m.matrixWorld.elements
        const axisAligned = [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10]].every((v) => Math.abs(v) < 1e-4 || Math.abs(Math.abs(v) - 1) < 1e-4)
        const c = (m.material as THREE.MeshStandardMaterial).color
        const normal = m.geometry.type === 'PlaneGeometry' ? new THREE.Vector3(0, 0, 1).transformDirection(m.matrixWorld).toArray().map(Math.round) : undefined
        debugPieces.push({ box: geo.boundingBox!.clone(), mat: m.material.uuid, color: c ? '#' + c.getHexString() : '?', aligned: axisAligned, type: m.geometry.type, normal, tris: (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3 })
      }
      g.geos.push(geo)
      sources.push(m)
    })

    const out: THREE.Mesh[] = []
    for (const g of groups.values()) {
      const hasColor = g.geos.every((x) => x.getAttribute('color'))
      // a window's own lit threshold travels with the merged geometry; a piece that has none gets 1.0
      // (dark), so a room material can never light a window that never asked to be lit
      const hasLit = g.geos.some((x) => x.getAttribute('aLit'))
      if (hasLit)
        for (const x of g.geos)
          if (!x.getAttribute('aLit')) {
            const n = x.getAttribute('position').count
            x.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1))
          }
      const keep = new Set(['position', 'normal', 'uv', ...(hasColor ? ['color'] : []), ...(hasLit ? ['aLit'] : [])])
      let geos = g.geos.map((x) => {
        for (const name of Object.keys(x.attributes)) if (!keep.has(name)) x.deleteAttribute(name)
        if (!x.getAttribute('uv')) x.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(x.getAttribute('position').count * 2), 2))
        x.morphAttributes = {}
        x.clearGroups()
        return x
      })
      // mergeGeometries needs all-indexed or all-not. Give the rare unindexed piece a
      // trivial index (cheap) rather than un-indexing every box in the group (slow + heavier)
      for (const x of geos)
        if (!x.index) {
          const n = x.getAttribute('position').count
          const idx = n > 65535 ? new Uint32Array(n) : new Uint16Array(n)
          for (let i = 0; i < n; i++) idx[i] = i
          x.setIndex(new THREE.BufferAttribute(idx, 1))
        }
      const geo = mergeGeometries(geos, false)
      g.geos.forEach((x) => x.dispose())
      if (!geo) continue
      geo.computeBoundingSphere()
      const mesh = new THREE.Mesh(geo, g.mat)
      mesh.castShadow = g.cast
      mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      out.push(mesh)
    }

    try {
      performance.mark('merge:bake:end')
      performance.measure('merge:bake', 'merge:bake:start', 'merge:bake:end')
      const W = window as unknown as { __phase?: unknown[] }
      ;(W.__phase ??= []).push({ n: 'merge:bake', ms: Math.round(performance.now() - t0), baked: sources.length, out: out.length })
    } catch {}
    // Retire the originals. Any branch made ONLY of merged pieces is hidden and dropped
    // from per-frame matrix updates as a whole — otherwise three.js still walks ~13k
    // hidden nodes every frame. Branches holding live things (people, effects) stay.
    const merged = new Set<THREE.Object3D>(sources)
    const done = (o: THREE.Object3D): boolean => {
      if (merged.has(o)) return true
      if ((o as THREE.Mesh).isMesh || o.children.length === 0) return false
      let all = true
      for (const c of o.children) if (!done(c)) all = false // visit every child (fills `merged`)
      if (all) merged.add(o)
      return all
    }
    done(root)
    const retired: THREE.Object3D[] = []
    root.traverse((o) => {
      if (o !== root && merged.has(o) && (o.parent === root || !merged.has(o.parent!))) retired.push(o)
    })
    for (const o of retired) {
      o.visible = false
      o.matrixWorldAutoUpdate = false
    }
    for (const s of sources) s.matrixAutoUpdate = false
    setMerged(out)
    return () => {
      for (const o of retired) {
        o.visible = true
        o.matrixWorldAutoUpdate = true
      }
      out.forEach((m) => m.geometry.dispose())
    }
  }, [])

  return (
    <>
      <group ref={ref}>{children}</group>
      {merged.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
    </>
  )
}
