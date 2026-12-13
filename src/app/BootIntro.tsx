'use client'

import { INTRO_TAGLINE } from '@/game/hud/introCopy'
import { bootState, requestEnter } from '@/game/boot'
import { useEffect, useState } from 'react'
import { LoaderLine } from '@/game/hud/LoaderLine'

/**
 * The intro, in the first chunk.
 *
 * Why this exists: the world is 7.5 MB of JavaScript and the intro used to live inside it, so the
 * first screen anyone saw was the dynamic import's "LOADING VIZAG…" fallback for however long that
 * took. Measured on a 13 Mbit/s connection, the button appeared at 11.82 s. Nothing about a title
 * screen needs three.js.
 *
 * This renders the same markup and the same classes as the world's own Intro, so the handover is
 * invisible: it sits underneath, and it unmounts only when the world's intro is ready to show its
 * own button. If the visitor presses the button before the world is up, the press is kept
 * (`enterRequested`) and the world goes straight in as soon as it can, which is what makes the
 * button usable at two seconds rather than merely visible.
 *
 * The label is "ENTER THE CITY" rather than a district name: this shell cannot know which district
 * a returning member lives in without loading the world's data, and a wrong name would be worse
 * than a plain one. The world's intro takes over with the real name.
 */
export default function BootIntro() {
  // Polled rather than subscribed. The subscription was written correctly and still did not
  // re-render this component: the flag read true on window, three subscribers were registered, and
  // the shell stayed on screen with the city behind it. A 400 ms read of the same flag cannot fail
  // that way, and this is the door to the whole product.
  // One owner of the intro slot. The world's own Intro renders as soon as the world's React tree
  // mounts, which is long before the world is *ready*, so waiting for worldReady left both screens
  // on at once: at 1 s and at 2 s the DOM held two .intro-bottom blocks and the boot placeholder's
  // "loading the city" sat in the tagline slot under the real tagline. This shell now yields the
  // moment the real intro exists, so there is never a second copy underneath.
  const [taken, setTaken] = useState(false)
  const [worldReady, setWorldReady] = useState(() => bootState.worldReady)
  const [enterRequested, setEnterRequested] = useState(() => bootState.enterRequested)
  useEffect(() => {
    // Handover, observed rather than polled: a MutationObserver runs before the browser paints the
    // mutation that added the real intro, so the two screens cannot both be painted in one frame.
    const check = () => {
      if (!document.querySelector('.intro:not(.intro--boot)')) return
      // Hidden in the DOM as well as in state: the state change lands on React's next render, and a
      // single frame with both screens painted is still a second copy. This runs before paint.
      const root = document.querySelector('.intro--boot') as HTMLElement | null
      if (root) root.style.display = 'none'
      setTaken(true)
    }
    const mo = new MutationObserver(check)
    mo.observe(document.body, { childList: true, subtree: true })
    check()
    return () => mo.disconnect()
  }, [])
  useEffect(() => {
    const t = setInterval(() => {
      setWorldReady(bootState.worldReady)
      setEnterRequested(bootState.enterRequested)
    }, 400)
    return () => clearInterval(t)
  }, [])

  if (worldReady || taken) return null
  // QA: ?hud=off drops the title card for the screenshot rig, exactly as the world's intro does
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('hud') === 'off') return null
  return (
    <div className="intro intro--boot">
      <div className="intro-shade" />
      {/* The same flow column the world's intro uses. Without it this screen's title and button
          were laid out by nothing at all: at 390 the title sat at the top left with its right edge
          under the credit strip and the temperature pill, and the button landed on the mission
          card. One column definition for both screens is also what makes the handover invisible,
          which is the whole point of this shell. */}
      <div className="intro-bottom">
      <div className="intro-title">
        <div className="intro-kicker">PEOPLE OF</div>
        <h1>VIZAG</h1>
        <p>{INTRO_TAGLINE}</p>
      </div>
      <div className="intro-cta">
        {enterRequested ? (
          <>
            <div className="loader slant" role="status">
              <span className="loader-label">PREPARING THE CITY…</span>
            </div>
            <LoaderLine label="loading the city" />
          </>
        ) : (
          <>
            {/* One label for one door. The shell cannot know a returning member's district, so it
                says nothing about which one and leaves that line to the world's intro. */}
            <button className="btn-primary slant" onClick={requestEnter} autoFocus>
              <span className="unslant">ENTER ▸</span>
            </button>
          </>
        )}
      </div>
      </div>
    </div>
  )
}
