'use client'

import { useSyncExternalStore } from 'react'

/** Live Vizag weather from Open-Meteo (free, no key, CC-BY 4.0, non-commercial).
 *  Cached 15 minutes; every subscriber reads the same module-level snapshot. */
export type Weather = { temp: number; code: number; cloud: number; rain: number; isDay: boolean; at: number }
let snap: Weather | null = null
let loading = false
const listeners = new Set<() => void>()
const TTL = 15 * 60 * 1000
// Open-Meteo docs: 0 clear, 1-3 mainly clear/partly/overcast, 45/48 fog, 51-67 drizzle/rain, 71-77 snow, 80-82 showers, 95-99 thunder
export function weatherLabel(w: Weather | null): string {
  if (!w) return ''
  if (w.code >= 95) return 'THUNDER'
  if (w.code >= 80 || (w.code >= 51 && w.code <= 67)) return 'RAIN'
  if (w.code === 45 || w.code === 48) return 'FOG'
  if (w.code >= 3) return 'OVERCAST'
  if (w.code >= 1) return 'PARTLY CLOUDY'
  return 'CLEAR'
}
function fetchWeather() {
  if (loading) return
  loading = true
  fetch('https://api.open-meteo.com/v1/forecast?latitude=17.6868&longitude=83.2185&current=temperature_2m,weather_code,cloud_cover,precipitation,is_day')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && d.current) {
        snap = { temp: d.current.temperature_2m, code: d.current.weather_code, cloud: d.current.cloud_cover, rain: d.current.precipitation ?? 0, isDay: !!d.current.is_day, at: Date.now() }
        listeners.forEach((f) => f())
      }
    })
    .catch(() => {})
    .finally(() => { loading = false })
}
function subscribe(f: () => void) {
  listeners.add(f)
  if (!snap || Date.now() - snap.at > TTL) fetchWeather()
  const iv = setInterval(fetchWeather, TTL)
  return () => { listeners.delete(f); clearInterval(iv) }
}
export function getWeather(): Weather | null {
  // QA override: &wx=rain or &wx=70 (cloud %) forces a snapshot so the sync can be tested
  if (typeof window !== 'undefined') {
    const q = new URLSearchParams(window.location.search).get('wx')
    if (q) {
      const rain = q === 'rain'
      const cloud = rain ? 100 : Math.max(0, Math.min(100, parseInt(q.replace(/\D/g, ''), 10) || 0))
      return { temp: 24, code: rain ? 61 : 3, cloud, rain: rain ? 1 : 0, isDay: true, at: Date.now() }
    }
  }
  return snap
}
if (typeof window !== 'undefined') (window as unknown as { __wxdbg?: () => Weather | null }).__wxdbg = getWeather
/** true when Open-Meteo currently reports rain/drizzle/showers/thunder */
export function isRaining(w: Weather | null): boolean {
  return !!w && ((w.code >= 51 && w.code <= 67) || w.code >= 80 || w.rain > 0)
}
export function useWeather(): Weather | null {
  return useSyncExternalStore(subscribe, () => snap, () => null)
}
