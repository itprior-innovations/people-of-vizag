import { create } from 'zustand'

/**
 * Boot state for the first screen.
 *
 * This module deliberately imports nothing from the world: no districts, no three, no drei. The
 * intro shell is rendered from the first chunk, and if it pulled in the store (which pulls in
 * districts/active, which pulls in every district's World) it would drag the 7.5 MB it exists to
 * avoid. Everything here is a plain flag that the world writes when it is actually ready.
 */
type Boot = {
  /** The world has mounted and its own intro is ready to show a usable button. */
  worldReady: boolean
  /** The visitor pressed the button before the world was up: go straight in when it is. */
  enterRequested: boolean
  setWorldReady: (v: boolean) => void
  requestEnter: () => void
  clearEnterRequest: () => void
}

export const useBoot = create<Boot>((set) => ({
  worldReady: false,
  enterRequested: false,
  setWorldReady: (worldReady) => set({ worldReady }),
  requestEnter: () => set({ enterRequested: true }),
  clearEnterRequest: () => set({ enterRequested: false }),
}))
