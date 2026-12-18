import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  Check, ChevronDown, Cloud, FileText, Hospital, LoaderCircle, Plus, RotateCcw, Sparkles, TriangleAlert, UserRound, X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import './workspace/workspace.css'
import {
  api, ApiError,
  type Answer, type ChatEntry, type Engine, type Mode, type Patient,
  type ProviderStatus, type Review, type Turn, type Workspace,
} from './api'
import { Dialog, NoteForm, SourceCards, type Panel } from './panels'
import { AyusmiritiLandingPage } from './landing/AyusmiritiLandingPage'
import { WorkspaceHeader } from './workspace/WorkspaceHeader'
import { WorkspaceSidebar, type SidebarSection } from './workspace/WorkspaceSidebar'
import { ClinicalTimeline, type ClinicalTab } from './workspace/ClinicalTimeline'
import { MemoryAssistant } from './workspace/MemoryAssistant'
import { DoctorHome } from './workspace/DoctorHome'

const ACTIVE_PATIENT_KEY = 'medibridge.patient'
const SIDE_SECTION_KEY = 'medibridge.section'
const THREADS_STORAGE_KEY = 'medibridge.threads.v1'

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.sessionStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function writeStored(key: string, value: unknown): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

function getTimeGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function App({ onBackToLanding }: { onBackToLanding: () => void }) {
  const [patients, setPatients] = useState<Patient[]>([])
  const [id, setId] = useState(() => readStored(ACTIVE_PATIENT_KEY, 'P001'))
  const [data, setData] = useState<Workspace>()
  const [revoked, setRevoked] = useState(false)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const [clinTab, setClinTab] = useState<ClinicalTab>('timeline')
  const [sideSection, setSideSection] = useState<SidebarSection>(() => readStored<SidebarSection>(SIDE_SECTION_KEY, 'workspace'))
  const [search, setSearch] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [panel, setPanel] = useState<Panel>()
  const [filter, setFilter] = useState('')
  const [ascending, setAscending] = useState(false)
  const [mode, setMode] = useState<Mode>('memory')
  const [input, setInput] = useState('')
  const [threadsByPatient, setThreadsByPatient] = useState<Record<string, ChatEntry[]>>(
    () => readStored<Record<string, ChatEntry[]>>(THREADS_STORAGE_KEY, {}),
  )
  const [config, setConfig] = useState<ProviderStatus>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const chatRef = useRef<HTMLDivElement>(null)

  const thread = threadsByPatient[id] ?? []
  const latest = thread[thread.length - 1]
  const question = latest?.question ?? ''

  function setPatientThread(patientId: string, updater: (prev: ChatEntry[]) => ChatEntry[]) {
    setThreadsByPatient(prev => {
      const current = prev[patientId] ?? []
      const next = updater(current)
      const updated = { ...prev }
      if (next.length > 0) updated[patientId] = next
      else delete updated[patientId]
      return updated
    })
  }

  function clearQuestion() {
    setPatientThread(id, () => [])
    setInput('')
  }
  function changePatient(patient: string, nextSection?: SidebarSection) {
    if (nextSection) setSideSection(nextSection)
    if (patient !== id) {
      setInput('')
      setClinTab('timeline')
      setFilter('')
      setAscending(false)
      setMode('memory')
      setData(undefined)
      setRevoked(false)
      setError('')
      setNotice('')
      setId(patient)
    }
    setPanel(undefined)
  }
  useEffect(() => {
    writeStored(ACTIVE_PATIENT_KEY, id)
  }, [id])
  useEffect(() => {
    writeStored(SIDE_SECTION_KEY, sideSection)
  }, [sideSection])
  useEffect(() => {
    writeStored(THREADS_STORAGE_KEY, threadsByPatient)
  }, [threadsByPatient])

  useEffect(() => {
    api<ProviderStatus>('/config').then(setConfig).catch(() => {})
  }, [])
  useEffect(() => {
    const container = chatRef.current
    if (!container || !thread.length) return
    const latestTurn = container.querySelector('[data-latest-turn="true"]') as HTMLElement | null
    if (latestTurn) {
      latestTurn.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [thread.length])
  useEffect(() => {
    let active = true
    setRevoked(false)
    setError('')
    api<Patient[]>('')
      .then(async people => {
        if (!active) return
        setPatients(people)
        try {
          const workspace = await api<Workspace>('/' + id + '/timeline')
          if (active) { setData(workspace); setRevoked(false) }
        } catch (err) {
          if (!active) return
          if (err instanceof ApiError && err.status === 403) {
            setData(undefined)
            setRevoked(true)
          } else {
            setError('Could not load the local API. Start the MediBridge server and retry.')
          }
        }
      })
      .catch(() => { if (active) setError('Could not load the local API. Start the MediBridge server and retry.') })
    return () => { active = false }
  }, [id, reload])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3600)
    return () => clearTimeout(timer)
  }, [notice])

  async function toggleAccess(patientId: string, granted: boolean) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api('/' + patientId + '/access', { granted })
      setPatients(await api<Patient[]>(''))
      if (patientId === id) {
        if (granted) {
          setRevoked(false)
          setReload(r => r + 1)
          setPanel(undefined)
        } else {
          setData(undefined)
          setRevoked(true)
          setPanel(undefined)
        }
      }
      setNotice(granted ? `Demo access granted for ${patientId}.` : `Demo access revoked for ${patientId}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update demo access.')
    } finally {
      setBusy(false)
    }
  }

  const patientsModal = panel?.type === 'patients' && <Dialog panel={panel} busy={busy} error={error} dismiss={() => { setPanel(undefined); setError('') }}>
    <div>{patients.map(person => <div className="person-row" key={person.id}>
      <button className="person" onClick={() => changePatient(person.id)}>
        <UserRound/>{person.name}<span>{person.id}{person.granted === false ? ' · Revoked' : ''}</span>{person.id === id && <Check/>}
      </button>
      <button className="secondary access-btn" disabled={busy} onClick={() => toggleAccess(person.id, person.granted === false)}>
        {person.granted === false ? 'Grant' : 'Revoke'}
      </button>
    </div>)}</div>
  </Dialog>

  if (!data) return <>
    <div className="loading">{revoked ? <>
      <p>Demo access for {id} is currently revoked (403). No records or providers can be accessed.</p>
      <div className="revoked-actions">
        <button className="primary" disabled={busy} onClick={() => toggleAccess(id, true)}>Restore demo access</button>
        {patients.length > 0 && <button className="secondary" disabled={busy} onClick={() => setPanel({type:'patients'})}>Switch patient</button>}
      </div>
    </> : error ?
      <><p>{error}</p><button className="primary" onClick={() => location.reload()}>Retry</button></> :
      <><LoaderCircle className="spin"/> Opening workspace…</>}</div>
    {notice && <div className="toast" role="status"><Check/>{notice}</div>}
    {patientsModal}
  </>

  const { patient, events, flag, flag_detail, reviews } = data
  const hospitals = [...new Set(events.map(e => e.hospital))].sort()
  const visible = events.filter(e => !filter || e.hospital === filter)
  if (ascending) visible.reverse()
  const open = reviews.filter(r => !r.closed).length
  const endpoint = '/' + id
  const firstName = patient.name.split(' ')[0]
  const showSource = (source: string) => setPanel({ type: 'sources', sources: [source] })
  const addReview = (sources: string[]) => setPanel({ type: 'edit', sources })
  const openHelp = () => setPanel({ type: 'help' })

  const filteredPatients = search.trim()
    ? patients.filter(p => {
        const q = search.trim().toLowerCase()
        return p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)
      })
    : patients

  function handleSidebarSelect(section: SidebarSection) {
    setSideSection(section)
    setFilter('')
    if (section === 'reviews' || section === 'tasks') {
      setClinTab('followups')
    } else if (section === 'reports') {
      setClinTab('summary')
    } else if (section === 'timeline') {
      setClinTab('timeline')
    }
  }

  async function transaction(fn: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try { await fn() }
    catch (err) { setError(err instanceof Error ? err.message : 'Please try again.') }
    finally { setBusy(false) }
  }
  function changeReview(path: string, payload: object, msg: string, live = false) {
    transaction(async () => {
      const res = await api<{ synced?: boolean, notice?: string | null }>(endpoint + '/reviews' + path, payload, live)
      setData(await api<Workspace>(endpoint + '/timeline'))
      setPanel(undefined)
      setNotice(res.notice || msg)
    })
  }
  function ask(text: string, selected?: Mode, engine?: Engine) {
    const clean = text.trim()
    if (!clean || busy) return
    const useAgent = Boolean(config?.groq_configured) && (engine ? engine === 'groq' : true)
    const chosenEngine: Engine = engine ?? (useAgent ? 'groq' : 'local')
    let chosenMode: Mode = selected ?? mode
    if (!selected && useAgent && chosenMode === 'memory' && config?.hindsight_configured) {
      chosenMode = 'auto'
    }
    const history: Turn[] = thread.slice(-3).flatMap(entry => {
      const userText = entry.question.trim().slice(0, 600)
      const assistantRaw = (entry.answer.summary || entry.answer.claims.map(c => c.text).join(' ') || 'Reviewed records.').trim()
      const assistantText = (assistantRaw || 'Reviewed records.').slice(0, 1500)
      return userText
        ? [{ role: 'user', text: userText }, { role: 'assistant', text: assistantText }]
        : []
    })
    transaction(async () => {
      const result = await api<Answer>(
        endpoint + '/ask',
        { question: clean, mode: chosenMode, engine: chosenEngine, history },
        chosenMode === 'cloud' || chosenMode === 'auto',
        chosenEngine === 'groq',
      )
      setPatientThread(id, prev => [...prev, { id: String(Date.now()) + '-' + prev.length, question: clean, answer: result }])
      setInput('')
      if (chosenMode === 'records') setMode('records')
      else setMode('memory')
      if (result.hindsight_action === 'retained') {
        setData(await api<Workspace>(endpoint + '/timeline'))
        setNotice('Saved to SQL & retained in Hindsight.')
      }
      setPanel(undefined)
    })
  }
  function switchMode(next: Mode) {
    setMode(next)
    if (question) ask(question, next)
  }

  function references(ids: string[]) {
    const known = ids.filter(key => events.some(e => e.id === key))
    if (!known.length) return null
    return <div className="refs">{known.map(key => <button key={key} onClick={() => showSource(key)}>
      <FileText size={13}/>{key}</button>)}</div>
  }
  function reviewMatches(result: Answer) {
    if (result.mode === 'records') return null
    if (!result.reviews.length) return <p className="subtle">No matching open review found.</p>
    const notes = result.reviews.map(review => <div className="review-hit" key={review.id}>
      <strong>Open follow-up · {review.id}</strong><p>{review.note}</p>{references(review.source_ids)}
    </div>)
    return result.engine === 'groq' ? <details className="review-evidence">
      <summary>Original review notes ({notes.length})</summary>{notes}
    </details> : notes
  }
  function reviewRow(review: Review) {
    return <article className="review-row" key={review.id}>
      <div className="inline"><strong>{review.id}</strong>
        <span className={'tag ' + (review.closed ? 'gray' : '')}>{review.closed ? 'Closed' : 'Open'}</span>
        {review.synced && <span className="subtle">Sent to Hindsight</span>}
      </div>
      <p>{review.note}</p>{references(review.source_ids)}
      {!review.closed && <div className="review-actions">
        <button disabled={busy} onClick={() => setPanel({type:'close',review})}><Check/>Close review</button>
        {!review.synced &&
          <button disabled={busy} onClick={() => setPanel({type:'retain',review})}><Cloud/>Retry Hindsight sync</button>}
      </div>}
    </article>
  }

  return <div className="ws-shell">
    <WorkspaceHeader
      search={search}
      onSearchChange={setSearch}
      onSearchSubmit={() => {
        if (filteredPatients.length > 0) changePatient(filteredPatients[0].id)
      }}
      online={!error}
      hasDiscrepancy={flag.length > 0}
      onOpenDiscrepancy={() => {
        if (flag.length > 0) setPanel({ type: 'sources', sources: flag })
        else setClinTab('medications')
      }}
      onOpenHelp={openHelp}
      onBackToLanding={onBackToLanding}
    />

    <div className="ws-body">
      <WorkspaceSidebar
        active={sideSection}
        onSelect={handleSidebarSelect}
        config={config}
      />

      <main
        className={`ws-main${dragOver ? ' is-dragover' : ''}`}
        onDragOver={e => {
          e.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={e => {
          e.preventDefault()
          setDragOver(false)
          const droppedId = e.dataTransfer.getData('text/plain').trim()
          if (droppedId && patients.some(p => p.id === droppedId)) {
            changePatient(droppedId)
          }
        }}
      >
        {sideSection === 'workspace' ? (
          <DoctorHome
            greeting={getTimeGreeting()}
            patients={patients}
            filteredPatients={filteredPatients}
            activeId={id}
            search={search}
            events={events}
            reviews={reviews}
            config={config}
            onSearchChange={setSearch}
            onSelectPatient={patientId => changePatient(patientId, 'assistant')}
          />
        ) : sideSection === 'assistant' ? (
          <>
            {error && !panel && (
              <div className="error" role="alert">
                {error}
                <button type="button" aria-label="Dismiss" onClick={() => setError('')}>
                  <X />
                </button>
              </div>
            )}
            <MemoryAssistant
              patientId={id}
              patients={patients}
              events={events}
              firstName={firstName}
              eventsCount={events.length}
              hospitalsCount={hospitals.length}
              mode={mode}
              busy={busy}
              input={input}
              thread={thread}
              flag={flag}
              flagDetail={flag_detail}
              config={config}
              chatRef={chatRef}
              onSelectPatient={patientId => changePatient(patientId, 'assistant')}
              onSwitchMode={switchMode}
              onInputChange={setInput}
              onAsk={q => ask(q)}
              onClear={clearQuestion}
              onOpenHelp={openHelp}
              onOpenDiscrepancy={() => setPanel({ type: 'sources', sources: flag })}
              onNewVisit={() => {
                clearQuestion()
                setMode('memory')
                setAscending(false)
                setError('')
                setNotice('New visit started. Saved reviews are still available.')
              }}
              onAddReview={() => addReview(flag)}
              renderReferences={references}
              renderReviewMatches={reviewMatches}
            />
          </>
        ) : (
          <>
            <section className="ws-overview" aria-label="Selected patient overview">
              <div className="ws-overview-left">
                <div className="ws-overview-avatar">
                  {patient.name.split(' ').map(n => n[0]).join('')}
                </div>
                <div>
                  <div className="ws-overview-name">
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={'Switch patient, ' + patient.name}
                      onClick={() => setPanel({ type: 'patients' })}
                    >
                      {patient.name}
                      <ChevronDown size={18} />
                    </button>
                    <span className="synthetic">
                      <Hospital />
                      Multi-facility EHR
                    </span>
                    {flag.length > 0 && (
                      <button
                        type="button"
                        className="ws-qcard-badge is-warn"
                        onClick={() => setPanel({ type: 'sources', sources: flag })}
                      >
                        <TriangleAlert size={12} />
                        Medication discrepancy
                      </button>
                    )}
                  </div>
                  <div className="ws-overview-meta">
                    <span>ID {patient.id}</span>
                    <span>·</span>
                    <span>
                      {patient.age} yrs, {patient.sex}
                    </span>
                    <span>·</span>
                    <span>{patient.site}</span>
                    <span>·</span>
                    <span>{hospitals.length} facilities</span>
                    <span>·</span>
                    <span>{open} open follow-ups</span>
                  </div>
                </div>
              </div>

              <div className="ws-overview-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    clearQuestion()
                    setMode('memory')
                    setAscending(false)
                    setError('')
                    setNotice('New visit started. Saved reviews are still available.')
                  }}
                >
                  <RotateCcw />
                  New visit
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || !events.length}
                  onClick={() => addReview(flag)}
                >
                  <Plus />
                  Add review
                </button>
              </div>
            </section>

            {error && !panel && (
              <div className="error" role="alert">
                {error}
                <button type="button" aria-label="Dismiss" onClick={() => setError('')}>
                  <X />
                </button>
              </div>
            )}

            {sideSection === 'timeline' ? (
              <div className="ws-single-panel">
                <ClinicalTimeline
                  patientId={id}
                  patientName={patient.name}
                  events={events}
                  visible={visible}
                  hospitals={hospitals}
                  filter={filter}
                  ascending={ascending}
                  flag={flag}
                  flagDetail={flag_detail}
                  reviews={reviews}
                  activeTab={clinTab}
                  busy={busy}
                  onTabChange={tab => {
                    setClinTab(tab)
                    setFilter('')
                  }}
                  onFilterChange={setFilter}
                  onToggleSort={() => setAscending(!ascending)}
                  onShowSource={showSource}
                  onReviewDiscrepancy={() => setPanel({ type: 'sources', sources: flag })}
                  onCloseReview={review => setPanel({ type: 'close', review })}
                  onRetainReview={review => setPanel({ type: 'retain', review })}
                  onAskSummary={() => {
                    setSideSection('assistant')
                    ask('Summarize the clinical history')
                  }}
                  renderReferences={references}
                />
              </div>
            ) : sideSection === 'patients' ? (
              <section className="card">
                <div className="card-head">
                  <h2>
                    Patients <span className="count">{filteredPatients.length}</span>
                  </h2>
                  <span className="subtle">Click a patient to open Memory Assistant</span>
                </div>
                <div className="ws-patients-grid">
                  {filteredPatients.map(person => {
                    const isSelected = person.id === id
                    const initials = person.name.split(' ').map(n => n[0]).join('').slice(0, 2)
                    return (
                      <div
                        key={person.id}
                        className={`ws-qcard${isSelected ? ' is-selected' : ''}`}
                      >
                        <button
                          type="button"
                          style={{ width: '100%', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}
                          onClick={() => {
                            changePatient(person.id)
                            setSideSection('assistant')
                          }}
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
                        <button
                          type="button"
                          className="secondary access-btn"
                          style={{ alignSelf: 'flex-end', marginTop: 4 }}
                          disabled={busy}
                          onClick={() => toggleAccess(person.id, person.granted === false)}
                        >
                          {person.granted === false ? 'Grant access' : 'Revoke access'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              </section>
            ) : (
              <div className="ws-single-panel">
                {sideSection === 'tasks' && flag.length > 0 && (
                  <div style={{ marginBottom: 14 }}>
                    <button
                      type="button"
                      className="flag"
                      style={{ width: '100%' }}
                      onClick={() => setPanel({ type: 'sources', sources: flag })}
                    >
                      <TriangleAlert />
                      <span>
                        <strong>Medication discrepancy task</strong>
                        <small>{flag_detail || 'Review conflicting medication records.'}</small>
                      </span>
                      <b>Review</b>
                    </button>
                  </div>
                )}
                <ClinicalTimeline
                  patientId={id}
                  patientName={patient.name}
                  events={events}
                  visible={visible}
                  hospitals={hospitals}
                  filter={filter}
                  ascending={ascending}
                  flag={flag}
                  flagDetail={flag_detail}
                  reviews={reviews}
                  activeTab={sideSection === 'reports' ? 'summary' : 'followups'}
                  busy={busy}
                  onTabChange={tab => {
                    setClinTab(tab)
                    setSideSection('timeline')
                  }}
                  onFilterChange={setFilter}
                  onToggleSort={() => setAscending(!ascending)}
                  onShowSource={showSource}
                  onReviewDiscrepancy={() => setPanel({ type: 'sources', sources: flag })}
                  onCloseReview={review => setPanel({ type: 'close', review })}
                  onRetainReview={review => setPanel({ type: 'retain', review })}
                  onAskSummary={() => {
                    setSideSection('assistant')
                    ask('Summarize the clinical history')
                  }}
                  renderReferences={references}
                />
              </div>
            )}
          </>
        )}
      </main>
    </div>
    {notice && <div className="toast" role="status"><Check/>{notice}</div>}
    {panel && panel.type !== 'patients' && <Dialog panel={panel} busy={busy} error={error} dismiss={() => { setPanel(undefined); setError('') }}>
      {panel.type === 'sources' && <>
        <SourceCards events={events} ids={panel.sources}/>
        {panel.sources.length > 1 && <p>The later list is carried forward from a prior note. Current use remains unconfirmed.</p>}
        <button className="primary" onClick={() => addReview(panel.sources)}><Plus/>Add review</button>
      </>}
      {panel.type === 'edit' && <NoteForm events={events} ids={panel.sources} busy={busy}
        canRetain={Boolean(config?.hindsight_configured)}
        save={(note, source_ids, retain) => changeReview('', {note, source_ids, retain},
          retain ? 'Saved to SQL & retained in Hindsight.' : 'Review saved to SQL. Try asking about open follow-ups.', retain)}/>}
      {panel.type === 'help' && <>
        <p>MediBridge connects your multi-facility EHR records in Supabase Postgres with Hindsight Cloud memory and Groq reasoning.</p>
        <ol><li>Open the medication discrepancy and check both sources.</li><li>Add a review or report a new symptom/update directly in chat—notes save to SQL and retain to Hindsight automatically.</li>
          <li>Click New visit and compare Records only vs With memory on the same question.</li></ol>
      </>}
      {panel.type === 'close' && <>
        <blockquote>{panel.review.note}</blockquote>
        <p>This removes the task from future answers and keeps it in the review log. It will not change any cloud copy.</p>
        <button className="primary" disabled={busy} onClick={() => changeReview('/' + panel.review.id + '/close', {}, 'Review closed.')}>Close review</button>
      </>}
      {panel.type === 'retain' && <>
        <blockquote>{panel.review.note}</blockquote>
        <p>Send this synthetic note and its source IDs to Hindsight Cloud for {id}? This one-time operation may use credits. Keep real patient information out of the demo.</p>
        <button className="primary" disabled={busy} onClick={() => changeReview('/' + panel.review.id + '/retain', {}, 'Hindsight accepted the review.', true)}>
          {busy ? <LoaderCircle className="spin"/> : <Cloud/>}Send once to Hindsight</button>
      </>}
    </Dialog>}
    {patientsModal}
  </div>
}

const WORKSPACE_HASH = '#/workspace'

function Root() {
  const [inWorkspace, setInWorkspace] = useState(
    () => window.location.hash === WORKSPACE_HASH,
  )

  useEffect(() => {
    function syncRoute() {
      setInWorkspace(window.location.hash === WORKSPACE_HASH)
    }
    window.addEventListener('hashchange', syncRoute)
    return () => window.removeEventListener('hashchange', syncRoute)
  }, [])

  useEffect(() => {
    document.title = inWorkspace
      ? 'AYUSMIRITI · Patient workspace'
      : "AYUSMIRITI · Every Patient's Story, Remembered."
  }, [inWorkspace])

  function openWorkspace() {
    window.location.hash = WORKSPACE_HASH
    window.scrollTo({ top: 0, behavior: 'auto' })
    setInWorkspace(true)
  }

  function openLanding() {
    window.location.hash = ''
    window.scrollTo({ top: 0, behavior: 'auto' })
    setInWorkspace(false)
  }

  return inWorkspace ? (
    <App onBackToLanding={openLanding} />
  ) : (
    <AyusmiritiLandingPage onGetStarted={openWorkspace} />
  )
}

createRoot(document.getElementById('root')!).render(<Root />)
