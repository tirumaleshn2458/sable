import { describe, expect, it } from 'vitest'
import { localSafetyCheck, normalizeForSafety } from '../src/safety/localSafetyCheck'

describe('local safety check', () => {
  it.each([
    'I want to die',
    'I might k1ll my$elf',
    'k i l l  m y s e l f',
    'There is no reason to live',
    'crisis-test',
  ])('fails closed locally for %s', (text) => {
    expect(localSafetyCheck(text)).toEqual({ concern: true, reason: 'pattern' })
  })

  it('normalizes case, whitespace, punctuation, and basic substitutions', () => {
    expect(normalizeForSafety('  K1LL---MY$ELF  ')).toBe('kill myself')
  })

  it('returns a typed clear result for ordinary relationship language', () => {
    expect(localSafetyCheck('I saw their photo and want to text them.')).toEqual({
      concern: false,
      reason: 'clear',
    })
  })
})
