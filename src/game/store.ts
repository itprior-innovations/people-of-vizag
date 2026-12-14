import { viewState, type HeldView } from './view-state'
import { create } from 'zustand'
import { activateDistrict } from './districts/active'
import { getOsm, isOsmSlug, loadOsm } from './districts/osmkit/all'
import { START_DISTRICT } from './districts'
import type { DistrictId } from './districts/registry'
import { resolveDistrict } from './districts/entry'
import { setBusinessDistrict } from './businesses'

type Phase = 'intro' | 'create' | 'play'

export type TrackStage = 'fly' | 'hold' | 'walk' | 'found' | null

export type Travel = { to: DistrictId; stage: 'cover' | 'card' | 'reveal'; findId?: string } | null

type Toast = { msg: string; tone: 'good' | 'info' | 'bad'; id: number } | null

type GameState = {
  phase: Phase
  ready: boolean
  enteredAt: number
  landmark: string
  pointerLocked: boolean
  /** Person you're close enough to talk to. */
  focusId: string | null
  /** Person whose profile panel is open. */
  openId: string | null
  searchOpen: boolean
  /** Your status editor (Phase 5F). */
  statusOpen: boolean
  /** The landmark card is a local panel, but Escape has to know about it: see Pause.tsx. */
  landmarkCardOpen: boolean
  /** The place whose card is on screen, so the HUD's place chip names the card, not whatever landmark
   *  happens to be nearest. Two names on screen at once is two answers to one question. */
  cardPlace: string | null
  /** Connections screen (Phase 5G). */
  connectOpen: boolean
  /** Your invites screen (Phase 5D). */
  invitesOpen: boolean
  /** the YOU panel's PROFILE tab (STATUS = statusOpen, INVITES = invitesOpen; one at a time) */
  profileOpen: boolean
  /** Pause menu (Esc while exploring). */
  paused: boolean
  pausedAt: number
  /** Person being located / walked to. */
  trackId: string | null
  trackStage: TrackStage
  trackT0: number
  toast: Toast
  /** The district currently loaded. */
  district: DistrictId
  /** Bumped every time a district is activated, including when the id does not change. The people
   *  list is derived from module state (`active.def`) that React cannot see, so the id alone is not
   *  enough to re-render on the first activation: it is already the starting district. */
  districtEpoch: number
  /** Standing in the portal: the "WHERE TO?" picker is open. */
  portalOpen: boolean
  /** Close enough to the portal to be offered the travel menu (it never opens by itself). */
  nearPortal: boolean
  travel: Travel
  /** Heading to the portal to reach someone in another district. */
  portalFor: { id: string; district: DistrictId } | null
  /** Business panel: a row id, or the words on a shopfront's board when there is no row. */
  business: { id?: string; sign?: string; category?: string; unplaced?: boolean } | null
  setDistrict: (d: DistrictId) => Promise<boolean>
  setPortalOpen: (open: boolean) => void
  setNearPortal: (near: boolean) => void
  /** Start a trip. `findId`: track this person on arrival. */
  startTravel: (to: DistrictId, findId?: string) => void
  setTravelStage: (stage: 'cover' | 'card' | 'reveal' | null) => void
  setPortalFor: (v: { id: string; district: DistrictId } | null) => void
  openBusiness: (b: { id?: string; sign?: string; category?: string; unplaced?: boolean }) => void
  closeBusiness: () => void
  businessMinH: number
  setReady: () => void
  enter: () => void
  /** Open "become visible" (character creation + profile). */
  startCreate: () => void
  endCreate: () => void
  setLandmark: (l: string) => void
  /** Ask the landmark panel to open this landmark by name, from a places row or a script. */
  landmarkOpen: string | null
  setLandmarkOpen: (n: string | null) => void
  setPointerLocked: (v: boolean) => void
  setFocus: (id: string | null) => void
  openProfile: (id: string) => void
  closeProfile: () => void
  setSearch: (open: boolean) => void
  /** Which camera the visitor is in. On a phone this is the only way to reach third person, and so
   *  the only way to see your own body. */
  view: 'first' | 'third'
  toggleView: () => void
  setStatusOpen: (open: boolean) => void
  setLandmarkCardOpen: (open: boolean) => void
  setCardPlace: (n: string | null) => void
  setConnectOpen: (open: boolean) => void
  setInvitesOpen: (open: boolean) => void
  setProfileOpen: (open: boolean) => void
  setPaused: (paused: boolean) => void
  track: (id: string) => void
  setTrackStage: (stage: TrackStage) => void
  stopTracking: () => void
  showToast: (msg: string, tone?: 'good' | 'info' | 'bad') => void
}

const releaseMouse = () => {
  if (typeof document !== 'undefined' && document.pointerLockElement) document.exitPointerLock()
}

// The view captured when a card opens, restored when it closes. Module-level because the capture must
// happen in the same tick as the open, not in the card's mount, which is a frame or two later.
let heldView: HeldView | null = null

