import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useSession } from '../hooks/useSession'

export function RequireSession() {
  const { loading, profile, userCode } = useAuth()
  const location = useLocation()
  if (loading) return <main className="loading-screen" aria-live="polite">Loading Sable</main>
  if (!profile || !userCode) return <Navigate to="/access" replace state={{ from: location.pathname }} />
  return <Outlet />
}

export function RequireOnboarding() {
  const { profile } = useAuth()
  if (!profile) return <Navigate to="/access" replace />
  if (profile.age_confirmed === null) return <Navigate to="/onboarding/age" replace />
  if (profile.age_confirmed === false) return <Navigate to="/session/support" replace state={{ underAge: true }} />
  if (!profile.onboarding_complete) return <Navigate to="/onboarding/country" replace />
  return <Outlet />
}

export function RequireAdult() {
  const { profile } = useAuth()
  if (!profile) return <Navigate to="/access" replace />
  if (profile.age_confirmed === null) return <Navigate to="/onboarding/age" replace />
  if (profile.age_confirmed === false) {
    return <Navigate to="/session/support" replace state={{ underAge: true }} />
  }
  return <Outlet />
}

export function RequireMode() {
  const { mode } = useSession()
  if (!mode) return <Navigate to="/" replace />
  return <Outlet />
}

export function RequireIntervention() {
  const { activeRun, intervention, mode } = useSession()
  if (!mode || (!intervention && !activeRun)) return <Navigate to="/" replace />
  return <Outlet />
}
