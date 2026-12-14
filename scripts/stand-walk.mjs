#!/usr/bin/env node
// The walk proof for a stand point: candidates come from the street, and the app's own arrival test
// decides which of them a body can actually stand on with the place in sight.
//
//   node scripts/stand-walk.mjs "Cafe Coffee Day" 1281.3 -938.2
//
// Why this exists: a stand point is a place a person can stand, so it cannot be chosen because it looks
// clear on a plan. This runs the same test the arrival runs — planArrival, the paving test and the sight
// line — through the app's &standprobe=1 mode, and it reports WHY a candidate failed rather than only
// that it did. The four reasons have different fixes:
//
//   walk     the standing point is inside modelled geometry (a wall, a plinth, a parked box)
//   sight    the point is fine but the place cannot be seen from it; the blocking box is named
//   arrival  the point is clear and in sight, but the arrival refuses, so the card would not open
//   ok       the candidate passes all three
//
// A failure with no reason is a bug in this harness, not a verdict on the candidate.
//
// It does not decide a stand on its own authority: it writes the candidates into stands.json, rebuilds,
// probes, and prints the verdicts. The winner is written back only when one passes.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync, spawn } from 'node:child_process'
import { openSync } from 'node:fs'

const args = process.argv.slice(2)
const candsFlag = args.indexOf('--cands')
const forced = candsFlag >= 0 ? JSON.parse(args[candsFlag + 1]) : null
const [name, sx, sz] = args.filter((_, i) => candsFlag < 0 || (i !== candsFlag && i !== candsFlag + 1))
if (!name || !sx) {
  console.error('usage: node scripts/stand-walk.mjs "<place name>" <x> <z>')
  process.exit(2)
}
const district = 'rkbeach'
const standsPath = new URL('../src/game/districts/osmkit/stands.json', import.meta.url)
const placesPath = new URL('../src/game/districts/osmkit/places.json', import.meta.url)
const key = (v) => v.toLowerCase().replace(/[^a-z0-9]+/g, '')

// 1. candidates from the street, not from the building
const cands = forced ?? JSON.parse(execFileSync('node', [new URL('./stand_candidates.mjs', import.meta.url).pathname, name, sx, sz], { encoding: 'utf8' })).cands
if (!cands?.length) {
  console.error(`stand-walk: no candidates for ${name}`)
  process.exit(1)
}

// 2. the name has to be a Places row for the app to probe it, and a row with a record is legitimate
const places = JSON.parse(readFileSync(placesPath, 'utf8'))
const inPanel = (places[district] ?? []).some((p) => key(p.n) === key(name))
if (!inPanel) {
  places[district] = [...(places[district] ?? []), { n: name }]
  writeFileSync(placesPath, JSON.stringify(places, null, 2) + '\n')
  console.log(`stand-walk: added ${name} to the ${district} panel so it can be walked to`)
}

// 3. candidates into the stand record, with x/z left as the first candidate so the row resolves
const stands = JSON.parse(readFileSync(standsPath, 'utf8'))
const prev = stands[district][key(name)]
// The candidates go in for the probe to test, but the stand point itself is only written when one
// passes: a run that finds nothing must leave the previous stand exactly as it was. A deliberately
// broken candidate left in place is how the panel refused a point the harness had already rejected.
stands[district][key(name)] = { ...(prev ?? {}), x: prev?.x ?? cands[0][0], z: prev?.z ?? cands[0][1], cands }
writeFileSync(standsPath, JSON.stringify(stands, null, 2) + '\n')

// 4. build and probe
execFileSync('sh', ['/tmp/build.sh'], { stdio: 'inherit' })

