'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// "Become Visible" for Vizag: in-world call card, bottom-sheet form, waitlist bar.
// Layout follows the owner's phone screenshots; copy, colours and icons are our own.
// Local only: nothing leaves the device. Telugu wording is UNCONFIRMED and not used yet.

const KEY = 'pov.visible.v2'
const WHY = [
  'Find people to build things with',
  'Discover new opportunities',
  'Hire talented people',
  'Learn and exchange ideas',
  'Meet interesting people and make friends',
  'Something else',
]
const HOODS = ['RK Beach', 'Jagadamba', 'Rushikonda', 'MVP Colony', 'Siripuram', 'Dwaraka Nagar', 'Gajuwaka', 'Simhachalam']
const OTHER = ['Elsewhere in Visakhapatnam', 'Another city']

type Form = { name: string; role: string; company: string; linkedin: string; portfolio: string; x: string; why: string; likes: string; hood: string }
type Saved = { form: Form; at: number } | null
const EMPTY: Form = { name: '', role: '', company: '', linkedin: '', portfolio: '', x: '', why: '', likes: '', hood: '' }
const load = (): Saved => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null } }

export function Visible() {
  const [stage, setStage] = useState<'idle' | 'call' | 'form'>('idle')
  const [form, setForm] = useState<Form>(EMPTY)
  const [saved, setSaved] = useState<Saved>(null)
  const [more, setMore] = useState(false)
  const [sent, setSent] = useState(false)
  useEffect(() => setSaved(load()), [])
  useEffect(() => {
    if (stage !== 'call') return
    const t = setTimeout(() => setStage('form'), 2600)
    return () => clearTimeout(t)
  }, [stage])

  const start = () => {
    try { document.exitPointerLock() } catch {}
    setSent(false); setForm(saved ? saved.form : EMPTY); setStage('call')
  }
  const set = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }))
  const ok = form.name.trim().length > 1 && form.role.trim() && form.linkedin.trim() && form.why && form.hood
  const submit = () => {
    const s: Saved = { form, at: Date.now() }
    localStorage.setItem(KEY, JSON.stringify(s)); setSaved(s); setSent(true); setStage('idle')
  }
  const stop = (e: React.KeyboardEvent) => e.stopPropagation()
  const ui = (
    <>
      {stage === 'call' && (
        <div className="vz-call">
          <div className="vz-orb" />
          <div><b>THE CITY</b><h3>One moment...</h3><p>Reading your intro.</p></div>
        </div>
      )}
      {stage === 'form' && (
        <div className="vz-sheet" onKeyDown={stop} onKeyUp={stop} onKeyPress={stop}>
          <div className="vz-head"><h2>BECOME VISIBLE</h2><button className="vz-x" onClick={() => setStage('idle')} aria-label="Close">x</button></div>
          <div className="vz-scroll">
            <p className="vz-sub">From your call. Fix anything that&rsquo;s off.</p>
            <label>Name <i>*</i></label>
            <input value={form.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} />
            <label>Role <i>*</i></label>
            <input value={form.role} maxLength={50} onChange={(e) => set({ role: e.target.value })} />
            <label>Company</label>
            <input value={form.company} maxLength={50} onChange={(e) => set({ company: e.target.value })} />
            <label>LinkedIn profile <i>*</i></label>
            <input value={form.linkedin} maxLength={100} placeholder="https://www.linkedin.com/in/" onChange={(e) => set({ linkedin: e.target.value })} />
            {!more ? <button className="vz-more" onClick={() => setMore(true)}>+ Add portfolio and X</button> : (
              <>
                <label>Portfolio</label>
                <input value={form.portfolio} maxLength={100} onChange={(e) => set({ portfolio: e.target.value })} />
                <label>X</label>
                <input value={form.x} maxLength={40} onChange={(e) => set({ x: e.target.value })} />
              </>
            )}
            <hr />
            <h4>What brings you to the city?</h4>
            {WHY.map((w) => (
              <button key={w} className={`vz-opt${form.why === w ? ' on' : ''}`} onClick={() => set({ why: w })}>
                <span>{w}</span><em />
              </button>
            ))}
            <hr />
            <h4>What do you enjoy doing outside work?</h4>
            <input value={form.likes} maxLength={80} placeholder="Beach cricket, filter coffee, 5am runs..." onChange={(e) => set({ likes: e.target.value })} />
            <hr />
            <h4>Where are you based?</h4>
            <div className="vz-hoods">
              {HOODS.map((w) => <button key={w} className={`vz-hood${form.hood === w ? ' on' : ''}`} onClick={() => set({ hood: w })}><em />{w}</button>)}
              {OTHER.map((w) => <button key={w} className={`vz-hood vz-hood--dash${form.hood === w ? ' on' : ''}`} onClick={() => set({ hood: w })}><em />{w}</button>)}
            </div>
            <button className="vz-g" disabled title="Needs a Google OAuth client ID, not set up yet">Continue with Google (not live yet)</button>
            <div style={{ height: 90 }} />
          </div>
          <div className="vz-foot">
            <button className="vz-again" onClick={() => setStage('call')}>Call again</button>
            <button className="vz-submit" disabled={!ok} onClick={submit}>SUBMIT FOR REVIEW &#9656;</button>
          </div>
        </div>
      )}
    </>
  )
  return (
    <>
      {stage === 'idle' && (
        <div className="vz-bar">
          {saved ? (
            <div className="vz-wait">
              <b>{sent ? 'YOU\u2019RE ON THE WAITLIST' : 'YOU\u2019RE ON THE WAITLIST'}</b>
              <span>We&rsquo;ll email you when you&rsquo;re in. Test build: nothing is sent yet.</span>
              <button onClick={start}>Edit</button>
            </div>
          ) : (
            <button className="vz-pill" onClick={start}>BECOME VISIBLE</button>
          )}
        </div>
      )}
      {typeof document !== 'undefined' && createPortal(ui, document.body)}
    </>
  )
}
