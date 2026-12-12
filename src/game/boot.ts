import { useSyncExternalStore } from 'react'

/**
 * Boot state for the first screen, kept on `window` rather than in a module store.
 *
 * Why not zustand: the intro shell is in the first chunk and the world is a dynamic import, so the
 * same module can be evaluated twice, once per chunk, and two copies of a module store are two
 * different stores. That is not theoretical: the first version used a zustand store, the shell's
 * click set `enterRequested` in its copy, the world read its own copy as false, and the visitor
 * stayed on the title screen with the city running behind it. One object on `window` is one object
 * however many times the module is evaluated.
 *
 * This module still imports nothing from the world: no districts, no three, no drei.
 */
type BootState = {
  worldReady: boolean
  enterRequested: boolean
}

const KEY = '__vizagBoot'

function state(): BootState {
  if (typeof window === 'undefined') return { worldReady: false, enterRequested: false }
  const w = window as unknown as { [KEY]?: BootState & { subs?: Set<() => void> } }
  if (!w[KEY]) w[KEY] = { worldReady: false, enterRequested: false, subs: new Set() }
  return w[KEY] as BootState
}

function subs(): Set<() => void> {
  // state() first: it creates the object. The first version returned a fresh empty Set when nothing
  // had written state yet, so a subscriber's callback went into a throwaway set and was never called,
  // and the intro never handed over to the world.
  state()
  const w = window as unknown as { [KEY]?: BootState & { subs?: Set<() => void> } }
  const s = w[KEY] as BootState & { subs?: Set<() => void> }
  if (!s.subs) s.subs = new Set()
  return s.subs
}

function notify() {
  for (const fn of subs()) fn()
}

export function setWorldReady(v: boolean) {
  state().worldReady = v
  notify()
}

export function requestEnter() {
  state().enterRequested = true
  notify()
}

export function clearEnterRequest() {
  state().enterRequested = false
  notify()
}

export const bootState = {
  get worldReady() {
    return state().worldReady
  },
  get enterRequested() {
    return state().enterRequested
  },
}

/** Subscribe to one flag. A primitive snapshot, so React's tearing checks are happy. */
export function useBootFlag(flag: keyof BootState): boolean {
  return useSyncExternalStore(
    (cb) => {
      const set = subs()
      set.add(cb)
      return () => set.delete(cb)
    },
    () => state()[flag],
    () => false,
  )
}
