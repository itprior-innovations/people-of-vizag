'use client'

import { useEffect, useRef, useState } from 'react'
import { useGame } from '../store'
import { districtInfo } from '../districts/registry'
import { flag, isTouch, showQualityDebug } from '../device'
import { renderStats } from '../stats'
import { ConnectHud } from './Connections'
import { InvitesHud } from './Invites'
import { Missions } from './Missions'
import { Guide } from './Guide'
import { Visible } from './Visible'
import { Places } from './Places'
import { Minimap } from './Minimap'
import { useClock } from '../scene/time'
import { useWeather, weatherLabel } from '../scene/weather'
import { clockText, phaseAt } from '../scene/daylight'

function Keycap({ k, wide }: { k: string; wide?: boolean }) {
  return <span className={`keycap${wide ? ' keycap--wide' : ''}`}>{k}</span>
}

/** In-game HUD (design.md §10.4) — minimal; the world is the hero. */
export function HUD() {
  const phase = useGame((s) => s.phase)
  const [keysOpen, setKeysOpen] = useState(false)
  const landmark = useGame((s) => s.landmark)
  // The chip names the place whose card is open when there is one, so the two never disagree.
  const cardPlace = useGame((s) => s.cardPlace)
  const locked = useGame((s) => s.pointerLocked)
  const talking = useGame((s) => !!s.openId || s.searchOpen || s.paused || s.connectOpen || s.invitesOpen || s.profileOpen || !!s.business)
  const district = useGame((s) => s.district)
  const info = districtInfo(district)
  // Vizag's time, the same clock the light runs on
  const hour = useClock((s) => s.hour)
  const wx = useWeather()

  /**
   * The key strip is one row that scrolls sideways on a narrow screen. Nothing on screen said so,
   * and ESC sat past the edge reading as cut off rather than as more to come. The strip now says
   * which side still has chips: the CSS fades that edge, and it only does so while there is more.
   */
  const keysRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = keysRef.current
    if (!el) return
    const sync = () => {
      const more = el.scrollWidth - el.clientWidth - el.scrollLeft > 2
      const back = el.scrollLeft > 2
      if (more) el.dataset.more = '1'
      else delete el.dataset.more
      if (back) el.dataset.back = '1'
      else delete el.dataset.back
    }
    sync()
    el.addEventListener('scroll', sync, { passive: true })
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sync) : null
    ro?.observe(el)
    window.addEventListener('resize', sync)
    return () => {
      el.removeEventListener('scroll', sync)
      ro?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [])

  if (phase !== 'play') return null


  return (
    <div className="hud">
      <Guide />
      <Visible />
      {/* the dock belongs to the walk, not the title screen: on the intro it was clipped by the
          viewport edge and told a visitor about a street they had not entered */}
      {phase === 'play' && <Places />}
      <Minimap />
      <div className="hud-location">
        <div className="slant panel">
          <div className="unslant">
            <div className="hud-city">VIZAG</div>
            <div className="hud-district">{info.title}</div>
          </div>
        </div>
        {/* The place chip is back, and it is the one that earns its duplication.
            The city and district title above tell you which district you are in; the chip names the
            place inside it, which the world prints once, on one sign, facing one way. Standing
            anywhere else you would not know. It can land on that sign at some camera angles, which
            is the price of not losing the name entirely. */}
        {(cardPlace ?? landmark) && (cardPlace ?? landmark) !== info.title && (
          <div key={cardPlace ?? landmark ?? ''} className="slant hud-landmark" title={cardPlace ?? landmark ?? undefined}>
            <span className="unslant">{cardPlace ?? landmark}</span>
          </div>
        )}
        {/* Three on screen, the rest behind one key. Six chips across the bottom was a keyboard
            cheat sheet, not an interface: it competed with the dock and the mission board for the
            same strip, and on a phone it meant nothing at all.

            It also had no bottom strip left to live in. The minimap and the places dock own the
            bottom-left, the BECOME VISIBLE pill and the credit own the bottom-right, and the strip
            ended up underneath the dock at 1280 - visible in the DOM, invisible on the screen. So
            it takes a row in the column that already exists for this corner, under the district
            plate, where it flows instead of being positioned. */}
        {/* No keys row on a touch screen: there is no keyboard to press, and a row of keycaps on a
            phone is a lie about how the thing is used. The gesture that does work is named in the
            thumb tips, and the pause menu still lists the desktop keys for anyone curious. */}
        {!isTouch && <div ref={keysRef} className={`hud-keys${talking ? ' hud-keys--hidden' : ''}`}>
          <div className="hud-key">
            <Keycap k="WASD" wide /> MOVE
          </div>
          <div className="hud-key">
            <Keycap k="E" /> INTERACT
          </div>
          <button className="hud-key hud-key--more" onClick={() => setKeysOpen((v) => !v)} aria-expanded={keysOpen}>
            <Keycap k="H" /> {keysOpen ? 'HIDE KEYS' : 'MORE KEYS'}
          </button>
          {keysOpen && (
            <>
              <div className="hud-key">
                <Keycap k="SHIFT" wide /> RUN
              </div>
              <div className="hud-key">
                <Keycap k="MOUSE" wide /> LOOK
              </div>
              <div className="hud-key">
                <Keycap k="F" /> FIND
              </div>
              <div className="hud-key">
                <Keycap k="ESC" wide /> PAUSE
              </div>
            </>
          )}
        </div>}
        <Missions />
      </div>

      <div className="hud-status">
        <div className="hud-find-row">
          <InvitesHud />
          <ConnectHud />
          {/* Clock and weather share one pill, and it sits in the same row as the find button:
              stacked under it the column reached down to the height where street signs hang, and
              at 1280 it covered the top third of the JAGADAMBA JUNCTION sign. One row keeps the
              whole top-right block in the band above them. */}
          <div className="slant hud-weather" title={wx ? `Vizag: ${weatherLabel(wx).toLowerCase()}, Open-Meteo` : 'Time in Vizag'}>
            <span className="unslant">
              <span className="hud-clock">
                {phaseAt(hour) === 'night' ? '☾' : '☀'} {clockText(hour)}
              </span>
              {wx && (
                <span className="hud-weather--temp">
                  {' '}
                  {Math.round(wx.temp)}°C {weatherLabel(wx)}
                </span>
              )}
            </span>
          </div>
          <button className="slant hud-find" onClick={() => useGame.getState().setSearch(true)}>
            <span className="unslant">
              <span className="find-glass" /> FIND SOMEONE {!isTouch && <span className="keycap">F</span>}
            </span>
          </button>
        </div>
        {/* the frame counter is a diagnostic, not part of the street: it only appears with &stats */}
        {showStats && <Fps />}
      </div>

      {/* on RK Beach the mission card carries this line, so it cannot be covered by a button */}
      {!locked && !talking && district !== 'rkbeach' && (
        <div className="hud-hint slant">
          <span className="unslant">{isTouch ? 'DRAG TO LOOK AROUND' : 'CLICK TO LOOK AROUND'}</span>
        </div>
      )}
    </div>
  )
}

/**
 * Frames per second, on screen: a report that says "walked 4 m in 8 s" means nothing
 * without it, because movement is frame-bound and a software renderer walks at a
 * fraction of the pace the same code gives on real hardware.
 */
/** ?stats=1 (or ?debug) puts draw calls and triangles beside the frame rate. */
const showStats = flag('stats') !== null || showQualityDebug

function Fps() {
  const [fps, setFps] = useState(0)
  useEffect(() => {
    let raf = 0
    let frames = 0
    let last = performance.now()
    const tick = () => {
      frames++
      const now = performance.now()
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)))
        frames = 0
        last = now
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  const [load, setLoad] = useState('')
  useEffect(() => {
    if (!showStats) return
    const id = setInterval(() => {
      const info = renderStats.gl?.info.render
      if (info) setLoad(`${info.calls} calls · ${(info.triangles / 1000).toFixed(0)}k tris`)
    }, 500)
    return () => clearInterval(id)
  }, [])
  return (
    <div className={`hud-fps${showStats ? ' hud-fps--stats' : ''}`} title="Frames per second, and the draw calls and triangles behind them">
      {fps} FPS{showStats && load ? ` · ${load}` : ''}
    </div>
  )
}
