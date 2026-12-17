import {
  ArrowUp,
  ArrowUpRight,
  Brain,
  Cloud,
  Files,
  Info,
  LoaderCircle,
  MessageSquarePlus,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import type { Answer, ChatEntry, Mode, ProviderStatus } from '../api'
import { Wave } from '../Wave'

const SUGGESTIONS = [
  'Which medications have discrepancies?',
  'What follow-ups are still open?',
  'Summarize the clinical history',
]

interface MemoryAssistantProps {
  patientId: string
  firstName: string
  eventsCount: number
  hospitalsCount: number
  mode: Mode
  busy: boolean
  input: string
  thread: ChatEntry[]
  flag: string[]
  flagDetail?: string | null
  config?: ProviderStatus
  chatRef: RefObject<HTMLDivElement | null>
  onSwitchMode: (mode: Mode) => void
  onInputChange: (val: string) => void
  onAsk: (q: string) => void
  onClear: () => void
  onOpenHelp: () => void
  onOpenDiscrepancy: () => void
  renderReferences: (ids: string[]) => ReactNode
  renderReviewMatches: (res: Answer) => ReactNode
}

export function MemoryAssistant({
  patientId,
  firstName,
  eventsCount,
  hospitalsCount,
  mode,
  busy,
  input,
  thread,
  flag,
  flagDetail,
  config,
  chatRef,
  onSwitchMode,
  onInputChange,
  onAsk,
  onClear,
  onOpenHelp,
  onOpenDiscrepancy,
  renderReferences,
  renderReviewMatches,
}: MemoryAssistantProps) {
  const answer = thread[thread.length - 1]?.answer

  return (
    <section className="card assistant">
      <div className="card-head">
        <h2>
          <Sparkles className="spark" />
          Memory assistant
        </h2>
        {answer ? (
          <button
            type="button"
            className="icon-btn"
            onClick={onClear}
            aria-label="Clear question"
            title="Clear question"
            disabled={busy}
          >
            <MessageSquarePlus />
          </button>
        ) : (
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenHelp}
            aria-label="About the assistant"
          >
            <Info />
          </button>
        )}
      </div>

      <div className="segments" aria-label="Answer mode">
        <button
          type="button"
          aria-pressed={mode === 'records'}
          disabled={busy}
          onClick={() => onSwitchMode('records')}
        >
          <Files />
          Records only
        </button>
        <button
          type="button"
          aria-pressed={mode === 'memory'}
          disabled={busy}
          onClick={() => onSwitchMode('memory')}
        >
          <Brain />
          With memory
        </button>
      </div>

      {thread.length ? (
        <div className="response scroll" ref={chatRef} aria-live="polite">
          {thread.map(entry => {
            const res = entry.answer
            const q = entry.question
            const badge =
              res.hindsight_action === 'retained'
                ? 'Agent · SQL + Hindsight retained'
                : res.hindsight_used
                  ? res.engine === 'groq'
                    ? 'Groq Agent · Hindsight → SQL'
                    : 'Hindsight → SQL'
                  : res.engine === 'groq'
                    ? res.mode === 'records'
                      ? 'Groq Agent · Records only'
                      : 'Groq Agent · SQL'
                    : res.mode === 'records'
                      ? 'Records only'
                      : 'Local SQL'

            return (
              <div className="turn" key={entry.id}>
                <div className="bubble">{q}</div>
                <div className="answer-label">
                  <Sparkles />
                  {badge}
                </div>
                {res.notice && (
                  <div role="status" className="error">
                    {res.notice}
                  </div>
                )}
                {res.summary && <p className="agent-summary">{res.summary}</p>}
                {res.engine === 'groq' &&
                  flag.length > 0 &&
                  (res.claims.some(c => c.source_ids.some(sid => flag.includes(sid))) ||
                    /medicine|medication|discrepanc/i.test(q)) && (
                    <button
                      type="button"
                      className="discrepancy"
                      onClick={onOpenDiscrepancy}
                    >
                      <TriangleAlert />
                      <span>
                        {flagDetail ||
                          'A completed medication appears on a later list. Current use is unconfirmed.'}{' '}
                        <strong>Compare sources</strong>
                      </span>
                    </button>
                  )}
                {res.engine === 'local' && renderReviewMatches(res)}
                {res.claims.length ? (
                  res.claims.map((claim, index) => (
                    <div className="claim" key={index}>
                      <p>{claim.text}</p>
                      {claim.review_ids?.length ? (
                        <small className="subtle">Review {claim.review_ids.join(', ')}</small>
                      ) : null}
                      {renderReferences(claim.source_ids)}
                    </div>
                  ))
                ) : (
                  !res.summary && (
                    <p className="subtle">
                      {res.engine === 'groq'
                        ? 'No supported claims found in the available records.'
                        : 'No matching record excerpts. Try asking about medications or clinical history.'}
                    </p>
                  )
                )}
                {res.engine === 'groq' && (
                  <>
                    {renderReviewMatches(res)}
                    {res.follow_up && (
                      <button
                        type="button"
                        className="followup-chip"
                        disabled={busy}
                        onClick={() => onAsk(res.follow_up!)}
                      >
                        <span>Next: {res.follow_up}</span>
                        <ArrowUpRight />
                      </button>
                    )}
                    <p className="subtle">
                      Generated by {res.model}. Check the source excerpts for accuracy.
                    </p>
                  </>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="intro">
          <Wave />
          <h3>Ask about {firstName}&apos;s history</h3>
          <p>
            {eventsCount
              ? `Explore ${eventsCount} records across ${hospitalsCount} hospitals.`
              : 'There are no records for this patient.'}
          </p>
          {eventsCount > 0 && (
            <div className="suggestions">
              {SUGGESTIONS.map(q => (
                <button key={q} type="button" onClick={() => onAsk(q)} disabled={busy}>
                  {q}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="composer">
        <form
          onSubmit={e => {
            e.preventDefault()
            onAsk(input)
          }}
        >
          <input
            aria-label="Question about this patient"
            placeholder="Ask AYUSMIRITI about this patient's clinical history..."
            value={input}
            onChange={e => onInputChange(e.target.value)}
            maxLength={600}
            disabled={busy || !eventsCount}
          />
          <button
            type="submit"
            className="send"
            aria-label="Ask question"
            disabled={busy || !input.trim()}
          >
            {busy ? <LoaderCircle className="spin" /> : <ArrowUp />}
          </button>
        </form>
        <small>
          <Cloud />
          Online · {config?.database === 'postgres' ? 'Supabase Postgres' : 'SQL'}
          {patientId === 'P001' && config?.hindsight_configured ? ' · Hindsight' : ''}
          {patientId === 'P001' && config?.groq_configured ? ' · Groq' : ''}
        </small>
      </div>
    </section>
  )
}
