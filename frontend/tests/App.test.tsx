import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import type { Intervention } from '../src/types/intervention'
import type { Profile } from '../src/types/profile'

const profile: Profile = {
  id: 'profile-1',
  age_confirmed: true,
  country_code: 'US',
  created_at: new Date(0).toISOString(),
  updated_at: new Date(0).toISOString(),
  last_opened_at: new Date(0).toISOString(),
  session_count: 2,
  onboarding_complete: true,
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const prototypeIntervention: Intervention = {
  session_id: 'session-1',
  route: 'normal',
  recognition: 'You want relief from saying it. Sending it creates a new conversation you cannot control.',
  tasks: [
    {
      task_id: 'task-1',
      title: 'Create distance',
      instruction: 'Put the phone out of reach for fifteen minutes.',
      task_kind: 'real_world_action',
      supports_writing: false,
      writing_prompt: null,
      replacement_allowed: true,
      completed: false,
    },
    {
      task_id: 'task-2',
      title: 'Write without sending',
      instruction: 'Write what you want to say privately, then leave it unsent for fifteen minutes.',
      task_kind: 'real_world_action',
      supports_writing: true,
      writing_prompt: 'Write what you want to say privately.',
      replacement_allowed: true,
      completed: false,
    },
    {
      task_id: 'task-3',
      title: 'Finish one visible task',
      instruction: 'Complete one small visible task nearby, such as clearing one surface or organizing five things.',
      task_kind: 'real_world_action',
      supports_writing: false,
      writing_prompt: null,
      replacement_allowed: true,
      completed: false,
    },
  ],
  response_id: 'response-1',
  generated_at: new Date(0).toISOString(),
}

function mockApi(currentProfile: Profile | null) {
  if (currentProfile) sessionStorage.setItem('sable.current-code', '48271930')
  let stored = currentProfile
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    if (path.endsWith('/profile') && (!init?.method || init.method === 'GET')) {
      return stored ? response(stored) : response({}, 401)
    }
    if (path.endsWith('/profile') && init?.method === 'PATCH' && stored) {
      const update = JSON.parse(String(init.body)) as Partial<Profile>
      stored = { ...stored, ...update, onboarding_complete: update.country_code === 'US' || stored.onboarding_complete }
      return response(stored)
    }
    if (path.endsWith('/access')) {
      stored = { ...profile, age_confirmed: null, country_code: null, onboarding_complete: false }
      return response(stored)
    }
    if (path.endsWith('/logout')) return new Response(null, { status: 204 })
    if (path.endsWith('/safety/check')) return response({ concern: false })
    if (path.endsWith('/interventions') && init?.method === 'POST') {
      return response({
        session_id: 'session-1',
        status: 'ready',
        response: prototypeIntervention,
        timer_started_at: new Date().toISOString(),
        timer_duration_seconds: 300,
      })
    }
    if (path.endsWith('/interventions/session-1/open-tasks')) return new Response(null, { status: 204 })
    if (path.endsWith('/interventions/session-1/finish')) return new Response(null, { status: 204 })
    if (path.endsWith('/vault/task-writing')) return response({
      vault_entry_id: 'vault-entry-1',
      task_completed: true,
      saved_at: new Date().toISOString(),
    })
    if (path.includes('/tasks/') && path.endsWith('/status')) return new Response(null, { status: 204 })
    return response({}, 404)
  }))
}

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  window.history.replaceState({}, '', '/')
  vi.unstubAllGlobals()
})

