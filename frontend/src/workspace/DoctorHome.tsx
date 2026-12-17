import { Brain, Search, Sparkles } from 'lucide-react'
import type { Patient, ProviderStatus, RecordItem, Review } from '../api'

interface DoctorHomeProps {
  greeting: string
  patients: Patient[]
  filteredPatients: Patient[]
  activeId: string
  search: string
  events: RecordItem[]
  reviews: Review[]
  config?: ProviderStatus
  onSearchChange: (val: string) => void
  onSelectPatient: (id: string) => void
}

export function DoctorHome({
  greeting,
  patients,
  filteredPatients,
  activeId,
  search,
  events,
  reviews,
  config,
  onSearchChange,
  onSelectPatient,
}: DoctorHomeProps) {
  const hospitalCounts = Object.entries(
    events.reduce<Record<string, number>>((acc, ev) => {
      acc[ev.hospital] = (acc[ev.hospital] || 0) + 1
      return acc
    }, {}),
  ).sort((a, b) => b[1] - a[1])

  const maxCount = Math.max(1, ...hospitalCounts.map(([, c]) => c))
  const openReviews = reviews.filter(r => !r.closed).length
  const syncedReviews = reviews.filter(r => r.synced).length

  return (
    <div className="ws-home">
      {/* Compact Flexbox Greeting + Animated Clinical Books/Doctor Illustration */}
      <section className="ws-hero-banner" aria-label="Doctor greeting">
        <div className="ws-hero-banner-text">
          <span className="ws-hero-kicker">
            <Sparkles size={13} />
            AYUSMIRITI · Clinical Command Center
          </span>
          <h1>{greeting}, Doctor</h1>
          <blockquote>
            &ldquo;The good physician treats the disease; the great physician treats the patient who
            has the disease.&rdquo;
            <span> — William Osler</span>
          </blockquote>
        </div>

        <div className="ws-hero-illus" aria-hidden="true">
          <svg width="210" height="124" viewBox="0 0 210 124" fill="none">
            <rect x="8" y="16" width="194" height="96" rx="16" fill="#EAF4FF" stroke="#CBE0FC" />
            {/* Animated medical books / records filtering */}
            <g className="ws-book-float-1">
              <rect x="24" y="34" width="38" height="52" rx="6" fill="#1677E8" />
              <rect x="30" y="42" width="26" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.85" />
              <rect x="30" y="50" width="18" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.65" />
              <path d="M43 64V76M37 70H49" stroke="#FF7600" strokeWidth="2.6" strokeLinecap="round" />
            </g>
            <g className="ws-book-float-2">
              <rect x="70" y="28" width="38" height="58" rx="6" fill="#123B75" />
              <rect x="76" y="38" width="26" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.85" />
              <rect x="76" y="46" width="20" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.65" />
              <circle cx="89" cy="68" r="7" fill="#FF7600" />
            </g>
            {/* Filter funnel / memory pulse to doctor */}
            <path
              d="M116 58 H142"
              stroke="#FF7600"
              strokeWidth="2.4"
              strokeDasharray="4 4"
              className="ws-pulse-dash"
            />
            <circle cx="166" cy="52" r="18" fill="#FFFFFF" stroke="#1677E8" strokeWidth="2" />
            <circle cx="166" cy="47" r="6" fill="#123B75" />
            <path d="M154 63 C156 56 176 56 178 63" fill="#1677E8" />
            <rect x="142" y="76" width="48" height="16" rx="8" fill="#FFFFFF" stroke="#CBE0FC" />
            <text x="166" y="87" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#123B75">
              {patients.length} Patients
            </text>
          </svg>
        </div>
      </section>

      {/* 2-Column Home: Upcoming Patients (with Search) + Hindsight Clinical Data Graph */}
      <div className="ws-home-grid">
        <section className="ws-home-panel">
          <div className="ws-home-panel-head">
            <h2>
              Upcoming Patients <span className="count">{filteredPatients.length}</span>
            </h2>
            <span className="subtle">Click to open Memory Assistant</span>
          </div>

          <div className="ws-inline-search">
            <Search size={14} />
            <input
              type="search"
              aria-label="Filter upcoming patients by name or ID"
              placeholder="Search upcoming patients by name or ID..."
              value={search}
              onChange={e => onSearchChange(e.target.value)}
            />
          </div>

          <div className="ws-home-patients">
            {filteredPatients.map(person => {
              const isSelected = person.id === activeId
              const initials = person.name.split(' ').map(n => n[0]).join('').slice(0, 2)
              return (
                <button
                  key={person.id}
                  type="button"
                  className={`ws-qcard${isSelected ? ' is-selected' : ''}`}
                  onClick={() => onSelectPatient(person.id)}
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
                  <span className="ws-qcard-badge">{person.site}</span>
                </button>
              )
            })}
            {!filteredPatients.length && (
              <p className="empty" style={{ padding: '18px 8px', fontSize: 13 }}>
                No matching patients found.
              </p>
            )}
          </div>
        </section>

        <section className="ws-home-panel" aria-label="Clinical memory and Hindsight data graph">
          <div className="ws-home-panel-head">
            <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Brain size={16} color="#1677E8" />
              Hindsight &amp; Record Distribution
            </h2>
            <span className="ws-qcard-badge">
              {config?.hindsight_configured ? 'Hindsight Connected' : 'Local Memory'}
            </span>
          </div>

          <div className="ws-graph-stats">
            <div className="ws-graph-stat">
              <span>Timeline Events</span>
              <strong>{events.length}</strong>
            </div>
            <div className="ws-graph-stat">
              <span>Open Follow-ups</span>
              <strong>{openReviews}</strong>
            </div>
            <div className="ws-graph-stat is-orange">
              <span>Hindsight Synced</span>
              <strong>{syncedReviews}</strong>
            </div>
          </div>

          <div className="ws-bar-chart">
            {hospitalCounts.length ? (
              hospitalCounts.map(([hospital, count], idx) => {
                const pct = Math.round((count / maxCount) * 100)
                return (
                  <div key={hospital} className="ws-bar-row">
                    <div className="ws-bar-label">
                      <span>{hospital}</span>
                      <strong>{count} records</strong>
                    </div>
                    <div className="ws-bar-track">
                      <div
                        className={`ws-bar-fill${idx === 0 ? ' is-orange' : ''}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })
            ) : (
              <p className="empty" style={{ padding: '16px 8px', fontSize: 13 }}>
                Select a patient to inspect facility record distribution.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
