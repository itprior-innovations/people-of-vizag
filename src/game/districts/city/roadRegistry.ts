export type VRoad = { p: [number, number][]; w: number; cum: number[]; len: number }
export const roadReg = new Map<string, VRoad[]>()
export const cityRoads = (): IterableIterator<VRoad[]> => roadReg.values()
