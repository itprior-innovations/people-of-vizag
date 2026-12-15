/**
 * The element the nameplates mount into.
 *
 * drei's <Html> appends its wrapper to the end of <body> when it has no portal target, so every
 * nameplate landed after the whole interface in the tab order: past the HUD controls, past the credits
 * disclosure, past the document itself. Measured, the tab cycle read chip, view pill, two find buttons,
 * pause, the person prompt, the credits summary, BODY, and only then the three plates.
 *
 * The order is authored here instead: one container rendered with the game, after the HUD chrome and
 * before the credits in layout.tsx. It is fixed and inset to the viewport with no z-index of its own, so
 * the plates keep positioning against the viewport and keep their own z range (28/26) rather than being
 * trapped in a new stacking context.
 */
export const platePortal: { current: HTMLElement | null } = { current: null }
