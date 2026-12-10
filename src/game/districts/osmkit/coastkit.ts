import * as THREE from 'three'
import type { DistrictData } from './data'

// Street furniture for the coast districts (Lawsons Bay, Rushikonda), built from the
// Wikimedia Commons reference photos listed in docs/zone-g-reference.md:
//  - Karachettu Road, Visakhapatnam: utility poles with transformer arms and dense
//    drooping cable bundles along the colony streets, twin-arm street lights on the
//    arterial, signboards stacked on the first floor of the shop buildings.
//  - Lawsons Bay beach: a line of fishing boats moored 12-45 m offshore, tall
//    floodlight poles along the sand.
// All geometry is our own. The photos only set proportions, rhythm and placement.

export type CoastKit = {
  poles: THREE.BufferGeometry | null
  lamps: THREE.BufferGeometry | null
  cables: THREE.BufferGeometry | null
  boats: THREE.BufferGeometry | null
  rocks: THREE.BufferGeometry | null
  scrub: THREE.BufferGeometry | null
  counts: { poles: number; lamps: number; boats: number; rocks: number; scrub: number }
}

const hash = (i: number) => {
  let x = (i + 1) * 2654435761
  x ^= x >>> 15
  return ((x >>> 0) % 10007) / 10007
}

function inPoly(x: number, z: number, p: number[][]): boolean {
  let c = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i]
    const [xj, zj] = p[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c
  }
  return c
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const gs = parts.map((p) => (p.index ? p.toNonIndexed() : p))
  let n = 0
  for (const g of gs) n += g.getAttribute('position').count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  let o = 0
  for (const g of gs) {
    pos.set(g.getAttribute('position').array as Float32Array, o * 3)
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3)
    o += g.getAttribute('position').count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  return out
}

