import { useEffect, useState } from 'react'
import { AyusmiritiApproach } from './AyusmiritiApproach'
import { HeroSection } from './HeroSection'
import { HowItWorks } from './HowItWorks'
import { LandingFooter } from './LandingFooter'
import { LandingNavbar } from './LandingNavbar'
import { PatientJourney } from './PatientJourney'
import './landing.css'

interface AyusmiritiLandingPageProps {
  onGetStarted: () => void
}

export function AyusmiritiLandingPage({ onGetStarted }: AyusmiritiLandingPageProps) {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.ayu-landing')
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    let ticking = false
    function apply() {
      ticking = false
      const y = window.scrollY
      setScrolled(y > 12)
      // Layered background parallax: grid drifts slowly, dot-field counter-drifts,
      // and a soft highlight glides down as you scroll.
      if (root && !reduce) {
        root.style.setProperty('--ayu-par', String(Math.round(y * 0.12)))
        root.style.setProperty('--ayu-par2', String(Math.round(y * -0.1)))
        root.style.setProperty('--ayu-glow', String(Math.round(y * 0.08)))
      }
    }
    function onScroll() {
      if (!ticking) {
        ticking = true
        window.requestAnimationFrame(apply)
      }
    }
    apply()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Staggered scroll-reveal for sections and cards.
  useEffect(() => {
    const root = document.querySelector('.ayu-landing')
    if (!root || !('IntersectionObserver' in window)) return
    const selector = [
      '.ayu-section-head', '.ayu-card', '.ayu-stage-card', '.ayu-compare-card',
      '.ayu-cta-card', '.ayu-memory-hub', '.ayu-tree-step', '.ayu-source-row',
      '.ayu-dialogue-card', '.ayu-jd-node',
    ].join(', ')
    const els = Array.from(root.querySelectorAll<HTMLElement>(selector))
    if (els.length === 0) return
    const counters = new Map<Element, number>()
    for (const el of els) {
      el.classList.add('ayu-reveal')
      const parent = el.parentElement
      if (parent) {
        const i = counters.get(parent) ?? 0
        counters.set(parent, i + 1)
        el.style.setProperty('--ayu-reveal-delay', `${Math.min(i, 6) * 80}ms`)
      }
    }
    const obs = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in')
            obs.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' },
    )
    for (const el of els) obs.observe(el)
    return () => obs.disconnect()
  }, [])

  function scrollToApproach() {
    const el = document.getElementById('approach')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <div className="ayu-landing">
      <LandingNavbar
        scrolled={scrolled}
        onExplore={scrollToApproach}
        onGetStarted={onGetStarted}
      />
      <main>
        <HeroSection onGetStarted={onGetStarted} onDiscover={scrollToApproach} />
        <AyusmiritiApproach />
        <HowItWorks />
        <PatientJourney />
      </main>
      <LandingFooter />
    </div>
  )
}
