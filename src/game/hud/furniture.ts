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

  // Anchored to the visible name, or not drawn at all.
  //
  // The rule, learned the hard way: the mission card's slot belongs to the mission card, and a control
  // on a person belongs to that person. The old version preferred a slot under the card and slid the
  // chip to whatever space was free, which put a VIEW PROFILE button over an empty piece of road with
  // no name above it and nobody under it. A prompt that cannot sit on its plate is worth less than no
  // prompt, so a collision hides it for that frame instead of moving it.
  const name = document.querySelector<HTMLElement>(`.np[data-id="${promptSlot.id}"] .np-name`)
  const pr = name ? name.getBoundingClientRect() : null
  if (!pr || pr.width < 10 || pr.height < 6) {
    el.style.visibility = 'hidden'
    return null
  }
  const x = clampX(pr.left + pr.width / 2)
  // Furniture only. Another person's name is content, and a chip that sits beside its own name for a
  // moment is worth more than no affordance at all: measured at spawn, the slot under the name is
  // taken by another nameplate, so treating plates as obstacles hid the prompt exactly where a visitor
  // first needs it. The mission card still wins, because it is furniture and it is above the names.
  const free = (y: number) => {
    const box = { left: x - pw / 2, right: x + pw / 2, top: y, bottom: y + ph }
    return !furniture.some(
      (q) => box.left < q.right + 4 && box.right > q.left - 4 && box.top < q.bottom + 4 && box.bottom > q.top - 4,
    )
  }
  // Under the name first, above it second: both are attached to the person. If neither is free, the
  // prompt is not drawn at all rather than moved somewhere it would read as detached.
  // One deterministic order per input. On a phone the primary slot is ABOVE the name: below a name on
  // touch is the ground and the thumb, and the names move about; above it is sky, which does not. On a
  // desktop the chip goes under the name. No sideways sliding in either case: if the one slot that
  // belongs to this person is taken, nothing is drawn.
  const touch = typeof window !== 'undefined' && window.matchMedia('(max-width: 520px)').matches
  const slots = touch ? [clampY(pr.top - ph - 6), clampY(pr.bottom + 6)] : [clampY(pr.bottom + 6), clampY(pr.top - ph - 6)]
  const y = slots.find(free)
  if (y === undefined) {
    el.style.visibility = 'hidden'
    return null
  }
  el.style.visibility = 'visible'
  el.style.left = `${x.toFixed(1)}px`
  el.style.top = `${y.toFixed(1)}px`
  el.style.bottom = 'auto'
  el.style.translate = '-50% 0'
  return new DOMRect(x - pw / 2, y, pw, ph)
}
