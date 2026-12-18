export type Patient = { id: string, name: string, sex: string, age: number, site: string, granted?: boolean }
export type RecordItem = {
  id: string, hospital: string, title: string, date: string, procedure: string,
  kind: 'surgery' | 'prescribed' | 'stopped' | 'imported_history' | 'followup', excerpt: string
}
export type Review = { id: string, note: string, source_ids: string[], version: number, closed?: boolean, synced?: boolean }
export type Workspace = { patient: Patient, events: RecordItem[], flag: string[], flag_detail?: string | null, reviews: Review[] }
export type Mode = 'records' | 'memory' | 'cloud' | 'auto'
export type Engine = 'local' | 'groq'
export type ProviderStatus = {
  groq_configured: boolean, hindsight_configured?: boolean, hindsight_banks?: string[],
  model: string | null, hint: string | null, database?: string
}
export type Turn = { role: 'user' | 'assistant', text: string }
export type Answer = {
  summary?: string, follow_up?: string, hindsight_used?: boolean, hindsight_action?: 'recalled' | 'retained' | null,
  hindsight_banks?: string[], mode: Mode, engine: Engine, model: string | null, notice: string | null,
  claims: { text: string, source_ids: string[], review_ids?: string[] }[], reviews: Review[]
}
export type ChatEntry = { id: string, question: string, answer: Answer }

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, payload?: object, cloudOnce = false, groqOnce = false): Promise<T> {
  const res = await fetch(path === '/config' ? '/api/config' : '/api/patients' + path, payload ? {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(cloudOnce ? { 'X-MediBridge-Cloud': 'once' } : {}),
      ...(groqOnce ? { 'X-MediBridge-Groq': 'once' } : {}),
    },
    body: JSON.stringify(payload),
  } : {})
  const data = await res.json()
  if (!res.ok) {
    const detail = typeof data.detail === 'string'
      ? data.detail
      : Array.isArray(data.detail) && data.detail[0]?.msg
        ? `Check your input: ${data.detail[0].msg}`
        : 'Check your input and try again.'
    throw new ApiError(res.status, detail)
  }
  return data
}

export async function transcribeAudio(blob: Blob): Promise<string> {
  const res = await fetch('/api/transcribe', {
    method: 'POST',
    headers: {
      'Content-Type': blob.type || 'audio/webm',
      'X-MediBridge-Groq': 'once',
    },
    body: blob,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const detail = typeof data.detail === 'string' ? data.detail : 'Transcription failed.'
    throw new ApiError(res.status, detail)
  }
  return ((data.text as string) || '').trim()
}

export function day(date: string) {
  return new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}
