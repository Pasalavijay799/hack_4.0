import {
  ArrowDownWideNarrow,
  ArrowRight,
  ArrowUpWideNarrow,
  BookOpenText,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Cloud,
  FileText,
  Hospital,
  Pill,
  Sparkles,
  Stethoscope,
  TriangleAlert,
} from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { day, type RecordItem, type Review } from '../api'

export type ClinicalTab = 'timeline' | 'medications' | 'orders' | 'followups' | 'summary'

const icons = {
  surgery: Stethoscope,
  stopped: FileText,
  imported_history: ClipboardList,
  prescribed: Pill,
  followup: BookOpenText,
}

const TABS: { id: ClinicalTab; label: string }[] = [
  { id: 'timeline', label: 'Clinical Timeline' },
  { id: 'medications', label: 'Medications' },
  { id: 'orders', label: 'Orders' },
  { id: 'followups', label: 'Follow-ups' },
  { id: 'summary', label: 'Summary' },
]

interface ClinicalTimelineProps {
  patientId: string
  patientName: string
  events: RecordItem[]
  visible: RecordItem[]
  hospitals: string[]
  filter: string
  ascending: boolean
  flag: string[]
  flagDetail?: string | null
  reviews: Review[]
  activeTab: ClinicalTab
  busy: boolean
  onTabChange: (tab: ClinicalTab) => void
  onFilterChange: (hospital: string) => void
  onToggleSort: () => void
  onShowSource: (sourceId: string) => void
  onReviewDiscrepancy: () => void
  onCloseReview: (review: Review) => void
  onRetainReview: (review: Review) => void
  onAskSummary: () => void
  renderReferences: (ids: string[]) => ReactNode
}

