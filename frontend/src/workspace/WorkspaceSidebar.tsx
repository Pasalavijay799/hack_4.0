import {
  CheckSquare,
  ClipboardList,
  FileBarChart2,
  GitBranch,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Users,
} from 'lucide-react'
import { useState } from 'react'
import type { ProviderStatus } from '../api'

export type SidebarSection =
  | 'workspace'
  | 'assistant'
  | 'timeline'
  | 'patients'
  | 'reviews'
  | 'tasks'
  | 'reports'

interface WorkspaceSidebarProps {
  active: SidebarSection
  onSelect: (section: SidebarSection) => void
  config?: ProviderStatus
}

const NAV_ITEMS: { id: SidebarSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'workspace', label: 'Workspace', icon: LayoutDashboard },
  { id: 'assistant', label: 'Memory Assistant', icon: Sparkles },
  { id: 'timeline', label: 'Clinical Timeline', icon: GitBranch },
  { id: 'patients', label: 'Patients', icon: Users },
  { id: 'reviews', label: 'Review Log', icon: ClipboardList },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare },
  { id: 'reports', label: 'Reports', icon: FileBarChart2 },
]

export function WorkspaceSidebar({ active, onSelect, config }: WorkspaceSidebarProps) {
  const [collapsed, setCollapsed] = useState(false)

  return (
    <aside className={`ws-sidebar${collapsed ? ' is-collapsed' : ''}`} aria-label="Workspace navigation">
      <div className="ws-side-top">
        <button
          type="button"
          className="ws-collapse-btn"
          onClick={() => setCollapsed(c => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {!collapsed && <span>Navigation</span>}
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </button>

        {NAV_ITEMS.map(item => {
          const Icon = item.icon
          const isActive = active === item.id
          return (
            <button
              key={item.id}
              type="button"
              className={`ws-side-item${isActive ? ' is-active' : ''}`}
              onClick={() => onSelect(item.id)}
              title={collapsed ? item.label : undefined}
              aria-current={isActive ? 'page' : undefined}
            >
              <Icon size={17} />
              {!collapsed && <span>{item.label}</span>}
            </button>
          )
        })}
      </div>

      <div className="ws-side-health" aria-label="System integrations">
        {!collapsed && <div className="ws-health-title">Integrations</div>}

        <div className="ws-health-row" title="Database status">
          <span className={`ws-health-dot${config?.database === 'postgres' ? '' : ' is-local'}`} />
          {!collapsed && (
            <span>{config?.database === 'postgres' ? 'Supabase' : 'SQLite'}</span>
          )}
        </div>

        <div className="ws-health-row" title="Hindsight Cloud memory">
          <span className={`ws-health-dot${config?.hindsight_configured ? '' : ' is-local'}`} />
          {!collapsed && <span>Hindsight</span>}
        </div>

        <div className="ws-health-row" title="Groq AI summaries">
          <span className={`ws-health-dot${config?.groq_configured ? '' : ' is-local'}`} />
          {!collapsed && <span>Groq AI</span>}
        </div>
      </div>
    </aside>
  )
}
