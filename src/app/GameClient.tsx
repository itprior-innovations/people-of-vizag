'use client'

import dynamic from 'next/dynamic'
import { INTRO_TAGLINE } from '@/game/hud/introCopy'
import { BootGuard } from '@/game/BootGuard'

// WebGL world is client-only. Until it loads, the boot screen shows the intro's title in the same spot,
// so it reads as one screen; it's also the page's text for search engines (the game itself is a canvas).
const Game = dynamic(() => import('@/game/Game'), {
  ssr: false,
  loading: () => (
    <div className="boot">
      <div className="intro-title">
        <div className="intro-kicker">PEOPLE OF</div>
        <h1>VIZAG</h1>
        <p>{INTRO_TAGLINE}</p>
      </div>
      <div className="intro-cta">
        <div className="loader slant" role="status"><span className="loader-label">LOADING VIZAG…</span></div>
      </div>
    </div>
  ),
})

export default function GameClient() {
  // BootGuard sits beside the dynamic import, not inside it: when the game's chunk is the thing that
  // 404s after a deploy, the guard is what is still running to recover the page.
  return (
    <>
      <BootGuard />
      <Game />
    </>
  )
}
