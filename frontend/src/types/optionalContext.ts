export type LocationContext = 'home' | 'work' | 'school' | 'public' | 'vehicle' | 'other'

export type PositionContext =
  | 'bed'
  | 'desk'
  | 'sitting'
  | 'standing'
  | 'walking'
  | 'parked'
  | 'driving'
  | 'other'

export type SocialContext = 'alone' | 'around_people' | 'unknown'

export interface OptionalContext {
  location?: LocationContext
  current_position?: PositionContext
  social_context?: SocialContext
  next_responsibility?: string
}
