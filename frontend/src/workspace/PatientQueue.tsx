import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import type { Patient } from '../api'

interface PatientQueueProps {
  patients: Patient[]
  activeId: string
  activeHasDiscrepancy: boolean
  onSelect: (patientId: string) => void
}

export function PatientQueue({
  patients,
  activeId,
  activeHasDiscrepancy,
  onSelect,
}: PatientQueueProps) {
  const [tab, setTab] = useState<'upcoming' | 'in_progress'>('upcoming')

  const displayed =
    tab === 'in_progress'
      ? patients.filter(p => p.id === activeId)
      : patients

  return (
    <aside className="ws-queue" aria-label="Patient queue">
      <div className="ws-queue-head">
        <h2>Patient Queue</h2>
        <span className="count">{displayed.length}</span>
      </div>

      <div className="ws-queue-tabs" role="tablist" aria-label="Queue filter">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'upcoming'}
          className={tab === 'upcoming' ? 'is-active' : ''}
          onClick={() => setTab('upcoming')}
        >
          Upcoming
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'in_progress'}
          className={tab === 'in_progress' ? 'is-active' : ''}
          onClick={() => setTab('in_progress')}
        >
          In Progress
        </button>
      </div>

      <div className="ws-queue-list">
        {displayed.map(person => {
          const isSelected = person.id === activeId
          const initials = person.name
            .split(' ')
            .map(n => n[0])
            .join('')
            .slice(0, 2)
          const isRevoked = person.granted === false
          const showWarn = isSelected && activeHasDiscrepancy && !isRevoked

          return (
            <button
              key={person.id}
              type="button"
              draggable
              onDragStart={e => e.dataTransfer.setData('text/plain', person.id)}
              onClick={() => onSelect(person.id)}
              className={`ws-qcard${isSelected ? ' is-selected' : ''}`}
              aria-current={isSelected ? 'true' : undefined}
            >
              <div className="ws-qcard-top">
                <div className="ws-qcard-avatar">{initials}</div>
                <div>
                  <div className="ws-qcard-name">{person.name}</div>
                  <div className="ws-qcard-meta">
                    ID {person.id} · {person.age} yrs, {person.sex}
                  </div>
                </div>
              </div>

              {isRevoked ? (
                <span className="ws-qcard-badge is-revoked">Access revoked</span>
              ) : showWarn ? (
                <span className="ws-qcard-badge is-warn">
                  <TriangleAlert size={12} />
                  Medication discrepancy
                </span>
              ) : (
                <span className="ws-qcard-badge">{person.site}</span>
              )}
            </button>
          )
        })}

        {displayed.length === 0 && (
          <p className="empty" style={{ padding: '16px 8px', fontSize: 12.5 }}>
            No matching patients in queue.
          </p>
        )}
      </div>
    </aside>
  )
}
