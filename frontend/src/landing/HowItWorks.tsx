import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Database,
  Layers,
  Sparkles,
} from 'lucide-react'
import { useState } from 'react'
import { AnimatedContent } from './AnimatedContent'
import SplitText from './SplitText'

const TREE_NODES = [
  {
    step: '01 · Gather',
    title: 'Connect Records',
    description: 'Retrieve authorized patient records from participating providers.',
    icon: Database,
    op: 'Input',
  },
  {
    step: '02 · Understand',
    title: 'Structure Timeline',
    description: 'Extract diagnoses, labs, and medications chronologically.',
    icon: Layers,
    op: 'Normalize',
  },
  {
    step: '03 · Retain',
    title: 'Remember with Hindsight',
    description: 'Preserve clinician follow-ups and context across visits.',
    icon: Brain,
    op: 'Retain',
  },
  {
    step: '04 · Recall & Reflect',
    title: 'Evidence-Linked Insights',
    description: 'Retrieve relevant history and answer doctor questions with sources.',
    icon: Sparkles,
    op: 'Recall · Reflect',
  },
] as const

const COMPARISONS = [
  {
    id: 'followups',
    question: 'What follow-ups are still open?',
    withoutHindsight:
      'Searches only static visit records. Prior clinician handoff notes are missed across fresh visits.',
    withHindsight:
      'Recalls retained clinician follow-up notes semantically across visits and connects them to the current consultation.',
    metric: 'Retain + Recall · Cross-visit memory',
  },
  {
    id: 'meds',
    question: 'Which medications have discrepancies?',
    withoutHindsight:
      'Lists raw medication entries separately without comparing completed orders against carried-forward lists.',
    withHindsight:
      'Flags mismatches between completed Hospital A orders and carried-forward Hospital B lists with citations.',
    metric: 'Recall + Reflect · Source-linked synthesis',
  },
] as const

export function HowItWorks() {
  const [activeNode, setActiveNode] = useState(3)
  const [compIdx, setCompIdx] = useState(0)
  const comp = COMPARISONS[compIdx]

  return (
    <section id="how-it-works" className="ayu-section ayu-section-white">
      <div className="ayu-container">
        <div className="ayu-section-head ayu-section-head-wide">
          <span className="ayu-eyebrow">How Ayusmiriti Works</span>
          <h2 className="ayu-section-title ayu-title-single-line">
            <SplitText
              tag="span"
              text="From Scattered Records to Meaningful Clinical Memory."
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
        </div>

        <AnimatedContent>
          <div className="ayu-tree-layout">
            {/* Left: Vertical Architecture Tree */}
            <div className="ayu-tree-spine" role="list" aria-label="Ayusmiriti memory pipeline">
              {TREE_NODES.map((node, idx) => {
                const Icon = node.icon
                const isActive = activeNode === idx
                const isOrange = idx >= 2
                return (
                  <button
                    key={node.step}
                    type="button"
                    role="listitem"
                    className={`ayu-tree-node${isActive ? ' is-active' : ''}${isOrange ? ' is-orange' : ''}`}
                    onClick={() => setActiveNode(idx)}
                    aria-pressed={isActive}
                  >
                    <span className="ayu-tree-dot" aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <span className="ayu-tree-branch" aria-hidden="true" />
                    <div className="ayu-tree-content">
                      <div className="ayu-tree-meta">
                        <span className="ayu-tree-step">{node.step}</span>
                        <span className="ayu-tree-op">{node.op}</span>
                      </div>
                      <div className="ayu-tree-title">{node.title}</div>
                      <div className="ayu-tree-desc">{node.description}</div>
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Center: Tree Connector */}
            <div className="ayu-tree-join" aria-hidden="true">
              <span className="ayu-tree-join-line" />
              <span className="ayu-tree-join-badge">Hindsight Engine</span>
              <span className="ayu-tree-join-line" />
            </div>

            {/* Right: Branching Tree (Without Hindsight on Left, With Hindsight on Right) */}
            <div className="ayu-tree-output">
              <div className="ayu-rt-root">
                <span className="ayu-eyebrow" style={{ marginBottom: 4 }}>
                  Hindsight Architecture Impact
                </span>
                <h3 className="ayu-compare-title" style={{ marginBottom: 10 }}>
                  Doctor Query → Clinical Memory Comparison
                </h3>
                <div className="ayu-compare-tabs" role="tablist" aria-label="Select clinical query">
                  {COMPARISONS.map((c, idx) => (
                    <button
                      key={c.id}
                      type="button"
                      role="tab"
                      aria-selected={compIdx === idx}
                      className={`ayu-qa-pill${compIdx === idx ? ' is-active' : ''}`}
                      onClick={() => setCompIdx(idx)}
                    >
                      {c.question}
                    </button>
                  ))}
                </div>
              </div>

              <svg className="ayu-rt-connectors" viewBox="0 0 400 38" aria-hidden="true">
                <path
                  d="M200 0 L200 14 Q200 22 100 22 L100 38"
                  fill="none"
                  stroke="#BFD0E6"
                  strokeWidth="2.2"
                />
                <path
                  d="M200 0 L200 14 Q200 22 300 22 L300 38"
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2.4"
                  className="ayu-flow-line"
                />
                <circle cx="200" cy="4" r="3.5" fill="#2563EB" />
                <circle cx="100" cy="35" r="3.5" fill="#9BB0CC" />
                <circle cx="300" cy="35" r="3.5" fill="#2563EB" />
              </svg>

              <div className="ayu-rt-branches">
                <div className="ayu-branch-item is-without">
                  <div className="ayu-compare-badge is-muted">
                    <AlertCircle size={14} />
                    Without Hindsight
                  </div>
                  <p className="ayu-compare-text">{comp.withoutHindsight}</p>
                </div>

                <div className="ayu-branch-item is-with">
                  <div className="ayu-compare-badge is-hindsight">
                    <CheckCircle2 size={14} />
                    With Hindsight
                  </div>
                  <p className="ayu-compare-text">{comp.withHindsight}</p>
                  <span className="ayu-compare-metric">{comp.metric}</span>
                </div>
              </div>
            </div>
          </div>
        </AnimatedContent>
      </div>
    </section>
  )
}
