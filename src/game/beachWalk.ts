export type WalkStop = { x: number; z: number; r: number; title: string; hint: string }
export type WalkProgress = { next: number; needsExit: boolean }

/** Count only a fresh arrival; entering or resuming inside a stop doesn't complete it. */
export function advanceWalk(progress: WalkProgress, stop: WalkStop, x: number, z: number): WalkProgress {
  const inside = Math.hypot(stop.x - x, stop.z - z) < stop.r
  if (!inside && progress.needsExit) return { ...progress, needsExit: false }
  if (inside && !progress.needsExit) return { next: progress.next + 1, needsExit: true }
  return progress
}
