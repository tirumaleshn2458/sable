import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { api, ApiError } from '../api/client'
import type { Profile } from '../types/profile'

type AccessMode = 'login' | 'register' | 'code' | 'verify' | 'forgot' | 'reset'

export function AccessScreen() {
  const [mode, setMode] = useState<AccessMode>('login')
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [developmentOtp, setDevelopmentOtp] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const navigate = useNavigate()
  const auth = useAuth()

  function continueFromProfile(profile: Profile) {
    if (profile.onboarding_complete) navigate('/', { replace: true })
    else if (profile.age_confirmed === null) navigate('/onboarding/age', { replace: true })
    else if (profile.age_confirmed === false) {
      navigate('/session/support', { replace: true, state: { underAge: true } })
    } else navigate('/onboarding/country', { replace: true })
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (mode === 'code' && !/^\d{8}$/.test(code)) {
      setError('Enter all eight digits.')
      return
    }
    if (mode !== 'code' && (!email.trim() || password.length < 12)) {
      setError('Use your email and a password with at least twelve characters.')
      return
    }
    setSubmitting(true)
    setError('')
    try {
      const payload = mode === 'register'
        ? await auth.register(email, password)
        : mode === 'login'
          ? await auth.login(email, password)
          : null
      if (payload?.email_verification_required) {
        setDevelopmentOtp(payload.development_otp ?? '')
        setMode('verify')
      } else if (payload) continueFromProfile(payload.profile)
      else continueFromProfile(await auth.access(code))
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.detail ?? caught.message : 'Sable could not open. Try again in a moment.')
    } finally {
      setSubmitting(false)
    }
  }

  async function submitOtp(event: FormEvent) {
    event.preventDefault()
    if (!/^\d{6}$/.test(otp)) return setError('Enter the six-digit code.')
    setSubmitting(true); setError('')
    try {
      if (mode === 'verify') {
        await api.verifyEmail(email.trim(), otp)
        continueFromProfile((await api.profile()))
      } else {
        await api.resetPassword(email.trim(), otp, password)
        setPassword(''); setOtp(''); setMode('login')
        setError('Password updated. Log in with your new password.')
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.detail ?? caught.message : 'That code could not be verified.')
    } finally { setSubmitting(false) }
  }

  async function requestOtp(kind: 'verify' | 'reset') {
    setSubmitting(true); setError('')
    try {
      const result = kind === 'verify'
        ? await api.resendVerification(email.trim())
        : await api.forgotPassword(email.trim())
      setDevelopmentOtp(result.development_otp ?? '')
      setOtp('')
      setMode(kind)
    } catch { setError('The code could not be sent. Try again shortly.') }
    finally { setSubmitting(false) }
  }

  return (
    <main className="access-screen route-enter">
      <div className="access-copy">
        <p className="wordmark-static">Sable</p>
        <h1>A pause before you send.</h1>
        <p className="lede">Use your account so your history can follow you.</p>
      </div>
      <form className="access-form" onSubmit={mode === 'verify' || mode === 'reset' ? submitOtp : submit} noValidate>
        {mode === 'verify' || mode === 'reset' ? (
          <>
            <p className="eyebrow">{mode === 'verify' ? 'Verify your email' : 'Reset your password'}</p>
            <p>Enter the six-digit code sent to {email}.</p>
            <label htmlFor="otp" className="eyebrow">Verification code</label>
            <input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))} />
            {developmentOtp && <p className="form-message">Development code: {developmentOtp}</p>}
            {mode === 'reset' && <>
              <label htmlFor="new-password" className="eyebrow">New password</label>
              <input id="new-password" type="password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} />
            </>}
            <button className="button button-wide" disabled={submitting || otp.length !== 6 || (mode === 'reset' && password.length < 12)}>
              {submitting ? 'Checking' : mode === 'verify' ? 'Verify email' : 'Reset password'}
            </button>
            <button type="button" className="button button-wide" disabled={submitting} onClick={() => requestOtp(mode)}>Send a new code</button>
          </>
        ) : mode === 'forgot' ? (
          <>
            <p className="eyebrow">Forgot password</p>
            <label htmlFor="email" className="eyebrow">Email</label>
            <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            <button type="button" className="button button-wide" disabled={submitting || !email.includes('@')} onClick={() => requestOtp('reset')}>Send reset code</button>
            <button type="button" className="button button-wide" onClick={() => setMode('login')}>Back to login</button>
          </>
        ) : <>
        <div className="auth-tabs" role="tablist" aria-label="Access method">
          <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Login</button>
          <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Create</button>
          <button type="button" className={mode === 'code' ? 'active' : ''} onClick={() => setMode('code')}>Code</button>
        </div>
        {mode === 'code' ? (
          <>
            <label htmlFor="access-code" className="eyebrow">Access code</label>
            <div className="code-field" onClick={() => inputRef.current?.focus()}>
              {Array.from({ length: 8 }, (_, index) => (
                <span className={index === code.length ? 'code-cell current' : 'code-cell'} key={index} aria-hidden="true">
                  {code[index] ?? ''}
                </span>
              ))}
              <input
                ref={inputRef}
                id="access-code"
                className="code-input-native"
                aria-describedby="access-error"
                aria-invalid={Boolean(error)}
                autoComplete="one-time-code"
                inputMode="numeric"
                maxLength={8}
                pattern="[0-9]{8}"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            </div>
          </>
        ) : (
          <>
            <label htmlFor="email" className="eyebrow">Email</label>
            <input
              id="email"
              autoComplete="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <label htmlFor="password" className="eyebrow">Password</label>
            <input
              id="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              minLength={12}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </>
        )}
        <button
          className="button button-wide"
          type="submit"
          disabled={submitting || (mode === 'code' ? code.length !== 8 : password.length < 12)}
        >
          {submitting ? 'Opening' : mode === 'register' ? 'Create account' : 'Continue'}
        </button>
        {mode === 'login' && <button type="button" className="button button-wide" onClick={() => setMode('forgot')}>Forgot password</button>}
        </>}
        <p id="access-error" className="form-message" role="status">{error}</p>
      </form>
    </main>
  )
}
