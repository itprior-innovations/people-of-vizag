'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// "Become Visible" for Vizag: a short intro call, one form, then the review waitlist.
// Local only: nothing leaves the device. Own copy and design. Telugu wording is UNCONFIRMED.

const KEY = 'pov.visible.v1'
const WHY = ['Moved here for work', 'Building something', 'Remote from Vizag', 'Studying', 'Visiting often', 'Just curious']
const HOODS = ['RK Beach', 'Jagadamba', 'Rushikonda', 'MVP Colony', 'Siripuram', 'Dwaraka Nagar', 'Gajuwaka', 'Simhachalam', 'Madhurawada', 'Seethammadhara']
const LIKES = ['Beach walks', 'Cricket', 'Filter coffee', 'Photography', 'Fishing harbour', 'Temples', 'Film', 'Cycling', 'Street food', 'Music']

type Form = { why: string; likes: string[]; hood: string; name: string; role: string; company: string; linkedin: string; portfolio: string; x: string }
type Saved = { form: Form; state: 'review'; at: number } | null
const EMPTY: Form = { why: '', likes: [], hood: '', name: '', role: '', company: '', linkedin: '', portfolio: '', x: '' }

function load(): Saved {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null }
}

const LINES = ['The City: one moment...', 'Reading your intro', 'Checking the beach is open', 'Ready. Tell me about you']

export function Visible() {
  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<'call' | 'form' | 'done'>('call')
  const [line, setLine] = useState(0)
  const [form, setForm] = useState<Form>(EMPTY)
  const [saved, setSaved] = useState<Saved>(null)
  useEffect(() => setSaved(load()), [])
  useEffect(() => {
    if (!open || stage !== 'call') return
    const t = setInterval(() => setLine((l) => {
      if (l >= LINES.length - 1) { clearInterval(t); setTimeout(() => setStage('form'), 500); return l }
      return l + 1
    }), 750)
    return () => clearInterval(t)
  }, [open, stage])

  const start = () => {
    try { document.exitPointerLock() } catch {}
    setLine(0); setStage('call'); if (saved) setForm(saved.form); setOpen(true)
  }
  const set = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }))
  const tog = (l: string) => set({ likes: form.likes.includes(l) ? form.likes.filter((x) => x !== l) : [...form.likes, l] })
  const ok = form.why && form.hood && form.name.trim().length > 1 && form.role.trim()
  const submit = () => {
    const s: Saved = { form, state: 'review', at: Date.now() }
    localStorage.setItem(KEY, JSON.stringify(s)); setSaved(s); setStage('done')
  }
  const stop = (e: React.KeyboardEvent) => e.stopPropagation()

  return (
    <>
      <div className="vz-bar">
        {saved ? (
          <button className="vz-pill vz-pill--wait" onClick={start}>
            <i /> IN REVIEW · {saved.form.name.toUpperCase()} · TAP TO EDIT
          </button>
        ) : (
          <button className="vz-pill" onClick={start}>BECOME VISIBLE</button>
        )}
      </div>
      {open && createPortal(
        <div className="vz-back" onKeyDown={stop} onKeyUp={stop} onKeyPress={stop}>
          <div className="vz-card">
            <button className="vz-x" onClick={() => setOpen(false)} aria-label="Close">x</button>
            {stage === 'call' && (
              <div className="vz-call">
                <div className="vz-ring"><span>V</span></div>
                <div className="vz-lines">{LINES.slice(0, line + 1).map((l, i) => <p key={l} className={i === line ? 'on' : ''}>{l}</p>)}</div>
              </div>
            )}
            {stage === 'form' && (
              <div className="vz-form">
                <h2>Become visible in Vizag</h2>
                <p className="vz-note">Stays on this device. Reviewed by hand before you appear.</p>
                <label>What brings you to the city?</label>
                <div className="vz-chips">{WHY.map((w) => <button key={w} className={form.why === w ? 'on' : ''} onClick={() => set({ why: w })}>{w}</button>)}</div>
                <label>Outside work, you like</label>
                <div className="vz-chips">{LIKES.map((w) => <button key={w} className={form.likes.includes(w) ? 'on' : ''} onClick={() => tog(w)}>{w}</button>)}</div>
                <label>Where are you based?</label>
                <div className="vz-chips">{HOODS.map((w) => <button key={w} className={form.hood === w ? 'on' : ''} onClick={() => set({ hood: w })}>{w}</button>)}</div>
                <div className="vz-grid">
                  <input placeholder="Name" value={form.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} />
                  <input placeholder="Role" value={form.role} maxLength={40} onChange={(e) => set({ role: e.target.value })} />
                  <input placeholder="Company (optional)" value={form.company} maxLength={40} onChange={(e) => set({ company: e.target.value })} />
                  <input placeholder="LinkedIn (optional)" value={form.linkedin} maxLength={80} onChange={(e) => set({ linkedin: e.target.value })} />
                  <input placeholder="Portfolio (optional)" value={form.portfolio} maxLength={80} onChange={(e) => set({ portfolio: e.target.value })} />
                  <input placeholder="X (optional)" value={form.x} maxLength={40} onChange={(e) => set({ x: e.target.value })} />
                </div>
                <button className="vz-go" disabled={!ok} onClick={submit}>SUBMIT FOR REVIEW</button>
                <button className="vz-alt" onClick={() => { setLine(0); setStage('call') }}>Call again</button>
                <button className="vz-g" disabled title="Needs a Google OAuth client ID, not set up yet">Continue with Google · not live yet</button>
              </div>
            )}
            {stage === 'done' && (
              <div className="vz-done">
                <div className="vz-ring vz-ring--ok"><span>✓</span></div>
                <h2>You are on the waitlist</h2>
                <p>Status: IN REVIEW. A reviewer checks every profile before it shows in the city. Test build: nothing is sent anywhere yet.</p>
                <button className="vz-go" onClick={() => setOpen(false)}>BACK TO THE BEACH</button>
                <button className="vz-alt" onClick={() => { setLine(0); setStage('call') }}>Call again</button>
              </div>
            )}
          </div>
        </div>, document.body)}
    </>
  )
}
