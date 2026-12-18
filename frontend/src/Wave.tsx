// A field of fine curves that flow continuously, and react to the live mic level
// while the user is dictating. Paths are updated imperatively via refs each frame
// (no React re-render per frame). Respects prefers-reduced-motion.
import { useEffect, useRef, type RefObject } from 'react'

const COUNT = 42
const STEP = 4 // x sampling step along each strand (coarser = cheaper)

function strandPath(i: number, phase: number, amp: number) {
  const t = i / (COUNT - 1)
  let d = ''
  for (let x = 0; x <= 520; x += STEP) {
    const u = x / 520
    const w = Math.sin(Math.PI * u) // fade the ends to zero
    const y =
      63 +
      w *
        amp *
        ((18 + 23 * t) * Math.sin(u * 12.3 - 2.65 + 2.48 * t + phase) +
          (8 + 6 * t) * Math.sin(u * 18.5 + 0.5 - 4.3 * t - phase * 1.35) +
          12 * (t - 0.5))
    d += (x ? 'L' : 'M') + x + ',' + y.toFixed(2)
  }
  return d
}

export function Wave({
  active = false,
  levelRef,
}: {
  active?: boolean
  levelRef?: RefObject<number>
}) {
  const pathsRef = useRef<(SVGPathElement | null)[]>([])
  const activeRef = useRef(active)
  activeRef.current = active

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      pathsRef.current.forEach((p, i) => p?.setAttribute('d', strandPath(i, 0, 0.5)))
      return
    }

    // Idle: a continuous gentle flow (like a resting voice visualizer).
    // Recording: a noise gate + envelope follower so it reacts only to real (loud)
    // voice, ignores quiet/ambient sound, and swells/settles smoothly (no jitter).
    const GATE = 0.26 // below this (quiet/ambient) -> no reaction
    const ATTACK = 0.2 // rise quickly when a loud sound starts
    const RELEASE = 0.05 // fall slowly so it settles smoothly (no flicker)
    const IDLE_AMP = 0.9 // flowing resting state (matches the original look)
    const ACTIVE_BASE = 0.85 // baseline while recording & quiet
    const BOOST = 1.9 // extra swell a loud voice adds on top

    let raf = 0
    let env = 0 // smoothed, gated voice energy
    let amp = IDLE_AMP
    let phase = 0
    let last = performance.now()

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const on = activeRef.current
      const raw = on ? levelRef?.current ?? 0 : 0
      // gate + rescale: only energy above the gate counts, mapped back to 0..1
      const gated = raw <= GATE ? 0 : (raw - GATE) / (1 - GATE)
      env += (gated - env) * (gated > env ? ATTACK : RELEASE)

      const ampTarget = (on ? ACTIVE_BASE : IDLE_AMP) + env * BOOST
      amp += (ampTarget - amp) * 0.08 // ease -> smooth, no jitter
      // accumulate phase (speed can change without causing jumps)
      const speed = (on ? 0.9 : 0.8) + env * 1.4
      phase += dt * speed

      const paths = pathsRef.current
      for (let i = 0; i < paths.length; i++) {
        paths[i]?.setAttribute('d', strandPath(i, phase + i * 0.035, amp))
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [levelRef])

  return (
    <svg
      className={`wave${active ? ' is-active' : ''}`}
      viewBox="0 0 520 130"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wave" x1="0" x2="1">
          <stop stopColor="#6bcbff" stopOpacity="0" />
          <stop offset=".22" stopColor="#2eb3ff" />
          <stop offset=".47" stopColor="#326cff" />
          <stop offset=".72" stopColor="#7659ff" />
          <stop offset="1" stopColor="#a599ff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="light">
          <stop stopColor="#8695ff" stopOpacity=".14" />
          <stop offset="1" stopColor="#80bdff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="260" cy="64" rx="246" ry="64" fill="url(#light)" />
      <g fill="none" stroke="url(#wave)" strokeWidth=".85">
        {Array.from({ length: COUNT }, (_, i) => (
          <path
            key={i}
            ref={el => {
              pathsRef.current[i] = el
            }}
            d={strandPath(i, 0, 0.9)}
            opacity={i % 8 === 0 ? 0.84 : 0.44}
          />
        ))}
      </g>
      {Array.from({ length: 48 }, (_, i) => (
        <circle
          key={i}
          cx={80 + 365 * ((i * 0.618) % 1)}
          cy={65 + Math.sin(i * 1.16) * (26 + (i % 7) * 5)}
          r={i % 7 === 0 ? 1.9 : 0.88}
          fill={i % 2 ? '#458bff' : '#9177ff'}
          opacity=".48"
        />
      ))}
    </svg>
  )
}
