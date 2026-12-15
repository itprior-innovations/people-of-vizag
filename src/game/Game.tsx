'use client'

import './districts' // registers every built district (must load first)
import * as THREE from 'three'
import { Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useProgress } from '@react-three/drei'
import { Lighting } from './scene/Lighting'
import { daylight } from './scene/time'
import { Clouds, SkyDome } from './scene/Sky'
import { Effects } from './scene/Effects'
import { DistrictWorld } from './world/DistrictWorld'
import { PortalController } from './world/PortalController'
import { PortalPicker } from './hud/PortalPicker'
import { Travel } from './hud/Travel'
import { Player } from './player/Player'
import { People } from './people/People'
import { platePortal } from './hud/platePortal'
import { camRef, requestLook } from './player/input'
import { auditGeometry } from './geoAudit'

/** PERF-1: re-render the shadow map every 3rd frame instead of every frame. The sun
    crawls and casters move slowly enough that the eye can't tell; the shadow pass is
    a full second draw of every caster, so this cuts that pass by ~2/3. */
function ShadowThrottle() {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    gl.shadowMap.autoUpdate = false
    return () => {
      gl.shadowMap.autoUpdate = true
    }
  }, [gl])
  const n = useRef(0)
  useFrame(() => {
    if (n.current++ % 3 === 0) gl.shadowMap.needsUpdate = true
  })
  return null
}

/**
 * QA: ?scenelist=1 dumps every mesh whose world bounding box is larger than a building could be.
 * Geometry that fills the sky at a walking camera should name itself in a list rather than in a
 * picture: the biggest object in the scene is a fact, and hunting it by eye costs a night.
 */
function QaBackground() {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    if (QA_SKY) return
    const prev = scene.background
    scene.background = new THREE.Color('#808080')
    return () => {
      scene.background = prev
    }
  }, [scene])
  return null
}

function ShadowOff() {
  const gl = useThree((s) => s.gl)
  useEffect(() => {
    if (QA_SHADOWS) return
    const prev = gl.shadowMap.enabled
    gl.shadowMap.enabled = false
    return () => {
      gl.shadowMap.enabled = prev
    }
  }, [gl])
  return null
}


/**
 * QA: ?drawid=1&pick=60,300 answers "what drew this pixel" by asking the renderer rather than the
 * scene. Every renderable gets a flat colour unique to it, the scene is drawn once into an offscreen
 * target, and the pixel is read back and decoded to the object. A raycaster can be skipped by a
 * disabled raycast, a second scene graph or an instanced mesh; the renderer cannot.
 */
function DrawIdPass() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const last = useRef(0)
  useFrame((state) => {
    if (typeof window === 'undefined' || !QA_DRAW) return
    // Same frame as the screen: the pass draws into the default framebuffer and reads it back before
    // the browser composites, so the pixels come from the camera the visitor is looking through.
    if (state.clock.elapsedTime - last.current < 3) return
    last.current = state.clock.elapsedTime
    const params = new URLSearchParams(window.location.search)
    const picks = (params.get('pick') ?? '60,300').split('|').map((one) => one.split(',').map(Number))
    const saved: { o: THREE.Mesh; m: THREE.Material | THREE.Material[] }[] = []
    const legend: Record<string, Record<string, unknown>> = {}
    let n = 0
    const colourFor = (i: number) => new THREE.Color(((i + 1) & 255) / 255, (((i + 1) >> 8) & 255) / 255, (((i + 1) >> 16) & 255) / 255)
    scene.traverse((o) => {
      const any = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean }
      // Not only meshes: a Points, Line or Sprite keeps its own material and draws its own colour,
      // which is how three pixels could read one flat brown that decodes to no mesh at all.
      if (!any.isMesh && !any.isPoints && !any.isLine && !any.isSprite) return
      const m = any
      n++
      const chain: string[] = []
      let q: THREE.Object3D | null = m
      while (q && chain.length < 7) {
        chain.push(`${q.type}${q.name ? ':' + q.name : ''}`)
        q = q.parent
      }
      const old = m.material as THREE.Material | THREE.Material[]
      const oldMat = (Array.isArray(old) ? old[0] : old) as THREE.Material | undefined
      legend[String(n)] = {
        kind: any.isMesh ? 'Mesh' : any.isPoints ? 'Points' : any.isLine ? 'Line' : 'Sprite',
        geom: m.geometry?.type,
        mat: oldMat?.type,
        unlit: oldMat?.type === 'MeshBasicMaterial',
        color: (oldMat as THREE.MeshStandardMaterial)?.color ? '#' + (oldMat as THREE.MeshStandardMaterial).color.getHexString() : '',
        hasMap: !!(oldMat as THREE.MeshStandardMaterial)?.map,
        chain,
      }
      saved.push({ o: m as THREE.Mesh, m: old })
      m.material = new THREE.MeshBasicMaterial({ color: colourFor(n), toneMapped: false, fog: false })
    })
    // Offscreen target with no colour-space conversion: the default framebuffer writes sRGB, which
    // re-encodes every id colour on the way out and turns an id into a number that decodes to
    // nothing. A linear target returns exactly the bytes that were written.
    const dpr = gl.getPixelRatio()
    const w = Math.round(window.innerWidth * dpr)
    const h = Math.round(window.innerHeight * dpr)
    const rt = new THREE.WebGLRenderTarget(w, h)
    rt.texture.colorSpace = THREE.NoColorSpace
    const prev = gl.getRenderTarget()
    gl.setRenderTarget(rt)
    gl.render(scene, camera)
    gl.setRenderTarget(prev)
    const buf = new Uint8Array(4)
    const out: Record<string, unknown>[] = []
    for (const [px, py] of picks) {
      gl.readRenderTargetPixels(rt, Math.round(px * dpr), Math.round(h - py * dpr), 1, 1, buf)
      const id = buf[0] | (buf[1] << 8) | (buf[2] << 16)
      out.push({ px, py, rgb: [buf[0], buf[1], buf[2]], id, object: legend[String(id)] ?? null })
    }
    rt.dispose()
    for (const s2 of saved) s2.o.material = s2.m
    ;(window as unknown as { __drawid?: unknown }).__drawid = { meshes: n, picks: out, cam: [+camera.position.x.toFixed(1), +camera.position.y.toFixed(1), +camera.position.z.toFixed(1)] }
  })
  return null
}

