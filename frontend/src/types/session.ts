export type SessionMode =
  | 'miss_them'
  | 'want_to_text'
  | 'saw_something'
  | 'reminded_of_them'
  | 'something_else'

export const sessionModes: ReadonlyArray<{ value: SessionMode; label: string }> = [
  { value: 'miss_them', label: 'I miss them' },
  { value: 'want_to_text', label: 'I want to text them' },
  { value: 'saw_something', label: 'I saw something' },
  { value: 'reminded_of_them', label: 'Something reminded me of them' },
  { value: 'something_else', label: 'Something else' },
]

export function modeLabel(mode: SessionMode): string {
  return sessionModes.find((item) => item.value === mode)?.label ?? mode
}

