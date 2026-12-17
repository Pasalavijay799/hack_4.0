import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow, ArrowRight, ArrowUp, ArrowUpRight, ArrowUpWideNarrow, BookOpenText,
  Brain, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, Cloud, FileText,
  Files, Hospital, Info, LoaderCircle, MessageSquarePlus, Pill,
  Plus, RotateCcw, Sparkles, Stethoscope, TriangleAlert, UserRound, X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import {
  api, ApiError, day,
  type Answer, type ChatEntry, type Engine, type Mode, type Patient,
  type ProviderStatus, type RecordItem, type Review, type Turn, type Workspace,
} from './api'
import { Wave } from './Wave'
import { Dialog, NoteForm, SourceCards, type Panel } from './panels'
import { AyusmiritiLandingPage } from './landing/AyusmiritiLandingPage'

const suggestions = ['Which medications have discrepancies?', 'What follow-ups are still open?', 'Summarize the clinical history']
const icons = { surgery: Stethoscope, stopped: FileText, imported_history: ClipboardList, prescribed: Pill, followup: BookOpenText }

function App() {
  const [patients, setPatients] = useState<Patient[]>([])
  const [id, setId] = useState('P001')
  const [data, setData] = useState<Workspace>()
  const [revoked, setRevoked] = useState(false)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const [log, setLog] = useState(false)
  const [panel, setPanel] = useState<Panel>()
  const [filter, setFilter] = useState('')
  const [ascending, setAscending] = useState(false)
  const [mode, setMode] = useState<Mode>('memory')
  const [input, setInput] = useState('')
  const [thread, setThread] = useState<ChatEntry[]>([])
  const [config, setConfig] = useState<ProviderStatus>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const chatRef = useRef<HTMLDivElement>(null)

  const latest = thread[thread.length - 1]
  const question = latest?.question ?? ''
  const answer = latest?.answer

  function clearQuestion() {
    setThread([])
    setInput('')
  }
  function changePatient(patient: string) {
    if (patient !== id) {
      clearQuestion()
      setLog(false)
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
    api<ProviderStatus>('/config').then(setConfig).catch(() => {})
  }, [])
  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight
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
  const showLog = (value: boolean) => { setLog(value); setFilter('') }
  const openHelp = () => setPanel({ type: 'help' })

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
      clearQuestion()
      setNotice(res.notice || msg)
    })
  }
  function ask(text: string, selected?: Mode, engine?: Engine) {
    const clean = text.trim()
    if (!clean || busy) return
    const useAgent = id === 'P001' && Boolean(config?.groq_configured) && (engine ? engine === 'groq' : true)
    const chosenEngine: Engine = engine ?? (useAgent ? 'groq' : 'local')
    let chosenMode: Mode = selected ?? mode
    if (!selected && useAgent && chosenMode === 'memory' && config?.hindsight_configured) {
      chosenMode = 'auto'
    }
    const history: Turn[] = thread.slice(-3).flatMap(entry => [
      { role: 'user', text: entry.question },
      { role: 'assistant', text: entry.answer.summary || entry.answer.claims.map(c => c.text).join(' ') || 'Reviewed records.' },
    ])
    transaction(async () => {
      const result = await api<Answer>(
        endpoint + '/ask',
        { question: clean, mode: chosenMode, engine: chosenEngine, history },
        chosenMode === 'cloud' || chosenMode === 'auto',
        chosenEngine === 'groq',
      )
      setThread(prev => [...prev, { id: String(Date.now()) + '-' + prev.length, question: clean, answer: result }])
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
    return <div className="refs">{ids.map(key => <button key={key} onClick={() => showSource(key)}>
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
        {id === 'P001' && !review.synced &&
          <button disabled={busy} onClick={() => setPanel({type:'retain',review})}><Cloud/>Retry Hindsight sync</button>}
      </div>}
    </article>
  }

  return <>
    <header className="top">
      <div className="wrap nav">
        <div className="logo"><img src="/mark.svg" alt=""/>MediBridge<span>AI</span></div>
        <nav>
          <button className={!log ? 'active' : ''} onClick={() => showLog(false)}><UserRound/>Patient workspace</button>
          <button className={log ? 'active' : ''} onClick={() => showLog(true)}><ClipboardList/>Review log</button>
        </nav>
        <div className="nav-tools">
          <span className="local" title="Connected to online cloud services"><i/>Online mode</span>
          <button className="icon-btn" aria-label="How to test" onClick={openHelp}><CircleHelp/></button>
          <div className="user" title="Vijay · Clinical workspace">VK</div>
        </div>
      </div>
    </header>
    <main className="wrap">
      <section className="patient">
        <div className="avatar">{patient.name.split(' ').map(n => n[0]).join('')}</div>
        <div className="details">
          <div className="name">
            <h1><button disabled={busy} aria-label={'Switch patient, ' + patient.name} onClick={() => setPanel({type:'patients'})}>
              {patient.name}<ChevronDown/></button></h1>
            <span className="synthetic"><Hospital/>Multi-facility EHR</span>
          </div>
          <div className="demographics"><span>ID {patient.id}</span><i/>{patient.age} yrs, {patient.sex}<i/><span><Hospital/>{patient.site}</span></div>
        </div>
        <div className="actions">
          <button className="secondary" disabled={busy} onClick={() => {
            clearQuestion(); setMode('memory'); showLog(false); setAscending(false); setError('')
            setNotice('New visit started. Saved reviews are still available.')
          }}><RotateCcw/>New visit</button>
          <button className="primary" disabled={busy || !events.length} onClick={() => addReview(flag)}><Plus/>Add review</button>
        </div>
      </section>
      {error && !panel && <div className="error" role="alert">{error}<button aria-label="Dismiss" onClick={() => setError('')}><X/></button></div>}
      <div className="grid">
        <section className="card timeline">
          <div className="card-head">
            <h2>{log ? 'Review log' : 'Patient timeline'} <span className="count">{log ? reviews.length : visible.length}</span></h2>
            {log ? <span className="subtle">{open} open</span> :
              <div className="tools">
                <label className="hospital-filter">{filter || 'All hospitals'}<ChevronDown/>
                  <select aria-label="Filter hospitals" value={filter} onChange={e => setFilter(e.target.value)}>
                    <option value="">All hospitals</option>{hospitals.map(h => <option key={h}>{h}</option>)}
                  </select>
                </label>
                <button className="sort" aria-label={ascending ? 'Show newest first' : 'Show oldest first'}
                  title={ascending ? 'Show newest first' : 'Show oldest first'} onClick={() => setAscending(!ascending)}>
                  {ascending ? <ArrowUpWideNarrow/> : <ArrowDownWideNarrow/>}</button>
              </div>}
          </div>
          {log ? <div className="scroll">{reviews.length ? reviews.map(reviewRow) : <p className="empty">No saved reviews for this patient.</p>}</div> :
            <>
              {flag.length > 0 && !filter && <button className="flag" onClick={() => setPanel({type:'sources', sources:flag})}>
                <TriangleAlert/><span><strong>Medication discrepancy</strong><small>{flag_detail || 'A completed medication still appears on a later facility medication list.'}</small></span>
                <b>Review<ArrowRight/></b>
              </button>}
              <div className="event-list">
                {visible.map((e: RecordItem) => {
                  const Icon = icons[e.kind] || FileText
                  return <button key={e.id} className="event" onClick={() => showSource(e.id)}>
                    <time dateTime={e.date}>{day(e.date)}<small>{e.date.slice(0,4)}</small></time>
                    <span className={'marker ' + e.kind}><Icon/></span>
                    <span className="event-name"><strong>{e.title}</strong><small>{e.hospital}<i/>{e.id}</small></span>
                    <ChevronRight/>
                  </button>
                })}
                {!visible.length && <p className="empty">No records are linked to this test patient.</p>}
              </div>
            </>}
        </section>
        <section className="card assistant">
          <div className="card-head">
            <h2><Sparkles className="spark"/>Memory assistant</h2>
            {answer ? <button className="icon-btn" onClick={clearQuestion} aria-label="Clear question" title="Clear question" disabled={busy}><MessageSquarePlus/></button>
              : <button className="icon-btn" onClick={openHelp} aria-label="About the assistant"><Info/></button>}
          </div>
          <div className="segments" aria-label="Answer mode">
            <button aria-pressed={mode === 'records'} disabled={busy} onClick={() => switchMode('records')}><Files/>Records only</button>
            <button aria-pressed={mode === 'memory'} disabled={busy} onClick={() => switchMode('memory')}><Brain/>With memory</button>
          </div>
          {thread.length ? <div className="response scroll" ref={chatRef} aria-live="polite">
            {thread.map(entry => {
              const res = entry.answer
              const q = entry.question
              const badge = res.hindsight_action === 'retained'
                ? 'Agent · SQL + Hindsight retained'
                : res.hindsight_used
                  ? (res.engine === 'groq' ? 'Groq Agent · Hindsight → SQL' : 'Hindsight → SQL')
                  : res.engine === 'groq'
                    ? (res.mode === 'records' ? 'Groq Agent · Records only' : 'Groq Agent · SQL')
                    : (res.mode === 'records' ? 'Records only' : 'Local SQL')
              return <div className="turn" key={entry.id}>
                <div className="bubble">{q}</div>
                <div className="answer-label"><Sparkles/>{badge}</div>
                {res.notice && <div role="status" className="error">{res.notice}</div>}
                {res.summary && <p className="agent-summary">{res.summary}</p>}
                {res.engine === 'groq' && flag.length > 0 &&
                  (res.claims.some(c => c.source_ids.some(sid => flag.includes(sid))) || /medicine|medication|discrepanc/i.test(q)) &&
                  <button className="discrepancy" onClick={() => setPanel({type:'sources', sources:flag})}>
                    <TriangleAlert/><span>{flag_detail || 'A completed medication appears on a later list. Current use is unconfirmed.'} <strong>Compare sources</strong></span>
                  </button>}
                {res.engine === 'local' && reviewMatches(res)}
                {res.claims.length ? res.claims.map((claim, index) => <div className="claim" key={index}>
                  <p>{claim.text}</p>
                  {claim.review_ids?.length ? <small className="subtle">Review {claim.review_ids.join(', ')}</small> : null}
                  {references(claim.source_ids)}
                </div>) : !res.summary && <p className="subtle">{res.engine === 'groq' ? 'No supported claims found in the available records.'
                  : 'No matching record excerpts. Try asking about medications or clinical history.'}</p>}
                {res.engine === 'groq' && <>
                  {reviewMatches(res)}
                  {res.follow_up && <button className="followup-chip" disabled={busy} onClick={() => ask(res.follow_up!)}>
                    <span>Next: {res.follow_up}</span><ArrowUpRight/>
                  </button>}
                  <p className="subtle">Generated by {res.model}. Check the source excerpts for accuracy.</p>
                </>}
              </div>
            })}
          </div> : <div className="intro">
            <Wave/>
            <h3>Ask about {firstName}’s history</h3>
            <p>{events.length ? 'Explore ' + events.length + ' records across ' + hospitals.length + ' hospitals.' : 'There are no records for this patient.'}</p>
            {events.length > 0 && <div className="suggestions">
              {suggestions.map(q => <button key={q} onClick={() => ask(q)} disabled={busy}>{q}<ArrowUpRight/></button>)}
            </div>}
          </div>}
          <div className="composer">
            <form onSubmit={e => {e.preventDefault(); ask(input)}}>
              <input aria-label="Question about this patient" placeholder={id === 'P001' && config?.groq_configured ? 'Ask MediBridge Agent or report a symptom/update…' : 'Ask about this patient…'} value={input}
                onChange={e => setInput(e.target.value)} maxLength={600} disabled={busy || !events.length}/>
              <button type="submit" className="send" aria-label="Ask question" disabled={busy || !input.trim()}>
                {busy ? <LoaderCircle className="spin"/> : <ArrowUp/>}</button>
            </form>
            <small><Cloud/>Online · {config?.database === 'postgres' ? 'Supabase Postgres' : 'SQL'}{id === 'P001' && config?.hindsight_configured ? ' · Hindsight' : ''}{id === 'P001' && config?.groq_configured ? ' · Groq' : ''}</small>
          </div>
        </section>
      </div>
    </main>
    {notice && <div className="toast" role="status"><Check/>{notice}</div>}
    {panel && panel.type !== 'patients' && <Dialog panel={panel} busy={busy} error={error} dismiss={() => { setPanel(undefined); setError('') }}>
      {panel.type === 'sources' && <>
        <SourceCards events={events} ids={panel.sources}/>
        {panel.sources.length > 1 && <p>The later list is carried forward from a prior note. Current use remains unconfirmed.</p>}
        <button className="primary" onClick={() => addReview(panel.sources)}><Plus/>Add review</button>
      </>}
      {panel.type === 'edit' && <NoteForm events={events} ids={panel.sources} busy={busy}
        canRetain={id === 'P001' && Boolean(config?.hindsight_configured)}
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
        <p>Send this synthetic note and its source IDs to Hindsight Cloud for P001? This one-time operation may use credits. Keep real patient information out of the demo.</p>
        <button className="primary" disabled={busy} onClick={() => changeReview('/' + panel.review.id + '/retain', {}, 'Hindsight accepted the review.', true)}>
          {busy ? <LoaderCircle className="spin"/> : <Cloud/>}Send once to Hindsight</button>
      </>}
    </Dialog>}
    {patientsModal}
  </>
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

  return inWorkspace ? <App /> : <AyusmiritiLandingPage onGetStarted={openWorkspace} />
}

createRoot(document.getElementById('root')!).render(<Root />)
