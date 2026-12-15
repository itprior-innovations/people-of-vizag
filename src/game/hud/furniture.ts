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
/** Every element the furniture selector matched, with why it did or did not reserve. QA only: an
 *  element that exists and an element that reserves are two different facts, and a panel that is fading
 *  in is visible while reserving nothing, which is how a chip ends up drawn over a card that is on
 *  screen. This records the skip reason so that hole can be measured instead of guessed. */
export const furnitureDebug: {
  cls: string
  op: string
  vis: string
  disp: string
  reserved: boolean
  why: string | null
  rect: [number, number, number, number]
}[] = []

export function furnitureRects(selector: string = FURNITURE, skip?: Element | null): DOMRect[] {
  if (!selector || typeof document === 'undefined') return []
  const out: DOMRect[] = []
  // THE THRESHOLD IS 0.05 AND THE CSS DEPENDS ON IT. The entrance keyframes prompt-in and fade-in start
  // at opacity 0.06 precisely so that a panel animating in reserves space from its first drawn frame
  // instead of being skipped as invisible while a person can already see it. Raise this number and you
  // must raise theirs, or every panel using those two animations goes back to being drawn but unreserved
  // for the length of its entrance. Two comments, one number, both ends.
  furnitureDebug.length = 0
  for (const el of Array.from(document.querySelectorAll(selector))) {
    if (skip && (el === skip || el.contains(skip) || skip.contains(el))) continue
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    const dbg = {
      cls: (el.className || '').toString().slice(0, 34),
      op: cs.opacity,
      vis: cs.visibility,
      disp: cs.display,
      reserved: false,
      why: null as string | null,
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] as [number, number, number, number],
    }
    if (cs.display === 'none') dbg.why = 'display none'
    else if (cs.visibility === 'hidden') dbg.why = 'visibility hidden'
    else if (Number(cs.opacity) < 0.05) dbg.why = 'opacity under 0.05'
    else if (!(r.width > 1 && r.height > 1)) dbg.why = 'no box'
    else { dbg.reserved = true; out.push(r) }
    furnitureDebug.push(dbg)
  }
  return out
}

/** Is the mission card up? The card is onboarding with a job to do, not furniture to compete with, so
 *  the prompt keys off its own visible state: while it is drawn the prompt is not drawn at all. That
 *  state changes rarely (dismissed, completed, or re-opened from its chip), which is why it cannot
 *  flicker the way a per-frame overlap test did. */
export function missionCardUp(): boolean {
  if (typeof document === 'undefined') return false
  const card = document.querySelector<HTMLElement>('.beach-walk')
  if (!card) return false
  const cs = getComputedStyle(card)
  return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) >= 0.05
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

/**
 * The slot the prompt is holding, and how long it has been contested.
 *
 * The placement used to be re-argued every frame against nameplates that move as the camera settles, so
 * a slot free on one frame was taken on the next and the chip flickered in and out. Two reads a second
 * apart gave visibility visible and then hidden with the same rect. So the slot is chosen once per
 * person and kept; it is released only if furniture holds it for CONTEST_MS, which is long enough that
 * a single frame of overlap cannot blink the chip away.
 */
