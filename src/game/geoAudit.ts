import * as THREE from 'three'

/**
 * Find geometry that should not exist.
 *
 * A merged mesh with one bad vertex does not fail loudly: it draws a handful of triangles that
 * stretch from the bad point to somewhere across the world, and from inside the scene they read as
 * a tangle of thin spikes along a horizon. That is the shape of the streak artifact seen at RK
 * Beach and at Jagadamba, and this is the check that either finds the source or kills the theory.
 *
 * It looks for three things, because a broken merge can produce any of them: a NaN coordinate, an
 * infinite coordinate, and a coordinate far outside the district's own bounds (a vertex at 1e6 is
 * as good as a NaN for the triangles it drags with it).
 */
export type GeoFault = {
  name: string
  type: string
  bad: number
  total: number
  why: 'nan' | 'infinite' | 'far' | 'mixed'
  sample: [number, number, number]
}

const FAR = 60000 // metres from the origin; the whole city grid is far inside this

export function auditGeometry(root: THREE.Object3D): GeoFault[] {
  const out: GeoFault[] = []
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    const geom = mesh.geometry as THREE.BufferGeometry | undefined
    const pos = geom?.getAttribute?.('position') as THREE.BufferAttribute | undefined
    if (!pos) return
    let bad = 0
    let why: GeoFault['why'] = 'nan'
    const seen = new Set<GeoFault['why']>()
    const sample: [number, number, number] = [0, 0, 0]
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      let hit: GeoFault['why'] | null = null
      if (Number.isNaN(x) || Number.isNaN(y) || Number.isNaN(z)) hit = 'nan'
      else if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) hit = 'infinite'
      else if (Math.abs(x) > FAR || Math.abs(y) > FAR || Math.abs(z) > FAR) hit = 'far'
      if (hit) {
        if (!bad) {
          sample[0] = x
          sample[1] = y
          sample[2] = z
        }
        bad++
        seen.add(hit)
      }
    }
    if (bad) {
      why = seen.size > 1 ? 'mixed' : ([...seen][0] as GeoFault['why'])
      out.push({ name: mesh.name || (mesh.material as THREE.Material | undefined)?.name || '(unnamed)', type: o.type, bad, total: pos.count, why, sample })
    }
  })
  return out.sort((a, b) => b.bad - a.bad)
}
