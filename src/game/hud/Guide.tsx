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
    let lastMetres = -1
    const loop = () => {
      const me = player.pos
      if (me) {
        const dx = stop.x - me.x
        const dz = stop.z - me.z
        const metres = Math.round(Math.hypot(dx, dz))
        if (dist.current && metres !== lastMetres) {
          // A straight line from where he stands, not a route. Said out loud, because a bare
          // metre count on a walking mission reads as walking distance and this one crosses
          // buildings and water.
          dist.current.textContent = `${metres} m straight line`
          lastMetres = metres
        }
        const rel = Math.atan2(dx, dz) - (look.yaw + Math.PI)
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
  return (
    <aside className="beach-walk" ref={card} aria-label="RK Beach Walk mission">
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
