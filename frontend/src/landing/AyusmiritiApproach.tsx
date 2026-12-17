import { Brain, ClipboardList, FileText, Hospital, Pill, Stethoscope } from 'lucide-react'
import { AnimatedContent } from './AnimatedContent'
import SplitText from './SplitText'
import { SpotlightCard } from './SpotlightCard'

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
                    idx === 1 ? 'rgba(255, 118, 0, 0.14)' : 'rgba(22, 119, 232, 0.13)'
                  }
                >
                  <div className="ayu-net-hosp-head">
                    <Hospital size={16} color={idx === 1 ? '#FF7600' : '#1677E8'} />
                    <span>{item.name}</span>
                  </div>
                  <div className="ayu-net-hosp-doc">{item.doctor}</div>
                  <span className="ayu-net-hosp-tag">
                    <FileText size={12} color="#FF7600" />
                    {item.record}
                  </span>
                </SpotlightCard>
              ))}
            </div>

            <svg className="ayu-net-connectors" viewBox="0 0 900 42" aria-hidden="true">
              <path
                d="M150 2 L150 18 Q150 28 450 28 L450 40"
                fill="none"
                stroke="#1677E8"
                strokeWidth="2.2"
                className="ayu-flow-line"
              />
              <path
                d="M450 2 L450 40"
                fill="none"
                stroke="#FF7600"
                strokeWidth="2.4"
                className="ayu-flow-line"
              />
              <path
                d="M750 2 L750 18 Q750 28 450 28 L450 40"
                fill="none"
                stroke="#1677E8"
                strokeWidth="2.2"
                className="ayu-flow-line"
              />
            </svg>

            <SpotlightCard className="ayu-net-core ayu-core-wide">
              <div className="ayu-net-core-head">
                <div className="ayu-net-core-title">
                  <Brain size={20} color="#1677E8" />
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
                  <Stethoscope size={14} color="#1677E8" />
                  <span>Cross-Hospital Consultations</span>
                </div>
                <div className="ayu-net-chip">
                  <span className="ayu-net-chip-dot is-orange" />
                  <Pill size={14} color="#FF7600" />
                  <span>Medication &amp; Treatment History</span>
                </div>
                <div className="ayu-net-chip">
                  <span className="ayu-net-chip-dot" />
                  <ClipboardList size={14} color="#1677E8" />
                  <span>Authorized Clinical Records</span>
                </div>
                <div className="ayu-net-chip">
                  <span className="ayu-net-chip-dot is-orange" />
                  <FileText size={14} color="#FF7600" />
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
