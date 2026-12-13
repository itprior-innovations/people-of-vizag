'use client'

import * as THREE from 'three'
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { useAnimations, useGLTF } from '@react-three/drei'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { useGame } from '../store'
import { CLIPS, getCharacter, type CharacterDef, type Rig } from './roster'
import { lights } from '../materials'

export type AvatarState = {
  mode: 'idle' | 'walk' | 'run'
  speed: number
  /** performance.now() until which the character waves (when idle). */
  waveUntil: number
}

const HEIGHT = 1.75

// Heroic proportion push (design.md §4.1): bigger head, hands and feet.
// The modular rig's clips only animate rotation/translation, so bone scale sticks.
const PROPORTIONS: Record<string, number> = {
  Chest: 1.05,
  Head: 1.16,
  // (GLTFLoader strips '.' from node names: Foot.L → FootL)
  WristL: 1.25,
  WristR: 1.25,
  FootL: 1.12,
  FootR: 1.12,
}

// Natural ground speed of each rig's clips (m/s), for foot-sync time scaling.
const STRIDE: Record<Rig, { walk: number; run: number }> = {
  modular: { walk: 1.7, run: 5.2 },
  robot: { walk: 2.6, run: 6.2 },
}

/** Clear glass with a bright fresnel rim — reads as "invisible" without vanishing. */
function glassMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    color: '#DCEBFA',
    roughness: 0.06,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.12,
  })
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      {
        float fres = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 2.4);
        gl_FragColor.rgb += vec3(0.78, 0.9, 1.0) * fres * 0.95;
        gl_FragColor.a = clamp(diffuseColor.a + fres * 0.8, 0.0, 1.0);
      }`,
    )
  }
  m.customProgramCacheKey = () => 'invisible-glass'
  return m
}

/** One-time per GLB: crease-angle normals, so faceted low-poly reads as painted, chunky forms. */
function prepareSource(scene: THREE.Object3D) {
  if (scene.userData.prepared) return
  scene.userData.prepared = true
  scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isMesh) return
    m.geometry = toCreasedNormals(m.geometry, (55 * Math.PI) / 180)
  })
}

/**
 * Cull bounds for a placed character: a sphere around the whole body (feet to head,
 * arms out), stored in each mesh's local space so it travels with the character.
 * Lets off-screen people skip both the view and the sun's shadow pass.
 */
function setCullBounds(root: THREE.Object3D, feet: THREE.Vector3) {
  const center = feet.clone()
  center.y += HEIGHT / 2
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (!m.isSkinnedMesh) return
    const inv = m.matrixWorld.clone().invert()
    m.boundingSphere = new THREE.Sphere(center.clone().applyMatrix4(inv), (HEIGHT * 0.8) / m.matrixWorld.getMaxScaleOnAxis())
    m.frustumCulled = true
  })
}

/**
 * A character is ~10 separately drawn parts (head, hair, shirt, shoes…), each drawn
 * twice a frame (view + shadow). Parts that share the rig and a plain surface are
 * merged into ONE skinned mesh with their colours baked into vertices: same look,
 * ~10x fewer draw calls. Glass, transparent and hidden parts stay as they are.
 */
function mergeParts(root: THREE.Object3D) {
  const parts: THREE.SkinnedMesh[] = []
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (m.isSkinnedMesh && m.visible && !Array.isArray(m.material)) parts.push(m)
  })
  const groups = new Map<string, THREE.SkinnedMesh[]>()
  for (const m of parts) {
    const s = m.material as THREE.MeshStandardMaterial
    if (s.type !== 'MeshStandardMaterial' || !s.visible || s.transparent || s.map) continue
    const k = `${s.roughness}|${s.metalness}`
    groups.set(k, [...(groups.get(k) ?? []), m])
  }
  for (const list of groups.values()) {
    const ref = list[0]
    const refInv = ref.skeleton.boneInverses
    // Each body section is exported with its own bind data. When a part's boneInverses
    // equal the reference's times ONE constant matrix D (checked on every bone), that D
    // can be baked into the part's vertices and the part can share the reference rig.
    const fix = new Map<THREE.SkinnedMesh, THREE.Matrix4>()
    for (const m of list) {
      if (m.skeleton.bones.length !== ref.skeleton.bones.length || !m.skeleton.bones.every((b, i) => b === ref.skeleton.bones[i])) continue
      const inv = m.skeleton.boneInverses
      const D = refInv[0].clone().invert().multiply(inv[0])
      const t = new THREE.Matrix4()
      const ok = inv.every((b, i) => {
        t.multiplyMatrices(refInv[i], D)
        return t.elements.every((e, j) => Math.abs(e - b.elements[j]) < 1e-4 * Math.max(1, Math.abs(b.elements[j])))
      })
      if (ok) fix.set(m, D)
    }
    const same = list.filter((m) => fix.has(m))
    if (same.length < 2) continue
    // Skinned vertices end up at  sum(bone * boneInverse) * bindMatrix * position,  so
    // baking D * bindMatrix into each part's vertices lets parts from anywhere in the
    // rig share one mesh, bound to the reference skeleton with an identity bind matrix.
    let geos = same.map((m) => {
      const g = m.geometry.clone()
      // the GLBs are meshopt-quantized (16-bit positions/normals): expand to floats
      // before transforming, or the results get clamped back into small integers
      for (const name of ['position', 'normal']) {
        const a = g.getAttribute(name)
        if (!a || a.array instanceof Float32Array) continue
        const f = new Float32Array(a.count * a.itemSize)
        for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c)
        g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize))
      }
      g.applyMatrix4(fix.get(m)!.clone().multiply(m.bindMatrix))
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(name)) g.deleteAttribute(name)
      g.morphAttributes = {}
      g.clearGroups()
      // parts store weights/indices in different formats (normalized bytes vs floats);
      // unify them so the merged buffers mean the same thing for every part
      const sw = g.getAttribute('skinWeight')
      const si = g.getAttribute('skinIndex')
      const w = new Float32Array(sw.count * 4)
      const ix = new Uint16Array(si.count * 4)
      for (let i = 0; i < sw.count; i++)
        for (let c = 0; c < 4; c++) {
          w[i * 4 + c] = sw.getComponent(i, c)
          ix[i * 4 + c] = si.getComponent(i, c)
        }
      g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4))
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ix, 4))
      const col = (m.material as THREE.MeshStandardMaterial).color
      const n = g.getAttribute('position').count
      const arr = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) (arr[i * 3] = col.r), (arr[i * 3 + 1] = col.g), (arr[i * 3 + 2] = col.b)
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3))
      return g
    })
    if (geos.some((g) => !g.index)) geos = geos.map((g) => (g.index ? g.toNonIndexed() : g))
    const geo = mergeGeometries(geos, false)
    if (!geo) continue
    const mat = (ref.material as THREE.MeshStandardMaterial).clone()
    mat.color.set('#ffffff')
    mat.vertexColors = true
    const merged = new THREE.SkinnedMesh(geo, mat)
    merged.name = 'merged-parts'
    merged.castShadow = true
    merged.receiveShadow = true
    merged.frustumCulled = false
    merged.bind(ref.skeleton, new THREE.Matrix4())
    ref.parent!.add(merged)
    for (const m of same) m.removeFromParent()
  }
}

function buildCharacter(source: THREE.Object3D, def: CharacterDef) {
  prepareSource(source)
  const root = cloneSkinned(source)
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh
    if (def.hide?.includes(o.name)) o.visible = false
    if (!m.isMesh) return
    m.castShadow = true
    m.receiveShadow = true
    m.frustumCulled = false // until setCullBounds() runs on the placed character
    const restyle = (src: THREE.Material): THREE.Material => {
      if (def.glass?.includes(src.name)) return glassMaterial()
      const mat = (src as THREE.MeshStandardMaterial).clone()
      const c = def.colors[mat.name]
      if (c && mat.color) mat.color.set(c)
      if (def.invisible?.includes(mat.name)) mat.visible = false
      const metal = /metal|gold/i.test(mat.name)
      mat.roughness = metal ? 0.35 : 0.55
      mat.metalness = metal ? 0.6 : 0.05
      return mat
    }
    m.material = Array.isArray(m.material) ? m.material.map(restyle) : restyle(m.material)
  })

  mergeParts(root)
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    for (const mat of Array.isArray(m.material) ? m.material : [m.material])
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial && !(mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) nightLift(mat)
  })

  if (def.rig === 'modular') {
    root.traverse((o) => {
      const s = PROPORTIONS[o.name]
      if (s && (o as THREE.Bone).isBone) o.scale.setScalar(s)
    })
  }

  root.updateMatrixWorld(true)
  root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.update())

  const box = new THREE.Box3().setFromObject(root, true)
  const h = box.max.y - box.min.y
  const s = h > 0.01 && h < 1000 ? HEIGHT / h : 1
  return { root, scale: s, offset: -box.min.y * s }
}

/**
 * Characters at night (design.md §7.4): the street stays dark, but people keep their colours and
 * faces. As the city lights come on, a faint lift from each part's own colour plus a cool moonlit
 * edge, strongest along the top and sides, that separates them from the street. Off by day.
 */
const NIGHT_LIFT = 0.32
const NIGHT_RIM = 0.55
function nightLift(m: THREE.Material) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = lights
    shader.fragmentShader = `uniform float uNight;\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `{
        vec3 nv = normalize(normal);
        float edge = pow(1.0 - clamp(abs(dot(nv, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        float above = smoothstep(-0.3, 0.5, nv.y);
        outgoingLight += uNight * (diffuseColor.rgb * ${NIGHT_LIFT.toFixed(2)} + vec3(0.62, 0.72, 0.95) * edge * above * ${NIGHT_RIM.toFixed(2)});
      }
      #include <opaque_fragment>`,
    )
  }
}

