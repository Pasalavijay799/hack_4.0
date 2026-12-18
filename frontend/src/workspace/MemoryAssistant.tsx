import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Brain,
  ChevronDown,
  Cloud,
  Files,
  Hospital,
  Info,
  LoaderCircle,
  MessageSquarePlus,
  Mic,
  MicOff,
  Plus,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  UserRound,
} from 'lucide-react'
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react'
import type { Answer, ChatEntry, Mode, Patient, ProviderStatus, RecordItem } from '../api'
import { ApiError, transcribeAudio } from '../api'
import { Wave } from '../Wave'

const SUGGESTIONS = [
  {
    q: 'Which medications have discrepancies?',
    hint: 'Compare completed orders vs. carried-forward lists',
  },
  {
    q: 'What follow-ups are still open?',
    hint: 'Recall retained clinician handoff notes',
  },
  {
    q: 'Summarize the clinical history',
    hint: 'Synthesize longitudinal multi-hospital events',
  },
]

interface MemoryAssistantProps {
  patientId: string
  patients: Patient[]
  events: RecordItem[]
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
  onSelectPatient: (id: string) => void
  onSwitchMode: (mode: Mode) => void
  onInputChange: (val: string) => void
  onAsk: (q: string) => void
  onClear: () => void
  onOpenHelp: () => void
  onOpenDiscrepancy: () => void
  onNewVisit: () => void
  onAddReview: () => void
  renderReferences: (ids: string[]) => ReactNode
  renderReviewMatches: (res: Answer) => ReactNode
}

function getFollowUpSuggestions(question: string, res: Answer, hasFlag: boolean): string[] {
  const pool: string[] = []
  if (res.follow_up) pool.push(res.follow_up)

  if (/discrepanc|medic|hydrochloro|lisinopril|drug/i.test(question)) {
    pool.push('What follow-ups are still open?', 'Summarize the clinical history')
  } else if (/follow|review|open/i.test(question)) {
    if (hasFlag) pool.push('Which medications have discrepancies?')
    pool.push('Summarize the clinical history')
  } else {
    if (hasFlag) pool.push('Which medications have discrepancies?')
    pool.push('What follow-ups are still open?', 'What active orders are recorded?')
  }

  const normalizedQ = question.trim().toLowerCase()
  return Array.from(new Set(pool))
    .filter(item => item.trim().toLowerCase() !== normalizedQ)
    .slice(0, 2)
}

