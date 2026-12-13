import { spawn } from 'node:child_process'
import { writeFileSync, openSync } from 'node:fs'
const [url, outFile] = process.argv.slice(2)
const CPORT = process.env.CPORT || '9750'
const chrome = spawn('google-chrome', ['--headless=new','--remote-debugging-port='+CPORT,'--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--hide-scrollbars','--disable-dev-shm-usage','--window-size=1440,900','about:blank',`--user-data-dir=/tmp/cprof-${CPORT}`], { stdio: ['ignore','ignore',openSync('/tmp/chrome-genverdicts.log','w')] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function getWs(){for(let i=0;i<30;i++){try{const r=await fetch(`http://127.0.0.1:${CPORT}/json/list`);const l=await r.json();const p=l.find(t=>t.type==='page');if(p?.webSocketDebuggerUrl)return p.webSocketDebuggerUrl}catch{}await sleep(400)}throw new Error('no target')}
const ws = new WebSocket(await getWs())
await new Promise((r) => (ws.onopen = r))
let id=0; const pend=new Map()
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data); if(m.id&&pend.has(m.id)){const {res,rej}=pend.get(m.id); pend.delete(m.id); m.error?rej(new Error(JSON.stringify(m.error))):res(m.result)}}
const send=(method,params={})=>new Promise((res,rej)=>{const mid=++id; pend.set(mid,{res,rej}); ws.send(JSON.stringify({id:mid,method,params}))})
const ev=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true}); if(r?.exceptionDetails) return null; return r?.result?.value}
await send('Page.enable'); await send('Runtime.enable')
await send('Page.navigate', { url })
let rows = null
for (let i = 0; i < 60; i++) {
  await sleep(1500)
  rows = await ev(`(() => { const r = window.__rowprobe; if (!r || r.length !== 105) return null; return JSON.stringify(r) })()`)
  if (rows) break
}
if (!rows) { console.error('GENVERDICTS FAILED: no row probe'); chrome.kill(); process.exit(1) }
const parsed = JSON.parse(rows)
const out = {}
for (const r of parsed) out[r.n] = { walks: !!r.walkable, why: r.why ?? null }
const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]))
const json = JSON.stringify(sorted, null, 0)
writeFileSync(outFile, json + '\n')
console.log('GENVERDICTS', Object.keys(out).length, 'rows,', Object.values(out).filter((v) => v.walks).length, 'walkable')
chrome.kill(); process.exit(0)
