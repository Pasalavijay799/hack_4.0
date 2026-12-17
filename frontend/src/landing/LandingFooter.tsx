import { AyusmiritiBrand } from './LandingNavbar'

export function LandingFooter() {
  return (
    <footer className="ayu-footer">
      <div className="ayu-container ayu-footer-compact">
        <AyusmiritiBrand />

        <div className="ayu-footer-meta">
          <span className="ayu-footer-team-pill">Built by Team Vaikunta</span>
          <span className="ayu-footer-copy">© 2026 Ayusmiriti. All rights reserved.</span>
        </div>
      </div>
    </footer>
  )
}
