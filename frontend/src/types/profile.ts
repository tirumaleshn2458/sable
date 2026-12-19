export interface Profile {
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

export interface ProfileUpdate {
  age_confirmed?: boolean
  country_code?: 'US'
  timezone?: string
}
