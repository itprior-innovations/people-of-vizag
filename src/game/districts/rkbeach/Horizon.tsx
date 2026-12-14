import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { daylight } from '../../scene/time'
import raw from './horizon.json'

/**
 * The hills behind the city, on their own far pass.
 *
 * Why they are not ordinary scene geometry: the district fogs out by 1,100 m and the camera's far
 * plane in play was 1,200 m, so the ridge at 1.3 km and Kailasagiri at 4.73 km could not be drawn at
 * all. The crest arithmetic is the reason this is a backdrop and not a fix: a 178 m hill at 4.73 km
 * is 2.09 degrees, while a two-storey block 110 m away is 5.7 m, which is 2.97 degrees. The hill sits
 * below the roofline of any built street near the sand, in Vizag as much as here, so it reads where
 * the sightline clears the row, over the water, and from raised views.
 *
 * What this is: the GLO-30 terrain within 6 km of the district origin, one node per 150 m, at its
 * true world position and true height, so bearing, parallax and elevation are real and not painted.
 *
 * Kailasagiri, checked against the source rather than read off this grid: the highest GLO-30 cell
 * whose centre falls inside the mapped park (OSM way 1261303120) is about 178 m above EGM2008, at
 * 17.750000 N 83.340278 E, with no higher sampled cell within 1 km. This grid's own node there reads
 * 178.1 m, so the hill is already at the source height. Two limits travel with that number: GLO-30 is
 * a SURFACE model, so the cell includes structures and vegetation and the cell centre is not a
 * surveyed summit; and the 164 m drop to the lowest sampled cell within 500 m is surface relief, not
 * street-relative height and not bare ground. RK Beach's own ridge height is unresolved.
 * The material takes no fog, and its colour is set every frame to the scene's own fog colour, so the
 * foot of the ridge comes out of the hazed horizon instead of sitting on it as a cutout. Height
 * darkens and cools the vertex colour, which is the tonal step that separates the ridge from the sky.
 *
 * The skirt drops every boundary edge to -20 m so no gap opens between the fogged sea edge and the
 * foot of the hills.
 */
type Grid = { x0: number; z0: number; step: number; nx: number; nz: number; h: number[] }
const MIN_H = 8
const NEAR = 700
const SKIRT = -20

export function Horizon() {
  const grid = raw as Grid
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        fog: false,
        side: THREE.DoubleSide,
        depthWrite: true,
        toneMapped: false,
      }),
    [],
  )
  const geom = useMemo(() => {
    const { x0, z0, step, nx, nz, h } = grid
    const H = (i: number, j: number) => h[j * nx + i]
    const X = (i: number) => x0 + i * step
    const Z = (j: number) => z0 + j * step
    const keep = (i: number, j: number) =>
      i >= 0 && j >= 0 && i < nx && j < nz && H(i, j) > MIN_H && Math.hypot(X(i), Z(j)) > NEAR
    const pos: number[] = []
    const col: number[] = []
    // base is the fog colour exactly; height darkens and cools it
    // The foot stays at the fog colour so the ridge comes out of the haze; the crest pulls away
    // from it so the skyline reads against the sky rather than fading into it. Squared so most of
    // the change happens high up, where the silhouette edge is.
    // Measured, not guessed: the first version ramped over 5 to 120 m, so the 38 m ridge at 1.1 km
    // came out at 96 per cent of the fog colour and was invisible at the one bearing where the
    // sightline is clear. A ridge only has to be tens of metres high to be the skyline here, so the
    // ramp is short and concave: 40 m already sits well away from the fog, and the crest of a 170 m
    // hill is the darkest thing in the frame after the buildings.
    const tone = (y: number) => {
      const t = Math.min(1, Math.max(0, (y - 5) / 70))
      const k = Math.pow(t, 0.8)
      return [1 - 0.55 * k, 1 - 0.5 * k, 1 - 0.44 * k]
    }
    const tri = (a: number[], b: number[], c: number[]) => {
      pos.push(...a, ...b, ...c)
      const y = (a[1] + b[1] + c[1]) / 3
      const t = tone(y)
      for (let k = 0; k < 3; k++) col.push(t[0], t[1], t[2])
    }
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        if (!keep(i, j)) continue
        const p00 = [X(i), H(i, j), Z(j)]
        const p10 = [X(i + 1), H(i + 1, j), Z(j)]
        const p11 = [X(i + 1), H(i + 1, j + 1), Z(j + 1)]
        const p01 = [X(i), H(i, j + 1), Z(j + 1)]
        tri(p00, p10, p11)
        tri(p00, p11, p01)
        // skirt on any edge that faces ground we did not draw
        const wall = (a: number[], b: number[]) => {
          tri([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], SKIRT, b[2]])
          tri([a[0], a[1], a[2]], [b[0], SKIRT, b[2]], [a[0], SKIRT, a[2]])
        }
        if (!keep(i - 1, j)) wall(p00, p01)
        if (!keep(i + 1, j)) wall(p10, p11)
        if (!keep(i, j - 1)) wall(p00, p10)
        if (!keep(i, j + 1)) wall(p01, p11)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.computeBoundingSphere()
    return g
  }, [grid])
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    mat.color.set(daylight.look.fog)
  })
  // renderOrder 1, not -1. Drawn first, the sky dome (520 m, depthWrite off) paints over the ridge
  // wherever its depth test passes, which is everywhere, so the hills were invisible at every
  // bearing and the faint band in earlier frames was the dome's own horizon gradient, not this mesh.
  // Drawn after the dome and with depthTest on, the ridge paints over the sky and buildings still
  // occlude it because they wrote depth before it.
  return <mesh ref={ref} geometry={geom} material={mat} frustumCulled={false} renderOrder={1} />
}
