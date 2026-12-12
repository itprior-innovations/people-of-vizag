'use client'

/**
 * The one loading pattern in the shell: a hairline rule that fills once, and the words at body size.
 *
 * No number. A counting number, and a percentage bar before it, both tell the visitor how slow we
 * are; the winners either skip the preloader or hold it under half a second and say nothing about
 * duration. This fills once on mount, holds, and is replaced by the screen it was waiting for.
 */
export function LoaderLine({ label }: { label: string }) {
  return (
    <div className="loader-line" role="status" aria-live="polite">
      <span className="loader-line-rule" aria-hidden="true" />
      <span className="loader-line-label">{label}</span>
    </div>
  )
}
