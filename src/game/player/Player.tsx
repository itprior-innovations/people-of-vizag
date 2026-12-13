'use client'

import * as THREE from 'three'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { BOUNDS } from '../layout'
import { RUN, WALK } from '@shared/net/config'
import { active, snapLand } from '../districts/active'
import { useGame } from '../store'
import { Avatar, type AvatarState } from '../characters/Avatar'
import { residentsMounted } from '../people/Person'
import { camRef, installInput, keys, look, pendingMove, stick } from './input'
import { rayDistance, resolveCircle } from './collision'
import { bodies, player, resolveBodies } from '../people/bodies'
import { findPath } from '../nav'
import { route } from '../tracking'
import { useDirectory } from '../people/directory'
import { stepsFor, useOnboarding } from '../onboarding'
import { useAccess } from '../access'
import { DraftPlate } from '../hud/DraftPlate'
import { MyStatusBubble } from '../hud/MyStatusBubble'
import { footstep } from '../audio/footsteps'
import { ride } from '../ride'
import { renderStats } from '../stats'
import { onMap, requestFix, fixToWorld } from './locate'

const RADIUS = 0.38
const spawnOf = () => new THREE.Vector3(active.def.spawn.x, 0, active.def.spawn.z)

/**
 * One location ask, on open, through the browser's own prompt. A fix inside the mapped part of the
 * city stands the player on the nearest walkable point to it; anything else leaves the district's
 * spawn alone. Refusal is a normal path here: nothing is shown, nothing is retried, the walk goes on.
 */
function useLocateOnce() {
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    requestFix((lat, lon) => {
      if (!onMap(lat, lon)) return
      const p = fixToWorld(lat, lon)
      const [sx, sz] = snapLand(p.x, p.z, 1.2)
      // no walkable ground near the fix: a beach, a rooftop, a plot with no street. Stay at spawn.
      if (Math.hypot(sx - p.x, sz - p.z) > 45) return
      pendingMove.on = true
      pendingMove.x = sx
      pendingMove.z = sz
    })
  }, [])
}
const TALK_RANGE = 2.7
// QA-only showcase camera: &cam=x,y,z,tx,ty,tz
const camPin =
  typeof window !== 'undefined'
    ? (new URLSearchParams(window.location.search).get('cam')?.split(',').map(Number) ?? null)
    : null
// QA-only look direction on load: &yaw=deg&pitch=deg. Pointer lock never engages for a
// synthetic mouse move, so a tester who needs to face a chosen thing has no other way in.
// QA-only refusal log: &refuse=1 records, every frame, which test took the movement away
// and the colliders the capsule is touching, readable as window.__refuse on the live page.
const qaTrace = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('refuse') === '1'
const qaAutoWalkRaw = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('autowalk') : null
// QA-only: &ringlog=1 records every frame's ghost-ring projection, so a marker that stops updating
// can be told apart from one that is projected to the wrong place.
// QA: &title=people frames the opening shot on the promenade where the residents walk, so the
// proposal can be photographed beside the current framing before anything ships.
const TITLE_PEOPLE =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('title') !== 'orbit' : true
/** Seconds the opening shot holds on the promenade before it eases into the orbit. &hold=N lengthens
 *  it for photography, because the capture rig only reaches the scene 17-20 s after load. */
const TITLE_HOLD =
  typeof window !== 'undefined'
    ? Number(new URLSearchParams(window.location.search).get('hold') || 12) || 12
    : 12


const qaCut = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('cut')
const qaNoBlob = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).has('noblob') : false
const qaAutoWalk = qaAutoWalkRaw !== null
// &autowalk=x,z steers toward a world point instead of walking into whatever is straight ahead.
// A straight line into a diagonal wall is not a walk: a player steers, and so must the harness.
const qaAutoWalkTo = (() => {
  if (!qaAutoWalkRaw || qaAutoWalkRaw === '1') return null
  const [x, z] = qaAutoWalkRaw.split(',').map(Number)
  return Number.isFinite(x) && Number.isFinite(z) ? { x, z } : null
})()
const qaLook =
  typeof window !== 'undefined'
    ? (() => {
        const q = new URLSearchParams(window.location.search)
        const y = q.get('yaw')
        const pt = q.get('pitch')
        if (y === null && pt === null) return null
        return {
          yaw: y === null ? null : (Number(y) * Math.PI) / 180,
          pitch: pt === null ? null : (Number(pt) * Math.PI) / 180,
        }
      })()
    : null
/**
 * QA pose: ?pose=x,z,yawDeg stands the player at world x,z in the district's own frame and points
 * the camera along yawDeg, with no mouse at all.
 *
 * This exists because a software rasteriser draws at about 1 FPS, and dragging a camera at 1 FPS
 * produces identical frames, so a tester cannot look around to frame a shot. One parameter, one
 * deterministic frame, every district.
 */
const qaPose = (() => {
  if (typeof window === 'undefined') return null
  const raw = new URLSearchParams(window.location.search).get('pose')
  if (!raw) return null
  const [x, z, yawDeg, pitchDeg] = raw.split(',').map(Number)
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(yawDeg)) return null
  return { x, z, yaw: (yawDeg * Math.PI) / 180, pitch: Number.isFinite(pitchDeg) ? (pitchDeg * Math.PI) / 180 : 0 }
})()

const ARRIVE = 2.3
const FLY = 2.4 // seconds: camera arcs over the city to them
const HOLD = 1.6 // seconds: camera holds on them
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

const damp = (a: number, b: number, rate: number, dt: number) => THREE.MathUtils.lerp(a, b, 1 - Math.exp(-rate * dt))
function dampAngle(a: number, b: number, rate: number, dt: number) {
  let d = b - a
  while (d > Math.PI) d -= Math.PI * 2
  while (d < -Math.PI) d += Math.PI * 2
  return a + d * (1 - Math.exp(-rate * dt))
}

/** Is this point inside a solid collider? Used to keep the camera out of geometry. */
function insideSolid(x: number, y: number, z: number, pad = 0.35) {
  for (const b of active.def.colliders) {
    if (x > b.min[0] - pad && x < b.max[0] + pad && z > b.min[2] - pad && z < b.max[2] + pad && y > b.min[1] - pad && y < b.max[1] + pad) return true
  }
  return false
}

const TRACE: Record<string, unknown>[] = []
let traceOn = false
if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('refuse') === '1') {
  ;(window as unknown as { __refuse?: unknown }).__refuse = TRACE
}

/** Every collider the player's capsule overlaps at a point, with the tag that made it. */
function contactsAt(x: number, z: number, r: number, y = 0) {
  const out: { tag: string; min: number[]; max: number[]; push: number }[] = []
  for (const b of active.def.colliders) {
    if (b.min[1] > y + 1.6 || b.max[1] < y + 0.3) continue
    const cx = Math.min(Math.max(x, b.min[0]), b.max[0])
    const cz = Math.min(Math.max(z, b.min[2]), b.max[2])
    const d = Math.hypot(x - cx, z - cz)
    if (d >= r) continue
    out.push({ tag: b.tag ?? 'untagged', min: b.min.map((n) => +n.toFixed(1)), max: b.max.map((n) => +n.toFixed(1)), push: +(r - d).toFixed(3) })
  }
  return out
}

