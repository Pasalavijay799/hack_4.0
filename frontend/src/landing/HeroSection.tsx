import { ArrowDown, ArrowRight } from 'lucide-react'
import { HospitalNetworkVisual } from './HospitalNetworkVisual'
import { Magnet } from './Magnet'
import { ShinyText } from './ShinyText'
import SplitText from './SplitText'

interface HeroSectionProps {
  onGetStarted: () => void
  onDiscover: () => void
}

export function HeroSection({ onGetStarted, onDiscover }: HeroSectionProps) {
  return (
    <section id="top" className="ayu-hero">
      <div className="ayu-container ayu-hero-grid">
        <div>
          <span className="ayu-badge">
            <span className="ayu-badge-dot" aria-hidden="true" />
            <ShinyText text="AI-POWERED CLINICAL MEMORY" />
          </span>

          <h1 className="ayu-hero-title">
            <SplitText
              tag="span"
              text="Every Patient's Story, "
              effect="rise"
              splitType="chars"
              delay={20}
              duration={0.65}
              trigger="load"
              hoverEffect="lift"
              textAlign="left"
            />
            <SplitText
              tag="span"
              className="ayu-highlight"
              text="Remembered."
              effect="rise"
              splitType="chars"
              delay={22}
              duration={0.7}
              trigger="load"
              hoverEffect="lift"
              textAlign="left"
              color="#FF7600"
            />
          </h1>

          <p className="ayu-hero-desc">
            Medical histories should never be lost between hospitals and doctors. Ayusmiriti brings
            available patient records together into a continuous clinical memory, helping healthcare
            professionals understand the complete patient journey.
          </p>

          <p className="ayu-hero-sub">
            Different hospitals. Different doctors. A more connected understanding of every patient.
          </p>

          <div className="ayu-hero-ctas">
            <Magnet>
              <button type="button" className="ayu-btn-primary is-lg" onClick={onGetStarted}>
                Get Started
                <ArrowRight size={17} />
              </button>
            </Magnet>

            <button type="button" className="ayu-btn-secondary" onClick={onDiscover}>
              Discover Ayusmiriti
              <ArrowDown size={16} />
            </button>
          </div>
        </div>

        <HospitalNetworkVisual />
      </div>

      <svg
        className="ayu-hero-wave"
        viewBox="0 0 1440 80"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d="M0,44 C320,84 620,6 960,42 C1180,65 1330,52 1440,28 L1440,80 L0,80 Z"
          fill="#EAF4FF"
          opacity="0.7"
        />
        <path
          d="M0,56 C380,22 720,78 1080,46 C1260,30 1370,42 1440,52 L1440,80 L0,80 Z"
          fill="#FFFFFF"
        />
      </svg>
    </section>
  )
}
