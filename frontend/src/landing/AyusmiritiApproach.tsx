import { Brain, ClipboardList, FileText, Hospital, Pill, Stethoscope } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AnimatedContent } from './AnimatedContent'
import SplitText from './SplitText'
import { SpotlightCard } from './SpotlightCard'

// Data packets flow along these connector paths from each hospital into the hub.
const FLOW_PATHS = ['ayuFlowA', 'ayuFlowB', 'ayuFlowC'] as const
const PACKET_DELAYS = [0, 0.58, 1.16] as const

const HOSPITALS = [
  { name: 'Hospital A', doctor: 'Doctor A', record: 'Consultations' },
  { name: 'Hospital B', doctor: 'Doctor B', record: 'Medical Reports' },
  { name: 'Hospital C', doctor: 'Doctor C', record: 'Medications' },
] as const

const TIMELINE_ELEMENTS = [
  'Previous consultations',
  'Diagnoses',
  'Investigations',
  'Treatments',
  'Surgeries',
  'Medication history',
  'Follow-ups',
] as const

export function AyusmiritiApproach() {
  const [animate, setAnimate] = useState(true)
  useEffect(() => {
    setAnimate(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  }, [])

  return (
    <section id="approach" className="ayu-section ayu-section-soft">
      <div className="ayu-container">
        <div className="ayu-section-head ayu-section-head-wide">
          <span className="ayu-eyebrow">The Ayusmiriti Approach</span>
          <h2 className="ayu-section-title ayu-title-single-line">
            <SplitText
              tag="span"
              text="One Patient. Multiple Hospitals. A Continuous Medical Story."
              effect="rise"
              splitType="words"
              delay={25}
              duration={0.55}
              trigger="view"
              hoverEffect="lift"
              threshold={0.1}
              rootMargin="-40px"
              textAlign="center"
            />
          </h2>
          <p className="ayu-section-sub ayu-sub-single-line">
            Different hospitals. Different doctors. One more complete understanding of the
            patient&apos;s medical journey.
          </p>
        </div>

        <AnimatedContent>
          <div className="ayu-net-stage ayu-approach-stage">
            <div className="ayu-net-hospitals">
              {HOSPITALS.map((item, idx) => (
                <SpotlightCard
                  key={item.name}
                  className={`ayu-net-hosp ayu-hosp-highlight${idx === 1 ? ' is-orange' : ''}`}
                  spotlightColor={
                    idx === 1 ? 'rgba(37, 99, 235, 0.14)' : 'rgba(37, 99, 235, 0.13)'
                  }
                >
                  <div className="ayu-net-hosp-head">
                    <Hospital size={16} color={idx === 1 ? '#2563EB' : '#2563EB'} />
                    <span>{item.name}</span>
                  </div>
                  <div className="ayu-net-hosp-doc">{item.doctor}</div>
                  <span className="ayu-net-hosp-tag">
                    <FileText size={12} color="#2563EB" />
                    {item.record}
                  </span>
                </SpotlightCard>
              ))}
            </div>

            <svg className="ayu-net-connectors" viewBox="0 0 900 42" aria-hidden="true">
              <defs>
                <path id="ayuFlowA" d="M150 2 L150 18 Q150 28 450 28 L450 40" />
                <path id="ayuFlowB" d="M450 2 L450 40" />
                <path id="ayuFlowC" d="M750 2 L750 18 Q750 28 450 28 L450 40" />
                <linearGradient id="ayuPacketFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7cb0fb" />
                  <stop offset="100%" stopColor="#2563eb" />
                </linearGradient>
                <filter id="ayuPacketGlow" x="-80%" y="-80%" width="260%" height="260%">
                  <feGaussianBlur stdDeviation="1.4" result="b" />
                  <feMerge>
                    <feMergeNode in="b" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              <use href="#ayuFlowA" className="ayu-net-rail" />
              <use href="#ayuFlowB" className="ayu-net-rail" />
              <use href="#ayuFlowC" className="ayu-net-rail" />

              {animate &&
                FLOW_PATHS.map((pid, pi) =>
                  PACKET_DELAYS.map((d, di) => {
                    const begin = `${(d + pi * 0.22).toFixed(2)}s`
                    return (
                      <rect
                        key={`${pid}-${di}`}
                        x={-5}
                        y={-2.6}
                        width={10}
                        height={5.2}
                        rx={2.2}
                        fill="url(#ayuPacketFill)"
                        filter="url(#ayuPacketGlow)"
                      >
                        <animateMotion dur="1.75s" begin={begin} repeatCount="indefinite" rotate="auto">
                          <mpath href={`#${pid}`} />
                        </animateMotion>
                        <animate
                          attributeName="opacity"
                          dur="1.75s"
                          begin={begin}
                          values="0;1;1;0"
                          keyTimes="0;0.16;0.84;1"
                          repeatCount="indefinite"
                        />
                      </rect>
                    )
                  }),
                )}

              <circle cx="450" cy="40" r="3.6" className="ayu-net-hub-core" />
              {animate && (
                <circle cx="450" cy="40" r="3.6" className="ayu-net-hub-ring">
                  <animate attributeName="r" dur="1.75s" values="3.6;15" repeatCount="indefinite" />
                  <animate attributeName="opacity" dur="1.75s" values="0.55;0" repeatCount="indefinite" />
                </circle>
              )}
            </svg>

            <SpotlightCard className="ayu-net-core ayu-core-wide">
              <div className="ayu-net-core-head">
                <div className="ayu-net-core-title">
                  <Brain size={20} color="#2563EB" />
                  <span>AYUSMIRITI — Longitudinal Clinical Memory</span>
                </div>
                <span className="ayu-net-core-badge">Organized Patient Timeline</span>
              </div>

              <div className="ayu-memory-tags" style={{ marginBottom: 12 }}>
                {TIMELINE_ELEMENTS.map(tag => (
                  <span key={tag} className="ayu-memory-tag">
                    {tag}
                  </span>
                ))}
              </div>

              <div className="ayu-net-timeline-chips ayu-chips-4col">
                <div className="ayu-net-chip">
                  <span className="ayu-net-chip-dot" />
                  <Stethoscope size={14} color="#2563EB" />
                  <span>Cross-Hospital Consultations</span>
                </div>
                <div className="ayu-net-chip">
                  <span className="ayu-net-chip-dot is-orange" />
                  <Pill size={14} color="#2563EB" />
                  <span>Medication &amp; Treatment History</span>
                </div>
                <div className="ayu-net-chip">
                  <span className="ayu-net-chip-dot" />
                  <ClipboardList size={14} color="#2563EB" />
                  <span>Authorized Clinical Records</span>
                </div>
                <div className="ayu-net-chip">
                  <span className="ayu-net-chip-dot is-orange" />
                  <FileText size={14} color="#2563EB" />
                  <span>Evidence-Linked Follow-Ups</span>
                </div>
              </div>
            </SpotlightCard>
          </div>
        </AnimatedContent>

        <div className="ayu-approach-note">
          Whenever a patient visits another participating healthcare provider, relevant available
          history can help the doctor understand what happened before.
        </div>
      </div>
    </section>
  )
}
