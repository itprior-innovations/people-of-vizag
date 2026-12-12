'use client'

import * as THREE from 'three'
import { useMemo } from 'react'

// LOVE VIZAG, the letter installation on the inland footpath of Beach Road.
//
// Evidence, from the photo library (two dated frames by two different photographers, which is the
// first genuine corroboration in this build):
//   - red cursive "love" above white block capitals "VIZAG", standing on a dark plinth;
//   - it stands on the INLAND side of Beach Road, the TU-142 Museum side, facing the road and the sea;
//   - the reverse view shows the bay behind the mirrored letters, which is what fixes the orientation;
//   - the white capitals rise well above people seated on the plinth, so the plinth is a seat height
//     and the letters are roughly three times that above the ground.
//
// What the frames prove: the words, their colours and order, the side of the road, the direction it
// faces, and that the plinth is sat on. What is MY CHOICE, because no frame gives it: the overall
// width and height, the plinth's depth, and the letter depth. The OSM node for "Love Vizag" plots
// between the carriageways and was NOT used to choose the side.
//
// The letterforms are drawn on a canvas rather than cut as solid letters: this build has no font and
// the frames do not give letter depth, so a drawn face is the honest limit of what the evidence
// supports.
//
// The BACK BOARD is a directed choice, not evidence: the first version left the letters on a
// transparent plane, and from the road they read as paint floating in the air. A board behind them
// is what makes them read as an object. It is plain and dark, carries nothing, and claims nothing.
// From behind, the words are drawn mirrored, which is what the reverse frame shows.

const W = 5.4 // my choice: overall width of the word block
const H = 2.6 // my choice: overall height of the two words
const PLINTH_H = 0.5 // a seat height, from the frames showing people sitting on it
const PLINTH_D = 1.7 // my choice

function loveTex() {
  const S = 1024
  const c = document.createElement('canvas')
  c.width = S
  c.height = Math.round((S * H) / W)
  const ctx = c.getContext('2d')!
  ctx.clearRect(0, 0, c.width, c.height)
  // "love" in a red script. The canvas has no script face guaranteed across platforms, so the
  // cursive is approximated with an italic serif at a heavy weight and a slight slant.
  ctx.fillStyle = '#D0202B'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `italic 900 ${Math.round(c.height * 0.44)}px Georgia, "Times New Roman", serif`
  ctx.fillText('love', c.width / 2, c.height * 0.34)
  // "VIZAG" in white block capitals beneath it.
  ctx.fillStyle = '#F7F5EF'
  ctx.font = `900 ${Math.round(c.height * 0.4)}px "Arial Black", Arial, sans-serif`
  ctx.fillText('VIZAG', c.width / 2, c.height * 0.76)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

export function LoveVizag({ x, z, rot = 0 }: { x: number; z: number; rot?: number }) {
  const tex = useMemo(() => (typeof document === 'undefined' ? null : loveTex()), [])
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      {/* the plinth people sit on */}
      <mesh position={[0, PLINTH_H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[W + 0.6, PLINTH_H, PLINTH_D]} />
        <meshStandardMaterial color="#3A3A3C" roughness={0.85} />
      </mesh>
      {/* the back board: plain, dark, carrying nothing */}
      <mesh position={[0, PLINTH_H + H / 2 + 0.05, 0]} castShadow receiveShadow>
        <boxGeometry args={[W + 0.24, H + 0.18, 0.16]} />
        <meshStandardMaterial color="#2B2B2E" roughness={0.9} />
      </mesh>
      {/* the words, on the road face and mirrored on the sea face */}
      {tex && (
        <>
          <mesh position={[0, PLINTH_H + H / 2 + 0.05, 0.085]}>
            <planeGeometry args={[W, H]} />
            <meshStandardMaterial map={tex} transparent alphaTest={0.35} roughness={0.7} />
          </mesh>
          <mesh position={[0, PLINTH_H + H / 2 + 0.05, -0.085]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[W, H]} />
            <meshStandardMaterial map={tex} transparent alphaTest={0.35} roughness={0.7} />
          </mesh>
        </>
      )}
    </group>
  )
}