export const useGame = create<GameState>((set, get) => ({
  phase: 'intro',
  ready: false,
  enteredAt: 0,
  landmark: '5TH BLOCK',
  pointerLocked: false,
  focusId: null,
  openId: null,
  searchOpen: false,
  statusOpen: false,
  landmarkCardOpen: false,
  cardPlace: null,
  connectOpen: false,
  invitesOpen: false,
  profileOpen: false,
  paused: false,
  pausedAt: 0,
  trackId: null,
  trackStage: null,
  trackT0: 0,
  toast: null,
  district: START_DISTRICT,
  districtEpoch: 0,
  portalOpen: false,
  nearPortal: false,
  travel: null,
  portalFor: null,
  business: null,
  /** The height the landmark panel had when it handed over, so the shop card does not snap shorter. */
  businessMinH: 0,
  setDistrict: async (requested) => {
    const district = resolveDistrict(requested)
    try {
      if (isOsmSlug(district) && !getOsm(district)) await loadOsm(district)
      if (!activateDistrict(district)) return false
      // Before anything asks for a nearest row: the corridor rows only speak for their own district.
      setBusinessDistrict(district)
      set((s) => ({ district, districtEpoch: s.districtEpoch + 1, landmark: '', focusId: null, openId: null, nearPortal: false, trackId: null, trackStage: null }))
      return true
    } catch { return false }
  },
  setPortalOpen: (portalOpen) => {
    if (portalOpen) releaseMouse()
    set({ portalOpen })
  },
  setNearPortal: (nearPortal) => set({ nearPortal }),
  startTravel: (to, findId) => set({ travel: { to, stage: 'cover', findId }, portalOpen: false, nearPortal: false, searchOpen: false, openId: null, portalFor: null, trackId: null, trackStage: null }),
  setTravelStage: (stage) => set((s) => ({ travel: stage && s.travel ? { ...s.travel, stage } : null })),
  setPortalFor: (portalFor) => set({ portalFor }),
  openBusiness: (business) => {
    releaseMouse()
    // Keep whatever height the landmark panel had, so the card swapping to a shop does not snap
    // shorter and throw the whole view. Cleared when the card closes.
    heldView = viewState.capture?.() ?? null
    set({ business, openId: null, searchOpen: false, statusOpen: false, connectOpen: false, invitesOpen: false, profileOpen: false, paused: false })
  },
  closeBusiness: () => {
    set({ business: null, businessMinH: 0 })
    if (heldView) {
      viewState.restore?.(heldView)
      heldView = null
    }
  },
  setReady: () => set({ ready: true }),
  enter: () => set({ phase: 'play', enteredAt: performance.now() }),
  startCreate: () => {
    releaseMouse()
    set({ phase: 'create', openId: null, searchOpen: false, profileOpen: false, paused: false, focusId: null, trackId: null, trackStage: null })
  },
  endCreate: () => set({ phase: 'play', enteredAt: performance.now() }),
  setLandmark: (landmark) => set({ landmark }),
  landmarkOpen: null,
  setLandmarkOpen: (landmarkOpen) => set({ landmarkOpen }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setFocus: (focusId) => set({ focusId }),
  openProfile: (openId) => {
    releaseMouse()
    // Captured here, before the card renders and turns the camera toward the person: closing has to
    // put the visitor back exactly where they were, to the millimetre and the ten-thousandth of a
    // radian. See view-state.ts.
    heldView = viewState.capture?.() ?? null
    set({ openId })
  },
  closeProfile: () => {
    set({ openId: null })
    if (heldView) {
      viewState.restore?.(heldView)
      heldView = null
    }
  },
  view: 'third',
  toggleView: () => set((st) => ({ view: st.view === 'first' ? 'third' : 'first' })),
  setSearch: (searchOpen) => {
    if (searchOpen) releaseMouse()
    set({ searchOpen })
  },
  setLandmarkCardOpen: (landmarkCardOpen) => set({ landmarkCardOpen }),
  setCardPlace: (cardPlace) => set({ cardPlace }),
  setStatusOpen: (statusOpen) => {
    if (statusOpen) releaseMouse()
    set(statusOpen ? { statusOpen, openId: null, searchOpen: false, connectOpen: false, invitesOpen: false, profileOpen: false } : { statusOpen })
  },
  setConnectOpen: (connectOpen) => {
    if (connectOpen) releaseMouse()
    set(connectOpen ? { connectOpen, openId: null, searchOpen: false, statusOpen: false, invitesOpen: false, profileOpen: false } : { connectOpen })
  },
  setInvitesOpen: (invitesOpen) => {
    if (invitesOpen) releaseMouse()
    set(invitesOpen ? { invitesOpen, openId: null, searchOpen: false, statusOpen: false, connectOpen: false, profileOpen: false } : { invitesOpen })
  },
  setProfileOpen: (profileOpen) => {
    if (profileOpen) releaseMouse()
    set(profileOpen ? { profileOpen, openId: null, searchOpen: false, statusOpen: false, connectOpen: false, invitesOpen: false } : { profileOpen })
  },
  setPaused: (paused) => {
    if (paused) releaseMouse()
    set(paused ? { paused, pausedAt: performance.now() } : { paused })
  },
  track: (trackId) => set({ trackId, trackStage: 'fly', trackT0: performance.now(), searchOpen: false, openId: null }),
  setTrackStage: (trackStage) => set({ trackStage, trackT0: performance.now() }),
  stopTracking: () => set({ trackId: null, trackStage: null }),
  showToast: (msg, tone = 'info') => set({ toast: { msg, tone, id: Date.now() } }),
}))



if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
  ;(window as unknown as { __game?: typeof useGame }).__game = useGame
}
