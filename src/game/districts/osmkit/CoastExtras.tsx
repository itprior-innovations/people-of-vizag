'use client'

import * as THREE from 'three'
import { useMemo } from 'react'
import { buildCoastKit } from './coastkit'
import type { DistrictData } from './data'

/** Utility poles with drooping cable spans and twin-arm street lights: every Vizag
 *  street has them, so this renders for every OSM district from GenericWorld. */
export function StreetKit({ data }: { data: DistrictData }) {
  const kit = useMemo(() => buildCoastKit(data), [data])
  const mats = useMemo(
    () => ({
      dark: new THREE.MeshStandardMaterial({ color: '#6B6760', roughness: 0.9 }),
      steel: new THREE.MeshStandardMaterial({ color: '#9AA0A6', roughness: 0.6, metalness: 0.3 }),
      line: new THREE.LineBasicMaterial({ color: '#2A2A2A' }),
    }),
    [],
  )
  const cables = useMemo(() => (kit.cables ? new THREE.LineSegments(kit.cables, mats.line) : null), [kit, mats])
  return (
    <>
      {kit.poles && <mesh geometry={kit.poles} material={mats.dark} />}
      {kit.lamps && <mesh geometry={kit.lamps} material={mats.steel} />}
      {cables && <primitive object={cables} />}
    </>
  )
}

/** Coast-only dressing: fishing boats offshore, rocks on the open shoreline, scrub
 *  between plots. Sits on top of GenericWorld for the beach districts. */
export function CoastExtras({ data }: { data: DistrictData }) {
  const kit = useMemo(() => buildCoastKit(data), [data])
  const mats = useMemo(
    () => ({
      white: new THREE.MeshStandardMaterial({ color: '#EDE8DC', roughness: 0.85 }),
      rock: new THREE.MeshStandardMaterial({ color: '#6E6A63', roughness: 1, flatShading: true }),
      scrub: new THREE.MeshStandardMaterial({ color: '#4A6B3A', roughness: 1, flatShading: true }),
    }),
    [],
  )
  return (
    <>
      {kit.boats && <mesh geometry={kit.boats} material={mats.white} />}
      {kit.rocks && <mesh geometry={kit.rocks} material={mats.rock} />}
      {kit.scrub && <mesh geometry={kit.scrub} material={mats.scrub} />}
    </>
  )
}
