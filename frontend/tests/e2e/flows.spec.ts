import { expect, test, type Page, type Route } from '@playwright/test'

interface MockProfile {
  id: string
  age_confirmed: boolean | null
  country_code: string | null
  created_at: string
  updated_at: string
  last_opened_at: string
  session_count: number
  onboarding_complete: boolean
  timezone?: string | null
}

const intervention = {
  session_id: 'session-e2e',
  route: 'normal',
  recognition: 'You want relief from saying it. Sending it creates a new conversation you cannot control.',
  objective: 'prevent_contact',
  labels: {
    mode: 'want_to_text',
    objective: 'prevent_contact',
    triggers: ['unknown'],
    state_cues: [],
    urgency: 'medium',
    history_patterns: [],
    constraints: [],
  },
  tasks: [
    {
      task_id: 'unsent_message',
      protocol_id: 'unsent_expression',
      type: 'unsent_message',
      title: 'Write what you want to send',
      instruction: 'Put the exact message here. It stays inside this session.',
      required: false,
      estimated_minutes: 3,
      input_schema: {
        component: 'long_text',
        placeholder: 'Write the message exactly as you would have sent it…',
        maximum_length: 3000,
      },
      supports_writing: true,
      writing_prompt: 'Write the message exactly as you would have sent it.',
      replacement_allowed: false,
      completion_actions: ['complete', 'skip'],
    },
    {
      task_id: 'expected_outcome',
      protocol_id: 'needs_identification',
      type: 'single_select',
      title: 'What are you expecting from sending it?',
      instruction: 'Choose the outcome you are hoping or preparing for.',
      required: false,
      estimated_minutes: 1,
      input_schema: {
        component: 'single_select',
        options: [
          { id: 'positive_response', label: 'They respond positively' },
          { id: 'rejection', label: 'They reject it' },
          { id: 'no_response', label: 'They do not respond' },
          { id: 'unknown', label: 'I do not know' },
        ],
      },
      completion_actions: ['complete', 'skip'],
    },
    {
      task_id: 'reconsider_time',
      protocol_id: 'decision_delay',
      type: 'reconsider_time',
      title: 'When will you reconsider this message?',
      instruction: 'Choose when this decision should be reviewed again.',
      required: false,
      estimated_minutes: 1,
      input_schema: {
        component: 'single_select_with_custom_datetime',
        options: [
          { id: 'tomorrow_morning', label: 'Tomorrow morning' },
          { id: 'tomorrow_evening', label: 'Tomorrow evening' },
          { id: 'two_days', label: 'In two days' },
          { id: 'custom', label: 'Choose a time' },
        ],
      },
      completion_actions: ['complete', 'skip'],
    },
  ],
  protocol_ids: ['unsent_expression', 'needs_identification', 'decision_delay'],
  response_id: 'response-e2e',
  generated_at: new Date(0).toISOString(),
}

async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

async function installApi(page: Page, options: { returning?: boolean; safetyFailure?: boolean } = {}) {
  let profile: MockProfile | null = null
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === '/api/profile' && request.method() === 'GET') {
      await json(route, profile ?? {}, profile ? 200 : 401)
    } else if (path === '/api/access' || path === '/api/auth/register' || path === '/api/auth/login') {
      const now = new Date().toISOString()
      profile = {
        id: 'profile-e2e',
        age_confirmed: options.returning ? true : null,
        country_code: options.returning ? 'US' : null,
        created_at: now,
        updated_at: now,
        last_opened_at: now,
        session_count: options.returning ? 4 : 1,
        onboarding_complete: Boolean(options.returning),
        timezone: 'America/Chicago',
      }
      if (path === '/api/access') await json(route, profile)
      else {
        await json(route, {
          user: {
            id: 'user-e2e',
            email: 'person@example.com',
            email_verified: Boolean(options.returning),
            role: 'user',
            created_at: now,
            last_login_at: null,
          },
          profile,
          csrf_token: 'csrf',
          email_verification_required: !options.returning,
          development_otp: options.returning ? null : '123456',
        })
      }
    } else if (path === '/api/auth/verify-email') {
      await json(route, { status: 'verified' })
    } else if (path === '/api/profile' && request.method() === 'PATCH' && profile) {
      const update = request.postDataJSON() as Partial<MockProfile>
      profile = { ...profile, ...update, onboarding_complete: update.country_code === 'US' || profile.onboarding_complete }
      await json(route, profile)
    } else if (path === '/api/safety/check') {
      if (options.safetyFailure) await json(route, {}, 503)
      else await json(route, { concern: false })
    } else if (path === '/api/interventions' && request.method() === 'POST') {
      if (options.safetyFailure) await json(route, { detail: 'safety_provider_failed' }, 503)
      else {
        await json(route, {
          session_id: 'session-e2e',
          status: 'ready',
          response: intervention,
          timer_started_at: new Date().toISOString(),
          timer_duration_seconds: 300,
        })
      }
    } else if (path === '/api/interventions/session-e2e/open-tasks') {
      await route.fulfill({ status: 204 })
    } else if (path === '/api/interventions/session-e2e/finish') {
      await route.fulfill({ status: 204 })
    } else if (path === '/api/vault/task-writing') {
      await json(route, {
        vault_entry_id: 'vault-e2e',
        task_completed: true,
        saved_at: new Date().toISOString(),
      })
    } else if (path === '/api/interventions/session-e2e/decision') {
      await route.fulfill({ status: 204 })
    } else if (path === '/api/me/history') {
      await json(route, [
        {
          session_id: 'session-e2e',
          occurred_at: new Date().toISOString(),
          date_label: 'July 18 · 9:00 PM',
          mode: 'want_to_text',
          mode_label: 'Wanted to text them',
          recognition_preview: 'You want relief from saying it.',
          status: 'completed',
        },
      ])
    } else if (path === '/api/me/history/session-e2e') {
      await json(route, {
        session_id: 'session-e2e',
        occurred_at: new Date().toISOString(),
        date_label: 'July 18 · 9:00 PM',
        mode: 'want_to_text',
        mode_label: 'Wanted to text them',
        recognition_preview: 'You want relief from saying it.',
        status: 'completed',
        tasks: intervention.tasks,
        task_completed: {
          unsent_message: true,
          expected_outcome: true,
          reconsider_time: true,
        },
        task_entries: {
          unsent_message: 'I still love you.',
        },
        delay_elapsed_seconds: 10,
      })
    } else if (path === '/api/me/progress') {
      await json(route, {
        generated_at: new Date().toISOString(),
        timezone: 'America/Chicago',
        has_enough_history: false,
        engaged_session_count: 1,
        days_since_last_session: 0,
        weekly_comparison: {
          current_week_count: 1,
          previous_week_count: 0,
          direction: 'none',
          difference: 1,
          text: 'No sessions last week',
        },
        six_week_trend: [],
        six_week_insight: 'You opened Sable more often this week.',
        top_modes: [],
        top_task_categories: [],
        top_completed_actions: [],
        decisions_moved_count: 1,
        recent_pattern: {
          available: false,
          type: 'late_night_contact_sessions',
          text: 'Not enough history for a recent pattern yet.',
        },
        last_session: null,
      })
    } else if (path === '/api/interventions/prototype/generate') {
      await json(route, intervention)
    } else if (path.includes('/tasks/') && path.endsWith('/status')) {
      await route.fulfill({ status: 204 })
    } else if (path === '/api/sessions/complete' || path === '/api/logout' || path === '/api/auth/logout') {
      await route.fulfill({ status: 204 })
    } else {
      await json(route, {}, 404)
    }
  })
}

