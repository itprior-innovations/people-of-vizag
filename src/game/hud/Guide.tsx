'use client'

import { useEffect, useRef, useState } from 'react'
import { player } from '../people/bodies'
import { look } from '../player/input'
import { useGame } from '../store'
import { active } from '../districts/active'

/** First-screen guide: always says where to walk next, with an arrow that follows the camera. */
export function Guide() {
  const tracking = useGame((s) => !!s.trackId)
  const busy = useGame((s) => !!s.openId || s.searchOpen || s.paused || s.connectOpen || s.invitesOpen || s.profileOpen || s.statusOpen)
  const [step, setStep] = useState(0)
  const arrow = useRef<HTMLSpanElement>(null)
  const dist = useRef<HTMLSpanElement>(null)
  const stops = active.def.guide ?? []
  const stop = stops[step]

  useEffect(() => {
    if (!stop) return
    let raf = 0
    const loop = () => {
      const me = player.pos
      if (me) {
        const dx = stop.x - me.x
        const dz = stop.z - me.z
        const d = Math.hypot(dx, dz)
        if (dist.current) dist.current.textContent = `${Math.round(d)} m`
        const rel = Math.atan2(dx, dz) - (look.yaw + Math.PI)
        if (arrow.current) arrow.current.style.transform = `rotate(${-rel}rad)`
        if (d < stop.r) setStep((s) => s + 1)
      }
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [stop])

  if (!stop || tracking || busy) return null
  return (
    <div
      style={{
        position: 'fixed',
        left: '50%',
        bottom: 92,
        transform: 'translateX(-50%)',
        zIndex: 6,
        pointerEvents: 'none',
        background: 'rgba(26,28,46,0.88)',
        borderBottom: '3px solid #F7B500',
        color: '#fff',
        padding: '8px 14px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        fontFamily: 'inherit',
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        fontSize: 13,
        maxWidth: '90vw',
      }}
    >
      <span ref={arrow} style={{ display: 'inline-block', color: '#F7B500', fontSize: 22, lineHeight: 1 }}>
        ▲
      </span>
      <span>
        <b>{stop.title}</b>
        <span style={{ opacity: 0.75, marginLeft: 8 }}>{stop.hint}</span>
        <span ref={dist} style={{ color: '#F7B500', marginLeft: 8 }} />
      </span>
    </div>
  )
}
