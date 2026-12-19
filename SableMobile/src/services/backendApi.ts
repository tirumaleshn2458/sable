import * as Keychain from 'react-native-keychain';
import { config } from './config';
import {
  GenerateSequenceRequest,
  GenerateSequenceResponse,
  PreferenceEffectiveness,
  SafetyAssessment,
  TransportState,
} from '../domain/sequence/sequence.types';

const CSRF_SERVICE = 'com.sable.mobile.csrf';
export type Profile = {
  id: string;
  age_confirmed: boolean | null;
  country_code: string | null;
  onboarding_complete: boolean;
  timezone: string | null;
  session_count: number;
};
export type User = {
  id: string;
  email: string;
  email_verified: boolean;
  role: 'user' | 'admin';
};
export type AccountPayload = { user: User; profile: Profile };
export type AuthPayload = {
  user: User;
  profile: Profile;
  csrf_token: string;
  email_verification_required: boolean;
  development_otp?: string | null;
};
export class ApiError extends Error {
  constructor(readonly status: number, readonly detail: string) {
    super(detail);
  }
}
async function csrf() {
  const value = await Keychain.getGenericPassword({ service: CSRF_SERVICE });
  return value ? value.password : undefined;
}
async function saveCsrf(value: string) {
  await Keychain.setGenericPassword('csrf', value, {
    service: CSRF_SERVICE,
    accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}
async function request<T>(
  path: string,
  init: RequestInit = {},
  allowRefresh = true,
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const value = await csrf();
    if (value) headers.set('X-CSRF-Token', value);
  }
  let response: Response;
  try {
    response = await fetch(`${config.apiBaseUrl}/api${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      0,
      `Cannot connect to Sable API at ${config.apiBaseUrl}. Start the backend and check API_BASE_URL.`,
    );
  }
  if (response.status === 401 && allowRefresh && path !== '/auth/refresh') {
    try {
      await api.refresh();
      return request(path, init, false);
    } catch {}
  }
  if (!response.ok) {
    let detail = 'The request could not be completed.';
    try {
      const body = (await response.json()) as {
        detail?: string | Array<{loc?: Array<string | number>; msg?: string}>;
      };
      if (typeof body.detail === 'string') detail = body.detail;
      else if (Array.isArray(body.detail))
        detail =
          body.detail
            .map(item => {
              const field = item.loc?.slice(1).join('.');
              return [field, item.msg].filter(Boolean).join(': ');
            })
            .filter(Boolean)
            .join('\n') || detail;
    } catch {}
    throw new ApiError(response.status, detail);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
async function auth(path: string, body: object) {
  const result = await request<AuthPayload>(
    path,
    { method: 'POST', body: JSON.stringify(body) },
    false,
  );
  await saveCsrf(result.csrf_token);
  return result;
}
export const api = {
  register: (email: string, password: string) =>
    auth('/auth/register', { email, password }),
  login: (email: string, password: string) =>
    auth('/auth/login', { email, password }),
  google: (id_token: string, nonce?: string) =>
    auth('/auth/google', { id_token, nonce }),
  apple: (id_token: string, nonce: string) =>
    auth('/auth/apple', { id_token, nonce }),
  async refresh() {
    const result = await request<AuthPayload>(
      '/auth/refresh',
      { method: 'POST' },
      false,
    );
    await saveCsrf(result.csrf_token);
    return result;
  },
  account: () => request<AccountPayload>('/auth/me'),
  profile: () => request<Profile>('/profile'),
  updateProfile: (body: Partial<Profile>) =>
    request<Profile>('/profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  forgotPassword: (email: string) =>
    request<{ status: string; development_otp?: string }>(
      '/auth/forgot-password',
      { method: 'POST', body: JSON.stringify({ email }) },
    ),
  resetPassword: (email: string, otp: string, new_password: string) =>
    request('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, otp, new_password }),
    }),
  verifyEmail: (email: string, otp: string) =>
    request('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    }),
  resendVerification: (email: string) =>
    request<{ status: string; development_otp?: string }>(
      '/auth/resend-verification',
      { method: 'POST', body: JSON.stringify({ email }) },
    ),
  logout: async () => {
    try {
      await request('/auth/logout', { method: 'POST' });
    } finally {
      await Keychain.resetGenericPassword({ service: CSRF_SERVICE });
    }
  },
  clearLocalSession: () =>
    Keychain.resetGenericPassword({ service: CSRF_SERVICE }),
  safetyCheck: (text: string) =>
    request<{ concern: boolean }>('/safety/check', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  sableSafetyCheck: (
    painText: string,
    transportState: TransportState,
    operatingEquipment = false,
  ) =>
    request<
      | {status: 'clear'}
      | {
          status: 'safety_hold';
          safety: SafetyAssessment;
          reasonCode: string;
        }
    >(
      '/sable/safety-check',
      {
        method: 'POST',
        body: JSON.stringify({
          painText,
          transportState,
          operatingEquipment,
        }),
      },
    ),
  generateSableSequence: (body: GenerateSequenceRequest) =>
    request<GenerateSequenceResponse>('/sable/generate-sequence', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  regenerateSableSequence: (
    regenerationToken: string,
    rejectedActionId: string,
    reason?: string,
  ) =>
    request<GenerateSequenceResponse>('/sable/regenerate-sequence', {
      method: 'POST',
      body: JSON.stringify({regenerationToken, rejectedActionId, reason}),
    }),
  currentSableSequence: () =>
    request<Extract<GenerateSequenceResponse, {status: 'tasks'}> | null>(
      '/sable/sequences/current',
    ),
  sableSequence: (sequenceId: string) =>
    request<Extract<GenerateSequenceResponse, {status: 'tasks'}>>(
      `/sable/sequences/${encodeURIComponent(sequenceId)}`,
    ),
  completeSableAction: (sequenceId: string, actionId: string) =>
    request<Extract<GenerateSequenceResponse, {status: 'tasks'}>>(
      `/sable/sequences/${encodeURIComponent(sequenceId)}/actions/${encodeURIComponent(actionId)}/complete`,
      {method: 'POST'},
    ),
  uncompleteSableAction: (sequenceId: string, actionId: string) =>
    request<Extract<GenerateSequenceResponse, {status: 'tasks'}>>(
      `/sable/sequences/${encodeURIComponent(sequenceId)}/actions/${encodeURIComponent(actionId)}/uncomplete`,
      {method: 'POST'},
    ),
  rejectSableAction: (sequenceId: string, actionId: string) =>
    request<Extract<GenerateSequenceResponse, {status: 'tasks'}>>(
      `/sable/sequences/${encodeURIComponent(sequenceId)}/actions/${encodeURIComponent(actionId)}/reject`,
      {method: 'POST'},
    ),
  changeSableSequenceStatus: (
    sequenceId: string,
    status: 'save' | 'close' | 'supersede',
  ) =>
    request<Extract<GenerateSequenceResponse, {status: 'tasks'}>>(
      `/sable/sequences/${encodeURIComponent(sequenceId)}/${status}`,
      {method: 'POST'},
    ),
  saveSableTaskWriting: (
    sequenceId: string,
    actionId: string,
    content: string,
  ) =>
    request<{vaultEntryId: string; savedAt: string}>(
      `/sable/sequences/${encodeURIComponent(sequenceId)}/actions/${encodeURIComponent(actionId)}/writing`,
      {method: 'POST', body: JSON.stringify({content})},
    ),
  deleteSableTaskWriting: (sequenceId: string, actionId: string) =>
    request<void>(
      `/sable/sequences/${encodeURIComponent(sequenceId)}/actions/${encodeURIComponent(actionId)}/writing`,
      {method: 'DELETE'},
    ),
  deleteSableVault: () => request<void>('/sable/vault', {method: 'DELETE'}),
  sablePreferenceEffectiveness: () =>
    request<PreferenceEffectiveness[]>('/sable/preferences/effectiveness'),
  deleteSableSequence: (sequenceId: string) =>
    request<void>(`/sable/sequences/${encodeURIComponent(sequenceId)}`, {
      method: 'DELETE',
    }),
  deleteAllSableData: () => request<void>('/sable/data', {method: 'DELETE'}),
  startIntervention: (body: object) =>
    request<BackendIntervention>('/interventions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateTask: (
    sessionId: string,
    taskId: string,
    status: 'completed' | 'pending',
    entry?: string,
  ) =>
    request(`/interventions/${sessionId}/tasks/${taskId}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, entry }),
    }),
  replaceTask: (sessionId: string, taskId: string) =>
    request<{ task: BackendTask }>(
      `/interventions/${sessionId}/tasks/${taskId}/replace`,
      { method: 'POST' },
    ),
  saveWriting: (body: object) =>
    request<{
      vault_entry_id: string;
      task_completed: boolean;
      saved_at: string;
    }>('/vault/task-writing', { method: 'POST', body: JSON.stringify(body) }),
  finish: (sessionId: string, delay_elapsed_seconds: number) =>
    request(`/interventions/${sessionId}/finish`, {
      method: 'POST',
      body: JSON.stringify({ delay_elapsed_seconds }),
    }),
  progress: (timezone: string) =>
    request<BackendProgress>(
      `/me/progress?timezone=${encodeURIComponent(timezone)}`,
    ),
  history: () => request<BackendHistory[]>('/me/history'),
  historyDetail: (id: string) =>
    request<BackendHistoryDetail>(`/me/history/${id}`),
  deleteHistory: (id?: string) =>
    request(`/me/history${id ? `/${id}` : ''}`, { method: 'DELETE' }),
  sessions: () => request<ActiveSession[]>('/auth/sessions'),
  revokeSession: (id: string) =>
    request(`/auth/sessions/${id}`, { method: 'DELETE' }),
};
export type BackendTask = {
  task_id: string;
  slot?: 'interrupt' | 'process' | 'act';
  kind?: 'timer' | 'vault' | 'action';
  title: string;
  instruction: string;
  duration_seconds?: number | null;
  timer_seconds?: number | null;
  supports_writing?: boolean;
  writing_prompt?: string | null;
  replacement_allowed?: boolean;
  completed?: boolean;
};
export type BackendPlanPolicy = {
  schema_version: number;
  fresh_duration_seconds: number;
  hard_expiry_seconds: number;
  max_active_plans: number;
};
export type BackendIntervention = {
  session_id: string;
  status: 'ready';
  response: {
    session_id?: string;
    generated_at?: string;
    recognition?: string;
    activity?: string | null;
    time_minutes?: number | null;
    peace_line?: string | null;
    completion_condition?: string | null;
    note?: string;
    tasks: BackendTask[];
  };
  timer_started_at: string;
  timer_duration_seconds: number;
  plan_policy?: BackendPlanPolicy;
};
export type BackendProgress = {
  timezone: string;
  has_enough_history: boolean;
  days_since_last_session: number | null;
  weekly_comparison: {
    current_week_count: number;
    previous_week_count: number;
    text: string;
  };
  six_week_trend: { label: string; session_count: number }[];
  trend_text: string;
  top_modes: { label: string; count: number }[];
  last_session: BackendHistory | null;
};
export type BackendHistory = {
  session_id: string;
  date_label: string;
  mode_label: string;
  recognition_preview?: string | null;
  status?: string;
};
export type BackendHistoryDetail = BackendHistory & {
  tasks: BackendTask[];
  task_completed: Record<string, boolean>;
  task_entries: Record<string, string>;
};
export type ActiveSession = {
  id: string;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  user_agent: string | null;
  ip_address: string | null;
  current: boolean;
};
