import { ClipboardCheck, Hospital, Pill, TriangleAlert } from 'lucide-react'
import type { ClinicalTab } from './ClinicalTimeline'

interface PatientSummaryCardsProps {
  discrepancyCount: number
  openFollowups: number
  activeOrders: number
  facilityCount: number
  onSelectTab: (tab: ClinicalTab) => void
  onReviewDiscrepancy: () => void
}

export function PatientSummaryCards({
  discrepancyCount,
  openFollowups,
  activeOrders,
  facilityCount,
  onSelectTab,
  onReviewDiscrepancy,
}: PatientSummaryCardsProps) {
  return (
    <div className="ws-kpi-row" aria-label="Patient clinical summary">
      <button
        type="button"
        className={`ws-kpi-card${discrepancyCount > 0 ? ' is-warn' : ''}`}
        onClick={() => {
          onSelectTab('medications')
          if (discrepancyCount > 0) onReviewDiscrepancy()
        }}
      >
        <div>
          <div className="ws-kpi-label">Medication Discrepancies</div>
          <div className="ws-kpi-val">{discrepancyCount}</div>
        </div>
        <div className="ws-kpi-icon" aria-hidden="true">
          <TriangleAlert size={18} />
        </div>
      </button>

      <button type="button" className="ws-kpi-card" onClick={() => onSelectTab('followups')}>
        <div>
          <div className="ws-kpi-label">Open Follow-ups</div>
          <div className="ws-kpi-val">{openFollowups}</div>
        </div>
        <div className="ws-kpi-icon" aria-hidden="true">
          <ClipboardCheck size={18} />
        </div>
      </button>

      <button type="button" className="ws-kpi-card" onClick={() => onSelectTab('orders')}>
        <div>
          <div className="ws-kpi-label">Active Orders</div>
          <div className="ws-kpi-val">{activeOrders}</div>
        </div>
        <div className="ws-kpi-icon" aria-hidden="true">
          <Pill size={18} />
        </div>
      </button>

      <button type="button" className="ws-kpi-card" onClick={() => onSelectTab('timeline')}>
        <div>
          <div className="ws-kpi-label">Facilities with Records</div>
          <div className="ws-kpi-val">{facilityCount}</div>
        </div>
        <div className="ws-kpi-icon" aria-hidden="true">
          <Hospital size={18} />
        </div>
      </button>
    </div>
  )
}
