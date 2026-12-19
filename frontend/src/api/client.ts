import type { Profile, ProfileUpdate } from '../types/profile'
import type { Intervention, InterventionTask } from '../types/intervention'
import type { SessionMode } from '../types/session'
import type { AuthPayload } from '../types/auth'
import type { OptionalContext } from '../types/optionalContext'

export interface InterventionStartResponse {
  session_id: string
  status: 'ready'
  response: Intervention
  timer_started_at: string
  timer_duration_seconds: number
}

interface PrototypeContext {
  selection: {
    mode: SessionMode
    optional_context?: OptionalContext
  }
  query: string
  client_timestamp: string
  client_timezone?: string
}

export interface WeeklyComparison {
  current_week_count: number
  previous_week_count: number
  text: string
}

export interface TrendBucket {
  label: string
  session_count: number
}

export interface RankedCount {
  label: string
  count: number
}

export interface LastSession {
  session_id: string
  date_label: string
  mode_label: string
  recognition_preview?: string | null
  status?: string
}

export interface HistoryDetail extends LastSession {
  tasks: InterventionTask[]
  task_completed: Record<string, boolean>
  task_entries: Record<string, string>
  delay_elapsed_seconds?: number | null
}

export interface ProgressResponse {
  timezone: string
  has_enough_history: boolean
  days_since_last_session: number | null
  weekly_comparison: WeeklyComparison
  six_week_trend: TrendBucket[]
  trend_text: string
  top_modes: RankedCount[]
  last_session: LastSession | null
}

export interface VaultWritingResponse {
  vault_entry_id: string
  task_completed: boolean
  saved_at: string
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message = 'The request could not be completed.',
    public readonly detail?: string,
  ) {
    super(message)
  }
}

function cookie(name: string): string | undefined {
  const prefix = `${encodeURIComponent(name)}=`
  const item = document.cookie.split('; ').find((part) => part.startsWith(prefix))
  return item ? decodeURIComponent(item.slice(prefix.length)) : undefined
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = init.method?.toUpperCase() ?? 'GET'
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = cookie('sable_csrf')
    if (csrf) headers.set('X-CSRF-Token', csrf)
  }
  const response = await fetch(`/api${path}`, { ...init, headers, credentials: 'include' })
  if (!response.ok) {
    let detail: string | undefined
    try {
      const payload = await response.clone().json() as { detail?: unknown }
      if (typeof payload.detail === 'string') detail = payload.detail
    } catch {
      // Some 4xx/5xx responses have no JSON body.
    }
    throw new ApiError(response.status, detail ?? 'The request could not be completed.', detail)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const api = {
  register: (email: string, password: string) => request<AuthPayload>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }),
  login: (email: string, password: string) => request<AuthPayload>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  }),
  verifyEmail: (email: string, otp: string) => request<{ status: string }>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  }),
  resendVerification: (email: string) => request<{ status: string; development_otp?: string }>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  }),
  forgotPassword: (email: string) => request<{ status: string; development_otp?: string }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  }),
  resetPassword: (email: string, otp: string, newPassword: string) => request<{ status: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otp, new_password: newPassword }),
  }),
  refresh: () => request<AuthPayload>('/auth/refresh', { method: 'POST' }),
  access: (code: string) => request<Profile>('/access', { method: 'POST', body: JSON.stringify({ code }) }),
  profile: () => request<Profile>('/profile'),
  updateProfile: (update: ProfileUpdate) => request<Profile>('/profile', { method: 'PATCH', body: JSON.stringify(update) }),
  progress: (timezone?: string) => (
    request<ProgressResponse>(`/me/progress${timezone ? `?timezone=${encodeURIComponent(timezone)}` : ''}`)
  ),
  history: () => request<LastSession[]>('/me/history'),
  historyDetail: (sessionId: string) => request<HistoryDetail>(`/me/history/${sessionId}`),
  deleteHistorySession: (sessionId: string) => request<void>(`/me/history/${sessionId}`, {
    method: 'DELETE',
  }),
  resetHistory: () => request<void>('/me/history', { method: 'DELETE' }),
  logout: () => request<void>('/logout', { method: 'POST' }),
  safetyCheck: (text: string) => request<{ concern: boolean }>('/safety/check', {
    method: 'POST',
    body: JSON.stringify({ text }),
  }),
  startIntervention: (context: PrototypeContext) => request<InterventionStartResponse>('/interventions', {
    method: 'POST',
    body: JSON.stringify(context),
  }),
  openInterventionTasks: (
    sessionId: string,
    payload: { opened_at: string; delay_elapsed_seconds: number },
  ) => request<void>(`/interventions/${sessionId}/open-tasks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateTaskStatus: (
    sessionId: string,
    taskId: string,
    status: 'completed' | 'pending',
    entry?: string,
  ) => request<void>(`/interventions/${sessionId}/tasks/${taskId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, entry }),
    }),
  saveTaskWriting: (payload: {
    session_id: string
    task_id: string
    content: string
    source: 'task_writing'
    client_timestamp: string
  }) => request<VaultWritingResponse>('/vault/task-writing', {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
  replaceTask: (sessionId: string, taskId: string) => (
    request<{ task: InterventionTask }>(`/interventions/${sessionId}/tasks/${taskId}/replace`, {
      method: 'POST',
    })
  ),
  finishInterventionSession: (
    sessionId: string,
    payload: { delay_elapsed_seconds: number },
  ) => request<void>(`/interventions/${sessionId}/finish`, {
    method: 'POST',
    body: JSON.stringify(payload),
  }),
}