function SceneAudit() {
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    if (typeof window === 'undefined' || !(new URLSearchParams(window.location.search).has('scenelist') || QA_NAN || QA_SKINS)) return
    const run = () => {
      const box = new THREE.Box3()
      const size = new THREE.Vector3()
      const big: Record<string, unknown>[] = []
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        box.setFromObject(m)
        box.getSize(size)
        if (Math.max(size.x, size.y, size.z) <= 300) return
        let p: THREE.Object3D | null = m
        let onCamera = false
        while (p) {
          if (p === camera) onCamera = true
          p = p.parent
        }
        big.push({
          name: m.name || '(unnamed)',
          geom: m.geometry?.type,
          size: [+size.x.toFixed(1), +size.y.toFixed(1), +size.z.toFixed(1)],
          pos: [+m.position.x.toFixed(1), +m.position.y.toFixed(1), +m.position.z.toFixed(1)],
          parent: (m.parent as THREE.Object3D)?.type ?? '',
          mat: (m.material as THREE.Material)?.type ?? '',
          camChild: onCamera,
        })
      })
      big.sort((a, b) => Math.max(...(b.size as number[])) - Math.max(...(a.size as number[])))
      // Second list: what is standing near the camera. Size was ruled out by the first list, so the
      // question is position, and a thing that fills the sky at a walking camera is a thing standing
      // within a few metres of the lens. The camera point is the pinned one, not a live walk.
      const near: Record<string, unknown>[] = []
      const cam = camera.position
      const centre = new THREE.Vector3()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        box.setFromObject(m)
        box.getCenter(centre)
        const d = Math.hypot(centre.x - cam.x, centre.z - cam.z)
        if (d > 25) return
        box.getSize(size)
        near.push({
          name: m.name || '(unnamed)',
          geom: m.geometry?.type,
          size: [+size.x.toFixed(1), +size.y.toFixed(1), +size.z.toFixed(1)],
          at: [+centre.x.toFixed(1), +centre.y.toFixed(1), +centre.z.toFixed(1)],
          d: +d.toFixed(1),
          mat: (m.material as THREE.Material)?.type ?? '',
        })
      })
      near.sort((a, b) => (a.d as number) - (b.d as number))
      // Third instrument: name the thing under a pixel. A silhouette is a hypothesis; a ray hit is
      // the object. ?pick=150,250 takes CSS pixels of the 390-wide frame.
      if (QA_SKINS) {
        // Which rig each drawn character is actually bound to: bone count and names, the bind matrix,
        // and how far the bones sit from the mesh's own origin. A merged mesh bound to the wrong
        // skeleton shows up here as a bone list that does not match its neighbours.
        const rows: Record<string, unknown>[] = []
        scene.traverse((o) => {
          const m = o as THREE.SkinnedMesh
          if (!m.isSkinnedMesh) return
          const chain: string[] = []
          let q: THREE.Object3D | null = m
          while (q && chain.length < 4) {
            chain.push(`${q.type}${q.name ? ':' + q.name : ''}`)
            q = q.parent
          }
          const bones = m.skeleton?.bones ?? []
          let far = 0
          let scaleMin = Infinity
          let scaleMax = 0
          const v = new THREE.Vector3()
          for (const b of bones) {
            b.getWorldPosition(v)
            far = Math.max(far, Math.abs(v.x), Math.abs(v.y), Math.abs(v.z))
            const sc = b.getWorldScale(new THREE.Vector3())
            scaleMin = Math.min(scaleMin, sc.x, sc.y, sc.z)
            scaleMax = Math.max(scaleMax, sc.x, sc.y, sc.z)
          }
          const g = m.geometry as THREE.BufferGeometry
          g.computeBoundingBox()
          const size = new THREE.Vector3()
          g.boundingBox?.getSize(size)
          // Where the mesh is actually DRAWN, not where its bind pose sits: skin a sample of vertices
          // through the bone matrices and take the world extent. A rig that sprays reaches hundreds of
          // metres here while its bind-pose geometry looks perfectly normal.
          // Distance from the mesh's OWN origin, not from the world origin: a character standing at
          // x=-506 legitimately has world coordinates near 500, so absolute position proves nothing.
          // A rig that sprays sends vertices hundreds of metres away from the body they belong to.
          let skinned = 0
          const pos = (g.getAttribute('position') as THREE.BufferAttribute | undefined)
          const vv = new THREE.Vector3()
          const own = m.getWorldPosition(new THREE.Vector3())
          if (pos && typeof (m as unknown as { applyBoneTransform?: unknown }).applyBoneTransform === 'function') {
            for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 40))) {
              vv.fromBufferAttribute(pos, i)
              ;(m as unknown as { applyBoneTransform: (i: number, t: THREE.Vector3) => THREE.Vector3 }).applyBoneTransform(i, vv)
              vv.applyMatrix4(m.matrixWorld)
              skinned = Math.max(skinned, vv.distanceTo(own))
            }
          }
          const wp = m.getWorldPosition(new THREE.Vector3())
          rows.push({
            chain,
            at: [+wp.x.toFixed(1), +wp.y.toFixed(1), +wp.z.toFixed(1)],
            fromCam: +Math.hypot(wp.x - camera.position.x, wp.z - camera.position.z).toFixed(1),
            skinned: +skinned.toFixed(1),
            bones: bones.length,
            first: bones.slice(0, 3).map((b) => b.name),
            bind: m.bindMatrix.elements.map((e) => +e.toFixed(2)).slice(12, 15),
            far: +far.toFixed(1),
            scale: [+scaleMin.toFixed(2), +scaleMax.toFixed(2)],
            geom: [+size.x.toFixed(1), +size.y.toFixed(1), +size.z.toFixed(1)],
            mat: (m.material as THREE.Material)?.type,
          })
        })
        // A pinned QA camera that lands inside a character is a broken instrument, not a view: the
        // lens was sitting at the player's own position and its untextured interior filled the frame
        // as dark slabs for an hour of frames. Say so, loudly, in the page and the console.
        const nearest = rows.reduce<{ d: number; chain: string[] } | null>((best, r) => {
          const d = r.fromCam as number
          return !best || d < best.d ? { d, chain: r.chain as string[] } : best
        }, null)
        const inside = nearest && nearest.d < 1.5 ? nearest : null
        if (inside) console.warn('[qa] camera is inside a character:', inside.d, 'm', inside.chain.join(' < '))
        ;(window as unknown as { __skins?: unknown }).__skins = { count: rows.length, rows: rows.slice(0, 40), inside }
      }
      if (QA_NAN) {
        // A single non-finite vertex turns a plane into a spray of spikes, and the mesh it belongs to
        // still reports itself to a raycast, which is exactly what the sky-dome hit said. Name them.
        const bad: Record<string, unknown>[] = []
        scene.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const g = m.geometry as THREE.BufferGeometry | undefined
          const attr = g?.getAttribute?.('position') as THREE.BufferAttribute | undefined
          if (!attr) return
          const arr = attr.array as ArrayLike<number>
          let badCount = 0
          let firstAt = -1
          for (let i = 0; i < arr.length; i++) {
            const v = arr[i]
            if (!Number.isFinite(v)) {
              badCount++
              if (firstAt < 0) firstAt = i
            }
          }
          g!.computeBoundingSphere()
          const r = g!.boundingSphere?.radius ?? Number.NaN
          if (badCount || !Number.isFinite(r)) {
            bad.push({
              geom: g?.type,
              verts: attr.count,
              badCount,
              firstAt,
              radius: Number.isFinite(r) ? +r.toFixed(1) : 'NaN',
              parent: (m.parent as THREE.Object3D)?.type ?? '',
              chain: (() => {
                const c: string[] = []
                let q: THREE.Object3D | null = m
                while (q && c.length < 6) {
                  c.push(`${q.type}${q.name ? ':' + q.name : ''}`)
                  q = q.parent
                }
                return c
              })(),
            })
          }
        })
        ;(window as unknown as { __nans?: unknown }).__nans = { count: bad.length, bad: bad.slice(0, 25) }
      }
      const pick = new URLSearchParams(window.location.search).get('pick')
      const hitsOut: Record<string, unknown>[] = []
      let hit: Record<string, unknown> | null = null
      for (const one of pick ? pick.split('|') : []) {
        const [px, py] = one.split(',').map(Number)
        const rc = new THREE.Raycaster()
        const ndc = new THREE.Vector2((px / window.innerWidth) * 2 - 1, -(py / window.innerHeight) * 2 + 1)
        rc.setFromCamera(ndc, camera)
        // No filtering and double-sided: a mesh seen from behind is invisible to a FrontSide raycast,
        // and a Points or Line object was being dropped by an isMesh filter, which is how four rays
        // through a visible wedge could each report only the sky behind it.
        scene.traverse((o) => {
          const mm2 = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
          for (const one of Array.isArray(mm2) ? mm2 : mm2 ? [mm2] : []) {
            ;(one as THREE.Material & { __side?: number }).__side = one.side
            one.side = THREE.DoubleSide
          }
        })
        const hits = rc.intersectObjects(scene.children, true)
        const h = hits[0]
        if (h) {
          const m = h.object as THREE.Mesh
          box.setFromObject(m)
          box.getSize(size)
          const chain: string[] = []
          let q: THREE.Object3D | null = m
          while (q) {
            chain.push(`${q.type}${q.name ? ':' + q.name : ''}`)
            q = q.parent
          }
          const mm = m.material as THREE.MeshStandardMaterial
          hit = {
            dist: +h.distance.toFixed(2),
            geom: m.geometry?.type,
            size: [+size.x.toFixed(1), +size.y.toFixed(1), +size.z.toFixed(1)],
            at: [+box.min.x.toFixed(1), +box.min.y.toFixed(1), +box.min.z.toFixed(1)],
            mat: mm?.type ?? '',
            color: mm?.color ? '#' + mm.color.getHexString() : '',
            hasMap: !!mm?.map,
            chain: chain.slice(0, 8),
            objType: (h.object as THREE.Object3D).type,
            total: hits.length,
            first3: hits.slice(0, 3).map((x) => ({ t: (x.object as THREE.Object3D).type, d: +x.distance.toFixed(1) })),
            px,
            py,
          }
          hitsOut.push(hit)
        }
      }
      hit = hitsOut[0] ?? null
      ;(window as unknown as { __scenes?: unknown }).__scenes = { count: big.length, big: big.slice(0, 40), cam: [+cam.x.toFixed(1), +cam.y.toFixed(1), +cam.z.toFixed(1)], near: near.slice(0, 40), pick: hit, picks: hitsOut }
    }
    // Re-run: a single pass at 3.5 s lands while the characters are still loading, and an empty
    // list reads as "there are none". The last pass wins, so a probe at arrival sees arrival.
    const t = setTimeout(run, 3500)
    const iv = setInterval(run, 3000)
    return () => {
      clearTimeout(t)
      clearInterval(iv)
    }
  }, [scene, camera])
  return null
}