const CPORT = String(10700 + Math.floor(Math.random() * 200))
const chrome = spawn('google-chrome', ['--headless=new', `--remote-debugging-port=${CPORT}`, '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', '--disable-dev-shm-usage', '--window-size=390,844', 'about:blank', `--user-data-dir=/tmp/cprof-stand-${CPORT}`], { stdio: ['ignore', 'ignore', openSync('/tmp/chrome-stand.log', 'w')] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function wsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${CPORT}/json/list`)
      const l = await r.json()
      const p = l.find((t) => t.type === 'page')
      if (p?.webSocketDebuggerUrl) return p.webSocketDebuggerUrl
    } catch {}
    await sleep(300)
  }
  throw new Error('no target')
}
const ws = new WebSocket(await wsUrl())
await new Promise((r) => (ws.onopen = r))
let id = 0
const pend = new Map()
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pend.has(m.id)) {
    const { res, rej } = pend.get(m.id)
    pend.delete(m.id)
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result)
  }
}
const send = (method, params = {}) => new Promise((res, rej) => { const mid = ++id; pend.set(mid, { res, rej }); ws.send(JSON.stringify({ id: mid, method, params })) })
await send('Page.enable')
await send('Runtime.enable')
const ev = async (e) => { const r = await send('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.exceptionDetails ? 'ERR ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text) : r.result.value }

await send('Page.navigate', { url: `http://127.0.0.1:8099/people-of-vizag/?standprobe=1&comp=1` })
// The Places panel, and with it the probe, only mounts once the visitor is in play: the opening
// screen has to be entered first or nothing is ever measured.
const tap = async (x, y) => { await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(60); await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }) }
for (let i = 0; i < 80; i++) { await sleep(250); if (await ev('!!window.__scene')) break }
for (let i = 0; i < 40; i++) {
  const r = JSON.parse(await ev(`(()=>{const b=document.querySelector('.intro-cta .btn-primary')||document.querySelector('.intro-cta button');if(!b)return JSON.stringify({b:false});const q=b.getBoundingClientRect();return JSON.stringify({b:true,x:Math.round(q.x+q.width/2),y:Math.round(q.y+q.height/2),op:getComputedStyle(b).opacity})})()`))
  if (r.b && Number(r.op) > 0.9) { await tap(r.x, r.y); break }
  await sleep(500)
}
let probe = null
for (let i = 0; i < 120; i++) {
  await sleep(400)
  const raw = await ev('window.__standprobe ? JSON.stringify(window.__standprobe) : ""')
  if (raw && raw !== '""') { probe = JSON.parse(raw); break }
}
if (!probe) { console.error('stand-walk: the probe never reported'); process.exit(1) }

const row = probe[name] ?? Object.entries(probe).find(([k]) => key(k) === key(name))?.[1]
if (!row) { console.error(`stand-walk: ${name} was not probed`); process.exit(1) }

// The panel's own arrival, when the build exposes it: that is the test the visitor meets.
const realArrival = async (x, z) => {
  const r = await ev(`window.__checkArrival ? JSON.stringify(window.__checkArrival(${JSON.stringify(name)}, ${x}, ${z})) : null`)
  try { return r && r !== 'null' ? JSON.parse(r) : null } catch { return null }
}
const classify = (t) => {
  if (t.ok) return 'ok'
  if (t.walk === false) return 'walk'
  if (t.sight === false) return 'sight'
  if (t.why) return 'arrival'
  return 'no reason (harness bug)'
}
const verdicts = []
for (const t of row.tried) {
  const real = await realArrival(t.x, t.z)
  const base = { i: t.i, x: t.x, z: t.z, verdict: classify(t), why: t.why ?? null, box: t.box, sightBox: t.sightBox, clear: t.clear }
  if (real && !real.ok) {
    // the panel refuses it even though the probe passed: the reason from the panel wins
    base.verdict = 'arrival'
    base.why = real.reason
  }
  verdicts.push(base)
  if (real && real.ok) break
}
chrome.kill()
console.log(JSON.stringify({ name, place: row.place, verdicts }, null, 1))
const win = verdicts.find((v) => v.verdict === 'ok')
if (win) {
  stands[district][key(name)] = { x: win.x, z: win.z, cands }
  writeFileSync(standsPath, JSON.stringify(stands, null, 2) + '\n')
  console.log(`stand-walk: ${name} stands at ${win.x}, ${win.z} (candidate ${win.i})`)
} else {
  console.log(`stand-walk: no candidate passed for ${name}; nothing written`)
}
process.exit(0)
