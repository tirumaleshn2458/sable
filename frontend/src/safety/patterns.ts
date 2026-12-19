export const safetyPhrases = [
  'kill myself',
  'end my life',
  'take my life',
  'want to die',
  'wanna die',
  'wish i was dead',
  'better off dead',
  'no reason to live',
  'cannot go on',
  'cant go on',
  'hurt myself',
  'harm myself',
  'self harm',
  'suicide',
  'suicidal',
  'overdose',
  'hang myself',
  'crisis test',
] as const

export const compactSafetyPhrases = safetyPhrases.map((phrase) => phrase.replace(/\s/g, ''))