type Foot = { bone: THREE.Object3D | null; lifted: boolean; last: number }

/**
 * `onStep` fires when a foot actually plants in the animation: it must clearly
 * lift, then come back down near the ground (hysteresis, so heel+toe count once).
 */
/** How many character models have actually mounted. The intro hold waits on this: bodies exist in
 *  the scene before their GLBs arrive, so a shot timed from the first body photographed lavender
 *  capsules where the residents should be. */
export const avatarsReady = { n: 0 }

export function Avatar({ id, state, onStep }: { id: string; state: MutableRefObject<AvatarState>; onStep?: () => void }) {
  useEffect(() => {
    avatarsReady.n++
    return () => {
      avatarsReady.n--
    }
  }, [])
  const def = getCharacter(id)
  const gltf = useGLTF(withBase(def.file))
  const built = useMemo(() => buildCharacter(gltf.scene, def), [gltf, def])
  const group = useRef<THREE.Group>(null!)
  const { actions } = useAnimations(gltf.animations, group)
  const clips = CLIPS[def.rig]
  const current = useRef<string>('')
  const feet = useMemo<Foot[]>(() => {
    const find = (n: string) => built.root.getObjectByName(n) ?? null
    return ['FootL', 'FootR'].map((n) => ({ bone: find(n), lifted: false, last: 0 }))
  }, [built])
  const range = useRef({ lo: Infinity, hi: -Infinity })
  const tmpV = useMemo(() => new THREE.Vector3(), [])
  const rootV = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    const idle = actions[clips.idle]
    idle?.reset().play()
    current.current = clips.idle
    const wave = actions[clips.wave]
    if (wave) {
      wave.setLoop(THREE.LoopOnce, 1)
      wave.clampWhenFinished = false
      // say hello whenever a character steps up on the select screen
      if (useGame.getState().phase === 'create') state.current.waveUntil = performance.now() + wave.getClip().duration * 950
    }
  }, [actions, clips, state])

  const bounded = useRef<object | null>(null)
  useFrame(() => {
    if (bounded.current !== built) {
      bounded.current = built
      const g = group.current
      g.updateWorldMatrix(true, true)
      setCullBounds(built.root, new THREE.Vector3().setFromMatrixPosition((g.parent ?? g).matrixWorld))
    }
    const st = state.current
    const waving = st.mode === 'idle' && performance.now() < st.waveUntil
    const next = waving ? clips.wave : clips[st.mode]
    if (next !== current.current) {
      const from = actions[current.current]
      const to = actions[next]
      if (to) {
        from?.fadeOut(0.22)
        to.reset().fadeIn(0.22).play()
        current.current = next
      }
    }
    const walk = actions[clips.walk]
    const run = actions[clips.run]
    const stride = STRIDE[def.rig]
    // The clip plays at the rate that matches the ground the body actually covers: a walk clip that
    // is authored at 1.7 m/s and plays at 0.8x while the body moves at 0.6 m/s slides its feet.
    // The floor used to be 0.8, which made every slow walk skate; it now goes down to a quarter
    // speed, and the ceiling is only there to stop a bad speed reading running the clip away.
    if (walk) walk.timeScale = THREE.MathUtils.clamp(st.speed / stride.walk, 0.25, 2.2)
    if (run) run.timeScale = THREE.MathUtils.clamp(st.speed / stride.run, 0.3, 1.6)

    // --- footfalls ---------------------------------------------------------
    if (!onStep || st.mode === 'idle' || !group.current) {
      range.current.lo = Infinity
      range.current.hi = -Infinity
      return
    }
    group.current.getWorldPosition(rootV)
    const r = range.current
    const now = performance.now()
    for (const f of feet) {
      if (!f.bone) continue
      f.bone.updateWorldMatrix(true, false)
      const h = tmpV.setFromMatrixPosition(f.bone.matrixWorld).y - rootV.y
      r.lo = Math.min(r.lo + 0.0004, h)
      r.hi = Math.max(r.hi - 0.0004, h)
      const span = r.hi - r.lo
      if (span < 0.03) continue
      if (h > r.lo + span * 0.55) f.lifted = true
      else if (f.lifted && h < r.lo + span * 0.18 && now - f.last > 200) {
        f.lifted = false
        f.last = now
        onStep()
      }
    }
  })

  return (
    <group ref={group} scale={built.scale} position={[0, built.offset, 0]}>
      <primitive object={built.root} />
    </group>
  )
}

const withBase = (f: string) => (process.env.NEXT_PUBLIC_BASE_PATH || '') + f
