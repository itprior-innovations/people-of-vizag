'use client'

import * as THREE from 'three'
import { useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { canopyGeo } from '../geometry'
import { SUN_DIR } from './Lighting'
import { daylight } from './time'
import { getWeather, isRaining } from './weather'

/** Painted gradient sky with a soft sun glow (the moon and a few stars at night), on the city's clock. */
export function SkyDome() {
  const seen = useRef(-1)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color(daylight.look.skyTop) },
          horizon: { value: new THREE.Color(daylight.look.horizon) },
          sunDir: { value: SUN_DIR },
          sunColor: { value: new THREE.Color(daylight.look.glow) },
          night: { value: daylight.look.night },
          overcast: { value: 0 },
          fogCol: { value: new THREE.Color(daylight.look.fog) },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            // The sky is a backdrop, not part of the street camera's draw-distance budget.
            gl_Position.z = gl_Position.w * 0.99999;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 top;
          uniform vec3 horizon;
          uniform vec3 sunDir;
          uniform vec3 sunColor;
          uniform float night;
          uniform float overcast;
          uniform vec3 fogCol;
          varying vec3 vDir;
          float starHash(vec3 p) {
            p = fract(p * 0.3183099 + 0.1);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          void main() {
            vec3 d = normalize(vDir);
            float h = max(d.y, 0.0);
            // The gradient used to reach 42 degrees before it had climbed, so everything a person can
            // see from the landing (the first 10 to 15 degrees) sat at the horizon colour: a clear sky
            // rendered as a flat slab while the HUD said 25 CLEAR. It now climbs across the first 30
            // degrees, so the band above the horizon has real variation in it.
            vec3 col = mix(horizon, top, pow(smoothstep(0.0, 0.30, h), 0.35));
            float s = max(dot(d, normalize(sunDir)), 0.0);
            // by day a big soft sun; at night a small crisp moon with a faint halo
            float glow = mix(pow(s, 32.0) * 0.22 + pow(s, 4.0) * 0.08, pow(s, 120.0) * 0.12, night);
            col += sunColor * (pow(s, mix(900.0, 2600.0, night)) * 3.0 + glow) * (1.0 - overcast * 0.92);
            // overcast: flatten the whole dome toward a flat grey, day only
            col = mix(col, vec3(0.60, 0.62, 0.65), overcast * (1.0 - night) * 0.8);
            // an overcast night is darker and starless, not grey: the cloud shuts the sky down
            col = mix(col, vec3(0.055, 0.065, 0.08), overcast * night * 0.85);
            // a few stars, only once it's dark, thinning toward the city haze
            vec3 cell = floor(d * 160.0);
            float star = step(0.9965, starHash(cell)) * smoothstep(0.08, 0.45, d.y);
            col += vec3(0.85, 0.9, 1.0) * star * smoothstep(0.7, 1.0, night) * 0.55 * (1.0 - overcast);
            // Below the horizon the dome darkens toward the ground haze, but it used to do it with a
            // hard cut at d.y = 0, which drew a dead straight edge right across the sky wherever the
            // two values met: at rest on the landing that read as a flat brown band with a ruler line
            // under it. The step is now spread over about 1.7 degrees of elevation, so there is still
            // a darker ground haze below the horizon and no edge to find.
            // Below the horizon the dome is what shows through where the ground's far edge ends, so it
            // has to be the fog colour the ground fades to, not a slightly darker sky. The picker puts
            // the ground's last surface at ~195-225 m and the dome behind it at that same row, so the
            // two met in a straight line across the whole screen.
            col = mix(fogCol, col, smoothstep(-0.030, 0.004, d.y));
            // The horizon has to be the fog colour, or the two surfaces meet in a ruler line: the
            // distant land and sea fade to the fog colour and the dome behind them was a different
            // value, so the boundary between them was a straight edge across the whole screen. This
            // makes the last ~6 degrees of sky the same colour the fogged world fades to.
            col = mix(fogCol, col, smoothstep(0.0, 0.10, h));
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  )
  useFrame(() => {
    // LIVE WEATHER: overcast comes from Open-Meteo every frame, day AND night. The feed's own
    // is_day flag is not used: it disagrees with our sun for twenty minutes at dusk, and a sky that
    // greys over while the lamps stay off is the tell.
    const wx = getWeather()
    const cloudy = wx ? Math.min(1, Math.max(0, wx.cloud / 100 + (isRaining(wx) ? 0.2 : 0))) : 0
    if (material.uniforms.overcast.value !== cloudy) material.uniforms.overcast.value = cloudy
    if (daylight.v === seen.current) return
    seen.current = daylight.v
    const l = daylight.look
    material.uniforms.top.value.set(l.skyTop)
    material.uniforms.horizon.value.set(l.horizon)
    material.uniforms.sunColor.value.set(l.glow)
    material.uniforms.night.value = l.night
    material.uniforms.fogCol.value.set(l.fog)
  })
  // The dome was a 520 m sphere pinned at the world origin, and the RK Beach spawn is 533 m from that
  // origin: the camera stood just outside its shell, so the shell cut across the view as a fan of
  // brown facets that read as untextured buildings. A sky belongs to the camera, not to the world, so
  // it follows the camera and the camera can never be outside it.
  const dome = useRef<THREE.Mesh>(null!)
  const camera = useThree((s) => s.camera)
  useFrame(() => {
    if (dome.current) dome.current.position.copy(camera.position)
  })
  return (
    <mesh ref={dome} material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[520, 48, 24]} />
    </mesh>
  )
}

