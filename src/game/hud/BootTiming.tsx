'use client'

import { useEffect, useState } from 'react'

// What the boot actually costs, on the device it is running on.
//
// Every load number we have was measured on a machine with no GPU, which is not the machine that
// matters. This reads the two performance marks the scene already sets - district:first-render and
// scene:ready - plus the last asset's arrival, and prints them small in the corner, so a phone
// screenshot carries a real number without anyone having to do anything.
//
// It reads only. It sets no timer before the marks exist beyond one poll every half second, and it
// does not touch the scene. Turn it off by setting SHOW to false: one word.

const SHOW = true

const ms = (v: number) => (v / 1000).toFixed(1)

export function BootTiming() {
  const [text, setText] = useState('')

  useEffect(() => {
    if (!SHOW) return
    let tries = 0
    let stop = false
    const read = () => {
      if (stop) return
      const marks = performance.getEntriesByType('mark') as PerformanceEntry[]
      const ready = marks.find((m) => m.name === 'scene:ready')
      if (!ready && ++tries < 240) {
        window.setTimeout(read, 500)
        return
      }
      const first = marks.filter((m) => m.name === 'district:first-render').pop()
      const res = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
      const last = res.reduce((m, r) => Math.max(m, r.responseEnd || 0), 0)
      setText(`BOOT ${ms(last)} · ${ms(first ? first.startTime : 0)} · ${ms(ready ? ready.startTime : 0)}`)
    }
    read()
    return () => {
      stop = true
    }
  }, [])

  if (!SHOW || !text) return null
  return (
    <div className="boot-timing" aria-hidden="true">
      {text}
    </div>
  )
}
