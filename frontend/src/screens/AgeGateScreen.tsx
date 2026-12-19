import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function AgeGateScreen() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const auth = useAuth()
  const navigate = useNavigate()

  async function choose(ageConfirmed: boolean) {
    setSaving(true)
    setError('')
    try {
      await auth.updateProfile({ age_confirmed: ageConfirmed })
      navigate(ageConfirmed ? '/onboarding/country' : '/session/support', {
        replace: true,
        state: ageConfirmed ? undefined : { underAge: true },
      })
    } catch {
      setError('Your choice could not be saved. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="onboarding-screen route-enter">
      <p className="eyebrow">Before you begin</p>
      <h1>Confirm your age.</h1>
      <div className="choice-list" role="group" aria-label="Age confirmation">
        <button disabled={saving} onClick={() => choose(true)} type="button">
          <span>I am 18 or older</span><span aria-hidden="true">01</span>
        </button>
        <button disabled={saving} onClick={() => choose(false)} type="button">
          <span>I am under 18</span><span aria-hidden="true">02</span>
        </button>
      </div>
      <p className="form-message" role="status">{error}</p>
    </main>
  )
}

