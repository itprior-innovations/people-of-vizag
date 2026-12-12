'use client'

import dynamic from 'next/dynamic'
import { BootGuard } from '@/game/BootGuard'
import BootIntro from './BootIntro'

// WebGL world is client-only. Until it loads, the boot screen shows the intro's title in the same spot,
// so it reads as one screen; it's also the page's text for search engines (the game itself is a canvas).
const Game = dynamic(() => import('@/game/Game'), {
  ssr: false,
  // The intro is BootIntro's job now, and it is in this chunk rather than behind the dynamic import.
  // Anything painted here would sit on top of it (later sibling, fixed position), so this stays empty.
  loading: () => null,
})

export default function GameClient() {
  // BootGuard sits beside the dynamic import, not inside it: when the game's chunk is the thing that
  // 404s after a deploy, the guard is what is still running to recover the page.
  return (
    <>
      <BootGuard />
      {/* first chunk: the title screen, usable before the world has downloaded */}
      <BootIntro />
      <Game />
    </>
  )
}
