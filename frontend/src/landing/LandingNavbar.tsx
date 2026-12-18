import { ArrowRight, Menu, X } from 'lucide-react'
import { useState } from 'react'
import { Magnet } from './Magnet'

interface LandingNavbarProps {
  scrolled: boolean
  onExplore: () => void
  onGetStarted: () => void
}

export function AyusmiritiBrand() {
  return (
    <span className="ayu-brand">
      <svg
        width="40"
        height="40"
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="ayu-logo-svg"
      >
        <defs>
          <linearGradient id="ayuLogoGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#123B75" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill="url(#ayuLogoGrad)" />
        {/* Medical cross */}
        <path
          d="M17.5 10.5H22.5V17.5H29.5V22.5H22.5V29.5H17.5V22.5H10.5V17.5H17.5V10.5Z"
          fill="#FFFFFF"
          fillOpacity="0.96"
        />
        {/* Connected clinical memory bridge */}
        <path
          d="M9 27.5C13.5 23.5 17 22 20 20C23 18 26.5 16.5 31 12.5"
          stroke="#2563EB"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="9.5" cy="27" r="2.6" fill="#2563EB" stroke="#FFFFFF" strokeWidth="1.2" />
        <circle cx="30.5" cy="13" r="2.6" fill="#2563EB" stroke="#FFFFFF" strokeWidth="1.2" />
      </svg>
      <span className="ayu-brand-wordmark">
        <span className="ayu-brand-name">AYUSMIRITI</span>
        <span className="ayu-brand-tag">Every Patient&apos;s Story, Remembered.</span>
      </span>
    </span>
  )
}

export function LandingNavbar({ scrolled, onExplore, onGetStarted }: LandingNavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className={`ayu-navbar${scrolled ? ' is-scrolled' : ''}`}>
      <div className="ayu-container ayu-navbar-inner">
        <a
          href="#top"
          aria-label="AYUSMIRITI Home"
          onClick={e => {
            e.preventDefault()
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        >
          <AyusmiritiBrand />
        </a>

        <div className="ayu-nav-right">
          <a
            href="#approach"
            className="ayu-nav-link"
            onClick={e => {
              e.preventDefault()
              onExplore()
            }}
          >
            Explore the Platform
          </a>
          <Magnet>
            <button type="button" className="ayu-btn-primary" onClick={onGetStarted}>
              Get Started
              <ArrowRight size={16} />
            </button>
          </Magnet>
        </div>

        <button
          type="button"
          className="ayu-mobile-toggle"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(open => !open)}
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <div className={`ayu-mobile-menu${menuOpen ? ' is-open' : ''}`}>
        <a
          href="#approach"
          className="ayu-nav-link"
          onClick={e => {
            e.preventDefault()
            setMenuOpen(false)
            onExplore()
          }}
        >
          Explore the Platform
        </a>
        <button
          type="button"
          className="ayu-btn-primary"
          onClick={() => {
            setMenuOpen(false)
            onGetStarted()
          }}
        >
          Get Started
          <ArrowRight size={16} />
        </button>
      </div>
    </header>
  )
}
