'use client'

import { ENTRY_DISTRICT, QA_DISTRICT } from '../districts'
import { useEffect, useState } from 'react'
import { INTRO_TAGLINE } from './introCopy'
import { entryTitle } from '../districts/entry'
import { requestLook } from '../player/input'
import { useProgress } from '@react-three/drei'
import { useGame } from '../store'
import { useDirectory } from '../people/directory'
import { homeDistrict } from '../districts/registry'
import { useAccess } from '../access'
import { useOnboarding } from '../onboarding'
import { clearEnterRequest, useBootFlag } from '../boot'

/** Title screen over a slow cinematic orbit of the block. */
export function Intro() {
  const phase = useGame((s) => s.phase)
  const ready = useGame((s) => s.ready)
  const enter = useGame((s) => s.enter)
  const me = useDirectory((s) => s.me)
  const { active, loaded, total, progress } = useProgress()
  const [entering, setEntering] = useState(false)
  // A live count on the title screen itself. With one request blocked the world reported ready late
  // and the intro sat there saying nothing for 28 seconds, which is where people close the tab.
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setSecs((v) => v + 1), 1000)
    return () => clearInterval(t)
  }, [])
  const [entryError, setEntryError] = useState(false)
  const target = me && !QA_DISTRICT ? homeDistrict(me.location) : ENTRY_DISTRICT
  const title = entryTitle(target)
  const pct = ready ? 100 : Math.min(99, Math.round(progress))
  // invite landing (?invite=CODE): check the code while the city loads, greet them with who vouched
  const linkCode = useAccess((s) => s.linkCode)
  const codeState = useAccess((s) => s.codeState)
  const inviter = useAccess((s) => s.inviter)
  const invited = !me && !!linkCode && codeState === 'ok' && !!inviter

  useEffect(() => {
    const a = useAccess.getState()
    if (!a.linkCode || useDirectory.getState().me) return
    useAccess.setState({ code: a.linkCode })
    void a.checkCode()
  }, [])

  // QA: ?enter walks straight into the city, so a screenshot rig never has to click. A press on the
  // boot intro's button before the world was up counts the same way: it is a real press, kept, and
  // honoured here through the same start() a click uses rather than a second entry path.
  const earlyEnter = useBootFlag('enterRequested')
  const autoEnter = earlyEnter || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('enter'))
  useEffect(() => {
    if (!autoEnter || !ready) return
    const t = setTimeout(() => {
      clearEnterRequest()
      void start()
    }, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoEnter, ready])

  const start = async () => {
    if (!ready || entering) return
    setEntryError(false)
    setEntering(true)
    const landing = useGame.getState().setDistrict(target)
    requestLook() // still inside the click, so the browser grants the mouse
    // Bounded: if the district load stalls - a request blocked, a tile that never arrives - the
    // visitor must not be left on a button that appears to do nothing. Twelve seconds, then words.
    const ok = await Promise.race([landing, new Promise<boolean>((r) => setTimeout(() => r(false), 12000))])
    if (!ok) {
      setEntering(false)
      setEntryError(true)
      return
    }
    enter()
  }

  // straight into the gate, on the code step with the ✓ already showing
  const accept = () => {
    if (!ready) return
    enter()
    useOnboarding.getState().setStep(0)
    useGame.getState().startCreate()
  }

  // QA: ?hud=off drops the title card, so a screenshot rig sees the city itself.
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('hud') === 'off') return null
  if (phase !== 'intro') return null
  return (
    <div className={`intro${ready ? ' intro--ready' : ''}`}>
      <div className="intro-shade" />
      <div className="intro-tag slant">
        <span className="unslant">CITY PREVIEW</span>
      </div>
      {invited ? (
        <div className="intro-title intro-title--invite">
          <div className="intro-kicker">YOU’RE INVITED</div>
          <h1>{inviter.name.split(' ')[0].toUpperCase()} INVITED YOU</h1>
          {inviter.role && <p className="intro-invite-role">{inviter.role}</p>}
          <p>Walk the city of designers and builders. When you’re ready, you go live — no review.</p>
        </div>
      ) : (
        <div className="intro-title">
          <div className="intro-kicker">PEOPLE OF</div>
          <h1>VIZAG</h1>
          <p>{INTRO_TAGLINE}</p>
        </div>
      )}
      <div className="intro-cta">
        {entryError && (
          <p role="alert">
            The city did not finish loading.{' '}
            <button className="intro-later" onClick={start}>
              TRY AGAIN
            </button>
          </p>
        )}
        {entering ? (
          <div className="loader slant" role="status"><span className="loader-label">ENTERING {title}…</span></div>
        ) : ready ? (
          invited ? (
            <>
              <button className="btn-primary slant" onClick={accept} autoFocus>
                <span className="unslant">ACCEPT INVITE ▸</span>
              </button>
              <button className="intro-later" onClick={start}>
                LOOK AROUND FIRST
              </button>
            </>
          ) : (
            <>
              {/* the district on the line above, the door on the button: one label, one door */}
              <div className="intro-cta-district">{title}</div>
              <button className="btn-primary slant" onClick={start} autoFocus>
                <span className="unslant">ENTER ▸</span>
              </button>
            </>
          )
        ) : (
          <div className="loader slant" role="progressbar" aria-label="Loading the city" aria-valuenow={active && total > 0 ? pct : undefined}>
            {active && total > 0 && <div className="loader-fill" style={{ width: `${pct}%` }} />}
            <span className="loader-label">{active && total > 0 ? `LOADING CITY ASSETS · ${loaded}/${total}` : `PREPARING ${title}…`}</span>
          </div>
        )}
        {/* one live line in every state: never a title screen that says nothing while something is
            still on its way */}
        <p className="intro-boot-note" role="status">
          {secs < 15 ? `Loading the city · ${secs}s` : `Still loading the city · ${secs}s. Slower than usual, but nothing is stuck.`}
        </p>
      </div>
    </div>
  )
}
