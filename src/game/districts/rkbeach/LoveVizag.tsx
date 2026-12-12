'use client'

import * as THREE from 'three'
import { useEffect, useMemo, useState } from 'react'
import { FontLoader, type Font } from 'three/examples/jsm/loaders/FontLoader.js'
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js'

// LOVE VIZAG, the letter installation on the inland footpath of Beach Road.
//
// Evidence, from the photo library (two dated frames by two different photographers, which is the
// first genuine corroboration in this build):
//   - red cursive "love" above white block capitals "VIZAG", standing on a dark plinth;
//   - it stands on the INLAND side of Beach Road, the TU-142 Museum side, facing the road and the sea;
//   - the reverse view shows the bay behind the mirrored letters, which is what fixes the orientation;
//   - the white capitals rise well above people seated on the plinth, so the plinth is a seat height
//     and the letters are roughly three times that above the ground;
//   - there is nothing behind the letters: they are freestanding, and you can see the bay between them.
//
// What the frames prove: the words, their colours and order, the side of the road, the direction it
// faces, that the plinth is sat on, and that the letters stand free.
// What is MY CHOICE, because no frame gives it: the overall width and height, the plinth's depth,
// and the letter depth.
//
// The letterforms are EXTRUDED from a real typeface, not drawn on a panel. An earlier version drew
// them on a transparent plane and then on a dark board; both were wrong for the same reason, that
// the photographs show free-standing letters with air behind them. Extruded letters have their own
// faces and edges, so they catch light and read from the road with nothing behind them.
//
// Two honest limits:
//   - There is no script typeface available here, so the cursive "love" is a serif face sheared to
//     an italic slant. The word, its colour and its place above the capitals are evidence; the exact
//     letterform is an approximation and is the closest this build can get without a script font.
//   - The typefaces are MgOpen (helvetiker bold, gentilis regular) from the three.js examples, under
//     the Magenta licence, copied to public/fonts with its licence text beside them.

const W = 5.4 // my choice: overall width of the word block
const H = 2.6 // my choice: overall height of the two words
const PLINTH_H = 0.5 // a seat height, from the frames showing people sitting on it
const PLINTH_D = 1.7 // my choice
const DEPTH = 0.22 // my choice: letter depth

type Words = { love: THREE.BufferGeometry; vizag: THREE.BufferGeometry }

/** Scale a TextGeometry to a target width, centre it on x, and set its baseline at y = 0. */
function fit(g: THREE.BufferGeometry, targetW: number, targetH: number) {
  g.computeBoundingBox()
  const bb = g.boundingBox!
  const w = bb.max.x - bb.min.x
  const h = bb.max.y - bb.min.y
  const s = Math.min(targetW / w, targetH / h)
  g.scale(s, s, s)
  g.computeBoundingBox()
  const b2 = g.boundingBox!
  g.translate(-(b2.max.x + b2.min.x) / 2, -b2.min.y, -(b2.max.z + b2.min.z) / 2)
  return g
}

export function LoveVizag({ x, z, rot = 0 }: { x: number; z: number; rot?: number }) {
  const [words, setWords] = useState<Words | null>(null)

  useEffect(() => {
    let live = true
    const loader = new FontLoader()
    const load = (url: string) =>
      new Promise<Font>((res, rej) => loader.load(url, res, undefined, rej))
    // the static export is served under a base path, so the font URLs carry it
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? ''
    Promise.all([load(`${base}/fonts/gentilis_regular.typeface.json`), load(`${base}/fonts/helvetiker_bold.typeface.json`)])
      .then(([serif, bold]) => {
        if (!live) return
        const love = fit(
          new TextGeometry('love', { font: serif, size: 1, depth: DEPTH, curveSegments: 6, bevelEnabled: false }),
          W * 0.46,
          H * 0.44,
        )
        // shear for the italic slant: the script face is not available, so the slant is geometry
        love.applyMatrix4(new THREE.Matrix4().set(1, 0.34, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1))
        const vizag = fit(
          new TextGeometry('VIZAG', { font: bold, size: 1, depth: DEPTH, curveSegments: 4, bevelEnabled: false }),
          W,
          H * 0.42,
        )
        setWords({ love, vizag })
      })
      .catch(() => setWords(null))
    return () => {
      live = false
    }
  }, [])

  const mats = useMemo(
    () => ({
      plinth: new THREE.MeshStandardMaterial({ color: '#3A3A3C', roughness: 0.85 }),
      love: new THREE.MeshStandardMaterial({ color: '#D0202B', roughness: 0.55 }),
      // painted capitals stay white in shade because the paint has a high albedo, so the base is
      // near-white with a small emissive of the same hue: enough that the shaded faces read as white
      // rather than grey stone, not enough to glow at dusk.
      vizag: new THREE.MeshStandardMaterial({
        color: '#FBFAF5',
        roughness: 0.62,
        emissive: new THREE.Color('#FFFDF6'),
        emissiveIntensity: 0.12,
      }),
    }),
    [],
  )

  const loveY = PLINTH_H + H * 0.56
  const vizagY = PLINTH_H + 0.02

  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      {/* the plinth people sit on */}
      <mesh position={[0, PLINTH_H / 2, 0]} material={mats.plinth} castShadow receiveShadow>
        <boxGeometry args={[W + 0.6, PLINTH_H, PLINTH_D]} />
      </mesh>
      {words && (
        <>
          <mesh geometry={words.vizag} material={mats.vizag} position={[0, vizagY, 0]} castShadow receiveShadow />
          <mesh geometry={words.love} material={mats.love} position={[0, loveY, 0]} castShadow />
        </>
      )}
    </group>
  )
}