function ResponseDiagram({
  res,
  events,
  flag,
  onSelectSource,
}: {
  res: Answer
  events: RecordItem[]
  flag: string[]
  onSelectSource: (id: string) => void
}) {
  const citedIds = Array.from(new Set(res.claims.flatMap(c => c.source_ids)))
  const matchedEvents = events
    .filter(e => citedIds.includes(e.id))
    .sort((a, b) => a.date.localeCompare(b.date))
  const facilities = Array.from(new Set(matchedEvents.map(e => e.hospital)))
  const reviewCount = res.reviews.length

  if (!citedIds.length && !reviewCount && !res.summary) return null

  return (
    <div className="ws-resp-diagram" aria-label="Chronological clinical flowchart">
      <div className="ws-rd-flow">
        <div className="ws-rd-node">
          <span className="ws-rd-kicker">1 · Memory Layer</span>
          <strong>
            {res.hindsight_used ? 'Hindsight + SQL' : res.mode === 'records' ? 'Records Only' : 'Local SQL'}
          </strong>
          <small>{res.engine === 'groq' ? 'Groq Reasoning' : 'Direct Lookup'}</small>
        </div>

        <ArrowRight size={15} className="ws-rd-arrow" aria-hidden="true" />

        <div className="ws-rd-node is-blue">
          <span className="ws-rd-kicker">2 · Evidence Sources</span>
          <strong>
            {citedIds.length} Record{citedIds.length === 1 ? '' : 's'}
            {reviewCount > 0 ? ` · ${reviewCount} Review${reviewCount === 1 ? '' : 's'}` : ''}
          </strong>
          <small>
            {facilities.length ? `${facilities.length} hospital(s)` : 'Clinical context'}
          </small>
        </div>

        <ArrowRight size={15} className="ws-rd-arrow" aria-hidden="true" />

        <div className="ws-rd-node is-orange">
          <span className="ws-rd-kicker">3 · Verified Output</span>
          <strong>
            {res.claims.length} Claim{res.claims.length === 1 ? '' : 's'}
          </strong>
          <small>Chronological flow</small>
        </div>
      </div>

      {matchedEvents.length > 0 && (
        <div className="ws-story-flow" aria-label="Chronological patient journey steps">
          {matchedEvents.map((ev, idx) => {
            const isFlagged = flag.includes(ev.id)
            const claimForEv = res.claims.find(c => c.source_ids.includes(ev.id))
            return (
              <div key={ev.id} className="ws-story-step-wrap">
                <button
                  type="button"
                  className={`ws-story-step${isFlagged ? ' is-flagged' : ''}`}
                  onClick={() => onSelectSource(ev.id)}
                  title={`Inspect source ${ev.id}`}
                >
                  <div className="ws-story-step-head">
                    <span className="ws-story-num">Step {idx + 1}</span>
                    <span className="ws-story-year">{ev.date}</span>
                  </div>
                  <div className="ws-story-title">{ev.title}</div>
                  {claimForEv && <p className="ws-story-claim">{claimForEv.text}</p>}
                  <div className="ws-story-meta">
                    <Hospital size={11} color="#1677E8" />
                    <span>{ev.hospital}</span>
                    <b>{ev.id}</b>
                  </div>
                </button>
                {idx < matchedEvents.length - 1 && (
                  <div className="ws-story-connector" aria-hidden="true">
                    <ArrowRight size={14} />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function MemoryAssistant({
  patientId,
  patients,
  events,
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
  onSelectPatient,
  onSwitchMode,
  onInputChange,
  onAsk,
  onClear,
  onOpenHelp,
  onOpenDiscrepancy,
  onNewVisit,
  onAddReview,
  renderReferences,
  renderReviewMatches,
}: MemoryAssistantProps) {
  const answer = thread[thread.length - 1]?.answer
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState<string | null>(null)
  const [transcribing, setTranscribing] = useState(false)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  // Live mic amplitude (0..1) read imperatively by the <Wave> visualizer.
  const levelRef = useRef(0)
  const streamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const levelRafRef = useRef(0)
  const micSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window !== 'undefined' &&
    'MediaRecorder' in window

  function stopMicLevel() {
    cancelAnimationFrame(levelRafRef.current)
    levelRef.current = 0
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    audioCtxRef.current?.close().catch(() => {})
    audioCtxRef.current = null
  }

  function pickRecorderMime(): string | undefined {
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
    for (const t of types) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(t)) return t
    }
    return undefined
  }

  // Send the finished recording to the backend, which transcribes it with Groq
  // Whisper (server-side) and returns the text — no browser speech service needed.
  async function transcribeRecording() {
    const chunks = chunksRef.current
    chunksRef.current = []
    const type = mediaRecorderRef.current?.mimeType || 'audio/webm'
    stopMicLevel()
    const blob = new Blob(chunks, { type })
    if (blob.size < 1400) {
      setVoiceError('Did not catch that — hold the mic and speak a little longer.')
      return
    }
    setTranscribing(true)
    try {
      const text = await transcribeAudio(blob)
      if (text) onInputChange(text)
      else setVoiceError('No speech detected — try again.')
    } catch (err) {
      setVoiceError(err instanceof ApiError ? err.message : 'Transcription failed. Check your connection.')
    } finally {
      setTranscribing(false)
    }
  }

  // Open the mic: drives the live <Wave> level meter and records audio for Whisper.
  async function startVoice(): Promise<boolean> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new Ctx()
      audioCtxRef.current = ctx
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      ctx.createMediaStreamSource(stream).connect(analyser)
      const data = new Uint8Array(analyser.frequencyBinCount)
      const tick = () => {
        analyser.getByteTimeDomainData(data)
        let sum = 0
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128
          sum += v * v
        }
        levelRef.current = Math.min(1, Math.sqrt(sum / data.length) * 3.4)
        levelRafRef.current = requestAnimationFrame(tick)
      }
      tick()
      const mime = pickRecorderMime()
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = e => {
        if (e.data && e.data.size) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        void transcribeRecording()
      }
      recorder.start()
      mediaRecorderRef.current = recorder
      return true
    } catch {
      setVoiceError('Microphone is blocked. Allow mic access in your browser to use voice.')
      stopMicLevel()
      return false
    }
  }

  function stopVoice() {
    setListening(false)
    const rec = mediaRecorderRef.current
    mediaRecorderRef.current = null
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop() // onstop -> transcribeRecording() -> stopMicLevel()
        return
      } catch {
        /* fall through to manual cleanup */
      }
    }
    stopMicLevel()
  }

  useEffect(() => {
    return () => {
      try {
        mediaRecorderRef.current?.stop()
      } catch {
        /* ignore */
      }
      stopMicLevel()
    }
  }, [])

  async function toggleVoice() {
    if (listening) {
      stopVoice()
      return
    }
    if (transcribing) return
    if (!micSupported) {
      setVoiceError('Microphone is not available in this browser.')
      return
    }
    setVoiceError(null)
    const ok = await startVoice()
    if (!ok) return
    setListening(true)
  }

  return (
    <section className="ws-chat-shell" aria-label="Memory Assistant">
      <div className="ws-chat-topbar">
        <div className="ws-chat-title">
          <Sparkles size={17} color="#1677E8" />
          <span>Memory Assistant</span>
          <label className="ws-chat-patient-select" title="Switch patient">
            <UserRound size={14} color="#1677E8" />
            <select
              aria-label="Switch patient in Memory Assistant"
              value={patientId}
              disabled={busy}
              onChange={e => onSelectPatient(e.target.value)}
            >
              {patients.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </option>
              ))}
            </select>
            <ChevronDown size={13} />
          </label>
          {flag.length > 0 && (
            <button
              type="button"
              className="ws-qcard-badge is-warn"
              onClick={onOpenDiscrepancy}
              title="Inspect medication discrepancy"
            >
              <TriangleAlert size={12} />
              Discrepancy
            </button>
          )}
        </div>

        <div className="ws-chat-controls">
          <div className="ws-mode-pills" role="group" aria-label="Answer mode">
            <button
              type="button"
              aria-pressed={mode === 'records'}
              disabled={busy}
              className={mode === 'records' ? 'is-active' : ''}
              onClick={() => onSwitchMode('records')}
            >
              <Files size={14} />
              Records only
            </button>
            <button
              type="button"
              aria-pressed={mode === 'memory'}
              disabled={busy}
              className={mode === 'memory' ? 'is-active' : ''}
              onClick={() => onSwitchMode('memory')}
            >
              <Brain size={14} />
              With memory
            </button>
          </div>

          <button
            type="button"
            className="secondary"
            style={{ padding: '6px 11px', fontSize: 12.5 }}
            disabled={busy}
            onClick={onNewVisit}
          >
            <RotateCcw size={14} />
            New visit
          </button>

          <button
            type="button"
            className="primary"
            style={{ padding: '6px 12px', fontSize: 12.5 }}
            disabled={busy || !eventsCount}
            onClick={onAddReview}
          >
            <Plus size={14} />
            Add review
          </button>

          {answer ? (
            <button
              type="button"
              className="icon-btn"
              onClick={onClear}
              aria-label="New conversation"
              title="New conversation"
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
      </div>

      <div className="ws-chat-scroll" ref={chatRef} aria-live="polite">
        <div className="ws-chat-inner">
          {thread.length ? (
            <div className="ws-chat-messages">
              {thread.map((entry, turnIdx) => {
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
                  <div
                    className="ws-chat-turn"
                    key={entry.id}
                    data-latest-turn={turnIdx === thread.length - 1 ? 'true' : undefined}
                  >
                    <div className="ws-msg-user">
                      <div className="ws-msg-user-bubble">{q}</div>
                    </div>

                    <div className="ws-msg-ai">
                      <div className="ws-msg-ai-avatar" aria-hidden="true">
                        <Brain size={15} />
                      </div>
                      <div className="ws-msg-ai-body">
                        <div className="answer-label" style={{ marginTop: 0 }}>
                          <Sparkles />
                          {badge}
                        </div>

                        <ResponseDiagram
                          res={res}
                          events={events}
                          flag={flag}
                          onSelectSource={() => onOpenDiscrepancy()}
                        />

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
                          <details className="review-evidence">
                            <summary>Detailed source-linked claims ({res.claims.length})</summary>
                            {res.claims.map((claim, index) => (
                              <div className="claim" key={index}>
                                <p>{claim.text}</p>
                                {claim.review_ids?.length ? (
                                  <small className="subtle">
                                    Review {claim.review_ids.join(', ')}
                                  </small>
                                ) : null}
                                {renderReferences(claim.source_ids)}
                              </div>
                            ))}
                          </details>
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
                            <p className="subtle">
                              Generated by {res.model}. Check the source excerpts for accuracy.
                            </p>
                          </>
                        )}

                        {turnIdx === thread.length - 1 && eventsCount > 0 && (
                          <div className="ws-followup-row" aria-label="Suggested follow-up questions">
                            {getFollowUpSuggestions(q, res, flag.length > 0).map(nextQ => (
                              <button
                                key={nextQ}
                                type="button"
                                className="followup-chip"
                                disabled={busy}
                                onClick={() => onAsk(nextQ)}
                              >
                                <span>Next: {nextQ}</span>
                                <ArrowUpRight />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}

              {busy && (
                <div className="ws-msg-ai">
                  <div className="ws-msg-ai-avatar" aria-hidden="true">
                    <LoaderCircle size={15} className="spin" />
                  </div>
                  <div className="ws-msg-ai-body">
                    <span className="subtle">
                      Retrieving longitudinal context &amp; verifying sources…
                    </span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="ws-chat-welcome">
              <Wave active={listening} levelRef={levelRef} />
              <h2>Ask about {firstName}&apos;s history</h2>
              <p>
                {eventsCount
                  ? `Explore ${eventsCount} records across ${hospitalsCount} hospitals.`
                  : 'There are no records for this patient.'}
              </p>

              {eventsCount > 0 && (
                <div className="ws-prompt-grid">
                  {SUGGESTIONS.map(item => (
                    <button
                      key={item.q}
                      type="button"
                      className="ws-prompt-card"
                      disabled={busy}
                      onClick={() => onAsk(item.q)}
                    >
                      <div className="ws-prompt-card-top">
                        <strong>{item.q}</strong>
                        <ArrowUpRight size={15} color="#1677E8" />
                      </div>
                      <span>{item.hint}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="ws-chat-composer-wrap">
        <form
          className="ws-chat-composer"
          onSubmit={e => {
            e.preventDefault()
            onAsk(input)
          }}
        >
          {listening && thread.length > 0 && (
            <div className="ws-chat-wave-inline" aria-hidden="true">
              <Wave active levelRef={levelRef} />
            </div>
          )}
          <input
            aria-label="Question about this patient"
            placeholder={
              listening
                ? 'Listening… speak your clinical question'
                : transcribing
                  ? 'Transcribing your voice…'
                  : "Ask AYUSMIRITI about this patient's clinical history..."
            }
            value={input}
            onChange={e => onInputChange(e.target.value)}
            maxLength={600}
            disabled={busy || !eventsCount}
          />
          <button
            type="button"
            className={`ws-chat-mic${listening ? ' is-listening' : ''}`}
            aria-label={listening ? 'Stop and transcribe' : 'Start voice input'}
            title={
              listening
                ? 'Stop and transcribe'
                : transcribing
                  ? 'Transcribing…'
                  : 'Record a question with your microphone'
            }
            disabled={busy || !eventsCount || !micSupported || transcribing}
            onClick={toggleVoice}
          >
            {transcribing ? (
              <LoaderCircle size={17} className="spin" />
            ) : listening ? (
              <MicOff size={17} />
            ) : (
              <Mic size={17} />
            )}
          </button>
          <button
            type="submit"
            className="ws-chat-send"
            aria-label="Ask question"
            disabled={busy || !input.trim()}
          >
            {busy ? <LoaderCircle size={17} className="spin" /> : <ArrowUp size={17} />}
          </button>
        </form>
        {voiceError && (
          <div className="ws-chat-voice-error" role="status">
            <MicOff size={12} />
            <span>{voiceError}</span>
          </div>
        )}
        <div className="ws-chat-status">
          <Cloud size={13} />
          <span>
            Online · {config?.database === 'postgres' ? 'Supabase Postgres' : 'SQL'}
            {config?.hindsight_configured
              ? ` · Hindsight${config.hindsight_banks?.length ? ` (${config.hindsight_banks.length} banks)` : ''}`
              : ''}
            {config?.groq_configured ? ' · Groq' : ''}
          </span>
        </div>
      </div>
    </section>
  )
}
