import type { Profile } from './profile'

export interface User {
  id: string
  email: string
  email_verified: boolean
  role: 'user' | 'admin'
  created_at: string
  last_login_at: string | null
}

export interface AuthPayload {
  user: User
  profile: Profile
  csrf_token: string
  email_verification_required: boolean
  development_otp: string | null
}
