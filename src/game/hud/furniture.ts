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
