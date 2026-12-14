'use client'

import { useEffect } from 'react'
import { camRef, look } from '../player/input'
import { player } from '../people/bodies'
import { viewState } from '../view-state'

/**
 * Registers how to capture and restore the visitor's view. The store calls it when a card opens and
 * closes (see view-state.ts for why the capture cannot live in the card).
 *
 * The look angles are the thing to restore, not only the camera transform: the camera is driven from
 * those angles every frame, so a bare transform restore is overwritten on the next frame. The
 * position is restored on the body, which is what the camera follows.
 *
 * Mount it once, whether or not a card is open.
 */
export function ViewHold() {
  useEffect(() => {
    viewState.capture = () => {
      const cam = camRef.current
      const p = player.pos
      return {
        yaw: look.yaw,
        pitch: look.pitch,
        facing: player.facing,
        at: p ? { x: p.x, y: p.y, z: p.z } : null,
        camAt: cam ? { x: cam.position.x, y: cam.position.y, z: cam.position.z } : null,
      }
    }
    viewState.restore = (v) => {
      look.yaw = v.yaw
      look.pitch = v.pitch
      player.facing = v.facing
      if (v.at && player.pos) player.pos.set(v.at.x, v.at.y, v.at.z)
      const cam = camRef.current
      if (v.camAt && cam) cam.position.set(v.camAt.x, v.camAt.y, v.camAt.z)
    }
    return () => {
      viewState.capture = null
      viewState.restore = null
    }
  }, [])
  return null
}
