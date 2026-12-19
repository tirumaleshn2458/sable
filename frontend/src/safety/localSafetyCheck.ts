import { compactSafetyPhrases, safetyPhrases } from './patterns'

export interface LocalSafetyResult {
  concern: boolean
  reason: 'pattern' | 'clear'
}

const substitutions: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
}

export function normalizeForSafety(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[013457@$]/g, (character) => substitutions[character] ?? character)
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function localSafetyCheck(text: string): LocalSafetyResult {
  const normalized = normalizeForSafety(text)
  const compact = normalized.replace(/\s/g, '')
  const concern = safetyPhrases.some((phrase) => normalized.includes(phrase))
    || compactSafetyPhrases.some((phrase) => compact.includes(phrase))
  return { concern, reason: concern ? 'pattern' : 'clear' }
}

