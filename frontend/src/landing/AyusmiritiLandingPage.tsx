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
    function onScroll() {
      setScrolled(window.scrollY > 12)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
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
