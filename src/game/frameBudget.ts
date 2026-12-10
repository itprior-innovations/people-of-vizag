/** One sustained slow window is enough to step down; normal refresh noise is ignored. */
export function qualityDrop(frames: number, visibleMs: number): 0 | 1 | 2 {
  if (visibleMs < 1800) return 0
  const fps = (1000 * frames) / visibleMs
  return fps < 12 ? 2 : fps < 28 ? 1 : 0
}
