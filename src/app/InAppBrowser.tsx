'use client'

import { useEffect, useState } from 'react'

/**
 * The in-app browser gate.
 *
 * The city is shared as links, and a link shared from Instagram, WhatsApp or LinkedIn opens in that
 * app's own webview, where WebGL is throttled, sandboxed or missing. The first thing a visitor sees
 * is a black rectangle or a loader that never fills, and that is the only impression they get. So
 * the webview gets one plain screen instead of a broken one: what happened, and a single tap that
 * opens the same page in Chrome (Android) or the one gesture that does it in Safari (iOS).
 *
 * Deliberately a screen and not a silent fallback: a prompt nobody can see cannot be checked, and
 * the whole point is that the first frame a shared link shows is a deliberate one.
 */
const IN_APP =
  /Instagram|FBAN|FBAV|FB_IAB|FB4A|Twitter|LinkedInApp|WhatsApp|Line\/|Snapchat|Pinterest|MicroMessenger|GSA\/|; wv\)/i

const NAMES: [RegExp, string][] = [
  [/Instagram/i, 'Instagram'],
  [/FBAN|FBAV|FB_IAB|FB4A/i, 'Facebook'],
  [/WhatsApp/i, 'WhatsApp'],
  [/LinkedInApp/i, 'LinkedIn'],
  [/Twitter/i, 'X'],
  [/Snapchat/i, 'Snapchat'],
  [/Pinterest/i, 'Pinterest'],
  [/MicroMessenger/i, 'WeChat'],
  [/Line\//i, 'LINE'],
]

export function InAppBrowser() {
  const [ua, setUa] = useState<string | null>(null)
  useEffect(() => {
    // Read it after mount: the server has no user agent, and rendering the gate on the server would
    // ship it to everyone.
    setUa(navigator.userAgent)
  }, [])

  if (!ua || !IN_APP.test(ua)) return null

  const app = NAMES.find(([re]) => re.test(ua))?.[1] ?? 'this app'
  const android = /Android/i.test(ua)
  const href = typeof window !== 'undefined' ? window.location.href : ''
  // Android: hand the same URL to Chrome through an intent. iOS: no intent exists, so the screen
  // says the one gesture that works (the ••• or share button, then Open in Safari).
  const chromeHref = android ? `intent://${href.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end` : null

  return (
    <div
      role="dialog"
      aria-label="Open in a browser"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2147483000,
        background: '#1C1F2B',
        color: '#F4F1EA',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 18,
        padding: '28px 24px 34px',
        fontFamily: 'var(--font-body, system-ui, sans-serif)',
      }}
    >
      <div style={{ fontSize: 13, letterSpacing: '0.14em', color: '#F5C542', fontWeight: 700 }}>PEOPLE OF VIZAG</div>
      <div style={{ fontSize: 26, lineHeight: 1.15, fontWeight: 700 }}>Open this in a browser</div>
      <p style={{ fontSize: 15, lineHeight: 1.45, margin: 0, color: '#C9CBD3' }}>
        {app}&rsquo;s built-in browser can&rsquo;t run the 3D street, so it would show a blank screen. One tap opens the same page in {android ? 'Chrome' : 'Safari'}, where it works.
      </p>
      {chromeHref ? (
        <a
          href={chromeHref}
          style={{
            display: 'block',
            textAlign: 'center',
            background: '#F5C542',
            color: '#14171F',
            fontWeight: 800,
            fontSize: 17,
            letterSpacing: '0.02em',
            padding: '16px 18px',
            borderRadius: 4,
            textDecoration: 'none',
          }}
        >
          OPEN IN CHROME ▸
        </a>
      ) : (
        <div style={{ border: '1px solid #3A3F4C', borderRadius: 4, padding: '14px 16px', fontSize: 15, lineHeight: 1.5 }}>
          Tap the <strong>&bull;&bull;&bull;</strong> button at the top, then <strong>Open in Safari</strong>.
        </div>
      )}
      <div style={{ fontSize: 12, color: '#7F8593' }}>Same link, same city, nothing to install.</div>
    </div>
  )
}
