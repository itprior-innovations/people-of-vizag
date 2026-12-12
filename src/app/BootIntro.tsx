'use client'

import { useEffect, useState } from 'react'
import { INTRO_TAGLINE } from '@/game/hud/introCopy'
import { requestEnter, useBootFlag } from '@/game/boot'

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
  const worldReady = useBootFlag('worldReady')
  const enterRequested = useBootFlag('enterRequested')
  // A live count from the first moment, not a spinner: with a request blocked the world took 28 s to
  // report ready, and a screen that says nothing for half a minute is where people close the tab.
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setSecs((v) => v + 1), 1000)
    return () => clearInterval(t)
  }, [])
  if (worldReady) return null
  // QA: ?hud=off drops the title card for the screenshot rig, exactly as the world's intro does
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('hud') === 'off') return null
  return (
    <div className="intro intro--boot">
      <div className="intro-shade" />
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
            <p className="intro-boot-note">
              {secs < 15
                ? `Still loading the city · ${secs}s. You go straight in when it is ready.`
                : `Still loading the city · ${secs}s. This is slower than usual, but nothing is stuck: the city opens the moment it is ready.`}
            </p>
          </>
        ) : (
          <>
            {/* One label for one door. The shell cannot know a returning member's district, so it
                says nothing about which one and leaves that line to the world's intro. */}
            <button className="btn-primary slant" onClick={requestEnter} autoFocus>
              <span className="unslant">ENTER ▸</span>
            </button>
            <p className="intro-boot-note" role="status">
              {secs < 15 ? `Loading the city · ${secs}s` : `Still loading the city · ${secs}s. Slower than usual, but nothing is stuck.`}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
