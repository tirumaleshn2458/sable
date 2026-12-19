import { useMemo, useState, type ReactNode } from 'react'
import type { SessionMode } from '../types/session'
import type { Intervention } from '../types/intervention'
import { SessionContext, type ActiveInterventionRun, type SessionValue } from './sessionContext'

const MODE_KEY = 'sable.active-mode'
const TEXT_KEY = 'sable.active-text'
const RUN_KEY = 'sable.active-run'
const INTERVENTION_KEY = 'sable.active-intervention'

function storedMode(): SessionMode | null {
  const value = sessionStorage.getItem(MODE_KEY)
  const allowed: SessionMode[] = ['miss_them', 'want_to_text', 'saw_something', 'reminded_of_them', 'something_else']
  return allowed.includes(value as SessionMode) ? value as SessionMode : null
}

function readJson<T>(key: string): T | null {
  const value = sessionStorage.getItem(key)
  if (!value) return null
  try {
    return JSON.parse(value) as T
  } catch {
    sessionStorage.removeItem(key)
    return null
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<SessionMode | null>(storedMode)
  const [textState, setTextState] = useState(() => sessionStorage.getItem(TEXT_KEY) ?? '')
  const [activeRunState, setActiveRunState] = useState<ActiveInterventionRun | null>(() => (
    readJson<ActiveInterventionRun>(RUN_KEY)
  ))
  const [interventionState, setInterventionState] = useState<Intervention | null>(() => (
    readJson<Intervention>(INTERVENTION_KEY)
  ))

  const value = useMemo<SessionValue>(() => ({
    mode,
    text: textState,
    intervention: interventionState,
    activeRun: activeRunState,
    selectMode(nextMode) {
      sessionStorage.setItem(MODE_KEY, nextMode)
      setMode(nextMode)
      sessionStorage.removeItem(TEXT_KEY)
      sessionStorage.removeItem(RUN_KEY)
      sessionStorage.removeItem(INTERVENTION_KEY)
      setTextState('')
      setActiveRunState(null)
      setInterventionState(null)
    },
    setText(nextText) {
      sessionStorage.setItem(TEXT_KEY, nextText)
      setTextState(nextText)
    },
    setActiveRun(run) {
      if (run) sessionStorage.setItem(RUN_KEY, JSON.stringify(run))
      else sessionStorage.removeItem(RUN_KEY)
      setActiveRunState(run)
    },
    setIntervention(intervention) {
      sessionStorage.setItem(INTERVENTION_KEY, JSON.stringify(intervention))
      setInterventionState(intervention)
    },
    reset() {
      sessionStorage.removeItem(MODE_KEY)
      sessionStorage.removeItem(TEXT_KEY)
      sessionStorage.removeItem(RUN_KEY)
      sessionStorage.removeItem(INTERVENTION_KEY)
      setMode(null)
      setTextState('')
      setActiveRunState(null)
      setInterventionState(null)
    },
  }), [activeRunState, interventionState, mode, textState])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
