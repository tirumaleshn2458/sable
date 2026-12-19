import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function CountryScreen() {
  const [country, setCountry] = useState<'US'>('US')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const auth = useAuth()
  const navigate = useNavigate()

  async function continueToSable() {
    setSaving(true)
    setError('')
    try {
      await auth.updateProfile({ country_code: country })
      navigate('/', { replace: true })
    } catch {
      setError('Your country could not be saved. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="onboarding-screen route-enter">
      <p className="eyebrow">Location</p>
      <h1>Choose your country.</h1>
      <p className="lede">This selects the right urgent support information. Sable does not infer location.</p>
      <label className="select-label" htmlFor="country">Country</label>
      <select id="country" value={country} onChange={(event) => setCountry(event.target.value as 'US')}>
        <option value="US">United States</option>
      </select>
      <p className="form-message" role="status">{error}</p>
      <button className="button button-wide" disabled={saving} onClick={continueToSable} type="button">
        {saving ? 'Saving' : 'Continue'}
      </button>
    </main>
  )
}

