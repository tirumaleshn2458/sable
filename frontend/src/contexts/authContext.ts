import { createContext } from 'react'
import type { Profile, ProfileUpdate } from '../types/profile'
import type { AuthPayload } from '../types/auth'

export interface AuthValue {
  loading: boolean
  profile: Profile | null
  userCode: string | null
  register(email: string, password: string): Promise<AuthPayload>
  login(email: string, password: string): Promise<AuthPayload>
  access(code: string): Promise<Profile>
  updateProfile(update: ProfileUpdate): Promise<Profile>
  logout(): Promise<void>
}

export const AuthContext = createContext<AuthValue | null>(null)
