/**
 * The dock's own words. A visitor reads one number there and the client reads it out loud, so the
 * string is built in one place and tested rather than assembled inside JSX where nothing can check it.
 *
 * `QA` shows the fraction (43 OF 82 WALKABLE); without it the dock shows the count alone, because a
 * visitor is told what they can walk to, not what fraction of a build exists.
 */
export const dockLabel = (walkable: number, total: number, qa: boolean): string =>
  qa ? `${walkable} OF ${total} WALKABLE` : `${walkable}`
