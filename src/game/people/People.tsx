'use client'

import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { usePeople } from './directory'
import { homeDistrict } from '../districts/registry'
import { useGame } from '../store'
import { Person } from './Person'
import { declutter, plates, uiState } from './plates'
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
  // QA: counts React renders, so a claim about what re-renders can be measured rather than argued.
  if (typeof window !== 'undefined') (window as unknown as { __renders?: number }).__renders = ((window as unknown as { __renders?: number }).__renders ?? 0) + 1
  const size = useThree((s) => s.size)
  const district = useGame((s) => s.district)
  const live = useNet((s) => s.live)
  const online = useNet((s) => s.online)
  // the people who live in the loaded district (unless they're live somewhere else right now),
  // plus members from elsewhere who are live here
  // districtEpoch is read so this component re-renders when a district is activated: the list is
  // derived from module state (active.def) that React cannot see, and the district id does not change
  // on the first activation, so subscribing to the id alone left the list empty for the whole visit.
  const epoch = useGame((s) => s.districtEpoch)
  const all = usePeople()
  const people = useMemo(
    () =>
      all.filter((p) =>
        homeDistrict(p.location) === district ? live.has(p.id) || !online[p.id] || online[p.id] === district : live.has(p.id),
      ),
    [all, epoch, district, live, online],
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

  // The rig reads window.__people; the regression side can read labels out of the canvas but cannot
  // count meshes, so a name with no figure under it was neither provable nor dismissible. It is a
  // GETTER over the bodies and plates actually drawn, not a value stamped per frame from a
  // render-time list: the stamped version read 0 for as long as the list it was stamped from was
  // stale, and it kept the old district's count after a trip. count is the bodies drawn (the portal
  // is not a person), labelled is how many nameplates the declutter pass left visible.
  useEffect(() => {
    if (typeof window === 'undefined') return
    Object.defineProperty(window, '__people', {
      configurable: true,
      get() {
        let count = 0
        for (const id of bodies.keys()) if (id !== 'portal') count++
        let labelled = 0
        let painted = 0
        for (const p of plates.values()) {
          if (p.shown !== 'off') labelled++
          // painted is read from the scene, not from the intent: the element's own display state.
          if (p.el.style.display !== 'none') painted++
        }
        const wants: Record<string, number> = {}
        let behind = 0
        for (const p of plates.values()) { wants[p.want] = (wants[p.want] || 0) + 1; if (p.behind) behind++ }
        return { count, labelled, painted, behind, wants, ...(new URLSearchParams(location.search).has('entryprobe') ? { homes: [...bodies].map(([id,b]) => [id,+b.x.toFixed(1),+b.z.toFixed(1)]), requests: [...plates].map(([id,p]) => [id,+p.x.toFixed(2),+p.y.toFixed(2),p.want,p.behind,p.shown]) } : {}), plates: plates.size, size: [Math.round(size.width), Math.round(size.height)], shown: [...plates.values()].map((p) => p.shown).join('') }
      },
    })
    return () => {
      delete (window as unknown as { __people?: unknown }).__people
    }
  }, [])

  // Runs after every <Person/> has posted its plate request this frame.
  let qaAt = 0
  useFrame(() => {
    uiState.introUp = typeof document !== 'undefined' && !!document.querySelector('.intro')
    const game = useGame.getState()
    const entry = game.district === 'rkbeach' && game.phase === 'play' && game.enteredAt > 0 && performance.now() - game.enteredAt < 7000
    // The mission card is HUD furniture at the top of the frame and a person's nameplate is content:
    // the plate yields, always, not only during the seven seconds after entry. Reserving the card
    // only in that window is how a walker's name ended up printed behind it, with fragments of the
    // label poking out on either side of a rectangle that had no business sharing the space.
    // QA: &noreserve=1 measures what the permanent reservation costs, by taking it away.
    const furniture = new URLSearchParams(location.search).has('noreserve') ? '' : '.beach-walk, .prompt'
    const selector = uiState.introUp
      ? '.intro-tag, .intro-title h1, .intro-title p, .intro-kicker, .intro-cta'
      : entry ? `${furniture}, .touch-tip, .joy-hint` : furniture
    // Only what a person can actually see may take space from a name. A reserved rectangle is a
    // promise that something is drawn there, so an element at opacity 0 (the touch tips fade out)
    // or one that has no box at all reserves nothing but still costs a plate, silently. Both were
    // real: a dead selector sat in this list for weeks, and the faded tips pushed a plate out of
    // the frame during entry. Measure the box, then keep it only if the box is on screen.
    const reserved = selector
      ? Array.from(document.querySelectorAll(selector), (el) => {
          const cs = getComputedStyle(el)
          if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return null
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0 ? r : null
        }).filter((r): r is DOMRect => !!r)
      : []
    declutter(size.width, size.height, uiState.introUp, reserved, entry)
    resetWanderBudget()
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
