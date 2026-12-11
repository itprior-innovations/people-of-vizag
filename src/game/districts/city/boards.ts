/**
 * Which named features in the scene may carry a board, and which may not.
 *
 * The shop list is every named OSM node in the area, and that includes things that are not shops at
 * all: statues, memorials, a fountain, a clock tower. Rendering each of them as a fascia board on a
 * pole put signage in the city that no photograph backs, and one of them, "Jagadamba Clock Tower",
 * stood under the district chip at 1280 where the chip covered all but its last letters, so the
 * scene appeared to carry a sign reading K TOWER. The rows stay in the data, because they are real
 * mapped features and may become landmarks; they just do not get a board.
 */
const NO_BOARD = new Set(['artwork', 'memorial', 'monument', 'statue', 'fountain'])

export type BoardRow = { n: string; k: string; x: number; z: number }

/** The rows that may stand a board in the world. */
export const boardable = <T extends BoardRow>(list: T[]): T[] => list.filter((q) => !NO_BOARD.has(q.k))