async function accessAndOnboard(page: Page) {
  await page.goto('/access')
  await page.getByRole('button', { name: 'Create' }).click()
  await page.getByLabel('Email').fill('person@example.com')
  await page.getByLabel('Password').fill('correct horse battery')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByLabel('Verification code').fill('123456')
  await page.getByRole('button', { name: 'Verify email' }).click()
  await page.getByRole('button', { name: /I am 18 or older/ }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'What brought you here?' })).toBeVisible()
}

test('normal flow saves a decision and shows backend history', async ({ page }) => {
  await installApi(page)
  await accessAndOnboard(page)
  await page.getByRole('button', { name: /I want to text them/ }).click()
  await page.getByLabel('Describe what is happening in one sentence').fill('I saw their photo and need to pause before sending anything.')
  await page.getByRole('button', { name: 'Home' }).click()
  await page.getByRole('button', { name: 'Bed' }).click()
  await page.getByRole('button', { name: 'Alone' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Your next steps are ready.' })).toBeVisible()
  await page.getByRole('button', { name: 'Show tasks' }).click()
  await expect(page.getByRole('region', { name: 'Tasks' })).toBeVisible()
  await page.getByRole('button', { name: 'Write inside Sable' }).click()
  await page.getByLabel('Write the message exactly as you would have sent it.').fill('I still love you.')
  await page.getByRole('button', { name: 'Save to vault' }).click()
  await page.getByRole('checkbox', { name: 'Choose the outcome you are hoping or preparing for.' }).check()
  await page.getByRole('checkbox', { name: 'Choose when this decision should be reviewed again.' }).check()
  await page.getByRole('button', { name: 'Finish session' }).click()
  await expect(page.getByRole('heading', { name: 'Filed.' })).toBeVisible()
  await page.getByRole('button', { name: 'View session' }).click()
  await expect(page.getByText('I still love you.')).toBeVisible()
})

test('crisis flow fully replaces tasks and navigation', async ({ page }) => {
  await installApi(page)
  await accessAndOnboard(page)
  await page.getByRole('button', { name: /Something else/ }).click()
  await page.getByLabel('Describe what is happening in one sentence').fill('crisis-test')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'This may need immediate support.' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Tasks' })).toHaveCount(0)
})

test('backend start failure shows calm retry', async ({ page }) => {
  await installApi(page, { safetyFailure: true })
  await accessAndOnboard(page)
  await page.getByRole('button', { name: /I miss them/ }).click()
  await page.getByLabel('Describe what is happening in one sentence').fill('I feel unsettled and need a pause.')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('The safety check provider failed. Restart Sable and try again.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tasks' })).toHaveCount(0)
})

test('returning user restores completed onboarding', async ({ page }) => {
  await installApi(page, { returning: true })
  await page.goto('/access')
  await page.getByLabel('Email').fill('person@example.com')
  await page.getByLabel('Password').fill('correct horse battery')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'What brought you here?' })).toBeVisible()
  await expect(page.getByText('Confirm your age.')).toHaveCount(0)
})
