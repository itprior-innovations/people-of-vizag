import { active } from './districts/active'
import { BOUNDS } from './layout'

// Walkability grid + A* over the district, for "take me to them" and for the
// residents' wandering. PERF: the grid used to be rebuilt for every search,
// on a window sized by the endpoints, which allocated megabytes per call and
// stalled the tab. It is now built once per district and reused, with the A*
// scratch arrays stamped by generation instead of refilled.

const CELL_MIN = 0.75
const INFLATE = 0.45
/** Cells per side cap: keeps the one-off build bounded in kilometre-wide districts. */
const MAX_CELLS = 900
/** Give up rather than explore a whole district for one walker. */
const MAX_EXPANSIONS = 12000

type Grid = {
  g: Uint8Array
  ox: number
  oz: number
  n: number
  cell: number
  gScore: Float32Array
  came: Int32Array
  stamp: Uint32Array
  gen: number
}

let grid: Grid | null = null
let gridId = ''

const bounds = () => {
  const bb = active.def.bbox
  return bb ? { minX: bb[0], maxX: bb[1], minZ: bb[2], maxZ: bb[3] } : { minX: -BOUNDS, maxX: BOUNDS, minZ: -BOUNDS, maxZ: BOUNDS }
}

function build(): Grid {
  const b = bounds()
  const span = Math.max(b.maxX - b.minX, b.maxZ - b.minZ)
  const cell = Math.max(CELL_MIN, span / MAX_CELLS)
  const n = Math.ceil(span / cell) + 1
  const ox = b.minX
  const oz = b.minZ
  const g = new Uint8Array(n * n)
  const at = (v: number, o: number) => Math.floor((v - o) / cell)
  for (const c of active.def.colliders) {
    if (c.min[1] > 1.6 || c.max[1] < 0.3) continue
    const i0 = Math.max(0, at(c.min[0] - INFLATE, ox))
    const i1 = Math.min(n - 1, at(c.max[0] + INFLATE, ox))
    const j0 = Math.max(0, at(c.min[2] - INFLATE, oz))
    const j1 = Math.min(n - 1, at(c.max[2] + INFLATE, oz))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) g[j * n + i] = 1
  }
  const blocked = active.def.blocked
  if (blocked)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) if (blocked(ox + (i + 0.5) * cell, oz + (j + 0.5) * cell)) g[j * n + i] = 1
  return { g, ox, oz, n, cell, gScore: new Float32Array(n * n), came: new Int32Array(n * n), stamp: new Uint32Array(n * n), gen: 0 }
}

function getGrid(): Grid {
  const id = active.def.id
  if (grid && gridId === id) return grid
  grid = build()
  gridId = id
  return grid
}

const inside = (G: Grid, i: number, j: number) => i >= 0 && j >= 0 && i < G.n && j < G.n
const free = (G: Grid, i: number, j: number) => inside(G, i, j) && G.g[j * G.n + i] === 0
const cellOf = (G: Grid, v: number, o: number) => Math.floor((v - o) / G.cell)
const centerOf = (G: Grid, i: number, o: number) => o + (i + 0.5) * G.cell

function nearestFree(G: Grid, i: number, j: number): [number, number] | null {
  if (free(G, i, j)) return [i, j]
  for (let r = 1; r < 8; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue
        if (free(G, i + di, j + dj)) return [i + di, j + dj]
      }
  return null
}

function lineOfSight(G: Grid, ax: number, az: number, bx: number, bz: number) {
  const d = Math.hypot(bx - ax, bz - az)
  // capped: a straight sight-line across a district must not cost thousands of samples
  const steps = Math.min(400, Math.ceil(d / (G.cell * 0.4)))
  for (let k = 1; k < steps; k++) {
    const t = k / steps
    if (!free(G, cellOf(G, ax + (bx - ax) * t, G.ox), cellOf(G, az + (bz - az) * t, G.oz))) return false
  }
  return true
}

