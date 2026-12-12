'use client'

import * as THREE from 'three'
import { useLayoutEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { player } from '../people/bodies'
import { useGame } from '../store'
import { Environment, Lightformer } from '@react-three/drei'
import { flag, quality, showQualityDebug, useDebugToggles, useQuality, liteMode } from '../device'
import { daylight, tickDaylight, useClock } from './time'
import { sunDirAt } from './daylight'
import { lights, litShare } from '../materials'
import { lightsOn, nightnessAt } from './daylight'
import { getWeather, isRaining } from './weather'
import { useMemo } from 'react'

const SHADOWS = flag('shadows') // diagnostics: 'off' | 'static'

// Bengaluru light on the city's real clock (design.md §7.1, §7.3): a warm key sun (the moon at night),
// sky fill, ground bounce and a cool rim from behind. The looks themselves are in daylight.ts.
/** Where the light comes from right now (mutated in place as the hour moves; the sky reads it too). */
export const SUN_DIR = new THREE.Vector3(...daylight.look.sunDir).normalize()

// The sun's own axes. The shadow box is snapped along THESE (not world x/z), so it
// only ever moves by whole shadow-map texels and nothing re-samples as you walk.
// They're re-derived when the sun moves (a few times a minute, by a hair).
const LIGHT_X = new THREE.Vector3()
const LIGHT_Y = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _zero = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const _z = new THREE.Vector3()
const sunAxes = () => _m.lookAt(SUN_DIR, _zero, _up).extractBasis(LIGHT_X, LIGHT_Y, _z)
sunAxes()
const _center = new THREE.Vector3()

export function Lighting() {
  const sun = useRef<THREE.DirectionalLight>(null!)
  const hemi = useRef<THREE.HemisphereLight>(null!)
  const rim = useRef<THREE.DirectionalLight>(null!)
  const emergency = useQuality((s) => s.emergency)
  const dbgShadows = useDebugToggles((s) => s.shadows)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  // the reflections are baked once; rebake every 10 minutes of the clock
  const envKey = useClock((s) => Math.floor(s.hour * 6))
  const look = daylight.look
  const seen = useRef(-1)
  const lastLook = useRef(look)
  const grey = useMemo(() => new THREE.Color('#9AA1A8'), [])
  const fogBase = useMemo(() => new THREE.Color(), [])
  // overcast light: the sky fill goes neutral-cool and the bounce goes grey. Kept as base colours so
  // every frame lerps from the hour's own values rather than from last frame's.
  const OVERCAST_SKY = useMemo(() => new THREE.Color('#A8B4C2'), [])
  const OVERCAST_GROUND = useMemo(() => new THREE.Color('#7E8288'), [])
  const hemiBase = useMemo(() => new THREE.Color(), [])
  const groundBase = useMemo(() => new THREE.Color(), [])

  useLayoutEffect(() => {
    const s = sun.current
    s.target.position.set(0, 0, 0)
    s.target.updateMatrixWorld()
    const cam = s.shadow.camera
    cam.left = -62
    cam.right = 62
    cam.top = 62
    cam.bottom = -62
    cam.near = 1
    cam.far = 280
    cam.updateProjectionMatrix()
  }, [])

  const sunPos = SUN_DIR.clone().multiplyScalar(130)

  // Shadows follow you: a tight box around the player = much sharper shadows from the
  // same shadow map. The wide intro orbit still gets the whole district.
  const extent = useRef(62)
  useFrame(() => {
    const s = sun.current
    const d = tickDaylight()
    if (d.v !== seen.current) {
      seen.current = d.v
      const l = d.look
      lastLook.current = l
      // The sun is computed, never authored: this line overrides the sunDir in daylight.ts every
      // frame, so that constant is a decoy. Changing the sun means changing sunDirAt() or adding a
      // bias here, and a bias would break the one property worth keeping: real light for the hour.
      SUN_DIR.set(...sunDirAt(d.hour)).normalize()
      sunAxes()
      s.color.set(l.sun)
      s.intensity = l.sunI
      hemi.current.color.set(l.sky)
      hemi.current.groundColor.set(l.ground)
      hemiBase.set(l.sky)
      groundBase.set(l.ground)
      hemi.current.intensity = l.hemiI
      rim.current.color.set(l.rim)
      rim.current.intensity = l.rimI
      lights.value = lightsOn(l.night)
      litShare.value = d.litShare
      fogBase.set(l.fog)
      if (scene.fog) scene.fog.color.set(l.fog)
      if (scene.background instanceof THREE.Color) scene.background.set(l.fog)
    }
    // LIVE WEATHER (Open-Meteo). Overcast is a change of light, not a dimmer: the direct sun
    // collapses, the ambient RISES and goes neutral-cool, the rim fades and the shadows go out,
    // because under cloud there is no single direction left to cast them. Day or night is decided by
    // our own sun, never by the feed's is_day flag.
    const wx = getWeather()
    const cloud = wx ? Math.min(1, Math.max(0, wx.cloud / 100)) : 0
    const rain = isRaining(wx)
    const lk = lastLook.current
    s.intensity = lk.sunI * Math.max(0.08, 1 - 0.78 * cloud - (rain ? 0.55 : 0))
    hemi.current.intensity = lk.hemiI * (1 + 0.6 * cloud - (rain ? 0.35 : 0))
    rim.current.intensity = lk.rimI * Math.max(0.15, 1 - 0.5 * cloud)
    // the dome closes over: neutral-cool fill, grey bounce, grey fog, and only while there is
    // daylight left to lose, or a grey night would come out lighter than a clear one
    const day = Math.max(0, 1 - lk.night)
    hemi.current.color.copy(hemiBase).lerp(OVERCAST_SKY, cloud * 0.85 * day)
    hemi.current.groundColor.copy(groundBase).lerp(OVERCAST_GROUND, cloud * 0.5 * day)
    fogBase.copy(fogBase).lerpColors(fogBase.set(lk.fog), grey, cloud * 0.55 * day)
    if (scene.fog) scene.fog.color.copy(fogBase)
    if (scene.background instanceof THREE.Color) scene.background.copy(fogBase)
    // no shadows from a sun that is not there
    const wantShadow = SHADOWS !== 'off' && !liteMode && (!showQualityDebug || dbgShadows) && cloud < 0.7
    if (s.castShadow !== wantShadow) s.castShadow = wantShadow
    // THE CITY'S OWN LIGHTS SWITCH ON CLOUD AND RAIN, not only on the hour. A heavy monsoon sky does
    // not just dim the sun, it takes the daylight away: illuminance drops two or three stops, which
    // is the same as the sun sitting 10 to 20 degrees lower. Full cloud stands in for 12 degrees of
    // lost sun, rain for 8 more. A grey December afternoon at 16:00 (sun 15 degrees up) keeps its
    // lamps off; the same afternoon in rain runs them at 78%.
    lights.value = lightsOn(nightnessAt(d.hour, undefined, 12 * cloud + (rain ? 8 : 0)))
    const playing = SHADOWS !== 'static' && useGame.getState().phase !== 'intro' && player.pos
    const want = playing ? 34 : 62
    if (want !== extent.current) {
      extent.current = want
      const cam = s.shadow.camera
      cam.left = cam.bottom = -want
      cam.right = cam.top = want
      cam.updateProjectionMatrix()
    }
    if (playing) {
      const p = player.pos!
      const texel = (want * 2) / quality.shadowMap
      const u = Math.round(p.dot(LIGHT_X) / texel) * texel
      const v = Math.round(p.dot(LIGHT_Y) / texel) * texel
      // snap only the two sun-plane axes; keep the player's sun-depth so the box
      // stays on the player even in districts far from the world origin
      _center.copy(LIGHT_X).multiplyScalar(u).addScaledVector(LIGHT_Y, v).addScaledVector(SUN_DIR, p.dot(SUN_DIR))
    } else {
      // the intro orbit can sit anywhere in the district, so anchor the box on the camera rather than
      // the world origin: a district that does not sit at the origin (Madhurawada is at z~790) drew its
      // whole intro with no shadows, because the shadow frustum was 800 m behind the buildings
      const c = camera.position
      _center.copy(LIGHT_X).multiplyScalar(c.dot(LIGHT_X)).addScaledVector(LIGHT_Y, c.dot(LIGHT_Y)).addScaledVector(SUN_DIR, c.dot(SUN_DIR))
    }
    s.position.copy(_center).addScaledVector(SUN_DIR, 130)
    s.target.position.copy(_center)
    s.target.updateMatrixWorld()
  })

  return (
    <>
      <hemisphereLight ref={hemi} args={[look.sky, look.ground, look.hemiI]} />
      <directionalLight
        ref={sun}
        position={sunPos}
        color={look.sun}
        intensity={look.sunI}
        castShadow={!liteMode && SHADOWS !== 'off' && (!showQualityDebug || dbgShadows)}
        shadow-mapSize={[quality.shadowMap, quality.shadowMap]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.04}
        shadow-radius={3}
      />
      <directionalLight ref={rim} position={[60, 25, -50]} color={look.rim} intensity={look.rimI} />
      <WeatherRain />
      {!emergency && <Environment key={envKey} resolution={128} frames={1} environmentIntensity={look.envI}>
        <Lightformer form="rect" intensity={1.3} color={look.envTop} scale={[80, 80, 1]} position={[0, 40, 0]} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={3 * (1 - look.night * 0.7)} color={look.sun} scale={[25, 25, 1]} position={SUN_DIR.clone().multiplyScalar(50)} target={[0, 0, 0]} />
        <Lightformer form="rect" intensity={0.9} color={look.horizon} scale={[200, 20, 1]} position={[0, 4, -60]} />
        <Lightformer form="rect" intensity={0.7} color={look.ground} scale={[80, 80, 1]} position={[0, -20, 0]} rotation-x={-Math.PI / 2} />
      </Environment>}
    </>
  )
}


/** Rain streaks around the player when Open-Meteo reports rain over Vizag.
 *  Instanced thin planes falling in a 34m cylinder, recycled to the top. */
const RAIN_N = 2600
function WeatherRain() {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const seeds = useMemo(() => Array.from({ length: RAIN_N }, (_, i) => ({
    x: ((i * 137.5) % 34) * (i % 2 ? 1 : -1),
    z: ((i * 91.7) % 34) * (i % 3 ? 1 : -1),
    y: (i * 7.3) % 26,
    sp: 9 + ((i * 31) % 10) * 0.6,
  })), [])
  const o = useMemo(() => new THREE.Object3D(), [])
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#AEC6DA', transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }), [])
  useFrame((_, dt) => {
    const m = mesh.current
    if (!m) return
    const rain = isRaining(getWeather())
    m.visible = rain
    if (!rain || !player.pos) return
    const step = Math.min(dt, 0.1)
    for (let i = 0; i < RAIN_N; i++) {
      const sd = seeds[i]
      sd.y -= sd.sp * step
      if (sd.y < 0) sd.y += 26
      o.position.set(player.pos.x + sd.x, sd.y, player.pos.z + sd.z)
      o.rotation.set(0, 0, 0.08)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    }
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, RAIN_N]} frustumCulled={false}>
      <planeGeometry args={[0.06, 1.15]} />
      <primitive object={mat} attach="material" />
    </instancedMesh>
  )
}
