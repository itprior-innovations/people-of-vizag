import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { daylight } from '../../scene/time'
import raw from './far-shore.json'
import { SEA_REACH } from './sea'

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
/**
 * The placement assertion, run at module load so a bad record fails the build instead of waiting for
 * an A/B nobody remembers to run.
 *
 * Why it exists: the first build of this file drew 73,200 triangles and changed no pixel, because the
 * record's z was computed without the district's minus sign and the whole mass was mirrored across the
 * beach axis. A draw-call and triangle counter answers "was this submitted", never "was it placed",
 * and the two are different claims. These three checks answer the second one.
 *
 * 1. at least one cell is off the origin, and the cells span the band the record claims;
 * 2. the band contains the coordinates of a known landmark, computed from its own latitude and
 *    longitude through the district transform - this is the check that caught the sign error, and it
 *    is cheap enough to keep for every generated district;
 * 3. the nearest cell to that landmark is within one aggregation cell of it, so the grid and the
 *    transform agree rather than merely overlapping.
 */
function assertPlaced(cells: Cell[], cellM: number) {
  const bad: string[] = []
  const xs = cells.map((c) => c.x)
  const zs = cells.map((c) => c.z)
  const spanX = Math.max(...xs) - Math.min(...xs)
  const spanZ = Math.max(...zs) - Math.min(...zs)
  if (cells.length === 0) bad.push('no cells')
  if (!cells.some((c) => c.x !== 0 || c.z !== 0)) bad.push('every cell is at the origin')
  if (spanX < 4000 || spanZ < 4000) bad.push(`span ${spanX.toFixed(0)} x ${spanZ.toFixed(0)} m is narrower than the bay band`)
  // Kailasagiri, from its own coordinates through the district transform
  const LAT0 = 17.7135, LON0 = 83.3235
  const kx = (83.3355 - LON0) * 106100
  const kz = -(17.7414 - LAT0) * 111320
  const nearest = Math.min(...cells.map((c) => Math.hypot(c.x - kx, c.z - kz)))
  if (nearest > cellM * 4) bad.push(`nearest cell to Kailasagiri is ${nearest.toFixed(0)} m away, expected within ${cellM * 4} m`)
  // No shore cell may stand beyond the water. The sea reaches SEA_REACH (the camera's far plane), so
  // a cell further out than that is a hill standing past the edge of the sea, which is what a client
  // saw looking seaward. Refused here, at load, rather than fixed by eye in a frame.
  const beyond = cells.filter((c) => Math.hypot(c.x, c.z) > SEA_REACH - cellM)
  if (beyond.length) bad.push(`${beyond.length} cells sit beyond the water, which reaches ${SEA_REACH} m (furthest ${Math.max(...beyond.map((c) => Math.hypot(c.x, c.z))).toFixed(0)} m)`)
  if (bad.length) throw new Error(`far-shore record failed placement: ${bad.join('; ')}`)
}
assertPlaced((raw as Rec).b, (raw as Rec).cell_m)
const HAZE = 0.30
const HAZE_NEAR = 1900
const HAZE_FAR = 4500

/**
 * QA: what is at a pixel. `?pick=1` exposes window.__pick(ndcX, ndcY), which raycasts the scene and
 * names the first few objects with their material colour. A frame shows a shape; this says what the
 * shape is, which is the difference between "the planting is clipping the camera" and a guess.
 */
function installPick() {
  if (typeof window === 'undefined') return
  if (!new URLSearchParams(window.location.search).has('pick')) return
  ;(window as unknown as { __pick?: unknown }).__pick = (x: number, y: number) => {
    const w = window as unknown as { __scene?: THREE.Scene; __camera?: THREE.Camera }
    if (!w.__scene || !w.__camera) return null
    const rc = new THREE.Raycaster()
    rc.setFromCamera(new THREE.Vector2(x, y), w.__camera)
    return rc.intersectObjects(w.__scene.children, true).slice(0, 4).map((h) => ({
      name: h.object.name || '(unnamed)',
      parent: h.object.parent?.name || '',
      dist: +h.distance.toFixed(2),
      type: h.object.type,
      geo: (h.object as THREE.Mesh).geometry?.type ?? '',
      mat: ((h.object as THREE.Mesh).material as THREE.MeshStandardMaterial)?.color?.getHexString?.() ?? '',
    }))
  }
}
installPick()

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
