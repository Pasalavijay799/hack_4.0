import { type ReactNode, useEffect, useRef, useState } from 'react'
import { FileText, X, Check, Cloud, LoaderCircle, Sparkles } from 'lucide-react'
import { api, day, type Engine, type Mode, type ProviderStatus, type RecordItem, type Review } from './api'

export type Panel = { type: 'help' | 'patients' | 'mode' } |
  { type: 'sources' | 'edit', sources: string[] } |
  { type: 'retain' | 'close', review: Review }

const titles = {
  patients: 'Switch patient', edit: 'Add review', sources: 'Source record',
  close: 'Close this review?', retain: 'Send review to Hindsight',
  help: 'How to test the workspace', mode: 'One-time API test',
}

export function Dialog({ panel, busy, error, dismiss, children }: {
  panel: Panel, busy: boolean, error: string, dismiss: () => void, children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const title = panel.type === 'sources' && panel.sources.length > 1 ? 'Medication discrepancy' : titles[panel.type]
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog ref={ref} aria-labelledby="dialog-title"
    onCancel={e => { e.preventDefault(); if (!busy) dismiss() }}
    onClick={e => {if (e.target === ref.current && !busy) dismiss()}}>
    <div className="modal">
      <div className="modal-head"><h2 id="dialog-title">{title}</h2>
        <button className="icon-btn" onClick={dismiss} disabled={busy} aria-label="Dismiss"><X/></button>
      </div>
      {children}
      {error && <div role="alert" className="error">{error}</div>}
    </div>
  </dialog>
}

export function ProviderPanel({ initial, mode, busy, ask }: {
  initial: string, mode: Mode, busy: boolean, ask: (question: string, mode: Mode, engine: Engine) => void
}) {
  const [question, setQuestion] = useState(initial)
  const [hindsight, setHindsight] = useState(false)
  const [config, setConfig] = useState<ProviderStatus>()
  const [pending, setPending] = useState<Engine>()
  useEffect(() => {
    api<ProviderStatus>('/config').then(setConfig).catch(() =>
      setConfig({ groq_configured: false, model: null, hint: 'Could not read the server configuration.' }))
  }, [])
  const disabled = busy || !question.trim()
  function run(selected: Mode, engine: Engine) {
    setPending(engine)
    ask(question, selected, engine)
  }
  return <div className="providers">
    <label className="field-label" htmlFor="live-question">Question for P001</label>
    <textarea id="live-question" disabled={busy} maxLength={600} value={question}
      onChange={e => setQuestion(e.target.value)}/>
    <div className="form-meta">De-identified EHR records only. The next search stays local.</div>
    <h4><Sparkles/>Groq {config?.model && <small>{config.model}</small>}</h4>
    {config?.groq_configured ? <>
      <p>Send the question and the patient&apos;s EHR records{mode === 'memory' && ' plus up to five matching open reviews'} to Groq for a cited summary.</p>
      {mode === 'memory' && <label className="checkrow">
        <input type="checkbox" disabled={busy} checked={hindsight} onChange={e => setHindsight(e.target.checked)}/>
        <span>Find reviews with Hindsight (uses credits)</span>
      </label>}
      <button className="primary" disabled={disabled} onClick={() => run(hindsight ? 'cloud' : mode, 'groq')}>
        {busy && pending === 'groq' ? <LoaderCircle className="spin"/> : <Sparkles/>}
        {hindsight ? 'Recall once and ask Groq' : 'Ask Groq once'}</button>
      <div className="provider-cost">{hindsight ? 'One Hindsight recall and one Groq request' : 'One Groq request · No Hindsight credits'}</div>
    </> : <p>{config?.hint || 'Checking local configuration…'}</p>}
    <div className="recall-only">
      <h4><Cloud/>Hindsight only</h4>
      <p>Send the question to the P001 memory bank for one recall. This may use Hindsight credits.</p>
      <button className="secondary" disabled={disabled} onClick={() => run('cloud', 'local')}>
        {busy && pending === 'local' ? <LoaderCircle className="spin"/> : <Cloud/>}Recall once with Hindsight</button>
    </div>
  </div>
}

export function SourceCards({events, ids}: {events: RecordItem[], ids: string[]}) {
  const known = ids
    .map(id => ({ id, event: events.find(e => e.id === id) }))
    .filter((entry): entry is { id: string, event: RecordItem } => Boolean(entry.event))
  if (!known.length) {
    return <p className="subtle">These source records are no longer in this patient&apos;s timeline.</p>
  }
  return known.map(({ id, event }) => (
    <article className="source" key={id}>
      <div className="inline"><FileText/>{event.hospital} · {id} <time>{day(event.date)} {event.date.slice(0,4)}</time></div>
      <h4>{event.title}</h4>
      <div className="subtle">{event.procedure}</div>
      <p>“{event.excerpt}”</p>
    </article>
  ))
}

export function NoteForm({events, ids, busy, canRetain, save}: {
  events: RecordItem[], ids: string[], busy: boolean, canRetain?: boolean, save: (note: string, ids: string[], retain: boolean) => void
}) {
  const [text, setText] = useState('')
  const [selected, setSelected] = useState(ids)
  const autoRetain = Boolean(canRetain)
  return <form onSubmit={e => {e.preventDefault(); save(text.trim(), selected, autoRetain)}}>
    <label className="field-label" htmlFor="note">Follow-up note</label>
    <textarea id="note" required maxLength={600} placeholder="What should the next reviewer follow up on?"
      value={text} onChange={e => setText(e.target.value)}/>
    <div className="form-meta"><span>{autoRetain ? 'Auto-saves to SQL & Hindsight' : 'Clinical follow-up note'}</span><span>{text.length}/600</span></div>
    <fieldset>
      <legend className="field-label">Link source records</legend>
      {events.map(e => <label key={e.id} className="checkrow">
        <input type="checkbox" checked={selected.includes(e.id)} onChange={ev =>
          setSelected(ev.target.checked ? [...selected, e.id] : selected.filter(id => id !== e.id))}/>
        <span>{e.title}</span><small>{e.id}</small>
      </label>)}
    </fieldset>
    <button className="primary" disabled={busy || !selected.length || !text.trim()}><Check/>Save review</button>
  </form>
}