/** Grid A* (8-way, no corner cutting) + line-of-sight smoothing. Returns world XZ waypoints. */
export function findPath(fx: number, fz: number, tx: number, tz: number): [number, number][] | null {
  const G = getGrid()
  const N = G.n
  const s = nearestFree(G, cellOf(G, fx, G.ox), cellOf(G, fz, G.oz))
  const e = nearestFree(G, cellOf(G, tx, G.ox), cellOf(G, tz, G.oz))
  if (!s || !e) return null
  const start = s[1] * N + s[0]
  const goal = e[1] * N + e[0]
  if (start === goal) return [[fx, fz], [tx, tz]]

  const gen = ++G.gen
  const { gScore, came, stamp } = G
  const heapF: number[] = []
  const heapI: number[] = []
  const push = (f: number, idx: number) => {
    heapF.push(f)
    heapI.push(idx)
    let c = heapF.length - 1
    while (c > 0) {
      const p = (c - 1) >> 1
      if (heapF[p] <= heapF[c]) break
      ;[heapF[p], heapF[c]] = [heapF[c], heapF[p]]
      ;[heapI[p], heapI[c]] = [heapI[c], heapI[p]]
      c = p
    }
  }
  const pop = () => {
    const tf = heapF[0]
    const ti = heapI[0]
    const lf = heapF.pop()!
    const li = heapI.pop()!
    if (heapF.length) {
      heapF[0] = lf
      heapI[0] = li
      let c = 0
      for (;;) {
        const l = c * 2 + 1
        const r = l + 1
        let m = c
        if (l < heapF.length && heapF[l] < heapF[m]) m = l
        if (r < heapF.length && heapF[r] < heapF[m]) m = r
        if (m === c) break
        ;[heapF[m], heapF[c]] = [heapF[c], heapF[m]]
        ;[heapI[m], heapI[c]] = [heapI[c], heapI[m]]
        c = m
      }
    }
    return [tf, ti] as [number, number]
  }
  const h = (idx: number) => {
    const dx = Math.abs((idx % N) - e[0])
    const dz = Math.abs(Math.floor(idx / N) - e[1])
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)
  }

  stamp[start] = gen
  gScore[start] = 0
  push(h(start), start)
  let found = false
  let expansions = 0
  while (heapF.length) {
    const [, cur] = pop()
    if (cur === goal) {
      found = true
      break
    }
    if (stamp[cur] !== gen) continue
    if (G.came[cur] === -gen && cur !== start) continue
    G.came[cur] = -gen // closed marker for this generation
    if (++expansions > MAX_EXPANSIONS) return null
    const ci = cur % N
    const cj = Math.floor(cur / N)
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ni = ci + di
        const nj = cj + dj
        if (!free(G, ni, nj)) continue
        if (di && dj && (!free(G, ci + di, cj) || !free(G, ci, cj + dj))) continue
        const nIdx = nj * N + ni
        const cost = gScore[cur] + (di && dj ? Math.SQRT2 : 1)
        if (stamp[nIdx] !== gen || cost < gScore[nIdx]) {
          stamp[nIdx] = gen
          gScore[nIdx] = cost
          came[nIdx] = cur
          push(cost + h(nIdx), nIdx)
        }
      }
  }
  if (!found) return null

  const raw: [number, number][] = []
  for (let c = goal; c !== -1 && c !== start; c = came[c]) raw.push([centerOf(G, c % N, G.ox), centerOf(G, Math.floor(c / N), G.oz)])
  raw.push([fx, fz])
  raw.reverse()
  raw[0] = [fx, fz]

  // String-pull, bounded: only look this many cells ahead, so a long path cannot
  // turn into a quadratic pile of sight-line tests (that is what stalled the tab).
  const LOOKAHEAD = 48
  const out: [number, number][] = [raw[0]]
  let a = 0
  while (a < raw.length - 1) {
    let b = Math.min(raw.length - 1, a + LOOKAHEAD)
    while (b > a + 1 && !lineOfSight(G, raw[a][0], raw[a][1], raw[b][0], raw[b][1])) b--
    out.push(raw[b])
    a = b
  }
  return out
}
