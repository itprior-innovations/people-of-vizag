'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { usePeople } from './directory'
import { homeDistrict } from '../districts/registry'
import { useGame } from '../store'
import { Person } from './Person'
import { declutter, plates } from './plates'
import { resetWanderBudget } from './wander'
import { useNet } from '../net/useNet'
import { bodies, player } from './bodies'

// QA: ?people=1 prints every live body position into a fixed overlay, so a capture
// can be framed on a person instead of guessing spawn points. Wall-clock throttled:
// a frame-count throttle never fires on a software renderer running at 0.1 fps.
const QA_PEOPLE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('people')

function qaPeopleOverlay(district: string, shown: number) {
  let el = document.getElementById('qa-people')
  if (!el) {
    el = document.createElement('pre')
    el.id = 'qa-people'
    el.style.cssText =
      'position:fixed;left:8px;top:120px;z-index:9999;margin:0;padding:8px;font:11px/1.35 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.72);white-space:pre;pointer-events:none;max-height:70vh;overflow:hidden'
    document.body.appendChild(el)
  }
  const me = player.pos
  const rows = [...bodies.entries()]
    .filter(([id]) => id !== 'portal')
    .map(([id, b]) => ({ id, b, d: me ? Math.hypot(b.x - me.x, b.z - me.z) : 0 }))
    .sort((a, c) => a.d - c.d)
  el.textContent =
    `district "${district}" shown ${shown} me ${me ? `${me.x.toFixed(1)},${me.z.toFixed(1)}` : '—'}  bodies ${rows.length}\n` +
    rows.map((r) => `${r.id.padEnd(22).slice(0, 22)} ${r.b.x.toFixed(1)},${r.b.z.toFixed(1)}  ${r.d.toFixed(1)}m`).join('\n')
}

export function People() {
  const size = useThree((s) => s.size)
  const district = useGame((s) => s.district)
  const live = useNet((s) => s.live)
  const online = useNet((s) => s.online)
  // the people who live in the loaded district (unless they're live somewhere else right now),
  // plus members from elsewhere who are live here
  const people = usePeople().filter((p) =>
    homeDistrict(p.location) === district ? live.has(p.id) || !online[p.id] || online[p.id] === district : live.has(p.id),
  )
  // The residents' character models are 1.85 MB of the boot, and none of it is needed to draw the
  // street: they are fetched after the first frames, while the entry screen is still up, and a person
  // only appears once their model is there. That keeps the models out of the critical path and stops
  // anyone popping into existence in front of the visitor.
  const [showPeople, setShowPeople] = useState(false)
  useEffect(() => {
    // Wait for the street itself to be ready, then fetch the residents. Anything mounted before the
    // ready flag is part of the boot's critical path, which is exactly what these models must not be.
    let stop = false
    const tick = () => {
      if (stop) return
      const ready = typeof window !== 'undefined' && (window as unknown as { __sceneReady?: boolean }).__sceneReady
      if (ready) setShowPeople(true)
      else window.setTimeout(tick, 400)
    }
    tick()
    return () => {
      stop = true
    }
  }, [])

  // Runs after every <Person/> has posted its plate request this frame.
  let qaAt = 0
  useFrame(() => {
    declutter(size.width, size.height)
    resetWanderBudget()
    // What is actually on screen, for the test rig: the regression side can read labels out of the
    // canvas but cannot count meshes, so a name with no figure under it was neither provable nor
    // dismissible. count is the bodies we asked to draw, labelled is how many nameplates the
    // declutter pass left visible this frame. If count is 0 and labelled is not, something is wrong.
    if (typeof window !== 'undefined') {
      let labelled = 0
      for (const p of people) if ((plates.get(p.id)?.shown ?? 'off') !== 'off') labelled++
      ;(window as unknown as { __people?: { count: number; labelled: number } }).__people = {
        count: showPeople ? people.length : 0,
        labelled,
      }
    }
    if (QA_PEOPLE) {
      const now = Date.now()
      if (now - qaAt > 500) {
        qaAt = now
        qaPeopleOverlay(district, showPeople ? people.length : -1)
      }
    }
  })
  return (
    <>
      {showPeople &&
        people.map((p) => (
          <Person key={`${district}:${p.id}`} p={p} />
        ))}
    </>
  )
}