// QA switches. Each removes exactly one suspect, so a frame can be attributed to a cause instead of
// a guess: ?skydome=0 drops the painted sky and paints flat grey behind everything, ?shadows=0 stops
// the shadow pass, ?nanscan=1 lists every geometry with a non-finite vertex or a NaN bounding sphere.
const QA = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search)
const QA_SKY = QA.get('skydome') !== '0'
const QA_SHADOWS = QA.get('shadows') !== '0'
const QA_NAN = QA.has('nanscan')
const QA_DRAW = QA.has('drawid')
const QA_SKINS = QA.has('skins')

// 6,000 m so the horizon pass reaches the GLO-30 ridge at 4.73 km. The district is inside 1 km, so
// nothing else new draws; fog still closes at 1,100 m and the hills are fog exempt.
const WALK_FAR = 6000
const INTRO_FAR = 260
const FULL_INTRO_DISTANCE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('fullintrofar')

// Keep the existing sweep. Bound only its draw distance until the street is ready and the
// visitor has entered; a deep far plane during the sweep pulls in whole blocks behind the beach.
function IntroDrawDistance() {
  const { camera, scene } = useThree()
  useFrame(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return
    const far = camera.aspect < 1 && !FULL_INTRO_DISTANCE && (useGame.getState().phase === 'intro' || document.documentElement.dataset.sceneReady !== '1')
      ? INTRO_FAR : WALK_FAR
    if (camera.far === far) return
    camera.far = far
    camera.updateProjectionMatrix()
    if (scene.fog instanceof THREE.Fog) {
      // The walk fog used to close at 1,100 m, which erased everything past a kilometre and left the
      // hills with no skyline to stand on. The reference photographs show the far shore two to four
      // kilometres across the bay as hazy but legible, with buildings still readable, so the walk
      // fog now starts at 500 m and closes at 4,000 m. The intro keeps its tight fog because it is a
      // framed shot, not a view of the bay.
      scene.fog.near = far === INTRO_FAR ? 145 : 500
      scene.fog.far = far === INTRO_FAR ? 248 : 4000
    }
  }, -2)
  return null
}