// Scratch for the QA body check, allocated once: the frame loop must not allocate.
const selfBody = new THREE.Vector3()
const selfCam = new THREE.Vector3()

export function Player() {
  // The crowd the opening shot found, so the orbit can keep framing people after the hold ends.
  const titleTarget = useRef<{ x: number; z: number; y: number } | null>(null)
  const titlePeopleAt = useRef<number | null>(null)
  const root = useRef<THREE.Group>(null!)
  const avatarHide = useRef<THREE.Group>(null)
  const avatarFade = useRef(1)
  // One owner: the HUD and the render loop both read the store's camera mode.
  const blob = useRef<THREE.Mesh>(null)
  const frameN = useRef(0)
  const clear = useRef(99)
  const culled = useRef<THREE.Object3D[]>([])
  const occ = useRef<{ n: number; d: number | null; name: string; posY?: number; groundY?: number; camY?: number }>({ n: 0, d: null, name: '' })
  const rc = useMemo(() => new THREE.Raycaster(), [])
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const scene = useThree((s) => s.scene)
  const gl = useThree((s) => s.gl)
  useLocateOnce()
  useEffect(() => {
    camRef.current = camera
  }, [camera])
  const phase = useGame((s) => s.phase)
  const me = useDirectory((s) => s.me)
  const draftCharacter = useOnboarding((s) => s.draft.character)
  const step = useOnboarding((s) => s.step)
  const gateStage = useAccess((s) => s.stage)
  const gatePath = useAccess((s) => s.path)
  // Guests are invisible; members are themselves. While becoming visible, your ghost waits
  // behind the gate (and the email step) and you take shape from "pick your look" onward.
  const shaping = !!me || (gateStage === 'steps' && stepsFor(gatePath)[step] !== 'email')
  const characterId = phase === 'create' && shaping ? draftCharacter : me ? me.character : 'invisible'
  const charRef = useRef(characterId)
  charRef.current = characterId
  const avatar = useRef<AvatarState>({ mode: 'idle', speed: 0, waveUntil: 0 })

  const st = useRef({
    pos: spawnOf(),
    district: '',
    vel: new THREE.Vector3(),
    facing: Math.PI,
    camPos: (() => { const p = spawnOf(); return new THREE.Vector3(p.x - Math.sin(0) * 4.2, 2.2, p.z - Math.cos(0) * 4.2) })(),
    flyFrom: new THREE.Vector3(),
    lastDry: new THREE.Vector3(),
    flyLook: new THREE.Vector3(),
    stage: null as string | null,
    phase: '' as string,
    manual: false,
    repathT: 0,
    // The camera's starting look point. This was the world origin, 500 m from the beach spawn, so the
    // first frames of the page pointed across the whole city: 11,475 of 14,054 meshes passed the
    // frustum, 545 draw calls, and a program compiled for every material in it. Starting on the spawn
    // itself means the first frame looks at the street the visitor is standing in, which is what the
    // settled camera does a few frames later (515 meshes, 84 calls).
    lookAt: new THREE.Vector3(spawnOf().x, 1.5, spawnOf().z),
    landmarkT: 0,
    initialised: false,
  })

  useEffect(() => installInput(), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyT' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      useGame.getState().toggleView()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    player.pos = st.current.pos
    return () => {
      player.pos = null
    }
  }, [])

  // Dev-only hook for scripted screenshots / debugging.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    ;(window as unknown as { __dob?: unknown }).__dob = {
      scene: () => scene,
      gl: () => gl,
      pos: () => st.current.pos.toArray().map((n) => +n.toFixed(2)),
      contacts: (x: number, z: number, r = RADIUS) => contactsAt(x, z, r),
      colliderCount: () => active.def.colliders.length,
      colliderTags: () => {
        const m: Record<string, number> = {}
        for (const b of active.def.colliders) m[b.tag ?? 'untagged'] = (m[b.tag ?? 'untagged'] ?? 0) + 1
        return m
      },
      blockedAt: (x: number, z: number) => !!active.def.blocked?.(x, z),
      groundAt: (x: number, z: number) => +active.def.ground(x, z).toFixed(2),
      traceStart: () => {
        TRACE.length = 0
        traceOn = true
        return TRACE.length
      },
      traceStop: () => {
        traceOn = false
        return TRACE.length
      },
      trace: () => TRACE,
      look: () => ({ yaw: +look.yaw.toFixed(3), pitch: +look.pitch.toFixed(3) }),
      teleport: (x: number, z: number, yaw: number, pitch = 0.22) => {
        st.current.pos.set(x, 0, z)
        look.yaw = yaw
        look.pitch = pitch
      },
    }
  }, [])

  const v = useMemo(
    () => ({
      fwd: new THREE.Vector3(),
      right: new THREE.Vector3(),
      wish: new THREE.Vector3(),
      target: new THREE.Vector3(),
      head: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      goal: new THREE.Vector3(),
      face: new THREE.Vector3(),
      mid: new THREE.Vector3(),
      p: new THREE.Vector3(),
      ring: new THREE.Vector3(),
    }),
    [],
  )

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.1)
    const s = st.current
    if (pendingMove.on) {
      // A HUD move lands whole: place the body, face it, snap the camera, and let this frame draw
      // without running collision against a position nothing walked to.
      pendingMove.on = false
      // Already snapped to walkable ground by the caller: snapping again here moved the body a
      // further 26 m down the street when the first answer was a metre from a wall.
      const mx = pendingMove.x
      const mz = pendingMove.z
      s.pos.set(mx, active.def.ground(mx, mz), mz)
      s.vel.set(0, 0, 0)
      if (pendingMove.yaw != null) look.yaw = pendingMove.yaw
      if (pendingMove.pitch != null) look.pitch = pendingMove.pitch
      pendingMove.yaw = null
      pendingMove.pitch = null
      s.camPos.set(mx, active.def.ground(mx, mz) + 2.2, mz)
      s.lookAt.set(mx - Math.sin(look.yaw) * 6, active.def.ground(mx, mz) + 1.6, mz - Math.cos(look.yaw) * 6)
      camera.position.copy(s.camPos)
      camera.lookAt(s.lookAt)
      return
    }
    if (avatarHide.current) avatarHide.current.visible = !ride.mounted
    const game = useGame.getState()
    const talking = game.openId ? bodies.get(game.openId) : undefined
    const tracking = game.trackId ? bodies.get(game.trackId) : undefined
    const stage = tracking ? game.trackStage : null
    const cinematic = stage === 'fly' || stage === 'hold'
    // QA: which camera branch is actually driving this frame, and what the sequence thinks its clock
    // is. A parameter that nothing reads looks exactly like a parameter that works until you print it.
    ;(window as unknown as { __camWhy?: unknown }).__camWhy = {
      phase: game.phase,
      stage,
      stageT: +((performance.now() - game.trackT0) / 1000).toFixed(2),
      hold: +TITLE_HOLD,
      holdLeft: titlePeopleAt.current === null ? null : 'set',
      cinematic,
      // The goal the branch wrote this frame vs what the camera actually is. If the goal stays on the
      // promenade while the camera lifts, something later in the loop is writing the camera.
      goal: [+s.camPos.x.toFixed(1), +s.camPos.y.toFixed(1), +s.camPos.z.toFixed(1)],
      look: [+s.lookAt.x.toFixed(1), +s.lookAt.y.toFixed(1), +s.lookAt.z.toFixed(1)],
      cam: [+camera.position.x.toFixed(1), +camera.position.y.toFixed(1), +camera.position.z.toFixed(1)],
    }
    const play = game.phase === 'play' && !talking && !game.searchOpen && !game.paused && !cinematic && !game.portalOpen && !game.travel
    const select = game.phase === 'create'
    if (game.district !== s.district) {
      // arrived in a district: step out of its portal (or start at its spawn)
      const first = s.district === '' || !game.travel
      const p = first ? active.def.spawn : active.def.arrival
      s.pos.set(p.x, active.def.ground(p.x, p.z), p.z)
      s.vel.set(0, 0, 0)
      s.facing = p.face
      if (first) {
        look.yaw = p.face + Math.PI
        look.pitch = 0.2
        if (qaLook?.yaw != null) look.yaw = qaLook.yaw
        if (qaLook?.pitch != null) look.pitch = qaLook.pitch
      }
      if (qaPose) {
        // A pose beats everything else: exact position, exact heading, camera snapped with the body.
        s.pos.set(qaPose.x, active.def.ground(qaPose.x, qaPose.z), qaPose.z)
        s.vel.set(0, 0, 0)
        // pose takes the direction you LOOK. The camera sits behind the head along
        // (sin yaw, cos yaw) and looks back at it, so the view direction is the negative of that:
        // a look heading is the player yaw plus half a turn. Without this the pose aims backwards,
        // which is exactly how a pose frame ends up facing away from the thing it named.
        look.yaw = qaPose.yaw + Math.PI
        look.pitch = qaPose.pitch
        s.camPos.set(qaPose.x, 1.7, qaPose.z)
      }
      if (!first) {
        look.yaw = p.face + Math.PI
        look.pitch = 0.18
        s.camPos.set(p.x - Math.sin(p.face) * 4.2, 2.2, p.z - Math.cos(p.face) * 4.2)
        s.lookAt.set(p.x, 1.5, p.z)
      }
      route.path = []
      s.district = game.district
    }
    if (game.phase !== s.phase) {
      // Point the entry camera down Beach Road toward the residents, without changing the
      // sweep, walking spawn, district transfers, or an explicit QA pose.
      if (game.phase === 'play' && (s.phase === 'intro' || s.phase === '') && game.district === 'rkbeach' && !qaLook && !qaPose) {
        look.yaw = -1.42
        look.pitch = 0.16
      }
      // character creation always happens on the home street, facing the camera
      if (select) {
        s.pos.copy(spawnOf())
        s.vel.set(0, 0, 0)
      }
      s.phase = game.phase
    }
    const stageT = (performance.now() - game.trackT0) / 1000
    if (stage !== s.stage) {
      s.stage = stage
      s.manual = false
      s.repathT = 0
      if (stage === 'fly') {
        s.flyFrom.copy(s.camPos)
        s.flyLook.copy(s.lookAt)
      }
    }
    if (!tracking && game.trackId) game.stopTracking()

    // --- movement --------------------------------------------------------
    let ix = 0
    let iz = 0
    if (play) {
      if (keys.KeyW || keys.ArrowUp) iz += 1
      if (keys.KeyS || keys.ArrowDown) iz -= 1
      if (keys.KeyD || keys.ArrowRight) ix += 1
      if (keys.KeyA || keys.ArrowLeft) ix -= 1
    }
    if (play && (stick.x || stick.y)) {
      ix += stick.x
      iz += stick.y
    }
    let running = play && (keys.ShiftLeft || keys.ShiftRight || stick.run)
    const yaw = look.yaw
    v.fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw))
    v.right.set(Math.cos(yaw), 0, -Math.sin(yaw))
    v.wish.set(0, 0, 0).addScaledVector(v.fwd, iz).addScaledVector(v.right, ix)
    if (ix || iz) s.manual = true // WASD takes over from auto-travel

    // --- auto-travel to the tracked person --------------------------------
    if (tracking && stage === 'walk') {
      const dTarget = Math.hypot(tracking.x - s.pos.x, tracking.z - s.pos.z)
      if (dTarget < ARRIVE) {
        game.setTrackStage('found')
        route.path = []
      } else {
        s.repathT -= dt
        if (s.repathT <= 0 || !route.path.length) {
          s.repathT = 1.2
          route.path = findPath(s.pos.x, s.pos.z, tracking.x, tracking.z) ?? []
        }
        // drop waypoints we've reached
        while (route.path.length > 1 && Math.hypot(route.path[1][0] - s.pos.x, route.path[1][1] - s.pos.z) < 0.7) route.path.shift()
        route.path[0] = [s.pos.x, s.pos.z]
        if (play && !s.manual && route.path.length > 1) {
          const [nx, nz] = route.path[1]
          v.wish.set(nx - s.pos.x, 0, nz - s.pos.z)
          running = true
          // ease the camera round behind the direction of travel
          look.yaw = dampAngle(look.yaw, Math.atan2(-v.wish.x, -v.wish.z), 2.2, dt)
        }
      }
    } else if (stage !== 'walk' && route.path.length) route.path = []
    if (stage === 'found' && stageT > 2.2) game.stopTracking()

    // QA-only auto-walk: &autowalk=1 makes the player walk straight ahead every frame.
    // It exercises the real movement and collision code without the pointer lock, which a
    // synthetic browser never gets. Geometry evidence only, never evidence that input works.
    if (qaAutoWalk && play && !ride.mounted) {
      if (qaAutoWalkTo) {
        const dx = qaAutoWalkTo.x - s.pos.x
        const dz = qaAutoWalkTo.z - s.pos.z
        const d = Math.hypot(dx, dz)
        if (d > 1.2) v.wish.set(dx / d, 0, dz / d)
        else v.wish.set(0, 0, 0)
      } else v.wish.set(-Math.sin(look.yaw), 0, -Math.cos(look.yaw))
    }
    const moving = v.wish.lengthSq() > 0
    // --- dev refusal trace: which test, if any, took the movement away ------
    const preX = s.pos.x
    const preZ = s.pos.z
    let wishX = 0
    let wishZ = 0
    let freeX = preX
    let freeZ = preZ
    let bodyX = preX
    let bodyZ = preZ
    let circX = preX
    let circZ = preZ
    // analog stick: a gentle push walks slowly (keyboard is always full speed)
    const analog = !running && (stick.x || stick.y) ? Math.min(1, Math.hypot(stick.x, stick.y)) : 1
    if (ride.mounted) {
      // --- ride: kinematic arcade layer (GTA-style: fake response, real weight) ---
      const car = ride.kind === 'car'
      const fwdIn = (keys.KeyW || keys.ArrowUp ? 1 : 0) + Math.max(0, stick.y)
      const backIn = (keys.KeyS || keys.ArrowDown ? 1 : 0) + Math.max(0, -stick.y)
      const steerIn = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x
      const boost = keys.ShiftLeft || keys.ShiftRight || stick.run
      const vmax = boost ? (car ? 27 : 21) : car ? 19 : 15
      // throttle accelerates; opposing input is a brake; always light drag
      if (fwdIn > 0) ride.v += (ride.v < 0 ? 14 : car ? 9 : 8) * fwdIn * dt
      if (backIn > 0) ride.v -= (ride.v > 0 ? (car ? 17 : 14) : car ? 5.5 : 5) * backIn * dt
      ride.v *= Math.exp(-(car ? 0.32 : 0.45) * dt)
      ride.v = THREE.MathUtils.clamp(ride.v, car ? -5.5 : -4, vmax)
      if (Math.abs(ride.v) < 0.02 && !fwdIn && !backIn) ride.v = 0
      // speed-sensitive steering: full lock at walking pace, gentle at speed; no turn at a standstill
      const yawRate = ((car ? 2.2 : 2.6) / (1 + Math.abs(ride.v) * (car ? 0.14 : 0.16))) * Math.min(Math.abs(ride.v) / 3, 1)
      ride.h += steerIn * yawRate * (ride.v >= 0 ? 1 : -1) * dt
      s.vel.set(Math.sin(ride.h) * ride.v, 0, Math.cos(ride.h) * ride.v)
      s.pos.addScaledVector(s.vel, dt)
      // vehicles hit walls: a hard stop reads as a crash, a scrape just slows you
      const ox = s.pos.x
      const oz = s.pos.z
      resolveCircle(s.pos, car ? 1.25 : 0.7)
      const pushed = Math.hypot(s.pos.x - ox, s.pos.z - oz)
      if (pushed > 0.4) ride.v *= 0.25
      else if (pushed > 0.02) ride.v *= 0.9
      s.facing = ride.h
      // chase cam settles behind the vehicle (soft, mouse/touch can fight it)
      look.yaw = dampAngle(look.yaw, ride.h + Math.PI, 2.5, dt)
      s.manual = true
    } else {
    if (moving) v.wish.normalize()
    v.target.copy(v.wish).multiplyScalar((running ? RUN : WALK) * analog)
    wishX = v.target.x
    wishZ = v.target.z
    s.vel.lerp(v.target, 1 - Math.exp(-(moving ? 9 : 12) * dt))
    s.pos.addScaledVector(s.vel, dt)
    freeX = s.pos.x
    freeZ = s.pos.z
    resolveBodies(s.pos, RADIUS, v.wish.x, v.wish.z)
    bodyX = s.pos.x
    bodyZ = s.pos.z
    resolveCircle(s.pos, RADIUS)
    circX = s.pos.x
    circZ = s.pos.z
    }
    // never into open water: slide back to the last dry position
    let waterRefused = false
    let dryRefused = false
    if (active.def.blocked?.(s.pos.x, s.pos.z)) {
      dryRefused = !(s.lastDry.lengthSq() > 0 && !active.def.blocked(s.lastDry.x, s.lastDry.z))
      if (s.lastDry.lengthSq() > 0 && !active.def.blocked(s.lastDry.x, s.lastDry.z)) {
        s.pos.x = s.lastDry.x
        s.pos.z = s.lastDry.z
        s.vel.set(0, 0, 0)
        waterRefused = true
      }
    } else s.lastDry.set(s.pos.x, 0, s.pos.z)
    const bb = (active.def as { bbox?: [number, number, number, number] }).bbox
    const preClampX = s.pos.x
    const preClampZ = s.pos.z
    s.pos.x = THREE.MathUtils.clamp(s.pos.x, bb ? bb[0] : -BOUNDS, bb ? bb[1] : BOUNDS)
    s.pos.z = THREE.MathUtils.clamp(s.pos.z, bb ? bb[2] : -BOUNDS, bb ? bb[3] : BOUNDS)
    const clampX = +(s.pos.x - preClampX).toFixed(3)
    const clampZ = +(s.pos.z - preClampZ).toFixed(3)
    if ((traceOn || qaTrace) && !ride.mounted) {
      const hit = contactsAt(s.pos.x, s.pos.z, RADIUS)
      TRACE.push({
        t: +(performance.now() / 1000).toFixed(2),
        from: [+preX.toFixed(2), +preZ.toFixed(2)],
        wish: [+wishX.toFixed(2), +wishZ.toFixed(2)],
        free: [+freeX.toFixed(2), +freeZ.toFixed(2)],
        bodies: [+(bodyX - freeX).toFixed(3), +(bodyZ - freeZ).toFixed(3)],
        circle: [+(circX - bodyX).toFixed(3), +(circZ - bodyZ).toFixed(3)],
        waterRefused,
        dryRefused,
        clamp: [clampX, clampZ],
        to: [+s.pos.x.toFixed(2), +s.pos.z.toFixed(2)],
        contacts: hit.map((c) => c.tag),
      })
      if (TRACE.length > 900) TRACE.shift()
    }
    s.pos.y = damp(s.pos.y, active.def.ground(s.pos.x, s.pos.z), 20, dt)

    const speed = Math.hypot(s.vel.x, s.vel.z)
    const since = (performance.now() - game.enteredAt) / 1000
    if (ride.mounted) s.facing = ride.h
    else if (speed > 0.15) s.facing = dampAngle(s.facing, Math.atan2(s.vel.x, s.vel.z), 12, dt)
    else if (talking) s.facing = dampAngle(s.facing, Math.atan2(talking.x - s.pos.x, talking.z - s.pos.z), 8, dt)
    else if (select) s.facing = dampAngle(s.facing, 0, 5, dt) // face the camera on the select screen
    else if (play && since < 1.6) s.facing = dampAngle(s.facing, Math.PI + yaw, 5, dt) // turn to face the street
    root.current.position.copy(s.pos)
    root.current.rotation.y = s.facing

    // --- animation -------------------------------------------------------
    avatar.current.speed = speed
    avatar.current.mode = speed < 0.35 ? 'idle' : speed < 4.6 ? 'walk' : 'run'
    player.facing = s.facing
    player.anim = avatar.current.mode

    // --- camera ----------------------------------------------------------
    const t = state.clock.elapsedTime
    if (cinematic && tracking) {
      // the locate shot: lift off, arc over the rooftops, land on them
      v.face.set(tracking.x - s.pos.x, 0, tracking.z - s.pos.z)
      const dist = v.face.length()
      v.face.normalize()
      v.goal.set(tracking.x - v.face.x * 6.5, tracking.y + 3.6, tracking.z - v.face.z * 6.5)
      v.head.set(tracking.x, tracking.y + 1.3, tracking.z)
      if (stage === 'fly') {
        const k = ease(Math.min(1, stageT / FLY))
        v.mid.addVectors(s.flyFrom, v.goal).multiplyScalar(0.5)
        v.mid.y += 14 + dist * 0.3
        // quadratic bezier from, mid, goal
        v.p.copy(s.flyFrom).multiplyScalar((1 - k) * (1 - k)).addScaledVector(v.mid, 2 * (1 - k) * k).addScaledVector(v.goal, k * k)
        s.camPos.copy(v.p)
        s.lookAt.lerpVectors(s.flyLook, v.head, ease(Math.min(1, stageT / (FLY * 0.6))))
        if (stageT > FLY) game.setTrackStage('hold')
      } else {
        const a = stageT * 0.25
        v.p.set(v.goal.x - tracking.x, 0, v.goal.z - tracking.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, a)
        s.camPos.set(tracking.x + v.p.x, v.goal.y, tracking.z + v.p.z)
        s.lookAt.copy(v.head)
        if (stageT > HOLD) game.setTrackStage('walk')
      }
      camera.fov = damp(camera.fov, 50, 3, dt)
      camera.updateProjectionMatrix()
    } else if (talking) {
      // conversation framing: them on the left third, profile panel on the right
      v.face.set(s.pos.x - talking.x, 0, s.pos.z - talking.z).normalize()
      const rx = v.face.z
      const rz = -v.face.x
      // camera swings out to the side so you step out of the shot (under the panel)
      if (camera.aspect < 1) {
        // portrait phone: the profile is a bottom sheet — centre them in the top third
        // (camera swings off to the side so you don't stand between it and them)
        v.goal.set(talking.x + v.face.x * 6.2 - rx * 3.4, talking.y + 2.4, talking.z + v.face.z * 6.2 - rz * 3.4)
        v.head.set(talking.x - rx * 0.3, talking.y - 0.8, talking.z - rz * 0.3)
      } else {
        v.goal.set(talking.x + v.face.x * 3.5 - rx * 1.8, talking.y + 1.5, talking.z + v.face.z * 3.5 - rz * 1.8)
        v.head.set(talking.x + rx * 0.8, talking.y + 1.1, talking.z + rz * 0.8)
      }
      s.camPos.lerp(v.goal, 1 - Math.exp(-4 * dt))
      s.lookAt.lerp(v.head, 1 - Math.exp(-5 * dt))
      camera.fov = damp(camera.fov, 46, 4, dt)
      camera.updateProjectionMatrix()
    } else if (select) {
      // character-select framing: hero on the right, junction + metro behind
      // pulled back enough that your live nameplate preview fits in frame
      if (camera.aspect < 1) {
        // portrait phone: the creator is a bottom sheet — frame the character in the top half
        v.goal.set(s.pos.x, s.pos.y + 2.3, s.pos.z + 6.4)
        v.head.set(s.pos.x, s.pos.y - 0.55, s.pos.z)
      } else {
        v.goal.set(s.pos.x - 0.45, s.pos.y + 1.45, s.pos.z + 5.6)
        v.head.set(s.pos.x - 1.45, s.pos.y + 1.25, s.pos.z)
      }
      s.camPos.lerp(v.goal, 1 - Math.exp(-3 * dt))
      s.lookAt.lerp(v.head, 1 - Math.exp(-4 * dt))
      camera.fov = damp(camera.fov, 42, 3, dt)
      camera.updateProjectionMatrix()
    } else if (game.phase === 'intro') {
      const a = t * 0.05 + 0.5
      const [ox, oy, oz] = active.def.orbit
      // The hold starts when the first resident exists, not at t=0: the character models are fetched
      // after the first frames, so a hold measured from zero spent its whole window on a street with
      // nobody in it, which is why the opening framed shopfronts.
      // Wait for real character models, not just for bodies: the scene has positions before the GLBs
      // arrive, and a hold started on positions photographs loading capsules.
      // The shot waits for mounted residents, not for their positions: positions come from the
      // district data at once, components mount when the street is ready, and a hold started on
      // positions photographed an empty promenade with only the player in it.
      if (bodies.size > 0 && residentsMounted.n >= 2 && titlePeopleAt.current === null) titlePeopleAt.current = t
      const holdLeft = titlePeopleAt.current === null ? 0 : t - titlePeopleAt.current
      if (TITLE_PEOPLE && titlePeopleAt.current !== null && holdLeft < TITLE_HOLD) {
        // The city's promise is people, and the opening shot was of empty sand. For the first three
        // seconds the same camera holds on the promenade where the residents actually walk, low
        // enough that they read as people rather than as dots; then it eases into the orbit that was
        // already there. Nothing else about the title screen changes.
        // The shot is the place, not the routine: stand back ALONG the promenade from the nearest
        // resident and look down the footpath, so the frame carries the bay, the railing and the
        // palms with people in it. The first attempt stood across the street and photographed a
        // shopfront and blank sky.
        const sp = active.def.spawn
        // Prefer a resident on the SEA side of the road: the promise on this screen is the beach, and
        // the residents' usual spots are on the inland footpath, so the nearest body is usually the
        // shop row. Ask the district which side is water rather than assuming a sign.
        let tx = sp.x
        let tz = sp.z
        let best = -1
        let bestSea = Infinity
        let seaX = 0
        let seaZ = 0
        for (const [id, b] of bodies) {
          if (id === 'portal') continue
          const d = Math.hypot(b.x - sp.x, b.z - sp.z)
          const [tanX, tanZ] = active.def.tangent ? active.def.tangent(b.x, b.z) : [1, 0]
          const isSea = !!active.def.water?.(b.x - tanZ * 30, b.z + tanX * 30) || !!active.def.water?.(b.x + tanZ * 30, b.z - tanX * 30)
          if (isSea && d < bestSea) {
            bestSea = d
            seaX = b.x
            seaZ = b.z
          }
          // The shot is people, so frame the busiest spot rather than the nearest body: the opening
          // was of empty sand because the nearest resident stood alone behind the camera line. Count
          // the neighbours within 15 m and take the densest cluster, nearest the spawn on a tie.
          let crowd = 0
          let cx = b.x
          let cz = b.z
          let n = 1
          for (const [, o] of bodies) {
            if (o === b) continue
            if (Math.hypot(o.x - b.x, o.z - b.z) < 15) {
              crowd++
              cx += o.x
              cz += o.z
              n++
            }
          }
          if (crowd > best || (crowd === best && d < bestSea)) {
            best = crowd
            bestSea = d
            // Aim at the middle of the group, not at one body: the frame should carry the people
            // standing together, which is the thing the screen is promising.
            tx = cx / n
            tz = cz / n
          }
        }
        // No sea-side override: it walked the camera onto the sand beside the submarine, which is
        // how the title screen came to open on empty beach with nobody in frame.
        // Along the street at the resident: the district answers with its own road direction.
        const [tangentX, tangentZ] = active.def.tangent ? active.def.tangent(tx, tz) : [1, 0]
        // Which way along the road leads back toward the spawn: stand there, so the resident is
        // walking away from us down the promenade rather than across the frame.
        // Compose the opening on the landmark: the mission's first landmark is the submarine, and a
        // portrait phone sees only about 22 degrees horizontally, so "somewhere on the promenade" is
        // not enough. Stand on the far side of the residents FROM the submarine and look back at them,
        // which puts the residents in the foreground and the submarine on the horizon behind them.
        // With a 22 degree cone, aiming 22 degrees off the landmark is the same as aiming at nothing.
        const subX = active.def.guide && active.def.guide.length ? active.def.guide[active.def.guide.length - 1].x : null
        const subZ = active.def.guide && active.def.guide.length ? active.def.guide[active.def.guide.length - 1].z : null
        let backX = tangentX
        let backZ = tangentZ
        if (subX !== null && subZ !== null) {
          const lx = subX - tx
          const lz = subZ - tz
          const ll = Math.hypot(lx, lz) || 1
          backX = -lx / ll
          backZ = -lz / ll
        } else {
          const towardSpawn = (sp.x - tx) * tangentX + (sp.z - tz) * tangentZ > 0 ? 1 : -1
          backX = tangentX * towardSpawn
          backZ = tangentZ * towardSpawn
        }
        // Sea side is the normal that points away from the road's inland side; pick it by asking the
        // district which side is water, so the bay sits in the frame instead of the shop row.
        const nx = -backZ
        const nz = backX
        const seaSign = active.def.water && active.def.water(tx + nx * 40, tz + nz * 40) ? 1 : -1
        const gy = active.def.ground(tx, tz)
        const drift = Math.sin(t * 0.35) * 1.1
        // Stand back ALONG the promenade and a little to the sea side of the resident, looking at
        // their chest. A phone held upright sees a much narrower cone than a laptop, so the same
        // camera cuts the resident off at the left edge and leaves a sliver of sea; in portrait we
        // stand further back, further sea-side and aim less seaward, which puts the resident fully
        // in frame with the bay behind him. Both numbers were read off frames at 390x844 and 1280x800.
        const portrait = camera.aspect < 1
        // `&tune=back,side,aim` overrides the stand-off so a frame can be tried without a rebuild.
        // Only a present &tune sets an override. `('' ).split(',').map(Number)` is [0], so every
        // absent tune was read as "stand exactly at the resident": the camera sat on the body and the
        // landscape opening photographed the submarine hull with nobody in frame.
        const tuneRaw = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tune') : null
        const tune = tuneRaw ? tuneRaw.split(',').map(Number) : []
        const [tb, ts, ta] = tune
        // Close enough that the nearest resident reads as a person with a face and a posture rather
        // than a body at mid distance: at 9.5 m he was a silhouette and the plates above him had
        // nobody visible under them.
        const back = Number.isFinite(tb) ? tb : portrait ? 4.6 : 6.0
        // Composing on the landmark leaves no room for the sea-side shift: a 2.6 m sideways step moved
        // the aim 14 degrees off the submarine's bearing, which in a 22 degree portrait cone is the
        // difference between the landmark being in the frame and not being in it at all.
        const side = Number.isFinite(ts) ? ts : portrait ? 0.8 : 0.6
        const aimSide = Number.isFinite(ta) ? ta : portrait ? 0.0 : 0.4
        // An upright phone at 50 deg vertical sees about 25 deg across, which cropped the resident off
        // the left edge and left a sliver of bay. Widen the lens in portrait so the same shot keeps
        // both the person and the water, and let the fov ease back as the orbit takes over.
        camera.fov = damp(camera.fov, portrait ? 74 : 50, 3, dt)
        camera.updateProjectionMatrix()
        v.goal.set(
          tx + backX * back + nx * seaSign * side + Math.sin(drift) * 0.8,
          gy + 1.7,
          tz + backZ * back + nz * seaSign * side + Math.cos(drift) * 0.8,
        )
        v.head.set(tx + nx * seaSign * aimSide + Math.sin(drift) * 0.5, gy + 1.2, tz + nz * seaSign * aimSide + Math.cos(drift) * 0.5)
        // QA: &shotdebug=1 reports where the residents are, which cluster the shot picked and where
        // the camera stands. The landscape opening framed the submarine and no people, and guessing
        // at the offset was not going to settle whether that is a camera problem or a placement one.
        titleTarget.current = { x: tx, z: tz, y: gy }
        if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shotdebug')) {
          ;(window as unknown as { __shot?: unknown }).__shot = {
            bodies: [...bodies.values()].map((b) => [+b.x.toFixed(1), +b.z.toFixed(1)]),
            target: [+tx.toFixed(1), +tz.toFixed(1)],
            cam: [+v.goal.x.toFixed(1), +v.goal.y.toFixed(1), +v.goal.z.toFixed(1)],
            back,
            side,
            seaSign,
            portrait,
            spawn: [+sp.x.toFixed(1), +sp.z.toFixed(1)],
          }
        }
      } else {
        // The orbit is the opening frame on a phone as well as a laptop, and a phone held upright
        // crops the sides: at 42 m the submarine fills the right half of a 390-wide screen and the
        // beach, the palms and the city are outside the frame. Portrait stands further out and
        // higher so the same subject sits in a composition instead of in a crop.
        // Lower and closer than it was (34 m up in portrait, looking down on sand and the submarine):
        // the first screen has to show people, not scenery, and from 34 m twelve residents flatten
        // into one band. At 15 m the beach, the promenade and the people on it stay in frame.
        const portraitOrbit = camera.aspect < 1
        const R = portraitOrbit ? 48 : 30
        const H = portraitOrbit ? 15 : 12
        // Orbit the crowd the opening shot found, not the submarine: the submarine is scenery, and a
        // landing that drifts away from the people is the first-screen fault again with a slow pan.
        const tt = titleTarget.current
        const cx0 = tt ? tt.x : ox
        const cz0 = tt ? tt.z : oz
        const cy0 = tt ? tt.y + 1.2 : oy
        v.goal.set(cx0 + Math.sin(a) * R, H + Math.sin(t * 0.13) * 2, cz0 + Math.cos(a) * R)
        v.head.set(cx0, cy0, cz0)
      }
      if (!s.initialised) {
        s.camPos.copy(v.goal)
        s.initialised = true
      }
      s.camPos.lerp(v.goal, 1 - Math.exp(-2 * dt))
      s.lookAt.lerp(v.head, 1 - Math.exp(-3 * dt))
    } else {
      // blend from the cinematic orbit (or a locate shot) into the follow cam
      const sinceStage = stage === 'walk' || stage === 'found' ? stageT : Infinity
      const blend = Math.min(since, sinceStage)
      const rate = THREE.MathUtils.lerp(2.2, 14, THREE.MathUtils.smoothstep(blend, 0, 2.2))
      const pitch = look.pitch
      // Over the shoulder normally, dead centre for a ghost: the ring on the ground is the only
      // thing telling him where he stands, so it has to be under the camera, not off to one side.
      v.head.set(s.pos.x, s.pos.y + 1.5, s.pos.z)
      // Over the shoulder in third person too, ghost or not: dead centre puts the body on the
      // reticle and covers the spot you click on.
      if (game.view === 'third') v.head.addScaledVector(v.right, camera.aspect < 1 ? -0.23 : 0.55)
      v.dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
      const firstPerson = game.view === 'first'
      const want = firstPerson ? 0.16 : ride.mounted ? (ride.kind === 'car' ? 6.4 : 4.4) + Math.min(Math.abs(ride.v), 24) * 0.16 : running && speed > 4 ? 4.6 : 3.4
      const hit = rayDistance(v.head, v.dir, want + 0.4)
      // Never let the camera end up inside the player's own head: keep a stand-off and hide the
      // avatar when something forces the camera closer than that. The floor must not beat a real
      // occluder, though: if a wall, a building or the submarine hull is closer than the floor,
      // the camera goes in front of it (and the avatar hides) instead of through it.
      const room = hit - 0.35
      let dist = room < 1.8 ? Math.max(0.3, room) : Math.min(want, room)
      v.goal.copy(v.head).addScaledVector(v.dir, dist)
      // A ledge, a kerb wall or the sea wall between the camera and the player's feet takes him
      // off at the waist, which reads as a man standing in a hole. The ray above only tests the
      // line to his head, so it sails over them. Lift the camera until a ray from it to his feet
      // is clear: measured against the scene rather than tuned to one spawn, so it also holds for
      // the next place a visitor is dropped. Throttled, because a whole-scene raycast is not
      // something to run every frame on a phone.
      if (!firstPerson && frameN.current % 15 === 0) {
        // Something solid between the camera and his feet takes him off at the waist, and it is not
        // always a collider: a 1.4 m wall behind this spawn is plain scene mesh, so the camera's own
        // ray (which only looks at his head) never sees it. Pull the boom in until the sightline to
        // his feet is clear, and keep the height natural so the horizon and the sea stay in frame.
        // Measured against the scene every fifteenth frame, because a whole-scene raycast per frame
        // is not something to run on a phone.
        const foot = v.target.set(s.pos.x, s.pos.y + 0.05, s.pos.z)
        const self = (o: THREE.Object3D) => {
          for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q === avatarHide.current || q === blob.current) return true
          return false
        }
        // Cull what is in the camera's near field rather than giving up the boom. At the RK Beach
        // spawn the sea-wall parapet stands about half a metre behind the player, so no camera
        // behind him at any sane height can see over it: the wall has to go, not the view. Only
        // objects the ray actually hits within 3.5 m of the camera are hidden, and they come back
        // the moment the ray is clear.
        for (const o of culled.current) o.visible = true
        culled.current.length = 0
        let d = dist
        for (let k = 0; k < 8 && d > 1.4; k++) {
          v.goal.copy(v.head).addScaledVector(v.dir, d)
          v.goal.y = Math.max(v.goal.y, s.pos.y + 0.4)
          v.wish.copy(foot).sub(v.goal)
          const len = v.wish.length()
          rc.set(v.goal, v.wish.divideScalar(len))
          rc.far = len - 0.15
          const hits = rc.intersectObjects(scene.children, true).filter((h) => !self(h.object))
          occ.current = { n: hits.length, d: hits[0] ? +hits[0].distance.toFixed(2) : null, name: hits[0] ? (hits[0].object.name || hits[0].object.type) + '@' + hits[0].point.y.toFixed(2) : '', posY: +s.pos.y.toFixed(2), groundY: +active.def.ground(s.pos.x, s.pos.z).toFixed(2), camY: +v.goal.y.toFixed(2) }
          if (!hits.length) break
          const near = hits.find((h) => h.distance < 4)
          if (near) {
            // The promenade edge is one assembly: wall body, cap, panels and railing. Hiding only the
            // mesh the ray happened to hit exposed the apron behind it and cut the player at the hip
            // instead of the thigh, so the whole named set goes together.
            const tag = near.object.name
            if (tag) {
              for (const o of scene.children) {
                if (o.name !== tag) continue
                for (const g of (o as THREE.Group).isGroup ? (o as THREE.Group).children : [o]) {
                  if (g.visible) { g.visible = false; culled.current.push(g) }
                }
              }
            }
            break
          }
          d *= 0.8
        }
        clear.current = d
        // QA: what is actually at the pixel where the body gets cut, named, not guessed.
        if (qaCut) {
          const r2 = new THREE.Raycaster()
          r2.setFromCamera(new THREE.Vector2(0, -0.25), camera)
          r2.far = 40
          const hs = r2.intersectObjects(scene.children, true).slice(0, 3)
          ;(window as unknown as { __cut?: unknown }).__cut = hs.map((h) => {
            const mm = (h.object as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
            const wp = new THREE.Vector3()
            h.object.getWorldPosition(wp)
            const chain: string[] = []
            for (let q: THREE.Object3D | null = h.object; q; q = q.parent) chain.push(q.name || q.type)
            const box = new THREE.Box3().setFromObject(h.object)
            return { n: h.object.name || h.object.type, d: +h.distance.toFixed(2), y: +h.point.y.toFixed(2), vis: h.object.visible, geo: (h.object as THREE.Mesh).geometry?.type, col: mm?.color?.getHexString?.(), map: !!(mm as { map?: unknown })?.map, at: [+wp.x.toFixed(1), +wp.y.toFixed(1), +wp.z.toFixed(1)], verts: (h.object as THREE.Mesh).geometry?.attributes?.position?.count, chain: chain.join('<'), bb: [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z].map((v) => +v.toFixed(1)) }
          })
        }
      }
      if (!firstPerson) dist = Math.min(dist, clear.current)
      v.goal.copy(v.head).addScaledVector(v.dir, dist)
      // Third person rides a little higher than the head-plus-pitch line. The sea-wall parapet here is
      // a real 0.70 m wall about 1.3 m behind the spawn, and from a 1.85 m camera the sightline to the
      // player's feet crossed it at 0.74 m, so his legs were cut off at the thigh by four centimetres.
      // 2.3 m over his feet clears the cap by a comfortable margin and still shows the horizon.
      v.goal.y = Math.max(v.goal.y, s.pos.y + 0.4)
      // A jump of more than a few metres in one frame is a teleport, not a step: a places row or a
      // scripted goto moves the body and the camera has to arrive with it. Lerping from the old
      // spot leaves the view behind, and if a card opens on the same frame the camera stops
      // updating before it ever catches up.
      if (s.camPos.distanceTo(v.goal) > 12) s.camPos.copy(v.goal)
      else s.camPos.lerp(v.goal, 1 - Math.exp(-rate * dt))
      // A lerp can still finish inside a solid (a wall behind the head, the submarine hull
      // beside it). Walk the camera back toward the head until it is out in the open, so the
      // near plane never slices through geometry and shows a hard edge across the frame.
      for (let k = 0; k < 12 && insideSolid(s.camPos.x, s.camPos.y, s.camPos.z); k++) {
        s.camPos.lerp(v.head, 0.18)
      }
      // Framing, not distance: a third-person camera that cannot get behind the player becomes
      // first-person instead of showing the back of his head. The avatar fades out over the last
      // metre of pull-in, and a ghost is drawn only as the marker at his feet.
      const camGap = s.camPos.distanceTo(v.head)
      const near = THREE.MathUtils.smoothstep(camGap, 1.1, 2.4)
      avatarFade.current = firstPerson ? 0 : near
      if (avatarHide.current) {
        // A full body surrounds the first-person camera. Third person shows it whenever
        // there is room behind the player; a wall can still force the camera inside the rig.
        avatarHide.current.visible = !ride.mounted && !firstPerson && near > 0.02
      }
      if (typeof window !== 'undefined') {
        // QA: the body check a pixel pass cannot make. bodyVisible is the app's own flag, the same one
        // the renderer obeys. attachedToCamera is measured rather than named: the distance between the
        // body's world position and the camera's, within two metres. A parentage test would read false
        // forever in this build, because the body hangs off the player root and not off the camera, so
        // the useful fact is whether it is being carried where the camera is.
        const w = window as unknown as { __self?: { bodyVisible: boolean; attachedToCamera: boolean; cameraMode: 'first' | 'third'; occ: { n: number; d: number | null; name: string; posY?: number; groundY?: number; camY?: number }; feetNdc?: number } }
        const has = !!avatarHide.current
        if (has) avatarHide.current!.getWorldPosition(selfBody)
        camera.getWorldPosition(selfCam)
        // In the render graph and travelling with the camera. Eight metres, because third person puts
        // the camera about three behind and above the head and a long pull-in is still the same body;
        // an orphaned mesh sits at the world origin, which is hundreds of metres away, so the gap
        // between "attached" and "left behind" is not close to this number.
        let inGraph = false
        for (let o: THREE.Object3D | null = avatarHide.current; o; o = o.parent) if (o === scene) { inGraph = true; break }
        w.__self = {
          bodyVisible: has && !!avatarHide.current!.visible,
          attachedToCamera: has && inGraph && selfBody.distanceTo(selfCam) < 8,
          // Which camera the visitor is in. First person hides the body by design, so a false
          // bodyVisible means "hidden", not "missing", and the regression should not have to guess
          // which of the two it is looking at.
          cameraMode: game.view,
          occ: occ.current,
          // Where his feet land on screen, as NDC y: -1 is the bottom edge. A frame only counts as
          // showing the whole body when this clears the bottom band, and the number is in the probe.
          feetNdc: (() => {
            v.target.set(s.pos.x, s.pos.y + 0.02, s.pos.z).project(camera)
            return +v.target.y.toFixed(3)
          })(),
        }
      }
      if (firstPerson) s.lookAt.copy(s.camPos).addScaledVector(v.dir, -6)
      else {
        // Aim at the chest, not the head: aiming at the head put the feet 24 degrees below the view
        // axis with a 56 degree field, inside the frame but under the bottom band, which is how a
        // frame came to be described as showing the whole body when the feet were off screen.
        v.target.copy(v.head).setY(v.head.y - 0.15)
        s.lookAt.lerp(v.target, 1 - Math.exp(-Math.max(rate, 6) * 1.4 * dt))
      }
      camera.fov = damp(camera.fov, ride.mounted ? 56 + Math.min(Math.abs(ride.v), 24) * 0.6 : running && speed > 4 ? 62 : game.view === 'third' ? 70 : 56, 4, dt)
      camera.updateProjectionMatrix()
    }
    if (blob.current) {
      blob.current.position.set(s.pos.x, s.pos.y + 0.03, s.pos.z)
      // QA: &noblob=1 removes the shadow disc alone, so whatever is left on the ground can be named
      // instead of guessed at. It is the only way to tell our own ring from a neighbour's.
      blob.current.visible = !ride.mounted && !qaNoBlob
      // a ghost does not cast a solid shadow: the blob fades with the same state the body does
      // A ghost is a marker on the ground at his feet, not a silhouette at eye height.
      ;(blob.current.material as THREE.MeshBasicMaterial).opacity = characterId === 'invisible' ? 0.5 : 0.34 * avatarFade.current
    }
    camera.position.copy(s.camPos)
    camera.lookAt(s.lookAt)
    // The renderer keeps its own counters; R3F clears them at the start of each render, so
    // they must be read after a frame has been drawn, not here. Hand the renderer over.
    renderStats.gl = gl
    renderStats.scene = scene
    frameN.current++
    // No player marker on screen. The yellow ellipse under a guest was read as a target to walk
    // to, and in third person the body itself says where he stands, so it is gone from both modes
    // rather than moved: a ring that promises a person and shows pavement is the defect it caused.

    // QA-only: &cam=x,y,z,tx,ty,tz pins the camera for showcase shots
    if (camPin) {
      camera.position.set(camPin[0], camPin[1], camPin[2])
      camera.lookAt(camPin[3], camPin[4], camPin[5])
    }

    // --- who can I talk to? (closest person roughly in front of you) -----
    if (play) {
      let best: string | null = null
      let bestScore = Infinity
      const fx = Math.sin(s.facing)
      const fz = Math.cos(s.facing)
      for (const [id, b] of bodies) {
        if (id === 'portal') continue
        const dx = b.x - s.pos.x
        const dz = b.z - s.pos.z
        const d = Math.hypot(dx, dz)
        if (d > TALK_RANGE) continue
        const score = d - ((dx * fx + dz * fz) / Math.max(d, 0.001)) * 0.9
        if (score < bestScore) {
          bestScore = score
          best = id
        }
      }
      if (best !== game.focusId) game.setFocus(best)
    }

    // --- landmark for the HUD ---------------------------------------------
    s.landmarkT -= dt
    if (s.landmarkT <= 0) {
      s.landmarkT = 0.3
      const lm = active.def.landmarks.find((l) => Math.hypot(l.x - s.pos.x, l.z - s.pos.z) < l.r)?.label ?? active.def.area
      if (lm !== game.landmark) game.setLandmark(lm)
    }
    camera.updateMatrixWorld()
  }, -1)

  return (
    <group ref={root}>
      {/* contact shadow: the figure stands on the sand instead of floating over it */}
      <mesh ref={blob} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} renderOrder={1}>
        <circleGeometry args={[0.55, 24]} />
        <meshBasicMaterial map={blobTex()} transparent opacity={0.34} depthWrite={false} />
      </mesh>
      <Suspense fallback={null}>
        <group ref={avatarHide}>
        <Avatar
          key={characterId}
          id={characterId}
          state={avatar}
          onStep={() => {
            const p = st.current.pos
            footstep(charRef.current, p.x, p.y, p.z, avatar.current.mode === 'run', true)
          }}
        />
        </group>
      </Suspense>
      {phase === 'create' && (
        <Html position={[0, 2.2, 0]} center zIndexRange={[24, 20]} wrapperClass="np-wrap">
          <DraftPlate />
        </Html>
      )}
      {phase === 'play' && (
        <Html position={[0, 2.25, 0]} center zIndexRange={[24, 20]} wrapperClass="np-wrap">
          <MyStatusBubble />
        </Html>
      )}
    </group>
  )
}

/** Soft round shadow under the player: one texture, generated once. */
let blobCache: THREE.Texture | null = null
function blobTex() {
  if (blobCache) return blobCache
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 30)
  grd.addColorStop(0, 'rgba(0,0,0,0.85)')
  grd.addColorStop(0.6, 'rgba(0,0,0,0.35)')
  grd.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  blobCache = new THREE.CanvasTexture(c)
  return blobCache
}
