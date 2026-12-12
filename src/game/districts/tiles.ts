/**
 * Tile residency, for districts whose ground streams in 500 m tiles.
 *
 * The city has already produced the failure this exists to stop: a Places row fired its tile request
 * before the spawn was applied, the arrival frame came up empty, and the visitor stood on nothing.
 * A district that streams registers how to name its tiles, load one and say whether one is in hand;
 * everything else answers "resident" so callers do not have to know which district they are in.
 */
export type TileSource = {
  /** the tile key that owns this world point */
  keyAt: (x: number, z: number) => string
  /** true when the tile's data is in hand */
  resident: (x: number, z: number) => boolean
  /** load it if it is not, resolving true when the data is there */
  ensure: (x: number, z: number) => Promise<boolean>
  /** false when the active district does not stream this source's tiles at all */
  applies?: () => boolean
}

let source: TileSource | null = null

export const registerTileSource = (s: TileSource | null) => {
  source = s
}

export const tileResident = (x: number, z: number) => (source && (!source.applies || source.applies()) ? source.resident(x, z) : true)

/** Resolve when the ground under a point is in hand. Never rejects: a failed load is `false`. */
export const ensureTile = (x: number, z: number): Promise<boolean> =>
  source && (!source.applies || source.applies()) ? source.ensure(x, z) : Promise.resolve(true)