/** A capture must not be taken until every layer has drawn. Timers are not a signal: a
    frame that completes early looks finished and is wrong, which is how a promenade with
    no paving on it got approved twice. This flips window.__sceneReady once the loading
    manager is idle and a few frames have gone out after that. */
function SceneReady() {
  const { active } = useProgress()
  const armed = useRef(false)
  const frames = useRef(0)
  useEffect(() => {
    const mgr = THREE.DefaultLoadingManager
    const prev = mgr.onLoad
    mgr.onLoad = () => {
      prev()
      armed.current = true
    }
    return () => {
      mgr.onLoad = prev
    }
  }, [])
  useFrame(() => {
    if (!armed.current || active) return
    if (++frames.current < 3) return
    ;(window as unknown as { __sceneReady?: boolean }).__sceneReady = true
    document.documentElement.dataset.sceneReady = '1'
    // the boot's own timeline, so "slow" can be split into parse, build and first frame
    try {
      performance.mark('scene:ready')
    } catch {}
  })
  return null
}
import { HUD } from './hud/HUD'
import { Intro } from './hud/Intro'
import { Create } from './hud/Create'
import { Pause } from './hud/Pause'
import { YouCard, Toast } from './hud/YouCard'
import { StatusEditor } from './hud/StatusEditor'
import { ConnectArrival, Connections } from './hud/Connections'
import { Invites } from './hud/Invites'
import { ProfilePanel } from './hud/YouPanel'
import { Session } from './Session'
import { Net } from './net/Net'
import { LiveElsewhere } from './hud/LiveElsewhere'
import { Interaction } from './hud/Interaction'
import { LandmarkInfo } from './hud/LandmarkInfo'
import { BusinessPanel } from './hud/BusinessPanel'
import { Search } from './hud/Search'
import { Tracker } from './hud/Tracker'
import { Trail } from './world/Trail'
import { AudioDirector } from './audio/AudioDirector'
import { useGame } from './store'
import { isTablet, isTouch, liteMode, profile, qualityPinned, showQualityDebug, useDebugToggles, useQuality, type DebugToggles } from './device'
import { FrameGraph, RenderStats } from './hud/FrameGraph'
import { PerformanceMonitor } from '@react-three/drei'
import { TouchControls } from './hud/TouchControls'
import { qualityDrop } from './frameBudget'
import { setWorldReady, useBootFlag } from './boot'
import { ENTRY_DISTRICT } from './districts'

function FrameBudgetGuard() {
  const start = useRef(0)
  const frames = useRef(0)
  useEffect(() => {
    const reset = () => { start.current = 0; frames.current = 0 }
    document.addEventListener('visibilitychange', reset)
    return () => document.removeEventListener('visibilitychange', reset)
  }, [])
  useFrame(() => {
    if (qualityPinned || !useGame.getState().ready || document.hidden) return
    const now = performance.now()
    if (!start.current) { start.current = now; return }
    frames.current++
    if (now - start.current < 1800) return
    const drop = qualityDrop(frames.current, now - start.current)
    if (drop) useQuality.getState().downgrade(drop)
    frames.current = 0
    start.current = now
  })
  return null
}

/**
 * The handover from the boot intro (first chunk) to the world.
 *
 * BootIntro shows the title screen before any of this has downloaded, and its button can be pressed
 * at any time. This is what makes that press mean something: once the world is ready it either
 * reveals the real intro (which owns the district name, invites and onboarding) or, if the visitor
 * already pressed the button, walks straight in.
 */
function BootHandoff() {
  const ready = useGame((s) => s.ready)
  const phase = useGame((s) => s.phase)
  useEffect(() => {
    // The shell clears on ready OR on leaving the intro. Clearing on ready alone was the bug: the
    // ?enter path (and any path that flips phase first) put the visitor in the city while `ready`
    // was still false, so the guard never fired and the title screen sat over a street in progress,
    // which also meant no clean street-level frame could be taken.
    if (ready || phase !== 'intro') setWorldReady(true)
  }, [ready, phase])
  // The early press is honoured by the world's own intro, through the same start() a click uses:
  // a second copy of the entry path here was a second way to get it wrong.
  return null
}

function Ready() {
  const setReady = useGame((s) => s.setReady)
  useEffect(() => {
    // give the merged city a frame to upload before revealing the CTA
    const id = requestAnimationFrame(() => setReady())
    return () => cancelAnimationFrame(id)
  }, [setReady])
  return null
}

