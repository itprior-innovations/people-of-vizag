'use client'

import { Box, Cyl } from '../../world/kit'

// Jagadamba Clock Tower, at the centre of Jagadamba Junction.
//
// Position: OpenStreetMap node 13415770315, 17.71241 N 83.30301 E, mapped as
// tourism=artwork / artwork_type=sculpture, name "Jahadamba Clock Tower" (OSM's spelling).
// In this district's frame that is x 213.3, z -157.0, which is 0 m from the junction centre.
// Data (c) OpenStreetMap contributors, ODbL.
//
// Form: street_reality_record jagadamba-01 (vizag-jagadamba-01-90048adf.json), landmarks[0],
// confidence "observed", sources SV-2025 (Street View, May 2025) and NEWS-CLOCKTOWER
// (Deccan Chronicle 6 Oct 2023; Times of India, clock tower history). Recorded form, verbatim:
// "Red brick and cream clock tower about 60 ft tall with clocks on all four faces, pointed-arch
// arcading at the base, louvred middle tier, domed finial with a flag, standing on a white
// balustraded plinth with urns."
//
// What is sourced and what is my choice, because a card that blurs them is worse than no card:
//   sourced  - 60 ft (18.3 m; 60 x 0.3048), red brick and cream, clocks on all four faces,
//              arcading at the base, louvred middle tier, domed finial with a flag,
//              white balustraded plinth with urns.
//   my choice - the proportions between tiers, the shaft's 3.4 m width, the plinth's 6.2 m
//              footprint, the number of balustrade posts and urns, the dial's 2.1 m diameter,
//              and the dome's 1.55 m radius. The record gives none of these dimensions.
//
// Built to that depth and no further: no entrance is modelled, because no source shows one.

const BRICK = '#8E4A32'
const CREAM = '#E8DFC8'
const WHITE = '#EDEAE2'
const SHADE = '#6E3A27'
const DIAL = '#F7F3E8'
const INK = '#20242A'
const GOLD = '#C8A24A'

export const CLOCK_TOWER_H = 18.3 // 60 ft at 0.3048 m/ft

export function ClockTower({ x, z, rot = 0 }: { x: number; z: number; rot?: number }) {
  const plinth = 6.2
  const shaft = 3.4
  const posts: [number, number][] = [
    [-plinth / 2 + 0.12, -plinth / 2 + 0.12],
    [0, -plinth / 2 + 0.12],
    [plinth / 2 - 0.12, -plinth / 2 + 0.12],
    [plinth / 2 - 0.12, 0],
    [plinth / 2 - 0.12, plinth / 2 - 0.12],
    [0, plinth / 2 - 0.12],
    [-plinth / 2 + 0.12, plinth / 2 - 0.12],
    [-plinth / 2 + 0.12, 0],
  ]
  const urns: [number, number][] = [
    [-plinth / 2 + 0.45, -plinth / 2 + 0.45],
    [plinth / 2 - 0.45, -plinth / 2 + 0.45],
    [plinth / 2 - 0.45, plinth / 2 - 0.45],
    [-plinth / 2 + 0.45, plinth / 2 - 0.45],
  ]
  const faces = [0, Math.PI / 2, Math.PI, -Math.PI / 2]
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      {/* steps and plinth */}
      <Box s={[plinth + 0.9, 0.15, plinth + 0.9]} p={[0, 0.075, 0]} c={WHITE} rough={0.9} />
      <Box s={[plinth, 0.85, plinth]} p={[0, 0.575, 0]} c={WHITE} rough={0.88} />
      {/* balustrade: bottom rail, top rail, posts */}
      {faces.map((a, i) => (
        <Box key={`br${i}`} s={[plinth, 0.14, 0.16]} p={[0, 1.11, 0]} r={[0, a, 0]} c={WHITE} rough={0.9} />
      ))}
      {posts.map(([px, pz], i) => (
        <Box key={`bp${i}`} s={[0.2, 0.5, 0.2]} p={[px, 1.35, pz]} c={WHITE} rough={0.9} />
      ))}
      {/* urns on the corners */}
      {urns.map(([px, pz], i) => (
        <group key={`ur${i}`} position={[px, 1.0, pz]}>
          <Cyl rt={0.14} rb={0.1} h={0.28} p={[0, 0.14, 0]} c={WHITE} rough={0.9} seg={10} />
          <Cyl rt={0.2} rb={0.14} h={0.22} p={[0, 0.39, 0]} c={WHITE} rough={0.9} seg={10} />
        </group>
      ))}
      {/* base tier: red brick with cream corner pilasters and a pointed-arch recess per face */}
      <Box s={[shaft, 8.0, shaft]} p={[0, 5.0, 0]} c={BRICK} rough={0.92} />
      {[
        [-1.55, -1.55],
        [1.55, -1.55],
        [1.55, 1.55],
        [-1.55, 1.55],
      ].map(([px, pz], i) => (
        <Box key={`pl${i}`} s={[0.42, 8.0, 0.42]} p={[px, 5.0, pz]} c={CREAM} rough={0.9} />
      ))}
      {faces.map((a, i) => (
        <group key={`ar${i}`} rotation={[0, a, 0]}>
          <Box s={[2.1, 5.0, 0.06]} p={[0, 3.6, shaft / 2 + 0.01]} c={SHADE} rough={0.95} />
          <Box s={[2.5, 0.42, 0.1]} p={[0, 6.3, shaft / 2 + 0.03]} c={CREAM} rough={0.9} />
          <Box s={[2.5, 0.2, 0.1]} p={[0, 1.25, shaft / 2 + 0.03]} c={CREAM} rough={0.9} />
        </group>
      ))}
      {/* cornice */}
      <Box s={[4.2, 0.4, 4.2]} p={[0, 9.2, 0]} c={CREAM} rough={0.88} />
      {/* louvred middle tier */}
      <Box s={[2.9, 4.0, 2.9]} p={[0, 11.4, 0]} c={CREAM} rough={0.9} />
      {faces.map((a, i) => (
        <group key={`lv${i}`} rotation={[0, a, 0]}>
          {Array.from({ length: 8 }).map((_, k) => (
            <Box key={`s${k}`} s={[2.2, 0.13, 0.06]} p={[0, 9.9 + k * 0.42, 1.46]} c={SHADE} rough={0.95} />
          ))}
        </group>
      ))}
      {/* clock stage with a dial on all four faces */}
      <Box s={[3.3, 2.9, 3.3]} p={[0, 14.85, 0]} c={CREAM} rough={0.88} />
      {faces.map((a, i) => (
        <group key={`cl${i}`} rotation={[0, a, 0]}>
          <Cyl rt={1.05} rb={1.05} h={0.08} p={[0, 14.9, 1.66]} r={[Math.PI / 2, 0, 0]} c={DIAL} rough={0.6} seg={24} />
          <Box s={[0.07, 0.78, 0.04]} p={[0, 15.2, 1.72]} c={INK} rough={0.6} />
          <Box s={[0.06, 0.5, 0.04]} p={[0.17, 14.98, 1.72]} r={[0, 0, -1.1]} c={INK} rough={0.6} />
        </group>
      ))}
      {/* dome, finial, flag */}
      <Cyl rt={0.22} rb={1.62} h={1.45} p={[0, 17.02, 0]} c={BRICK} rough={0.9} seg={20} />
      <Cyl rt={0.05} rb={0.09} h={0.55} p={[0, 18.02, 0]} c={GOLD} metal={0.5} rough={0.4} seg={8} />
      <Box s={[0.03, 0.3, 0.5]} p={[0, 18.15, 0.26]} c={CREAM} rough={0.8} />
    </group>
  )
}
