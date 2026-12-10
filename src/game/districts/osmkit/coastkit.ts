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
  boats: THREE.BufferGeometry | null
  cables: THREE.BufferGeometry | null
  counts: { poles: number; lamps: number; boats: number }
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

  return {
    poles: poles.length ? mergeParts(poles) : null,
    lamps: lamps.length ? mergeParts(lamps) : null,
    boats: boats.length ? mergeParts(boats) : null,
    cables: cablePts.length ? new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3)) : null,
    counts: { poles: n, lamps: m, boats: boats.length },
  }
}
