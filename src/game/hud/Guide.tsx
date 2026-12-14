'use client'

import { useEffect, useRef, useState } from 'react'
import { isTouch } from '../device'
import { player } from '../people/bodies'
import { look } from '../player/input'
import { useGame } from '../store'
import { getDistrict } from '../districts/active'
import { advanceWalk, type WalkProgress } from '../beachWalk'

/** The first short mission is playable without an account and has no server writes. */
export function Guide() {
  const district = useGame((s) => s.district)
  if (district !== 'rkbeach') return null
  return <BeachWalk stops={getDistrict(district).guide ?? []} />
}

function BeachWalk({ stops }: { stops: NonNullable<ReturnType<typeof getDistrict>['guide']> }) {
  const tracking = useGame((s) => !!s.trackId)
  const locked = useGame((s) => s.pointerLocked)
  const busy = useGame((s) => !!s.openId || s.searchOpen || s.paused || s.connectOpen || s.invitesOpen || s.profileOpen || s.statusOpen || s.portalOpen || !!s.travel)
  const [step, setStep] = useState(0)
  // The card can be put away without abandoning the walk. It used to be undismissable until the
  // visitor walked to a stop somewhere else, which is a panel holding the lower half of the screen
  // hostage: someone who only wants to look around had no way out. Hiding it does not touch the step:
  // the tracking loop keeps running and the chip shows the step it has reached, so nothing is dropped.
  const [hidden, setHidden] = useState(false)
  const progress = useRef<WalkProgress>({ next: 0, needsExit: false })
  const arrow = useRef<HTMLSpanElement>(null)
  const card = useRef<HTMLElement>(null)
  const dist = useRef<HTMLSpanElement>(null)
  const stop = stops[step]

  // The interact prompt sits above this card, so publish the card's real height: a hard-coded
  // offset is wrong the moment the title wraps or the window narrows, and the prompt lands on it.
  useEffect(() => {
    const el = card.current
    const root = document.documentElement
    if (!el) return
    const write = () => root.style.setProperty('--walk-card-h', `${Math.round(el.getBoundingClientRect().height)}px`)
    write()
    const ro = new ResizeObserver(write)
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.style.setProperty('--walk-card-h', '0px')
    }
  }, [stop, tracking, busy])

  useEffect(() => {
    if (!stop || tracking || busy) return
    let raf = 0
    let lastLine = ''
    const loop = () => {
      const me = player.pos
      if (me) {
        const dx = stop.x - me.x
        const dz = stop.z - me.z
        const metres = Math.round(Math.hypot(dx, dz))
        const rel = Math.atan2(dx, dz) - (look.yaw + Math.PI)
        // A distance with no direction is a number a visitor cannot act on. The bearing comes from
        // the same relative angle the arrow uses, and it is recomputed every frame, because a bearing
        // that was right when the card opened is wrong as soon as the visitor turns.
        const deg = ((((rel * 180) / Math.PI + 540) % 360) - 180)
        const abs = Math.abs(deg)
        const side = deg < 0 ? 'left' : 'right'
        const bearing = abs < 18 ? 'ahead' : abs > 150 ? 'behind you' : abs < 100 ? `to your ${side}` : `behind you, to your ${side}`
        // A straight line from where he stands, not a route: said out loud, because a bare metre
        // count on a walking mission reads as walking distance and this one crosses buildings and water.
        // Under about 25 m the compass is slower to read than looking up: the visitor can already see
        // the target, so the line says what the stop is and drops the bearing.
        // Under 25 m the hint line already names the stop, so the distance stands alone rather than
        // repeating it: "a resident is waiting - 14 m - say hello on the promenade" said it twice.
        const line = metres < 25 ? `${metres} m` : `${metres} m, ${bearing} · straight line`
        // QA: the number in the card next to the geometry it came from, so a digit that goes missing
        // is caught against coordinates rather than against the page agreeing with itself.
        ;(window as unknown as { __walk?: unknown }).__walk = { metres, me: [+me.x.toFixed(1), +me.z.toFixed(1)], stop: [stop.x, stop.z], geom: Math.round(Math.hypot(stop.x - me.x, stop.z - me.z)) }
        if (dist.current && line !== lastLine) {
          dist.current.textContent = line
          lastLine = line
        }
        if (arrow.current) arrow.current.style.transform = `rotate(${-rel}rad)`
        progress.current = advanceWalk(progress.current, stop, me.x, me.z)
        if (progress.current.next > step) {
          setStep(progress.current.next)
          if (progress.current.next === stops.length) useGame.getState().showToast('MISSION COMPLETE · RK BEACH WALK', 'good')
          return
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [busy, step, stop, stops.length, tracking])

  if (!stop || tracking || busy) return null
  if (hidden) {
    return (
      <button className="beach-walk-chip" onClick={() => setHidden(false)} aria-label="Show the RK Beach Walk card">
        RK BEACH WALK <span>{step + 1}/{stops.length}</span>
      </button>
    )
  }
  return (
    <aside className="beach-walk" ref={card} aria-label="RK Beach Walk mission">
      <button className="beach-walk-close" onClick={() => setHidden(true)} aria-label="Hide the walk card">
        <span className="keycap">×</span>
      </button>
      <span className="beach-walk-arrow" ref={arrow} aria-hidden="true">▲</span>
      <div className="beach-walk-body">
        <div className="beach-walk-kicker">RK Beach Walk <span>{step + 1}/{stops.length}</span></div>
        <strong aria-live="polite">{stop.title}</strong>
        <div className="beach-walk-hint"><span>{stop.hint}</span><span aria-hidden="true">|</span><span ref={dist} /></div>
        {/* The gesture a phone actually has, not the one a mouse has: the card was telling a thumb
            to click. */}
        {!locked && <div className="beach-walk-look">{isTouch ? 'Drag to look around' : 'Click to look around'}</div>}
      </div>
    </aside>
  )
}
