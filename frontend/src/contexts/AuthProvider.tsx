import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApiError, api } from '../api/client'
import type { Profile, ProfileUpdate } from '../types/profile'
import { AuthContext, type AuthValue } from './authContext'

const CODE_KEY = 'sable.current-code'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [userCode, setUserCode] = useState<string | null>(() => sessionStorage.getItem(CODE_KEY))
  const timezoneSaved = useRef(false)

  useEffect(() => {
    let active = true
    api.profile()
      .then((next) => {
        if (active) {
          setProfile(next)
          setUserCode((current) => current ?? next.id)
        }
      })
      .catch((error: unknown) => {
        if (active && (!(error instanceof ApiError) || error.status !== 401)) setProfile(null)
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!profile || profile.timezone || timezoneSaved.current) return
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (!timezone) return
    timezoneSaved.current = true
    api.updateProfile({ timezone })
      .then(setProfile)
      .catch(() => {
        // Progress can still request with the browser timezone if profile save fails.
      })
  }, [profile])

  const value = useMemo<AuthValue>(() => ({
    loading,
    profile,
    userCode,
    async register(email, password) {
      const payload = await api.register(email, password)
      sessionStorage.removeItem(CODE_KEY)
      setUserCode(payload.profile.id)
      setProfile(payload.profile)
      return payload
    },
    async login(email, password) {
      const payload = await api.login(email, password)
      sessionStorage.removeItem(CODE_KEY)
      setUserCode(payload.profile.id)
      setProfile(payload.profile)
      return payload
    },
    async access(code) {
      const next = await api.access(code)
      sessionStorage.setItem(CODE_KEY, code)
      setUserCode(code)
      setProfile(next)
      return next
    },
    async updateProfile(update: ProfileUpdate) {
      const next = await api.updateProfile(update)
      setProfile(next)
      return next
    },
    async logout() {
      try { await api.logout() } finally {
        sessionStorage.removeItem(CODE_KEY)
        setUserCode(null)
        setProfile(null)
      }
    },
  }), [loading, profile, userCode])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
