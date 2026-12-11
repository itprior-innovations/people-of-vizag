'use client'

import { useEffect, useRef } from 'react'
import { useGame } from '../store'
import { bodies, player } from '../people/bodies'
import { cityRoads } from '../districts/city/roadRegistry'

const RANGE = 150 // metres from the centre of the radar to its edge

/** GTA-style radar (cityvizag): heading-up roads around you, people as dots, you as the arrow. */
export function Minimap() {
  const district = useGame((s) => s.district)
  const phase = useGame((s) => s.phase)
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (district !== 'cityvizag' || phase !== 'play') return
    const cv = ref.current
    const ctx = cv?.getContext('2d')
    if (!cv || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const S = 128
    cv.width = S * dpr
    cv.height = S * dpr
    cv.style.width = `${S}px`
    cv.style.height = `${S}px`
    const cx = (S * dpr) / 2
    const R = (S * dpr) / 2 - 3 * dpr
    const scale = R / RANGE
    let raf = 0
    let tick = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (++tick % 3 !== 0) return // ~20fps is plenty for a radar
      const p = player.pos
      ctx.clearRect(0, 0, cv.width, cv.height)
      ctx.beginPath()
      ctx.arc(cx, cx, R, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(10, 14, 20, 0.72)'
      ctx.fill()
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cx, R, 0, Math.PI * 2)
      ctx.clip()
      if (p) {
        ctx.translate(cx, cx)
        ctx.rotate(player.facing - Math.PI) // heading up
        for (const list of cityRoads()) {
          for (const r of list) {
            ctx.beginPath()
            let pen = false
            for (const q of r.p) {
              const dx = (q[0] - p.x) * scale
              const dy = (q[1] - p.z) * scale
              if (dx * dx + dy * dy > R * R * 1.35) {
                pen = false
                continue
              }
              if (pen) ctx.lineTo(dx, dy)
              else {
                ctx.moveTo(dx, dy)
                pen = true
              }
            }
            ctx.strokeStyle = 'rgba(158, 170, 190, 0.85)'
            ctx.lineWidth = Math.max(1.4 * dpr, r.w * scale * 0.55)
            ctx.lineCap = 'round'
            ctx.stroke()
          }
        }
        for (const [id, b] of bodies) {
          if (id === 'portal') continue
          const dx = (b.x - p.x) * scale
          const dy = (b.z - p.z) * scale
          if (dx * dx + dy * dy > R * R) continue
          ctx.beginPath()
          ctx.arc(dx, dy, 2.2 * dpr, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(240, 244, 252, 0.9)'
          ctx.fill()
        }
      }
      ctx.restore()
      // you: the arrow, centred, pointing up
      ctx.beginPath()
      ctx.moveTo(cx, cx - 7 * dpr)
      ctx.lineTo(cx + 5 * dpr, cx + 5 * dpr)
      ctx.lineTo(cx - 5 * dpr, cx + 5 * dpr)
      ctx.closePath()
      ctx.fillStyle = '#FFC23A'
      ctx.fill()
      ctx.lineWidth = dpr
      ctx.strokeStyle = 'rgba(12, 14, 22, 0.85)'
      ctx.stroke()
      // ring
      ctx.beginPath()
      ctx.arc(cx, cx, R, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(255, 194, 58, 0.35)'
      ctx.lineWidth = 1.5 * dpr
      ctx.stroke()
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [district, phase])

  if (district !== 'cityvizag' || phase !== 'play') return null
  // The fixed map credit hides while this wrap is present; the radar carries it instead.
  return (
    <div className="minimap-wrap">
      <canvas ref={ref} aria-hidden="true" />
      {/* ODbL needs the map credit to be visible, and five sources at 8px in a 118 px column
          is not visible. The summary is one legible line; the full list opens from it. */}
      <details className="minimap-credit">
        <summary>© OpenStreetMap</summary>
        <div className="minimap-credit-panel">
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            Map data © OpenStreetMap contributors, ODbL
          </a>
          <span>Textures Poly Haven, CC0</span>
          <span>Landmark text Wikipedia, CC BY-SA</span>
          <span>Weather Open-Meteo, CC-BY-4.0</span>
          <span>Building heights estimated</span>
        </div>
      </details>
    </div>
  )
}
