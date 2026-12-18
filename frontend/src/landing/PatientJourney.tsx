import { ArrowRight, Brain, Play, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AnimatedContent } from './AnimatedContent'
import SplitText from './SplitText'
import { SpotlightCard } from './SpotlightCard'

const JOURNEY_STEPS = [
  {
    step: 1,
    title: 'First hospital visit',
    tag: 'Hospital A',
    detail: 'Patient checks in with initial symptoms and baseline vitals.',
    memory: 'Encounter created and linked to patient timeline.',
  },
  {
    step: 2,
    title: 'Initial diagnosis',
    tag: 'Doctor A',
    detail: 'Primary clinician documents assessment and working diagnosis.',
    memory: 'Clinical condition preserved in longitudinal memory.',
  },
  {
    step: 3,
    title: 'Investigation and reports',
    tag: 'Lab & Imaging',
    detail: 'Diagnostic lab panels and imaging reports are recorded.',
    memory: 'Structured findings indexed with source references.',
  },
  {
    step: 4,
    title: 'Treatment and medication',
    tag: 'Medication Order',
    detail: 'Prescribed medications and dosage instructions are completed.',
    memory: 'Medication history retained for future reconciliation.',
  },
  {
    step: 5,
    title: 'Second hospital visit',
    tag: 'Hospital B',
    detail: 'Patient visits a different facility weeks or months later.',
    memory: 'Authorized prior history bridges across providers.',
  },
  {
    step: 6,
    title: 'Follow-up consultation',
    tag: 'Doctor B',
    detail: 'New clinician reviews ongoing symptoms and carried-forward meds.',
    memory: 'Discrepancies and open follow-ups surface automatically.',
  },
  {
    step: 7,
    title: 'Doctor accesses context via Ayusmiriti',
    tag: 'Clinical Memory',
    detail: 'Doctor asks questions and receives evidence-linked summaries.',
    memory: 'Complete story recalled without manual chart hunting.',
  },
] as const

export function PatientJourney() {
  const [active, setActive] = useState(0)
  const [playing, setPlaying] = useState(true)

  useEffect(() => {
    if (!playing) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      setActive(prev => (prev + 1) % JOURNEY_STEPS.length)
    }, 2600)
    return () => window.clearInterval(timer)
  }, [playing])

  const current = JOURNEY_STEPS[active]
  const progressPct = (active / (JOURNEY_STEPS.length - 1)) * 100

  return (
    <section id="journey" className="ayu-section ayu-section-white">
      <div className="ayu-container">
        <div className="ayu-section-head ayu-section-head-wide">
          <span className="ayu-eyebrow">Patient Journey</span>
          <h2 className="ayu-section-title ayu-title-single-line">
            <SplitText
              tag="span"
              text="Because Every Visit Is Part of a Bigger Story."
              effect="rise"
              splitType="words"
              delay={20}
              duration={0.5}
              trigger="view"
              hoverEffect="lift"
              threshold={0.1}
              rootMargin="-40px"
              textAlign="center"
            />
          </h2>
          <p className="ayu-section-sub ayu-sub-single-line">
            Available medical events become part of a patient&apos;s organized history over time
            across participating visits.
          </p>
        </div>

        <AnimatedContent>
          <div className="ayu-flow-shell">
            <div className="ayu-flow-rail" aria-hidden="true">
              <div className="ayu-flow-rail-bg" />
              <div
                className="ayu-flow-rail-fill"
                style={{ width: `${progressPct}%` }}
              />
              <div className="ayu-flow-signal" />
            </div>

            <div className="ayu-journey-track">
              {JOURNEY_STEPS.map((item, idx) => {
                const isActive = idx === active
                const isPassed = idx <= active
                const isOrange = idx % 2 === 1 || idx === JOURNEY_STEPS.length - 1
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => {
                      setPlaying(false)
                      setActive(idx)
                    }}
                    className={`ayu-journey-node${isPassed ? ' is-passed' : ''}${isActive ? ' is-active' : ''}${isOrange ? ' is-orange' : ' is-blue'}`}
                    aria-pressed={isActive}
                  >
                    <div className="ayu-journey-num">{item.step}</div>
                    <div className="ayu-journey-tag">{item.tag}</div>
                    <div className="ayu-journey-label">{item.title}</div>
                  </button>
                )
              })}
            </div>
          </div>
        </AnimatedContent>

        <AnimatedContent delay={0.06}>
          <SpotlightCard className="ayu-journey-detail">
            <div className="ayu-jd-left">
              <span className="ayu-jd-step">
                Step {current.step} of {JOURNEY_STEPS.length} · {current.tag}
              </span>
              <h3 className="ayu-jd-title">{current.title}</h3>
              <p className="ayu-jd-desc">{current.detail}</p>
            </div>

            <div className="ayu-jd-mid">
              <div className="ayu-jd-mem-label">
                <Brain size={15} color="#2563EB" />
                <span>Ayusmiriti Memory Signal</span>
              </div>
              <div className="ayu-jd-mem-text">{current.memory}</div>
            </div>

            <div className="ayu-jd-actions">
              <button
                type="button"
                className="ayu-jd-btn"
                onClick={() => setPlaying(p => !p)}
              >
                {playing ? <RotateCcw size={14} /> : <Play size={14} />}
                {playing ? 'Pause Flow' : 'Auto Flow'}
              </button>
              <button
                type="button"
                className="ayu-jd-btn is-primary"
                onClick={() => {
                  setPlaying(false)
                  setActive(prev => (prev + 1) % JOURNEY_STEPS.length)
                }}
              >
                Next Step
                <ArrowRight size={14} />
              </button>
            </div>
          </SpotlightCard>
        </AnimatedContent>
      </div>
    </section>
  )
}