/**
 * Keep the shared camera ref pointed at the live camera for the whole session.
 *
 * The shop tap test projects shop positions through camRef. Player sets it once on mount, and
 * this keeps it true for the life of the scene, so a hit test can never run with an empty ref.
 */
/**
 * __geoAudit lives inside the canvas on purpose.
 *
 * The first version read the scene from a shared slot filled by the player's frame loop, and it
 * reported zero meshes inspected on two districts with the scene plainly drawn, which is the same
 * as reporting nothing. Here the scene comes from the canvas itself, so the hook cannot be blind.
 */
function GeoAuditHook() {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    ;(window as unknown as { __geoAudit?: () => unknown }).__geoAudit = () => {
      let inspected = 0
      scene.traverse((o) => {
        const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined
        if (g?.getAttribute?.('position')) inspected++
      })
      const faults = auditGeometry(scene)
      return { inspected, faulty: faults.length, totalBad: faults.reduce((t, f) => t + f.bad, 0), faults: faults.slice(0, 20) }
    }
  }, [scene])
  return null
}

/** QA pick: what is actually under a pixel. A flat patch on screen can be the material, the mip
 *  chain, a second mesh on top, or a hole; the frame alone cannot say which. */
function PickHook() {
  const { scene, camera } = useThree()
  useEffect(() => {
    ;(window as unknown as { __pick?: (x: number, y: number) => unknown }).__pick = (x: number, y: number) => {
      const rc = new THREE.Raycaster()
      rc.setFromCamera(new THREE.Vector2(x, y), camera)
      const hits = rc.intersectObjects(scene.children, true).slice(0, 4)
      return hits.map((h) => {
        const m = h.object as THREE.Mesh
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined
        const c = mat?.color
        return {
          d: +h.distance.toFixed(2),
          x: +h.point.x.toFixed(2),
          z: +h.point.z.toFixed(2),
          y: +h.point.y.toFixed(3),
          col: c ? '#' + c.getHexString() : null,
          geo: m.geometry?.type ?? null,
          nm: m.name || null,
        }
      })
    }
  }, [scene, camera])
  return null
}

/**
 * QA and arrival sight test: is the line from a stand to a board clear of render meshes?
 *
 * planArrival can only refuse a stand for colliders, and the hotel canopy that swallowed the Sonar
 * Bangla landing is a render mesh with no collider, so four different distance rules all produced the
 * same frame. This asks the scene itself, and it is the same raycaster the pixel picker uses: one
 * definition of what blocks sight, not a second one written beside it.
 */
/**
 * QA: what the scene is made of, and where the first frame goes.
 *
 * 145 draw calls against 431 geometries and 383k triangles says the cost is many small meshes rather
 * than a few big ones, but a count is not an inventory. This walks the graph once, after mount, and
 * reports meshes by geometry and by material with their triangle counts, so a merge list is measured
 * rather than guessed. It also times an explicit shader compile and the first render, which is the
 * split between "compile" and "draw" that a phone feels before anything moves.
 */
/** QA: the live camera, at any phase. Read-only. */
function CamProbe() {
  const camera = useThree((s) => s.camera)
  useEffect(() => {
    const dir = new THREE.Vector3()
    ;(window as unknown as { __camNow?: () => unknown }).__camNow = () => {
      camera.getWorldDirection(dir)
      return {
        pos: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)],
        target: [
          +(camera.position.x + dir.x * 60).toFixed(2),
          +(camera.position.y + dir.y * 60).toFixed(2),
          +(camera.position.z + dir.z * 60).toFixed(2),
        ],
        cam: [camera.position.x, camera.position.y, camera.position.z, camera.position.x + dir.x * 60, camera.position.y + dir.y * 60, camera.position.z + dir.z * 60].map((n) => +n.toFixed(2)).join(','),
      }
    }
    return () => {
      delete (window as unknown as { __camNow?: unknown }).__camNow
    }
  }, [camera])
  return null
}

function SceneCounts() {
  const { scene, camera, gl } = useThree()
  useEffect(() => {
    if (typeof window === 'undefined') return
    // Always on, because the regression side reads these counters to hold a build to a number and a
    // hook that is empty reads as a hook that is gone. It costs one walk and nothing else: the first
    // version compiled the scene and rendered an extra frame on the main thread, which is where the
    // 20 s anonymous task on the mobile gate came from. That is why it now waits for an idle slot,
    // and why the per-geometry and per-material breakdowns still wait for &scenecounts.
    const detail = new URLSearchParams(window.location.search).has('scenecounts')
    const run = () => {
      type Row = { n: string; meshes: number; tris: number; sample?: string }
      const byGeo = new Map<string, Row>()
      const byMat = new Map<string, Row>()
      let meshes = 0
      let instanced = 0
      let tris = 0
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (!(m as unknown as { isMesh?: boolean }).isMesh || !m.geometry) return
        meshes++
        if ((m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) instanced++
        const g = m.geometry as THREE.BufferGeometry
        const count = g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3
        tris += count
        if (!detail) return
        const gk = g.type + ':' + (g.attributes.position?.count ?? 0)
        const ge = byGeo.get(gk) ?? { n: gk, meshes: 0, tris: 0, sample: '' }
        ge.meshes++
        ge.tris += count
        // Name the family, not just the count: a geometry with twelve thousand meshes on it is only
        // actionable if the next line says which part of the city those meshes are.
        if (!ge.sample) {
          const chain: string[] = []
          let p: THREE.Object3D | null = o
          while (p && chain.length < 4) { if (p.name) chain.push(p.name); p = p.parent }
          const c = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined
          ge.sample = chain.join(' < ') + ' [' + (c?.type ?? '') + ' ' + (c?.color?.getHexString?.() ?? '') + ']'
        }
        byGeo.set(gk, ge)
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material | undefined
        const mk = mat ? mat.type + ':' + (mat.name || '') + ':' + ((mat as THREE.MeshStandardMaterial).color?.getHexString?.() ?? '') : 'none'
        const me = byMat.get(mk) ?? { n: mk, meshes: 0, tris: 0 }
        me.meshes++
        me.tris += count
        byMat.set(mk, me)
      })
      const top = (m: Map<string, Row>) => [...m.values()].sort((a, b) => b.tris - a.tris).slice(0, 10)
      // No extra render and no extra compile: both were being done here, and both are the visitor's
      // frame time. The counters below are read from the renderer instead.
      const compileMs = -1
      const renderMs = -1
      ;(window as unknown as { __sceneCounts?: unknown }).__sceneCounts = {
        meshes,
        instanced,
        tris: Math.round(tris),
        geometries: byGeo.size,
        materials: byMat.size,
        // No program count here. `gl.info.programs.length` was exposed in two places and read at two
        // moments, so the two numbers disagreed (42 at 6 s, 64 at 24 s) and it looked like two counters
        // contradicting each other when it was one counter growing as materials entered the frustum.
        // `__perf.progs` is the single source: it is refreshed every frame from the same list.
        textures: gl.info.memory.textures,
        geometryMemory: gl.info.memory.geometries,
        compileMs,
        renderMs,
        topGeometry: top(byGeo),
        topMaterial: top(byMat),
      }
    }
    const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    if (idle) {
      const h = idle(run, { timeout: 8000 })
      return () => (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(h)
    }
    const t = window.setTimeout(run, 5000)
    return () => window.clearTimeout(t)
  }, [scene, camera, gl])
  return null
}

