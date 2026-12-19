import { createContext } from 'react'
import type { SessionMode } from '../types/session'
import type { Intervention } from '../types/intervention'

export interface ActiveInterventionRun {
  sessionId: string
  timerStartedAt: string
  timerDurationSeconds: number
  status: 'ready' | 'tasks_visible'
}

export interface SessionValue {
  mode: SessionMode | null
  text: string
  intervention: Intervention | null
  activeRun: ActiveInterventionRun | null
  selectMode(mode: SessionMode): void
  setText(text: string): void
  setIntervention(intervention: Intervention): void
  setActiveRun(run: ActiveInterventionRun | null): void
  reset(): void
}

export const SessionContext = createContext<SessionValue | null>(null)
