import { plates } from '../people/plates'
/**
 * One list of the rectangles the HUD owns.
 *
 * Nameplates and the approach prompt both have to dodge the same furniture, and for a while they
 * each dodged only the pieces they happened to know about: the plates reserved the walk card, the
 * prompt reserved nothing and sat on top of it, cutting the mission line in half. A single list,
 * measured from the live DOM, is the only version that stays true when a new panel is added.
 *
 * The selectors are the painted elements, not their wrappers: a drei <Html> wrapper has no box of
 * its own, so measuring one reserves nothing and the failure is silent.
 */
export const FURNITURE = '.hud-location, .hud-status, .touch-pause, .beach-walk, .prompt, .touch-tip, .joy-hint'

/** Visible, boxed rectangles for the given selectors. Invisible furniture reserves nothing: an
 *  element at opacity 0 is not drawn, so taking space for it costs a name for no reason. */
export function furnitureRects(selector: string = FURNITURE, skip?: Element | null): DOMRect[] {
  if (!selector || typeof document === 'undefined') return []
  const out: DOMRect[] = []
  for (const el of Array.from(document.querySelectorAll(selector))) {
    if (skip && (el === skip || el.contains(skip) || skip.contains(el))) continue
    const cs = getComputedStyle(el)
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue
    const r = el.getBoundingClientRect()
    if (r.width > 1 && r.height > 1) out.push(r)
  }
  return out
}

/**
 * The approach prompt, positioned by the SAME pass that declutters the nameplates.
 *
 * Two loops each dodging the other's previous position is a chase: the chip moved to its plate while
 * the plates moved off where the chip had been, and whichever settled last won, which is how a plate
 * ended up cut by the button and then the button ended up on another plate. So there is one pass, one
 * obstacle list, one order: the chip is placed against furniture only, then the plates are placed
 * against furniture plus the chip.
 */
export const promptSlot: { el: HTMLElement | null; id: string | null } = { el: null, id: null }

/** Place the prompt for the selected person and return its rectangle, or null if it is not shown. */
export function placePrompt(furniture: DOMRect[], plateRects: DOMRect[] = []): DOMRect | null {
  const el = promptSlot.el
  if (!el || !promptSlot.id) return null
  const pw = el.offsetWidth || 160
  const ph = el.offsetHeight || 57
  const clampX = (x: number) => Math.min(Math.max(x, pw / 2 + 8), window.innerWidth - pw / 2 - 8)
  const clampY = (y: number) => Math.min(Math.max(y, 8), window.innerHeight - ph - 8)
  const playerZone = { left: window.innerWidth * 0.34, right: window.innerWidth * 0.76, top: window.innerHeight * 0.3, bottom: window.innerHeight }
  // The chip yields to the plates, not the other way round: a name is content and the chip is a
  // control, and a control that pushes a name off the screen has cost the visitor something they
  // cannot recover by tapping. The declutter no longer reserves the chip; the chip avoids the
  // plates it can see.
  const all = [...furniture, ...plateRects]
  const clear = (x: number, y: number) =>
    !all.some((q) => x - pw / 2 < q.right + 4 && x + pw / 2 > q.left - 4 && y < q.bottom + 4 && y + ph > q.top - 4) &&
    !(x - pw / 2 < playerZone.right && x + pw / 2 > playerZone.left && y < playerZone.bottom && y + ph > playerZone.top)
  const plateEl = plates.get(promptSlot.id)?.el as HTMLElement | undefined
  const pr = plateEl ? plateEl.getBoundingClientRect() : null
  const anchor = pr && pr.height ? pr : new DOMRect(window.innerWidth / 2 - 40, 40, 80, 20)
  const cx = anchor.left + anchor.width / 2
  const xs: number[] = [cx]
  for (const q of all) xs.push(q.left - pw / 2 - 6, q.right + pw / 2 + 6)
  // Preferred slot: directly under the mission card, on its left edge. It is stable (the card does
  // not move), clear of the character, and it is where a player looks for the next action after
  // reading the card. Everything below is the fallback when that slot is taken.
  const cardEl = typeof document !== 'undefined' ? document.querySelector('.beach-walk') : null
  const card = cardEl ? cardEl.getBoundingClientRect() : null
  const tries: [number, number][] = []
  if (card && card.height > 1) tries.push([card.left + pw / 2 + 8, card.bottom + 8])
  for (const y of [anchor.bottom + 6, anchor.top - ph - 6]) for (const x of xs) tries.push([x, y])
  for (const q of all) tries.push([cx, q.bottom + 6])
  tries.push([window.innerWidth / 2, 96])
  const ceiling = window.innerHeight * 0.62
  const pick = tries.map(([x, y]): [number, number] => [clampX(x), clampY(y)]).find(([x, y]) => y + ph <= ceiling && clear(x, y))
  let [x, y] = pick ?? [clampX(window.innerWidth / 2), clampY(96)]
  for (let guard = 0; guard < 3; guard++) {
    const hits = all.filter((q) => x - pw / 2 < q.right + 4 && x + pw / 2 > q.left - 4 && y < q.bottom + 4 && y + ph > q.top - 4)
    if (!hits.length) break
    y = clampY(Math.max(...hits.map((q) => q.bottom)) + 6)
  }
  el.style.left = `${x.toFixed(1)}px`
  el.style.top = `${y.toFixed(1)}px`
  el.style.bottom = 'auto'
  el.style.translate = '-50% 0'
  return new DOMRect(x - pw / 2, y, pw, ph)
}