/**
 * QA: what the textures actually cost, and where they come from.
 *
 * "105 textures" is a count, not a bill. Most of what this scene draws is a canvas painted at
 * runtime, so the question a resize has to answer first is which of them are large, and whether the
 * bytes are in the source images or in the mipmap chain the GPU builds from them. Walks the graph
 * once, after the scene is up, and reports every distinct texture with its source size, its bytes
 * including mipmaps, and the map slot it arrived on. Opt-in, because a walk over 14k meshes is the
 * visitor's frame time.
 */
function TexProbe() {
  const { scene, gl } = useThree()
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!new URLSearchParams(window.location.search).has('texprobe')) return
    const W = window as unknown as { __texProbe?: unknown; __texProbeStage?: string; __texProbeError?: string }
    W.__texProbeStage = 'armed'
    const t = window.setTimeout(() => {
      W.__texProbeStage = 'walking'
      try {
        type Row = {
          w: number; h: number; kb: number; slot: string; name: string; src: string
          mips: boolean; aniso: number; repeat: boolean; owner: string
        }
        const slots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'bumpMap', 'lightMap'] as const
        const seen = new Map<unknown, Row>()
        scene.traverse((o) => {
          const m = o as unknown as { isMesh?: boolean; material?: unknown; geometry?: { type?: string } }
          if (!m.isMesh || !m.material) return
          const mats = Array.isArray(m.material) ? m.material : [m.material]
          for (const mat of mats as Record<string, unknown>[]) {
            for (const slot of slots) {
              const tex = mat[slot] as THREE.Texture | undefined
              if (!tex || !tex.image || seen.has(tex)) continue
              const img = tex.image as { width?: number; height?: number; src?: string; constructor?: { name?: string } }
              const w = img.width ?? 0
              const h = img.height ?? 0
              if (!w || !h) continue
              const mips = tex.generateMipmaps && tex.minFilter !== THREE.NearestFilter && tex.minFilter !== THREE.LinearFilter
              const bytes = w * h * 4 * (mips ? 4 / 3 : 1)
              const src = img.src ? (img.src.startsWith('data:') ? 'data' : img.src.split('/').pop() ?? '') : (img.constructor?.name ?? 'canvas')
              seen.set(tex, {
                w, h,
                kb: Math.round(bytes / 1024),
                slot,
                name: tex.name || '',
                src,
                mips,
                aniso: tex.anisotropy,
                repeat: tex.wrapS !== THREE.ClampToEdgeWrapping || tex.wrapT !== THREE.ClampToEdgeWrapping,
                owner: [o.name, o.parent?.name, (mat as { name?: string }).name, m.geometry?.type].filter(Boolean).join('/') || o.type,
              })
            }
          }
        })
        const rows = [...seen.values()].sort((a, b) => b.kb - a.kb)
        W.__texProbeStage = 'walked'
        ;(window as unknown as { __texProbe?: unknown }).__texProbe = {
          distinct: rows.length,
          uploads: gl.info.memory.textures,
          totalKb: rows.reduce((n, r) => n + r.kb, 0),
          over256: rows.filter((r) => r.w > 256 || r.h > 256).length,
          over512: rows.filter((r) => r.w > 512 || r.h > 512).length,
          top: rows.slice(0, 24),
          all: rows,
        }
        W.__texProbeStage = 'set'
      } catch (e) {
        W.__texProbeError = e instanceof Error ? e.message : String(e)
      }
    }, 4000)
    return () => window.clearTimeout(t)
  }, [scene, gl])
  return null
}

/**
 * QA: when the programs compile, and how many the first frames actually need.
 *
 * Main's lead, to be tested rather than believed: 64 programs for 170 draw calls is almost no reuse,
 * and if each program compiles in 80-100 ms then 64 of them is 5-6 s - the unattributed gap between
 * the first rendered frame and walkable. This records, every frame for the first ten seconds,
 * `gl.info.programs.length` and the frame's own duration, so the compile window can be seen instead of
 * inferred. `&progtrace=1`.
 */
