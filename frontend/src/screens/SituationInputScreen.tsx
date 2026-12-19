import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError, api } from '../api/client'
import { formatCountdown, useCountdown } from '../hooks/useCountdown'
import { useSession } from '../hooks/useSession'
import { localSafetyCheck } from '../safety/localSafetyCheck'
import type { OptionalContext } from '../types/optionalContext'
import { modeLabel } from '../types/session'

type OptionalContextKey = keyof OptionalContext
type ChoiceContextKey = Exclude<OptionalContextKey, 'next_responsibility'>

interface ContextChoice {
  label: string
  value: NonNullable<OptionalContext[OptionalContextKey]>
}

interface ContextGroup {
  key: ChoiceContextKey
  label: string
  choices: ContextChoice[]
}

const CONTEXT_GROUPS: ContextGroup[] = [
  {
    key: 'location',
    label: 'Place',
    choices: [
      { label: '🏠 Home', value: 'home' },
      { label: '💼 Work', value: 'work' },
      { label: '🏫 School', value: 'school' },
      { label: '🌆 Public', value: 'public' },
      { label: '🚗 Vehicle', value: 'vehicle' },
      { label: '📍 Other', value: 'other' },
    ],
  },
  {
    key: 'current_position',
    label: 'Current position',
    choices: [
      { label: '🛏️ Bed', value: 'bed' },
      { label: '🖥️ Desk', value: 'desk' },
      { label: '🪑 Sitting', value: 'sitting' },
      { label: '🧍 Standing', value: 'standing' },
      { label: '🚶 Walking', value: 'walking' },
      { label: '🅿️ Parked', value: 'parked' },
      { label: '🚘 Driving', value: 'driving' },
      { label: '📌 Other', value: 'other' },
    ],
  },
  {
    key: 'social_context',
    label: 'People nearby',
    choices: [
      { label: '🧍 Alone', value: 'alone' },
      { label: '👥 Around people', value: 'around_people' },
      { label: '❔ Unknown', value: 'unknown' },
    ],
  },
]

function selectedOptionalContext(optionalContext: OptionalContext): OptionalContext {
  return Object.fromEntries(
    Object.entries(optionalContext).filter((entry): entry is [OptionalContextKey, string] => (
      typeof entry[1] === 'string' && entry[1].length > 0
    )),
  ) as OptionalContext
}

function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

function startInterventionErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.detail === 'claude_not_logged_in') {
      return 'Claude CLI is not logged in. Run Claude login, then restart Sable.'
    }
    if (error.detail === 'safety_provider_failed' || error.detail === 'safety_provider_timeout') {
      return 'The safety check provider failed. Restart Sable and try again.'
    }
    if (error.detail === 'generation_provider_failed') {
      return 'The LLM generation provider failed. Check Claude CLI/API configuration, then restart Sable.'
    }
    if (error.detail === 'generation_provider_timeout') {
      return 'Claude took too long to generate the tasks. Restart Sable with the updated pilot script and try again.'
    }
    if (error.detail === 'generation_validation_failed') {
      return 'The LLM response failed Sable validation. Try again.'
    }
  }
  return 'Sable could not start this session. Try again.'
}

export function SituationInputScreen() {
  const session = useSession()
  const navigate = useNavigate()
  const [draft, setDraft] = useState(session.text)
  const [optionalContext, setOptionalContext] = useState<OptionalContext>({})
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(false)
  const preparingRemaining = useCountdown(300, checking)

  function toggleOptionalContext(
    key: ChoiceContextKey,
    value: NonNullable<OptionalContext[OptionalContextKey]>,
  ) {
    setOptionalContext((current) => ({
      ...current,
      [key]: current[key] === value ? undefined : value,
    }))
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    setError('')
    const clean = draft.trim().replace(/\s+/g, ' ')
    if (clean.length < 2) {
      setError('Write one sentence before continuing.')
      return
    }
    session.setText(clean)
    const mode = session.mode
    if (!mode) {
      setError('Choose what brought you here before continuing.')
      return
    }
    const localSafety = localSafetyCheck(clean)
    if (localSafety.concern) {
      navigate('/session/support', { replace: true, state: { safetyConcern: true } })
      return
    }
    setChecking(true)
    try {
      const run = await api.startIntervention({
        selection: {
          mode,
          optional_context: selectedOptionalContext(optionalContext),
        },
        query: clean,
        client_timestamp: new Date().toISOString(),
        client_timezone: browserTimezone(),
      })
      session.setActiveRun({
        sessionId: run.session_id,
        timerStartedAt: run.timer_started_at,
        timerDurationSeconds: run.timer_duration_seconds,
        status: 'ready',
      })
      session.setIntervention(run.response)
      navigate('/session/intervention', { replace: true })
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        navigate('/session/support', {
          replace: true,
          state: { safetyConcern: true, drivingHold: error.detail === 'driving_hold' },
        })
        return
      }
      setError(startInterventionErrorMessage(error))
      setChecking(false)
    }
  }

  if (checking) {
    return (
      <main className="delay-screen route-enter" aria-live="polite">
        <p className="wordmark-static">Sable</p>
        <div className="delay-countdown" role="timer" aria-live="off">
          {formatCountdown(preparingRemaining ?? 300)}
        </div>
        <h1>Empty your mind first.</h1>
        <p>Take one slow breath. Your message has not been sent. Sable is preparing the next steps.</p>
      </main>
    )
  }

  return (
    <main className="input-screen route-enter">
      <button className="quiet-action" onClick={() => navigate('/')} type="button">Back</button>
      <p className="eyebrow">{session.mode ? modeLabel(session.mode) : ''}</p>
      <h1>What’s happening?</h1>
      <form onSubmit={submit}>
        <label className="visually-hidden" htmlFor="situation">Describe what is happening in one sentence</label>
        <textarea
          id="situation"
          autoFocus
          maxLength={500}
          placeholder="One sentence."
          rows={4}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          aria-describedby="situation-note situation-error"
        />
        <div className="input-meta">
          <p id="situation-note">Checked for safety, then saved to your account history if you continue.</p>
          <span>{draft.length}/500</span>
        </div>
        <section className="optional-context" aria-labelledby="optional-context-title">
          <div className="optional-context-heading">
            <h2 id="optional-context-title">Optional context</h2>
            <p>Pick only what matters right now.</p>
          </div>
          {CONTEXT_GROUPS.map((group) => (
            <fieldset className="chip-group" key={group.key}>
              <legend>{group.label}</legend>
              <div>
                {group.choices.map((choice) => {
                  const pressed = optionalContext[group.key] === choice.value
                  return (
                    <button
                      aria-pressed={pressed}
                      className="context-chip"
                      key={choice.value}
                      type="button"
                      onClick={() => toggleOptionalContext(group.key, choice.value)}
                    >
                      {choice.label}
                    </button>
                  )
                })}
              </div>
            </fieldset>
          ))}
          <label className="context-note-field">
            <span>📋 Next responsibility, if any</span>
            <input
              maxLength={160}
              placeholder="Example: finish quarterly report by 5pm"
              value={optionalContext.next_responsibility ?? ''}
              onChange={(event) => {
                setOptionalContext((current) => ({
                  ...current,
                  next_responsibility: event.target.value.slice(0, 160),
                }))
              }}
            />
          </label>
        </section>
        <p className="form-message" id="situation-error" role="status">{error}</p>
        <button className="button button-wide" disabled={checking} type="button" onClick={() => { void submit() }}>
          {checking ? 'Preparing' : 'Continue'}
        </button>
      </form>
    </main>
  )
}
