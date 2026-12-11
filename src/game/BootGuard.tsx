'use client'

import { useEffect } from 'react'

// A page that was loaded before a deploy holds an index naming chunk files that no longer exist:
// each build renames whatever changed, so the old name 404s and the app fails to boot at all - the
// blank tab with "This page couldn't load". GitHub serves the index with a ten minute cache, so the
// stale page outlives the reload that is supposed to fix it.
//
// This catches that failure and does the one thing that works: a hard navigation with a cache-busting
// query, once per session, so a dead entry becomes a half second delay instead of an error screen.
// If the retry fails too, it stays quiet rather than looping.

const RETRIED = 'pov-boot-retried'

function bust() {
  try {
    if (sessionStorage.getItem(RETRIED)) return
    sessionStorage.setItem(RETRIED, '1')
  } catch {
    // private mode with storage blocked: still try the reload, it is the only way back
  }
  const u = new URL(window.location.href)
  u.searchParams.set('v', String(Date.now()))
  window.location.replace(u.toString())
}

export function BootGuard() {
  useEffect(() => {
    const onError = (e: Event) => {
      const t = e.target as HTMLElement | null
      if (t && t.tagName === 'SCRIPT') bust()
    }
    const onRejection = (e: PromiseRejectionEvent) => {
      const r = e.reason as { name?: string; message?: string } | undefined
      const m = `${r?.name ?? ''} ${r?.message ?? ''}`
      if (/ChunkLoadError|Loading chunk|Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module/i.test(m)) bust()
    }
    window.addEventListener('error', onError, true)
    window.addEventListener('unhandledrejection', onRejection)
    // a clean boot clears the flag, so a later deploy can be recovered from as well
    const t = window.setTimeout(() => {
      try {
        sessionStorage.removeItem(RETRIED)
      } catch {}
    }, 8000)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('error', onError, true)
      window.removeEventListener('unhandledrejection', onRejection)
    }
  }, [])
  return null
}