function ProgTrace() {
  const { gl, camera, scene } = useThree()
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!new URLSearchParams(window.location.search).has('progtrace')) return
    const rows: { t: number; progs: number; calls: number; ms: number; cam: string; rot: string; fov: number; pass: number; total: number }[] = []
    ;(window as unknown as { __progTrace?: unknown }).__progTrace = rows
    const t0 = performance.now()
    let last = t0
    let stop = false
    const step = () => {
      if (stop) return
      const now = performance.now()
      // What the frustum says should be drawn, against what the renderer actually drew. If the
      // renderer draws far more than the frustum passes, the culling test is not the one being used;
      // if they agree, the camera really is looking at that much city and the fix is the pose.
      let pass = 0
      let total = 0
      if (rows.length < 12) {
        const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        const sph = new THREE.Sphere()
        scene.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh || !m.geometry) return
          total++
          const g = m.geometry
          if (!g.boundingSphere) g.computeBoundingSphere()
          const bs = g.boundingSphere
          if (!bs) return
          sph.center.copy(bs.center).applyMatrix4(m.matrixWorld)
          sph.radius = bs.radius * m.matrixWorld.getMaxScaleOnAxis()
          if (f.intersectsSphere(sph)) pass++
        })
      }
      rows.push({ pass, total, t: Math.round(now - t0), progs: gl.info.programs?.length ?? -1, calls: gl.info.render.calls, ms: Math.round(now - last), cam: `${camera.position.x.toFixed(0)},${camera.position.y.toFixed(1)},${camera.position.z.toFixed(0)}`,
        rot: `${THREE.MathUtils.radToDeg(camera.rotation.x).toFixed(0)},${THREE.MathUtils.radToDeg(camera.rotation.y).toFixed(0)},${THREE.MathUtils.radToDeg(camera.rotation.z).toFixed(0)}`,
        fov: Math.round((camera as THREE.PerspectiveCamera).fov ?? 0) })
      last = now
      if (now - t0 < 10000) requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
    return () => {
      stop = true
    }
  }, [gl, camera, scene])
  return null
}

/**
 * QA: how many shader programs the scene compiles, and what makes them different.
 *
 * Main's target for the surface pass is a single-digit program count: 57-74 programs is a number that
 * is true on every device, while ready-to-walkable on this rig is software-rendered and rig-specific.
 * This walks the materials and groups them by the flags that force a separate program, so the collapse
 * can be planned against evidence instead of guessed. `&matprobe=1`.
 */
function MatProbe() {
  const { scene, gl } = useThree()
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!new URLSearchParams(window.location.search).has('matprobe')) return
    const t = window.setTimeout(() => {
      type Row = { sig: string; meshes: number; tris: number; sample: string }
      const seen = new Map<string, Row>()
      scene.traverse((o) => {
        const m = o as unknown as { isMesh?: boolean; material?: unknown; geometry?: THREE.BufferGeometry }
        if (!m.isMesh || !m.material) return
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        for (const mat of mats as Record<string, unknown>[]) {
          const mm = mat as THREE.Material & Record<string, unknown>
          const sig = [
            mm.type,
            mm.map ? 'map' : '-',
            mm.normalMap ? 'nrm' : '-',
            mm.emissiveMap ? 'emi' : '-',
            mm.alphaMap ? 'alp' : '-',
            mm.vertexColors ? 'vc' : '-',
            mm.transparent ? 'tr' : '-',
            mm.side,
            mm.flatShading ? 'flat' : '-',
            mm.alphaTest ? 'at' : '-',
            mm.onBeforeCompile && mm.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ? 'obc' : '-',
            Object.keys((mm.defines as Record<string, unknown>) ?? {}).join(','),
          ].join('|')
          const tris = m.geometry?.index ? m.geometry.index.count / 3 : (m.geometry?.attributes?.position?.count ?? 0) / 3
          const row = seen.get(sig) ?? { sig, meshes: 0, tris: 0, sample: `${o.name || o.type}/${mm.name || ''}` }
          row.meshes += 1
          row.tris += tris
          seen.set(sig, row)
        }
      })
      const rows = [...seen.values()].sort((a, b) => b.meshes - a.meshes)
      ;(window as unknown as { __matProbe?: unknown }).__matProbe = {
        programs: gl.info.programs?.length ?? -1,
        programNames: (gl.info.programs ?? []).map((pr) => pr.name),
        signatures: rows.length,
        rows,
      }
    }, 6000)
    return () => window.clearTimeout(t)
  }, [scene, gl])
  return null
}

/**
 * QA: what is actually at the camera.
 *
 * Two candidates for the grey ball at a first-person ghost's feet were eliminated by toggling, and
 * both times the frame was unchanged. This asks the scene instead: every mesh within three metres of
 * the camera, nearest first, with its geometry parameters, material type, transparency and the
 * material's own program cache key, so a custom shader can be spotted without guessing. Opt-in.
 */
function GraphDump() {
  const { scene, camera } = useThree()
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!new URLSearchParams(window.location.search).has('dump')) return
    const run = () => {
      const cp = camera.position
      const rows: Record<string, unknown>[] = []
      const v = new THREE.Vector3()
      scene.traverse((o) => {
        const m = o as unknown as {
          isMesh?: boolean; isPoints?: boolean; isSprite?: boolean; name?: string
          geometry?: THREE.BufferGeometry; material?: unknown
        }
        if (!m.isMesh && !m.isPoints && !m.isSprite) return
        o.getWorldPosition(v)
        const d = v.distanceTo(cp)
        if (d > 3.5) return
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as {
          type?: string; transparent?: boolean; opacity?: number; color?: { getHexString?: () => string }
          customProgramCacheKey?: () => string
        } | undefined
        const g = m.geometry as THREE.BufferGeometry & { parameters?: unknown }
        rows.push({
          d: Math.round(d * 100) / 100,
          geo: g?.type,
          params: g?.parameters ? JSON.stringify(g.parameters).slice(0, 130) : '',
          mat: mat?.type,
          transparent: !!mat?.transparent,
          opacity: mat?.opacity,
          color: mat?.color?.getHexString?.() ?? '',
          key: mat?.customProgramCacheKey?.() ?? '',
          name: m.name || o.name || '',
        })
      })
      rows.sort((a, b) => (a.d as number) - (b.d as number))
      ;(window as unknown as { __dump?: unknown }).__dump = {
        camera: [cp.x, cp.y, cp.z].map((n) => Math.round(n * 100) / 100),
        count: rows.length,
        rows: rows.slice(0, 40),
      }
    }
    // Callable, because the first seconds are the intro orbit and the camera is not yet at the
    // player: a fixed timer dumps the sky. The probe calls this once the scene is in play.
    ;(window as unknown as { __dumpNow?: () => void }).__dumpNow = run
    return () => { delete (window as unknown as { __dumpNow?: () => void }).__dumpNow }
  }, [scene, camera])
  return null
}