const CONTEST_MS = 350 // kept for the record: the number this rule used before it was withdrawn
const hold: { id: string | null; slot: 'above' | 'below' | null; contestedSince: number } = {
  id: null,
  slot: null,
  contestedSince: 0,
}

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
  const plateEl = document.querySelector<HTMLElement>(`.np[data-id="${promptSlot.id}"]`)
  const name = plateEl ? plateEl.querySelector<HTMLElement>('.np-name') : null
  const pr = name ? name.getBoundingClientRect() : null
  if (!pr || pr.width < 10 || pr.height < 6) {
    el.style.visibility = 'hidden'
    return null
  }
  // The slots are measured from the PLATE, not the name. Below the name is where the plate's own role
  // line sits, so a chip placed six pixels under the name covered "Konda Labs" with its top edge and
  // left the tail poking out beside it. That was visible in every state the chip renders in, not just
  // when focused, because the chip renders on approach, not on hover or focus.
  const pl = plateEl ? plateEl.getBoundingClientRect() : pr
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
  // Above the plate first, at every width. Below a plate is the next person down the street: the 1280
  // crop showed the chip clearing its own role line by 40 px and landing on the name underneath. Above
  // is sky. Below is used only when above is blocked, and never sideways: both slots are attached to
  // this person, a third position is not.
  // Ten pixels above the plate, not six: at six the chip's lower edge sat close enough to the name that
  // the plate's own drop shadow and outline read as a second copy of the name under the chip.
  const at = { above: clampY(pl.top - ph - 10), below: clampY(pl.bottom + 6) }
  if (hold.id !== promptSlot.id) {
    hold.id = promptSlot.id
    hold.slot = null
    hold.contestedSince = 0
    // A chip for a new person gets one entrance animation. The same chip moving because the card
    // closed does not: a control whose position is computed must arrive where it was put, in one
    // frame. Measured before this: y 129 for six samples then 115, the entrance transform easing out
    // under a 10 px gap that read as 4 px of overlap for a second.
    delete el.dataset.placed
    el.style.animation = ''
    el.classList.remove('prompt--tight')
  }
  // The mission card is onboarding with a job to do, not furniture to compete with. While it is up the
  // prompt is not drawn at all; once it is dismissed or completed the prompt appears in its held slot.
  const cardUp = missionCardUp()
  // Written every frame, not once per person: the old hook froze the furniture boxes from the frame the
  // slot was first chosen, so reading it later showed a card box eight pixels above the live card and a
  // null slot, and that stale snapshot is what a diagnostic must never hand back.
  ;(window as unknown as { __promptBox?: unknown }).__promptBox = {
    cardUp,
    debug: furnitureDebug,
    slot: hold.slot,
    above: at.above,
    below: at.below,
    pw,
    ph,
    freeAbove: free(at.above),
    freeBelow: free(at.below),
    furniture: furniture.map((q) => [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)]),
  }
  if (cardUp) {
    el.style.visibility = 'hidden'
    return null
  }
  // Both attached slots blocked: go compact now, not after a timer. The timer path below never fired
  // for a held slot in the measurement (freeAbove false, freeBelow false, chip still 200 px), and a
  // chip that shrinks on the frame it needs to is easier to reason about than one that shrinks after
  // 350 ms of contention. Once compact it stays compact for this person's visit, so it cannot oscillate.
  if (!free(at.above) && !free(at.below)) el.classList.add('prompt--tight')
  if (hold.slot && !free(at[hold.slot])) {
    // Furniture is in the held slot. Switch to the other attached slot if that one is clear, rather
    // than hiding: hiding is what blinked, and a control that alternates between the two sides of the
    // same name is still attached to that name. If both are blocked it stays where it is and lets the
    // paint order decide, because the alternative is removing the affordance entirely.
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    if (!hold.contestedSince) hold.contestedSince = now
    else if (now - hold.contestedSince > CONTEST_MS) {
      const other = hold.slot === 'above' ? 'below' : 'above'
      if (free(at[other])) hold.slot = other
      // Both slots blocked: the held slot stays where it is and the chip drops to the compact form,
      // because a 200 px slab over a neighbour is worse than a smaller control on the right one. Found
      // by injecting two elements that match the furniture selector over both slots: freeAbove false,
      // freeBelow false, and the chip stayed full width because this branch never asked for compact.
      else el.classList.add('prompt--tight')
      hold.contestedSince = 0
    }
  } else {
    hold.contestedSince = 0
  }
  if (!hold.slot) {
    const order: ('above' | 'below')[] = ['above', 'below']
    hold.slot = order.find((k) => free(at[k])) ?? null
    // Neither slot clear at the full 200 px: drop to the compact form rather than paint a slab over a
    // neighbour. It is measured on the next frame, and it stays for this person's visit so the chip
    // cannot grow, shrink and grow again.
    if (!hold.slot) el.classList.add('prompt--tight')
    hold.contestedSince = 0
  }
  // Once the slot is held it is kept for the visit. Releasing it when furniture wandered into it made
  // the chip blink visible-hidden-visible at about one hertz: the obstruction arrived, the slot was
  // given up, the slot freed, it was taken again. Measured, ten samples four hundred milliseconds
  // apart came back visible, visible, hidden, hidden, hidden, visible, visible, visible, visible,
  // visible. The chip is at z 40 and the furniture that can overlap it is drawn above or beside it, so
  // an overlap is a paint order question, not a reason to remove the control.
  // NOT reset here. This line used to zero the contest timer on every frame, which made the branch
  // above unreachable: the timer was set and cleared within the same frame, so no contest ever lasted
  // CONTEST_MS and the compact fallback was dead code. Measured with two elements matching the
  // furniture selector injected over both slots: freeAbove false, freeBelow false, chip still 200 px.
  const y = hold.slot ? at[hold.slot] : undefined
  if (y === undefined) {
    el.style.visibility = 'hidden'
    return null
  }
  if (el.dataset.placed) el.style.animation = 'none'
  else el.dataset.placed = '1'
  el.style.visibility = 'visible'
  el.style.left = `${x.toFixed(1)}px`
  el.style.top = `${y.toFixed(1)}px`
  el.style.bottom = 'auto'
  el.style.translate = '-50% 0'
  return new DOMRect(x - pw / 2, y, pw, ph)
}
