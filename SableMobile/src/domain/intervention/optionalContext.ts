export type OptionalContext = {
  location?: 'home' | 'work' | 'school' | 'public' | 'vehicle' | 'other';
  current_position?: 'bed' | 'desk' | 'sitting' | 'standing' | 'walking' | 'parked' | 'driving' | 'other';
  social_context?: 'alone' | 'around_people' | 'unknown';
  next_responsibility?: string;
};
export type ChoiceContextKey = Exclude<keyof OptionalContext, 'next_responsibility'>;
const choices = (items: [string, string][]) => items.map(([label, value]) => ({label, value}));
export const contextGroups: {
  key: ChoiceContextKey;
  label: string;
  choices: {label: string; value: string}[];
}[] = [
  {key: 'location', label: 'Place', choices: choices([['🏠 Home', 'home'], ['💼 Work', 'work'], ['🏫 School', 'school'], ['🌆 Public', 'public'], ['🚗 Vehicle', 'vehicle'], ['📍 Other', 'other']])},
  {key: 'current_position', label: 'Current position', choices: choices([['🛏️ Bed', 'bed'], ['🖥️ Desk', 'desk'], ['🪑 Sitting', 'sitting'], ['🧍 Standing', 'standing'], ['🚶 Walking', 'walking'], ['🅿️ Parked', 'parked'], ['🚘 Driving', 'driving'], ['📌 Other', 'other']])},
  {key: 'social_context', label: 'People nearby', choices: choices([['🧍 Alone', 'alone'], ['👥 Around people', 'around_people'], ['❔ Unknown', 'unknown']])},
];