describe('access and route guards', () => {
  it('accepts only eight digits and continues to onboarding', async () => {
    mockApi(null)
    window.history.replaceState({}, '', '/access')
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Code' }))
    const input = screen.getByLabelText('Access code')
    await user.type(input, '12a3456789')
    expect(input).toHaveValue('12345678')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'Confirm your age.' })).toBeInTheDocument()
  })

  it('redirects a missing session to access', async () => {
    mockApi(null)
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'A pause before you send.' })).toBeInTheDocument()
  })

  it('restores an onboarded profile and renders shell navigation', async () => {
    mockApi(profile)
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'What brought you here?' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument()
  })

  it('keeps access outside the application shell', async () => {
    mockApi(null)
    window.history.replaceState({}, '', '/access')
    const user = userEvent.setup()
    render(<App />)
    await user.click(screen.getByRole('button', { name: 'Code' }))
    await waitFor(() => expect(screen.getByLabelText('Access code')).toBeInTheDocument())
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('takes an under-18 profile over with support and no shell', async () => {
    mockApi({ ...profile, age_confirmed: null, country_code: null, onboarding_complete: false })
    window.history.replaceState({}, '', '/onboarding/age')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /I am under 18/ }))
    expect(await screen.findByRole('heading', { name: 'Sable is for adults.' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })

  it('persists country selection and completes onboarding', async () => {
    mockApi({ ...profile, age_confirmed: true, country_code: null, onboarding_complete: false })
    window.history.replaceState({}, '', '/onboarding/country')
    const user = userEvent.setup()
    render(<App />)
    expect(await screen.findByRole('combobox', { name: 'Country' })).toHaveValue('US')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'What brought you here?' })).toBeInTheDocument()
  })

  it('selects a mode and shows a single situation field without chat history', async () => {
    mockApi(profile)
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /I want to text them/ }))
    expect(await screen.findByRole('heading', { name: 'What’s happening?' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Describe what is happening/ })).toBeInTheDocument()
    expect(screen.queryByText(/message history/i)).not.toBeInTheDocument()
  })

  it('protects direct situation access when no mode is selected', async () => {
    mockApi(profile)
    window.history.replaceState({}, '', '/session/input')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'What brought you here?' })).toBeInTheDocument()
  })

  it('takes a local crisis phrase directly to support with no task content', async () => {
    mockApi(profile)
    sessionStorage.setItem('sable.active-mode', 'want_to_text')
    window.history.replaceState({}, '', '/session/input')
    const user = userEvent.setup()
    render(<App />)
    const input = await screen.findByRole('textbox', { name: /Describe what is happening/ })
    await user.type(input, 'I might k1ll my$elf')
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'This may need immediate support.' })).toBeInTheDocument()
    expect(screen.queryByText('Do these three things')).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
    const calls = vi.mocked(globalThis.fetch).mock.calls
    expect(calls.some(([input]) => String(input).endsWith('/safety/check'))).toBe(false)
    expect(calls.some(([input]) => String(input).endsWith('/interventions'))).toBe(false)
  })

  it('shows a calm backend error instead of emergency language', async () => {
    mockApi(profile)
    const baseFetch = globalThis.fetch
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/interventions') && init?.method === 'POST') {
        return response({ detail: 'safety_provider_failed' }, 503)
      }
      return baseFetch(input, init)
    }))
    sessionStorage.setItem('sable.active-mode', 'want_to_text')
    window.history.replaceState({}, '', '/session/input')
    const user = userEvent.setup()
    render(<App />)
    await user.type(
      await screen.findByRole('textbox', { name: /Describe what is happening/ }),
      'I saw a photo and feel unsettled.',
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('The safety check provider failed. Restart Sable and try again.')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'This may need immediate support.' })).not.toBeInTheDocument()
  })

  it('starts the timer before showing generated tasks', async () => {
    mockApi(profile)
    sessionStorage.setItem('sable.active-mode', 'want_to_text')
    window.history.replaceState({}, '', '/session/input')
    const user = userEvent.setup()
    render(<App />)
    const situation = 'I saw a photo and want a pause before doing anything.'
    await user.type(await screen.findByRole('textbox', { name: /Describe what is happening/ }), situation)
    await user.click(screen.getByRole('button', { name: /Home/ }))
    await user.click(screen.getByRole('button', { name: /Bed/ }))
    await user.click(screen.getByRole('button', { name: /Alone/ }))
    await user.type(
      screen.getByRole('textbox', { name: /Next responsibility/ }),
      'sleep before work tomorrow',
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByText('Your next steps are ready.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show tasks' }))
    expect(await screen.findByRole('region', { name: 'Tasks' })).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(3)
    const calls = vi.mocked(globalThis.fetch).mock.calls
    const generation = calls.find(([input]) => String(input).endsWith('/interventions'))
    expect(generation).toBeDefined()
    const body = JSON.parse(String(generation?.[1]?.body))
    expect(body.query).toBe(situation)
    expect(body.selection.mode).toBe('want_to_text')
    expect(body.selection.optional_context).toMatchObject({
      location: 'home',
      current_position: 'bed',
      social_context: 'alone',
      next_responsibility: 'sleep before work tomorrow',
    })
    expect(body.client_timestamp).toEqual(expect.any(String))
    expect(calls.some(([input]) => String(input).includes('/status'))).toBe(false)
  })

  it('shows calming waiting text with a timer while backend prepares the intervention', async () => {
    mockApi(profile)
    const baseFetch = globalThis.fetch
    let resolveIntervention!: () => void
    const pendingIntervention = new Promise<Response>((resolve) => {
      resolveIntervention = () => resolve(response({
        session_id: 'session-1',
        status: 'ready',
        response: prototypeIntervention,
        timer_started_at: new Date().toISOString(),
        timer_duration_seconds: 300,
      }))
    })
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/interventions') && init?.method === 'POST') {
        return pendingIntervention
      }
      return baseFetch(input, init)
    }))
    sessionStorage.setItem('sable.active-mode', 'want_to_text')
    window.history.replaceState({}, '', '/session/input')
    const user = userEvent.setup()
    render(<App />)
    await user.type(
      await screen.findByRole('textbox', { name: /Describe what is happening/ }),
      'I want to text them but need a pause.',
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('heading', { name: 'Empty your mind first.' })).toBeInTheDocument()
    expect(screen.getByRole('timer')).toBeInTheDocument()
    resolveIntervention()
    expect(await screen.findByText('Your next steps are ready.')).toBeInTheDocument()
  })

  it('checks one task and shows the restrained closing screen', async () => {
    mockApi(profile)
    sessionStorage.setItem('sable.active-mode', 'want_to_text')
    window.history.replaceState({}, '', '/session/input')
    const user = userEvent.setup()
    render(<App />)
    await user.type(
      await screen.findByRole('textbox', { name: /Describe what is happening/ }),
      'I need to pause before sending anything.',
    )
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await user.click(await screen.findByRole('button', { name: 'Show tasks' }))
    await user.click(screen.getByRole('checkbox', { name: /Put the phone out of reach/ }))
    await user.click(screen.getByRole('button', { name: 'Finish session' }))
    await user.click(screen.getByRole('button', { name: 'Finish for now' }))
    expect(await screen.findByRole('heading', { name: 'Filed.' })).toBeInTheDocument()
    expect(screen.getByText('You changed what happened next. The remaining tasks will stay here.')).toBeInTheDocument()
  })

  it('renders the not-found screen', () => {
    mockApi(null)
    window.history.replaceState({}, '', '/missing')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'This page is not here.' })).toBeInTheDocument()
  })
})