export function ClinicalTimeline({
  patientId,
  patientName,
  events,
  visible,
  hospitals,
  filter,
  ascending,
  flag,
  flagDetail,
  reviews,
  activeTab,
  busy,
  onTabChange,
  onFilterChange,
  onToggleSort,
  onShowSource,
  onReviewDiscrepancy,
  onCloseReview,
  onRetainReview,
  onAskSummary,
  renderReferences,
}: ClinicalTimelineProps) {
  const [collapsedHospitals, setCollapsedHospitals] = useState<Record<string, boolean>>({})

  const openCount = reviews.filter(r => !r.closed).length
  const medEvents = visible.filter(
    e => e.kind === 'prescribed' || e.kind === 'stopped' || /medication/i.test(e.title),
  )
  const orderEvents = visible.filter(
    e => e.kind === 'prescribed' || e.kind === 'surgery' || e.kind === 'stopped',
  )

  const groupedByHospital = visible.reduce<Record<string, RecordItem[]>>((acc, ev) => {
    ;(acc[ev.hospital] ||= []).push(ev)
    return acc
  }, {})
  const hospitalGroups = Object.entries(groupedByHospital)

  const allCollapsed =
    hospitalGroups.length > 0 && hospitalGroups.every(([h]) => collapsedHospitals[h])

  function toggleAllHospitals() {
    if (allCollapsed) {
      setCollapsedHospitals({})
    } else {
      const next: Record<string, boolean> = {}
      hospitalGroups.forEach(([h]) => {
        next[h] = true
      })
      setCollapsedHospitals(next)
    }
  }

  function renderEventRow(e: RecordItem) {
    const Icon = icons[e.kind] || FileText
    return (
      <button key={e.id} type="button" className="ws-tree-event" onClick={() => onShowSource(e.id)}>
        <time dateTime={e.date}>
          {day(e.date)}
          <small>{e.date.slice(0, 4)}</small>
        </time>
        <span className={'marker ' + e.kind}>
          <Icon />
        </span>
        <span className="event-name">
          <strong>{e.title}</strong>
          <small>
            {e.hospital}
            <i />
            {e.id}
          </small>
        </span>
        <ChevronRight size={15} />
      </button>
    )
  }

  const discrepancyBanner = flag.length > 0 && !filter && (
    <button type="button" className="flag" onClick={onReviewDiscrepancy}>
      <TriangleAlert />
      <span>
        <strong>Medication discrepancy</strong>
        <small>
          {flagDetail || 'A completed medication still appears on a later facility medication list.'}
        </small>
      </span>
      <b>
        Review
        <ArrowRight />
      </b>
    </button>
  )

  return (
    <section className="card timeline">
      <div className="ws-clin-tabs" role="tablist" aria-label="Clinical views">
        {TABS.map(tab => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`ws-clin-tab${activeTab === tab.id ? ' is-active' : ''}`}
            onClick={() => onTabChange(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="card-head" style={{ marginTop: 12 }}>
        <h2>
          {TABS.find(t => t.id === activeTab)?.label}{' '}
          <span className="count">
            {activeTab === 'followups'
              ? reviews.length
              : activeTab === 'medications'
                ? medEvents.length
                : activeTab === 'orders'
                  ? orderEvents.length
                  : visible.length}
          </span>
        </h2>

        {activeTab === 'followups' ? (
          <span className="subtle">{openCount} open</span>
        ) : activeTab !== 'summary' ? (
          <div className="tools">
            {activeTab === 'timeline' && hospitalGroups.length > 1 && (
              <button type="button" className="secondary" style={{ padding: '7px 11px', fontSize: 12 }} onClick={toggleAllHospitals}>
                {allCollapsed ? 'Expand all' : 'Collapse all'}
              </button>
            )}
            <label className="hospital-filter">
              {filter || 'All hospitals'}
              <ChevronDown />
              <select
                aria-label="Filter hospitals"
                value={filter}
                onChange={e => onFilterChange(e.target.value)}
              >
                <option value="">All hospitals</option>
                {hospitals.map(h => (
                  <option key={h}>{h}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="sort"
              aria-label={ascending ? 'Show newest first' : 'Show oldest first'}
              title={ascending ? 'Show newest first' : 'Show oldest first'}
              onClick={onToggleSort}
            >
              {ascending ? <ArrowUpWideNarrow /> : <ArrowDownWideNarrow />}
            </button>
          </div>
        ) : null}
      </div>

      {activeTab === 'timeline' && (
        <>
          {discrepancyBanner}
          <div className="scroll" style={{ maxHeight: 540 }}>
            {hospitalGroups.length ? (
              hospitalGroups.map(([hospital, items]) => {
                const isCollapsed = Boolean(collapsedHospitals[hospital])
                return (
                  <div key={hospital} className="ws-facility-group">
                    <button
                      type="button"
                      className="ws-facility-head"
                      aria-expanded={!isCollapsed}
                      onClick={() =>
                        setCollapsedHospitals(prev => ({ ...prev, [hospital]: !prev[hospital] }))
                      }
                    >
                      <span className="ws-facility-head-left">
                        <Hospital size={15} color="#1677E8" />
                        <span>{hospital}</span>
                        <span className="count">{items.length}</span>
                      </span>
                      {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                    </button>

                    {!isCollapsed && (
                      <div className="ws-facility-events">{items.map(renderEventRow)}</div>
                    )}
                  </div>
                )
              })
            ) : (
              <p className="empty">No records are linked to this patient.</p>
            )}
          </div>
        </>
      )}

      {activeTab === 'medications' && (
        <>
          {discrepancyBanner}
          <div className="event-list">
            {medEvents.length ? (
              medEvents.map(renderEventRow)
            ) : (
              <p className="empty">No medication records found for this filter.</p>
            )}
          </div>
        </>
      )}

      {activeTab === 'orders' && (
        <div className="event-list">
          {orderEvents.length ? (
            orderEvents.map(renderEventRow)
          ) : (
            <p className="empty">No clinical orders found for this filter.</p>
          )}
        </div>
      )}

      {activeTab === 'followups' && (
        <div className="scroll">
          {reviews.length ? (
            reviews.map(review => (
              <article className="review-row" key={review.id}>
                <div className="inline">
                  <strong>{review.id}</strong>
                  <span className={'tag ' + (review.closed ? 'gray' : '')}>
                    {review.closed ? 'Closed' : 'Open'}
                  </span>
                  {review.synced && <span className="subtle">Sent to Hindsight</span>}
                </div>
                <p>{review.note}</p>
                {renderReferences(review.source_ids)}
                {!review.closed && (
                  <div className="review-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onCloseReview(review)}
                    >
                      <Check />
                      Close review
                    </button>
                    {patientId === 'P001' && !review.synced && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRetainReview(review)}
                      >
                        <Cloud />
                        Retry Hindsight sync
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))
          ) : (
            <p className="empty">No saved reviews for this patient.</p>
          )}
        </div>
      )}

      {activeTab === 'summary' && (
        <div className="ws-summary-card">
          <h3>Longitudinal Record Overview · {patientName}</h3>
          <p>
            <strong>{events.length}</strong> normalized clinical events across{' '}
            <strong>{hospitals.length}</strong> participating facilities, with{' '}
            <strong>{openCount}</strong> open clinician follow-up review(s).
          </p>
          {flag.length > 0 && (
            <p>
              <strong>Active discrepancy:</strong>{' '}
              {flagDetail || 'Completed medication order appears on a later facility list.'}
            </p>
          )}
          <div>
            <button
              type="button"
              className="primary"
              disabled={busy || !events.length}
              onClick={onAskSummary}
            >
              <Sparkles size={15} />
              Generate AI Clinical Summary
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
