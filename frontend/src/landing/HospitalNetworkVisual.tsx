import { Brain, Hospital, MessageSquare, Sparkles, Stethoscope, UserRound } from 'lucide-react'
import { useState } from 'react'

const VISITS = [
  {
    id: 'A',
    hospital: 'Hospital A',
    doctor: 'Dr. Rao · Cardiology',
    patientSays: '“I had blood pressure medication prescribed during my last checkup.”',
    doctorNotes: 'Recorded completed Hydrochlorothiazide order and outpatient ECG.',
    tag: 'Visit 1 · Initial Assessment',
  },
  {
    id: 'B',
    hospital: 'Hospital B',
    doctor: 'Dr. Mehta · General Medicine',
    patientSays: '“I am not sure of the exact dosage from my previous hospital.”',
    doctorNotes: 'Carried-forward medication list flagged against Hospital A order.',
    tag: 'Visit 2 · Discrepancy Flagged',
  },
  {
    id: 'C',
    hospital: 'Hospital C',
    doctor: 'Dr. Patel · Follow-Up',
    patientSays: '“My previous reports were from two different clinics.”',
    doctorNotes: 'Reviewed unified timeline & open follow-up notes before consultation.',
    tag: 'Visit 3 · Connected Care',
  },
] as const

const DOCTOR_PROMPTS = [
  {
    id: 'discrepancy',
    label: 'Medication discrepancies?',
    answer:
      'Completed Hydrochlorothiazide order from Hospital A differs from the carried-forward medication list recorded at Hospital B.',
    source: 'Sources: Hospital A Order · Hospital B Medication List',
  },
  {
    id: 'history',
    label: 'Previous consultations?',
    answer:
      '3 consultations unified across Hospital A (Cardiology), Hospital B (General Medicine), and Hospital C (Follow-Up).',
    source: 'Sources: Longitudinal Timeline · 3 Participating Providers',
  },
  {
    id: 'followup',
    label: 'Open follow-ups?',
    answer:
      'Blood pressure re-check and medication reconciliation review retained from prior clinician handoff.',
    source: 'Source: Retained Clinician Follow-Up Note',
  },
] as const

export function HospitalNetworkVisual() {
  const [visitIdx, setVisitIdx] = useState(0)
  const [promptIdx, setPromptIdx] = useState(0)

  const visit = VISITS[visitIdx]
  const prompt = DOCTOR_PROMPTS[promptIdx]

  return (
    <div
      className="ayu-hero-panel"
      aria-label="Interactive patient and doctor clinical memory preview"
    >
      <div className="ayu-net-core-head" style={{ marginBottom: 10 }}>
        <div className="ayu-net-core-title">
          <Brain size={18} color="#1677E8" />
          <span>AYUSMIRITI · Patient &amp; Doctor Context</span>
        </div>
        <span className="ayu-net-core-badge">{visit.tag}</span>
      </div>

      <div className="ayu-visit-tabs" role="tablist" aria-label="Select hospital visit">
        {VISITS.map((v, idx) => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={visitIdx === idx}
            className={`ayu-visit-tab${visitIdx === idx ? ' is-active' : ''}`}
            onClick={() => setVisitIdx(idx)}
          >
            <span className="ayu-visit-tab-hosp">
              <Hospital size={13} color="#1677E8" />
              {v.hospital}
            </span>
            <span className="ayu-visit-tab-doc">{v.doctor}</span>
          </button>
        ))}
      </div>

      <div className="ayu-dialogue-box">
        <div className="ayu-dialogue-card">
          <div className="ayu-dialogue-role">
            <UserRound size={13} color="#FF7600" />
            <span>Patient</span>
          </div>
          <p className="ayu-dialogue-text">{visit.patientSays}</p>
        </div>

        <div className="ayu-dialogue-card is-doctor">
          <div className="ayu-dialogue-role">
            <Stethoscope size={13} color="#1677E8" />
            <span>Doctor Record</span>
          </div>
          <p className="ayu-dialogue-text">{visit.doctorNotes}</p>
        </div>
      </div>

      <div className="ayu-qa-box">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 720,
            color: '#123B75',
            marginBottom: 8,
          }}
        >
          <MessageSquare size={14} color="#1677E8" />
          <span>Ask Ayusmiriti (Interactive Preview)</span>
          <Sparkles size={13} color="#FF7600" style={{ marginLeft: 'auto' }} />
        </div>

        <div className="ayu-qa-pills">
          {DOCTOR_PROMPTS.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              className={`ayu-qa-pill${promptIdx === idx ? ' is-active' : ''}`}
              onClick={() => setPromptIdx(idx)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="ayu-qa-answer">
          <div>{prompt.answer}</div>
          <span className="ayu-qa-source">{prompt.source}</span>
        </div>
      </div>
    </div>
  )
}