const CLOUDS: [number, number, number, number, number][] = [
  [-220, 105, -300, 1.0, 1],
  [-40, 125, -340, 1.3, 2],
  [160, 110, -290, 1.1, 3],
  [300, 95, -120, 0.9, 4],
  [-320, 100, -60, 1.0, 5],
  [-260, 115, 200, 1.2, 6],
  [120, 120, 320, 1.0, 7],
  [330, 110, 160, 0.9, 8],
  [-120, 62, 380, 1.5, 9],
  [-420, 70, 300, 1.3, 10],
  [-250, 58, 420, 1.1, 11],
  [60, 66, 400, 1.4, 12],
  [-560, 80, 140, 1.2, 13],
  [-330, 75, 120, 0.9, 14],
]

/** Big soft stylized cumulus, drifting slowly. */
export function Clouds() {
  const group = useRef<THREE.Group>(null!)
  const seen = useRef(-1)
  const material = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), [])
  const geos = useMemo(
    () =>
      CLOUDS.map(([, , , , seed]) => {
        let s = seed * 97
        const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
        const blobs: number[][] = []
        for (let i = 0; i < 7; i++) {
          const x = (i - 3) * 9 + (r() - 0.5) * 6
          blobs.push([x, (r() - 0.2) * 4 + (3 - Math.abs(i - 3)) * 2.5, (r() - 0.5) * 10, 9 + r() * 5 + (3 - Math.abs(i - 3)) * 1.5])
        }
        return canopyGeo(blobs, { seed: 900 + seed, deep: '#D9E2EE', mid: '#F2F5F9', light: '#FFFFFF', detail: 3, flat: 0.15 })
      }),
    [],
  )
  useFrame((_, dt) => {
    // clouds take the light of the hour: white by day, peach at sunset, blue-grey at night
    if (daylight.v !== seen.current) {
      seen.current = daylight.v
      material.color.set(daylight.look.clouds)
    }
    group.current.rotation.y += dt * 0.0025
  })
  return (
    <group ref={group}>
      {CLOUDS.map(([x, y, z, s], i) => (
        <mesh key={i} geometry={geos[i]} material={material} position={[x, y, z]} scale={[s, s * 0.8, s]} rotation={[0, Math.atan2(x, z), 0]} />
      ))}
    </group>
  )
}