export function buildCoastKit(D: DistrictData): CoastKit {
  const poles: THREE.BufferGeometry[] = []
  const lamps: THREE.BufferGeometry[] = []
  const cablePts: number[] = []
  const boats: THREE.BufferGeometry[] = []

  // Utility poles and cable spans along the colony streets.
  let n = 0
  let last: [number, number] | null = null
  for (const r of D.roads) {
    if (!['residential', 'unclassified', 'service', 'living_street'].includes(r.k)) continue
    let acc = 0
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1]
      const [bx, bz] = r.p[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 0.1) continue
      const ux = (bx - ax) / L
      const uz = (bz - az) / L
      for (let t = 0; t < L; t += 1) {
        acc += 1
        if (acc % 34) continue
        n++
        const side = n % 2 ? 1 : -1
        const off = r.w / 2 + 1.1
        const x = ax + ux * t - uz * off * side
        const z = az + uz * t + ux * off * side
        const h = 8.2
        const pole = new THREE.CylinderGeometry(0.12, 0.16, h, 6)
        pole.translate(x, h / 2, z)
        poles.push(pole)
        const arm = new THREE.BoxGeometry(1.5, 0.12, 0.12)
        arm.translate(x, h - 0.5, z)
        poles.push(arm)
        if (last) {
          for (let c = 0; c < 3; c++) {
            const y0 = h - 0.35 - c * 0.35
            const sag = 0.55 + c * 0.12
            for (let s = 0; s < 6; s++) {
              const t0 = s / 6
              const t1 = (s + 1) / 6
              cablePts.push(
                last[0] + (x - last[0]) * t0, y0 - Math.sin(Math.PI * t0) * sag, last[1] + (z - last[1]) * t0,
                last[0] + (x - last[0]) * t1, y0 - Math.sin(Math.PI * t1) * sag, last[1] + (z - last[1]) * t1,
              )
            }
          }
        }
        last = [x, z]
      }
    }
  }

  // Twin-arm street lights along the arterial roads.
  let m = 0
  for (const r of D.roads) {
    if (!['primary', 'secondary', 'tertiary'].includes(r.k)) continue
    let acc = 0
    for (let i = 1; i < r.p.length; i++) {
      const [ax, az] = r.p[i - 1]
      const [bx, bz] = r.p[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 0.1) continue
      const ux = (bx - ax) / L
      const uz = (bz - az) / L
      for (let t = 0; t < L; t += 1) {
        acc += 1
        if (acc % 42) continue
        m++
        const x = ax + ux * t - uz * (r.w / 2 + 1.6)
        const z = az + uz * t + ux * (r.w / 2 + 1.6)
        const h = 9.2
        const shaft = new THREE.CylinderGeometry(0.14, 0.2, h, 8)
        shaft.translate(x, h / 2, z)
        lamps.push(shaft)
        for (const dir of [1, -1]) {
          const arm = new THREE.BoxGeometry(2.1, 0.14, 0.14)
          arm.rotateY(Math.atan2(ux, uz) + Math.PI / 2)
          arm.translate(x + dir * -uz * 1.05, h - 0.1, z + dir * ux * 1.05)
          lamps.push(arm)
          const head = new THREE.BoxGeometry(0.75, 0.16, 0.3)
          head.translate(x + dir * -uz * 2.0, h - 0.28, z + dir * ux * 2.0)
          lamps.push(head)
        }
      }
    }
  }

  // Fishing boats moored offshore along the beach.
  const C = D.coast
  if (C.length > 4) {
    const cum = [0]
    for (let i = 1; i < C.length; i++) cum.push(cum[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]))
    const total = cum[cum.length - 1]
    const count = Math.min(90, Math.floor(total / 26))
    for (let i = 0; i < count; i++) {
      const want = ((i + 0.5) / count) * total
      let j = 1
      while (j < cum.length - 1 && cum[j] < want) j++
      const [ax, az] = C[j - 1]
      const [bx, bz] = C[j]
      const L = Math.hypot(bx - ax, bz - az) || 1
      const t = (want - cum[j - 1]) / L
      const px = ax + (bx - ax) * t
      const pz = az + (bz - az) * t
      const nx = -(bz - az) / L
      const nz = (bx - ax) / L
      const out = 12 + ((i * 37) % 33)
      const hull = new THREE.BoxGeometry(4.4, 0.85, 1.5)
      hull.translate(0, 0.42, 0)
      const bow = new THREE.CylinderGeometry(0.75, 0.75, 0.85, 4)
      bow.rotateY(Math.PI / 4)
      bow.translate(2.5, 0.42, 0)
      const boat = mergeParts([hull, bow])
      boat.rotateY(Math.atan2(bx - ax, bz - az) + ((i % 3) - 1) * 0.25)
      boat.translate(px + nx * out, 0.05, pz + nz * out)
      boats.push(boat)
    }
  }

  // Rocks along the coast where no beach polygon covers the shoreline (the rocky
  // stretches of the Rushikonda and Lawsons Bay coast), so open shore reads as shore.
  const rocks: THREE.BufferGeometry[] = []
  if (C.length > 4) {
    const beaches = D.areas.filter((a) => a.k === 'beach')
    const covered = (x: number, z: number) => beaches.some((a) => inPoly(x, z, a.p as unknown as number[][]))
    let acc = 0
    for (let i = 1; i < C.length; i++) {
      const [ax, az] = C[i - 1]
      const [bx, bz] = C[i]
      const L = Math.hypot(bx - ax, bz - az)
      if (L < 0.1) continue
      acc += L
      if (acc < 22) continue
      acc = 0
      const nx = -(bz - az) / L
      const nz = (bx - ax) / L
      const x = bx - nx * (1 + hash(i) * 6)
      const z = bz - nz * (1 + hash(i * 7) * 6)
      if (covered(x, z)) continue
      const count = 1 + Math.floor(hash(i * 13) * 3)
      for (let k = 0; k < count; k++) {
        const r = 0.5 + hash(i * 31 + k) * 1.7
        const rock = new THREE.IcosahedronGeometry(r, 0)
        rock.scale(1.25, 0.62, 1)
        rock.translate(x + (hash(i * 17 + k) - 0.5) * 9, r * 0.32, z + (hash(i * 23 + k) - 0.5) * 9)
        rocks.push(rock)
      }
    }
  }

  // Scrub between plots: low bush clusters on open ground, so undeveloped stretches
  // look like the scrub and coconut groves they are instead of bare grey ground.
  const scrub: THREE.BufferGeometry[] = []
  {
    // sample the whole district, roads included: the empty stretches are usually
    // between the built clusters, outside the building bounding box
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
    const eat = (q: number[]) => {
      if (q[0] < x0) x0 = q[0]
      if (q[0] > x1) x1 = q[0]
      if (q[1] < z0) z0 = q[1]
      if (q[1] > z1) z1 = q[1]
    }
    // building boxes once, so the per-cell test below stays cheap
    const boxes: [number, number, number, number][] = D.buildings.map((b) => {
      let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity
      for (const q of b.p) {
        if (q[0] < bx0) bx0 = q[0]
        if (q[0] > bx1) bx1 = q[0]
        if (q[1] < bz0) bz0 = q[1]
        if (q[1] > bz1) bz1 = q[1]
      }
      return [bx0, bx1, bz0, bz1] as [number, number, number, number]
    })
    for (const b of boxes) { eat([b[0], b[2]]); eat([b[1], b[3]]) }
    for (const r of D.roads) for (const q of r.p) eat(q)
    const CELL = 34
    let k = 0
    for (let x = x0; x <= x1; x += CELL) {
      for (let z = z0; z <= z1; z += CELL) {
        k++
        if (hash(k * 3) > 0.42) continue
        const px = x + (hash(k * 5) - 0.5) * CELL
        const pz = z + (hash(k * 7) - 0.5) * CELL
        if (D.isSea(px, pz)) continue
        let near = false
        for (const b of boxes) {
          if (px > b[0] - 14 && px < b[1] + 14 && pz > b[2] - 14 && pz < b[3] + 14) { near = true; break }
        }
        if (near) continue
        let onRoad = false
        for (const r of D.roads) {
          for (const q of r.p) {
            if (Math.abs(q[0] - px) < 7 && Math.abs(q[1] - pz) < 7) { onRoad = true; break }
          }
          if (onRoad) break
        }
        if (onRoad) continue
        const count = 2 + Math.floor(hash(k * 11) * 4)
        for (let j = 0; j < count; j++) {
          const r = 0.7 + hash(k * 13 + j) * 1.1
          const bush = new THREE.IcosahedronGeometry(r, 0)
          bush.scale(1, 0.72, 1)
          bush.translate(px + (hash(k * 17 + j) - 0.5) * 11, r * 0.6, pz + (hash(k * 19 + j) - 0.5) * 11)
          scrub.push(bush)
        }
        if (scrub.length > 4200) break
      }
      if (scrub.length > 4200) break
    }
  }

  return {
    poles: poles.length ? mergeParts(poles) : null,
    lamps: lamps.length ? mergeParts(lamps) : null,
    boats: boats.length ? mergeParts(boats) : null,
    cables: cablePts.length ? new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3)) : null,
    rocks: rocks.length ? mergeParts(rocks) : null,
    scrub: scrub.length ? mergeParts(scrub) : null,
    counts: { poles: n, lamps: m, boats: boats.length, rocks: rocks.length, scrub: scrub.length },
  }
}
