import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { daylight } from '../../scene/time'
import raw from './far-shore.json'

/**
 * The city across the bay.
 *
 * Why it exists: the reference photographs of Beach Road (Commons, CC BY-SA, RK beach road and the
 * road near Kailasagiri) show the far shore standing on a city mass two to four kilometres across
 * the water. This scene had the water and then nothing, so at eye level the bay read as a plate and
 * the ridge floated on it. The mass is what makes a bay a bay: it is the thing that says the water
 * has another side.
 *
 * What it is: Overture Maps buildings for the whole bay box, aggregated to 45 m cells and drawn as
 * one instanced box per cell. 6,100 cells for 26,602 buildings. One draw call, 73,200 triangles.
 * A 45 m cell at 2 to 4 km is three to six pixels wide, which is the resolution of the thing being
 * drawn, so the aggregation costs nothing a person can see and saves 20,000 draw calls.
 *
 * Heights are inferred, not surveyed: only 28 buildings in the whole box carry a height attribute,
 * so every cell takes its tallest member's height where one exists and the district's median storey
 * otherwise. The record flags each cell `hsrc`, and the credit line says heights are inferred.
 *
 * Why fog is off and haze is baked instead: the walk fog runs 500-4,000 m, so scene fog would take
 * this mass to 70 per cent sky at 3 km and it would vanish, which is the defect being fixed. Haze is
 * baked per instance, and the numbers here were set from a frame rather than guessed: at 62 per cent
 * toward the fog colour the mass measured identical to the sky at the water line (row brightness at
 * the horizon 224/219/105 either way), because at 2 m eye height a 12 m building 2 km away is four
 * pixels tall and four pixels of near-sky is nothing.
 *
 * The target is not buildings, it is the band: a photograph up the bay shows a dark continuous strip
 * with a ragged top edge between the sea and the sky, and the raggedness is the only detail the eye
 * needs. So the tone is set against the water rather than against the sky. The sea at 2 to 4 km sits
 * near 140 on this renderer's brightness and the first 30-per-cent-of-a-mid-tone version landed at
 * 136, which is why it measured invisible: same brightness as the water behind it. Base 0.19-0.29
 * with haze capped at 30 per cent lands near 100, which is 40 levels darker than the sea. The ramp
 * starts at 1.9 km so the near end of the band is almost clear and only the far end fades.
 *
 * Draw order: after the sky dome, with depthTest on, for the same reason the Horizon pass does it.
 */
type Cell = { x: number; z: number; w: number; d: number; fl: number; n: number; hsrc: string }
type Rec = { cell_m: number; storey_m: number; buildings: number; cells: number; b: Cell[] }
const HAZE = 0.30
const HAZE_NEAR = 1900
const HAZE_FAR = 4500

export function FarShore() {
  const rec = raw as Rec
  const cells = rec.b
  const geom = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1)
    g.translate(0, 0.5, 0) // base on the water line, so an instance sits on the ground, not in it
    return g
  }, [])
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ vertexColors: false, fog: false, toneMapped: false }),
    [],
  )
  const ref = useRef<THREE.InstancedMesh>(null)
  const built = useRef(false)
  // per-instance haze, rebuilt when the day's fog colour changes (twice a minute at most)
  const lastFog = useRef('')
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const fog = new THREE.Color(daylight.look.fog)
    const key = fog.getHexString()
    if (built.current && key === lastFog.current) return
    lastFog.current = key
    const col = new THREE.Color()
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      const dist = Math.hypot(c.x, c.z)
      const k = Math.min(HAZE, Math.max(0, ((dist - HAZE_NEAR) / (HAZE_FAR - HAZE_NEAR)) * HAZE))
      // concrete and whitewash, broken up per cell so the mass is not one flat slab
      const h = Math.abs(Math.sin(c.x * 12.9898 + c.z * 78.233) * 43758.5453) % 1
      col.setRGB(0.19 + 0.10 * h, 0.185 + 0.09 * h, 0.175 + 0.08 * h).lerp(fog, k)
      m.setColorAt(i, col)
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    built.current = true
  })
  const mats = useMemo(() => {
    const arr = new Float32Array(cells.length * 16)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const p = new THREE.Vector3()
    const s = new THREE.Vector3()
    cells.forEach((c, i) => {
      p.set(c.x, 0, c.z)
      s.set(c.w, Math.max(3.2, c.fl * rec.storey_m), c.d)
      m.compose(p, q, s)
      m.toArray(arr, i * 16)
    })
    return arr
  }, [cells, rec.storey_m])
  return (
    <instancedMesh
      ref={(o) => {
        ref.current = o as THREE.InstancedMesh
        if (o) {
          o.name = 'far-shore'
          const arr = mats
          for (let i = 0; i < cells.length; i++) o.instanceMatrix.array.set(arr.subarray(i * 16, i * 16 + 16), i * 16)
          o.instanceMatrix.needsUpdate = true
          o.computeBoundingSphere()
        }
      }}
      args={[geom, mat, cells.length]}
      frustumCulled={false}
      renderOrder={1}
    />
  )
}
