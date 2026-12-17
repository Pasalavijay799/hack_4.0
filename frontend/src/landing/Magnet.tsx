import { type MouseEvent, type ReactNode, useRef } from 'react'

interface MagnetProps {
  children: ReactNode
  strength?: number
  className?: string
}

export function Magnet({ children, strength = 0.22, className = '' }: MagnetProps) {
  const ref = useRef<HTMLDivElement>(null)

  function handleMove(e: MouseEvent<HTMLDivElement>) {
    const el = ref.current
    if (!el) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const rect = el.getBoundingClientRect()
    const x = (e.clientX - rect.left - rect.width / 2) * strength
    const y = (e.clientY - rect.top - rect.height / 2) * strength
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
  }

  function handleLeave() {
    if (ref.current) {
      ref.current.style.transform = 'translate3d(0px, 0px, 0)'
    }
  }

  return (
    <div
      ref={ref}
      className={`ayu-magnet ${className}`}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
    >
      {children}
    </div>
  )
}
