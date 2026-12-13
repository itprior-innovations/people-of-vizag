export type Lod = 'near' | 'mid' | 'far' | 'off'

type Plate = { el: HTMLDivElement; d: number; want: Lod; x: number; y: number; behind: boolean; shown: Lod; tall?: boolean; shift?: number }

/** Per-frame nameplate requests, written by each <Person/>, resolved by declutter(). */
export const plates = new Map<string, Plate>()

/** Set once per frame by <People/>: is the intro card on screen? The landing runs with phase already
 *  'play' behind the title, so phase cannot tell a preview from a walk. */
export const uiState = { introUp: false }

// Approximate on-screen footprint (px) of a plate at each detail level.
// Measured, not estimated. These were 250x86, 210x46 and 130x24 - guesses that were up to three
// times the real width of a plate at 390, so the declutter dropped plates that would have fitted and
// the landing showed three names where four is the target. At 390 the far plate measures 40-85 px
// wide and 27 px tall; the numbers below are the largest measured in each band, with a little slack
// for the longest name.
const SIZE: Record<Exclude<Lod, 'off'>, [number, number]> = {
  near: [210, 62],
  mid: [160, 40],
  far: [92, 28],
}
/** Extra height a two-line status adds to the plate (Phase 5F). */
const STATUS_H: Record<Exclude<Lod, 'off'>, number> = { near: 18, mid: 0, far: 0 }
const DEMOTE: Record<Lod, Lod> = { near: 'far', mid: 'far', far: 'off', off: 'off' }

/**
 * Closest person keeps the richest plate; anyone further whose plate would
 * collide is demoted (to name-only, then hidden). Keeps crowds readable.
 */
export function declutter(width: number, height: number, preview = false, reserved: DOMRect[] = [], entry = false) {
  const list = [...plates.values()].sort((a, b) => a.d - b.d)
  const placed: [number, number, number, number][] = []
  for (const p of list) {
    let lod: Lod = p.behind || !Number.isFinite(p.x + p.y) || p.want === 'off' ? 'off' : entry ? 'far' : p.want
    const cx = ((p.x + 1) / 2) * width
    const cy = ((1 - p.y) / 2) * height
    while (lod !== 'off') {
      const [w, base] = SIZE[lod]
      const h = base + (p.tall ? STATUS_H[lod] : 0)
      const r: [number, number, number, number] = [cx - w / 2, cy - h, cx + w / 2, cy]
      // An edge counts as occupied: a plate half outside the window showed as a clipped green
      // badge at 800, so a plate that would be cut is demoted or dropped instead.
      // Preview allows a plate to hang a fifth of its width past the frame edge, play does not. Skipping
      // the rule entirely (the previous version) let plates sit wholly outside the frame and still
      // count as painted, so the number stopped meaning what a person sees.
      const slack = preview ? w * 0.2 : 0
      const edge = r[0] < 4 - slack || r[2] > width - 4 + slack || r[1] < 4 || r[3] > height - 4
      const gap = 4
      const overlaps = (x0: number, y0: number, x1: number, y1: number) =>
        r[0] < x1 + gap && r[2] > x0 - gap && r[1] < y1 + gap && r[3] > y0 - gap
      const hit = edge || placed.some((q) => overlaps(...q)) || reserved.some((q) => overlaps(q.left, q.top, q.right, q.bottom))
      if (!hit) {
        placed.push(r)
        break
      }
      // A plate whose only problem is HUD furniture above it steps down instead of disappearing.
      // Dropping it outright is how the person nearest the mission card lost her name while the
      // card sat there with fragments of her label around it; a name that moves is still a name.
      const onlyFurniture = !edge && !placed.some((q) => overlaps(...q)) && reserved.some((q) => overlaps(q.left, q.top, q.right, q.bottom))
      if (onlyFurniture) {
        const blocked = reserved.filter((q) => overlaps(q.left, q.top, q.right, q.bottom))
        const drop = Math.min(...blocked.map((q) => q.bottom - r[1] + gap))
        if (drop > 0 && drop <= 90 && r[3] + drop <= height - 4 && !placed.some((q) => overlaps(r[0], r[1] + drop, r[2], r[3] + drop))) {
          placed.push([r[0], r[1] + drop, r[2], r[3] + drop])
          p.shift = drop
          break
        }
      }
      lod = DEMOTE[lod]
    }
    // Visibility is decided here and nowhere else. It used to be driven by a CSS attribute on the
    // wrapper (`.np[data-lod="off"]`), which never matched because React rewrote the attribute on
    // every re-render: the rule was decorative, the plates always painted, and the counter disagreed
    // with the screen for hours. One variable, no proxy: this pass sets the element's own display.
    p.shown = lod
    const hidden = lod === 'off'
    if ((p.el.style.display === 'none') !== hidden) p.el.style.display = hidden ? 'none' : ''
    const shift = hidden ? 0 : p.shift || 0
    p.shift = 0
    if (p.el.style.translate !== `0 ${shift}px`) p.el.style.translate = `0 ${shift}px`
    // data-lod stays as a read-only detail switch for the mid/far rules (role, building, status).
    if (!hidden && p.el.dataset.lod !== lod) p.el.dataset.lod = lod
  }
}
