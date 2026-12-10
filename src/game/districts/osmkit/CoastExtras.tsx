'use client'

import * as THREE from 'three'
import { useMemo } from 'react'
import { buildCoastKit } from './coastkit'
import type { DistrictData } from './data'

/** Street furniture for the coast districts: utility poles and cable spans, twin-arm
 *  street lights, fishing boats offshore. Sits on top of GenericWorld. */
export function CoastExtras({ data }: { data: DistrictData }) {
  const kit = useMemo(() => buildCoastKit(data), [data])
  const mats = useMemo(
    () => ({
      dark: new THREE.MeshStandardMaterial({ color: '#6B6760', roughness: 0.9 }),
      steel: new THREE.MeshStandardMaterial({ color: '#9AA0A6', roughness: 0.6, metalness: 0.3 }),
      white: new THREE.MeshStandardMaterial({ color: '#EDE8DC', roughness: 0.85 }),
      line: new THREE.LineBasicMaterial({ color: '#2A2A2A' }),
    }),
    [],
  )
  const cables = useMemo(() => (kit.cables ? new THREE.LineSegments(kit.cables, mats.line) : null), [kit, mats])
  return (
    <>
      {kit.poles && <mesh geometry={kit.poles} material={mats.dark} />}
      {kit.lamps && <mesh geometry={kit.lamps} material={mats.steel} />}
      {kit.boats && <mesh geometry={kit.boats} material={mats.white} />}
      {cables && <primitive object={cables} />}
    </>
  )
}
