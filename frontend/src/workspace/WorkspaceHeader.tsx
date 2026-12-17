import { Bell, ChevronDown, CircleHelp, Home, Search } from 'lucide-react'
import { useState } from 'react'

interface WorkspaceHeaderProps {
  search: string
  onSearchChange: (val: string) => void
  onSearchSubmit: () => void
  online: boolean
  hasDiscrepancy: boolean
  onOpenDiscrepancy: () => void
  onOpenHelp: () => void
  onBackToLanding: () => void
}

export function WorkspaceHeader({
  search,
  onSearchChange,
  onSearchSubmit,
  online,
  hasDiscrepancy,
  onOpenDiscrepancy,
  onOpenHelp,
  onBackToLanding,
}: WorkspaceHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="ws-topbar">
      <div className="ws-topbar-left">
        <button
          type="button"
          className="ws-brand"
          onClick={onBackToLanding}
          title="Return to AYUSMIRITI landing page"
        >
          <svg width="30" height="30" viewBox="0 0 40 40" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="wsLogoGrad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#1677E8" />
                <stop offset="100%" stopColor="#123B75" />
              </linearGradient>
            </defs>
            <rect width="40" height="40" rx="11" fill="url(#wsLogoGrad)" />
            <path
              d="M17.5 10.5H22.5V17.5H29.5V22.5H22.5V29.5H17.5V22.5H10.5V17.5H17.5V10.5Z"
              fill="#FFFFFF"
            />
            <path
              d="M9 27.5C13.5 23.5 17 22 20 20C23 18 26.5 16.5 31 12.5"
              stroke="#FF7600"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
          <span>AYUSMIRITI</span>
        </button>

        <form
          className="ws-search"
          onSubmit={e => {
            e.preventDefault()
            onSearchSubmit()
          }}
        >
          <Search />
          <input
            type="search"
            aria-label="Search patient by name, ID, or MRN"
            placeholder="Search patient by name, ID, or MRN..."
            value={search}
            onChange={e => onSearchChange(e.target.value)}
          />
        </form>
      </div>

      <div className="ws-topbar-right">
        <span className="ws-status-pill" title="Backend API connectivity">
          <span className={`ws-status-dot${online ? '' : ' is-off'}`} />
          {online ? 'Online' : 'Offline'}
        </span>

        <button
          type="button"
          className="icon-btn"
          aria-label="Medication discrepancy alerts"
          title={hasDiscrepancy ? 'View medication discrepancy alert' : 'No active alerts'}
          onClick={onOpenDiscrepancy}
        >
          <Bell color={hasDiscrepancy ? '#FF7600' : undefined} />
        </button>

        <button
          type="button"
          className="icon-btn"
          aria-label="How to test"
          title="Workspace guide"
          onClick={onOpenHelp}
        >
          <CircleHelp />
        </button>

        <div className="ws-profile-wrap">
          <button
            type="button"
            className="ws-profile-btn"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(o => !o)}
          >
            <span className="ws-profile-avatar">VK</span>
            <span className="ws-profile-meta">
              <span className="ws-profile-name">Clinician</span>
              <span className="ws-profile-dept">Clinical Workspace</span>
            </span>
            <ChevronDown size={14} />
          </button>

          {menuOpen && (
            <div className="ws-profile-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenHelp()
                }}
              >
                <CircleHelp size={15} />
                Workspace Guide
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false)
                  onBackToLanding()
                }}
              >
                <Home size={15} />
                Back to Landing Page
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
