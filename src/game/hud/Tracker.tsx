'use client'

import { useEffect, useRef } from 'react'
import { isTouch } from '../device'
import { bodies, player } from '../people/bodies'
import { getPeople } from '../people/directory'
import { districtInfo } from '../districts/registry'
import { isTyping } from '../player/input'
import { useGame } from '../store'

/** Tracking banner — who you're heading to, how far, and how to take over. */
export function Tracker() {
  const trackId = useGame((s) => s.trackId)
  const stage = useGame((s) => s.trackStage)
  const stopTracking = useGame((s) => s.stopTracking)
  const dist = useRef<HTMLSpanElement>(null)
  const portalFor = useGame((s) => s.portalFor)
  const toPortal = trackId === 'portal' && portalFor
  // the portal on its own (Day Zero's CROSS OVER): no one waiting on the other side
  const justPortal = trackId === 'portal' && !portalFor
  const p = justPortal ? { id: 'portal', name: 'THE PORTAL' } : toPortal ? getPeople().find((x) => x.id === portalFor.id) : getPeople().find((x) => x.id === trackId)

  useEffect(() => {
    if (!trackId) return
    let raf = 0
    const loop = () => {
      const b = bodies.get(trackId)
      const me = player.pos
      if (b && me && dist.current) dist.current.textContent = `${Math.round(Math.hypot(b.x - me.x, b.z - me.z))}m`
      raf = requestAnimationFrame(loop)
    }
    loop()
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e)) return
      if (e.code === 'KeyX') {
        stopTracking()
        useGame.getState().setPortalFor(null)
      }
      // skip the fly-over with any movement key
      const g = useGame.getState()
      if ((g.trackStage === 'fly' || g.trackStage === 'hold') && /^(Key[WASD]|Arrow|Space|Escape)/.test(e.code)) g.setTrackStage('walk')
    }
    window.addEventListener('keydown', onKey)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
    }
  }, [trackId, stopTracking])

  if (!p) return null
  const found = stage === 'found'
  return (
    <div className={`tracker slant${found ? ' tracker--found' : ''}`} key={`${p.id}-${found}`}>
      <span className="unslant tracker-body">
        <span className="tracker-tag">{justPortal ? 'HEADING TO' : toPortal ? `TO THE PORTAL → ${districtInfo(portalFor.district).title}` : found ? 'FOUND' : stage === 'walk' ? 'HEADING TO' : 'LOCATING'}</span>
        <span className="tracker-name">{p.name}</span>
        {!found && <span className="tracker-dist" ref={dist} />}
        {!found && (
          <span className="tracker-hint">
            {stage === 'walk' ? (
              <>
                {!isTouch && <span className="keycap keycap--wide">WASD</span>} TAKE OVER{!isTouch && <> · <span className="keycap">X</span></>} STOP
              </>
            ) : (
              <>
                {!isTouch && <span className="keycap keycap--wide">WASD</span>} SKIP
              </>
            )}
          </span>
        )}
        {!found && (
          // phones have no X key: tap to stop being guided
          <button
            className="tracker-stop"
            onClick={() => {
              stopTracking()
              useGame.getState().setPortalFor(null)
            }}
            aria-label="Stop"
          >
            ✕
          </button>
        )}
      </span>
    </div>
  )
}