function SightHook() {
  const { scene } = useThree()
  useEffect(() => {
    ;(window as unknown as { __sightClear?: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean }).__sightClear = (
      ax, ay, az, bx, by, bz,
    ) => {
      const from = new THREE.Vector3(ax, ay, az)
      const to = new THREE.Vector3(bx, by, bz)
      const dir = to.clone().sub(from)
      const len = dir.length()
      if (len < 0.5) return true
      dir.normalize()
      // Stop short of the board itself, so its own face is not counted as an obstruction.
      const rc = new THREE.Raycaster(from, dir, 0.2, len - 0.7)
      const hits = rc.intersectObjects(scene.children, true)
      for (const h of hits) {
        const m = h.object as THREE.Mesh
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial | undefined
        // Glass is see-through: it does not block the sign, and counting it would refuse every
        // stand in front of a shopfront.
        if (mat && (mat.transparent || (mat.opacity ?? 1) < 0.9)) continue
        return false
      }
      return true
    }
  }, [scene])
  return null
}

function CameraRef() {
  const cam = useThree()
  useFrame(() => {
    camRef.current = cam.camera
  })
  return null
}

export default function Game() {
  const level = useQuality((s) => s.level)
  const emergency = useQuality((s) => s.emergency)
  const step = useQuality((s) => s.step)
  return (
    <div
      className="game-root"
      onMouseDown={(e) => {
        // only the canvas grabs the mouse — HUD buttons must stay clickable
        if (!isTouch && e.target instanceof HTMLCanvasElement && useGame.getState().phase === 'play') requestLook(true)
      }}
    >
      <Canvas
        shadows={liteMode || !QA_SHADOWS ? false : { type: THREE.PCFShadowMap }}
        flat
        dpr={profile(level).dpr}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
        camera={{ fov: 56, near: 0.2, far: WALK_FAR, position: [40, 16, 30] }}
      >
        {/* starting colours of the hour; Lighting keeps them moving with the clock */}
        <color attach="background" args={[daylight.look.fog]} />
        <fog attach="fog" args={[daylight.look.fog, 170, 1100]} />
        {/* adaptive quality: step down if this device can't hold ~45fps, back up when it can */}
        {/* renderer counters always collected (cheap); exposed read-only for QA as window.__perf */}
        <RenderStats />
        {/* The camera, readable at any phase including the landing orbit. &dump=1 only exists once
            play has started, so the orbit could not be frozen and reproduced: __camNow returns the
            position and the point it is looking at, which is what a pinned &cam= needs. */}
        <CamProbe />
        <IntroDrawDistance />
        <FrameBudgetGuard />
        {!emergency && <ShadowThrottle />}
        <SceneAudit />
        <DrawIdPass />
        <QaBackground />
        <ShadowOff />
        <PerformanceMonitor
          bounds={() => [32, 55]}
          flipflops={2}
          onDecline={() => step(-1)}
          onIncline={() => step(1)}
          onFallback={() => useQuality.getState().lock()}
          onChange={({ fps }) => useQuality.getState().setFps(Math.round(fps))}
        />
        <Suspense fallback={null}>
          <SceneReady />
          {QA_SKY && <SkyDome />}
          {!emergency && <Clouds />}
          <Lighting />
          <DistrictWorld />
          <PortalController />
          <CameraRef />
          <GeoAuditHook />
        <PickHook />
      <SightHook />
      <SceneCounts />
      <TexProbe />
      <ProgTrace />
      <MatProbe />
      <GraphDump />
          <Player />
          <People />
          <Trail />
          <AudioDirector />
          {!emergency && <Effects />}
          <Ready />
        </Suspense>
      </Canvas>
      <HUD />
      {showQualityDebug && <QualityDebug />}
      <TouchControls />
      <Interaction />
      <LandmarkInfo />
      <BusinessPanel />
      <Tracker />
      <Search />
      <PortalPicker />
      <Travel />
      <YouCard />
      <LiveElsewhere />
      <StatusEditor />
      <Connections />
      <ConnectArrival />
      <Invites />
      <ProfilePanel />
      <Create />
      <Pause />
      <Toast />
      <Session />
      <Net />
      <BootHandoff />
      <Intro />
      {/* After the HUD chrome and before the credits disclosure in the layout: the plates mount here so
          their tab order is authored rather than whatever React appended to <body> last. */}
      <div
        id="plate-portal"
        ref={(el) => {
          platePortal.current = el
        }}
        style={{ position: 'fixed', inset: 0, pointerEvents: 'none' }}
      />
    </div>
  )
}

function QualityDebug() {
  const level = useQuality((s) => s.level)
  const locked = useQuality((s) => s.locked)
  const p = profile(level)
  const t = useDebugToggles()
  const keys: [keyof DebugToggles, string][] = [
    ['shadows', 'SHADOWS'],
    ['bloom', 'BLOOM'],
  ]
  return (
    <div className="quality-debug">
      <div className="qd-toggles">
        {keys.map(([k, label]) => (
          <button key={k} className={t[k] ? 'on' : ''} onClick={() => t.toggle(k)} onTouchStart={(e) => e.stopPropagation()}>
            {label}
          </button>
        ))}
      </div>
      {isTablet ? 'TABLET' : isTouch ? 'PHONE' : 'DESKTOP'} · Q{level} · DPR {p.dpr.toFixed(2)}/{typeof window !== 'undefined' ? window.devicePixelRatio : 1} · {typeof window !== 'undefined' ? ((window.innerWidth * window.innerHeight * p.dpr * p.dpr) / 1e6).toFixed(1) : 0}MP · AO {p.ao ?? 'off'}{locked ? ' · LOCKED' : ''}
      <FrameGraph />
    </div>
  )
}
