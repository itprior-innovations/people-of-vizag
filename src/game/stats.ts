import type * as THREE from 'three'

/** The live renderer, so the HUD can read its counters after a frame has been drawn. */
export const renderStats: { gl: THREE.WebGLRenderer | null } = { gl: null }
