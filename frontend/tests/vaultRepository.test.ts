import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database, resetDatabaseForTests } from '../src/storage/database'
import { deleteVaultEntry, listVaultEntries, saveVaultEntry } from '../src/storage/vaultRepository'

const states = { interrupt: 'completed', process: 'skipped', act: 'completed' } as const

beforeEach(resetDatabaseForTests)
afterEach(resetDatabaseForTests)

describe('local encrypted vault', () => {
  it('encrypts text at rest and decrypts it for the matching code', async () => {
    const privateText = 'This sentence remains on this device.'
    await saveVaultEntry({
      userCode: '48271930',
      mode: 'want_to_text',
      text: privateText,
      taskStates: states,
    })
    const stored = await (await database()).getAll('vault')
    expect(stored).toHaveLength(1)
    expect(stored[0].textCiphertext).not.toContain(privateText)
    expect(stored[0].initializationVector).not.toBe('')
    const entries = await listVaultEntries('48271930')
    expect(entries[0].text).toBe(privateText)
  })

  it('isolates entries by a device-keyed code namespace', async () => {
    await saveVaultEntry({
      userCode: '48271930',
      mode: 'miss_them',
      text: 'First code only',
      taskStates: states,
    })
    expect(await listVaultEntries('48271930')).toHaveLength(1)
    expect(await listVaultEntries('11112222')).toHaveLength(0)
    const stored = await (await database()).getAll('vault')
    expect(stored[0].userCodeNamespace).not.toContain('48271930')
  })

  it('permanently deletes an entry', async () => {
    const id = await saveVaultEntry({
      userCode: '48271930',
      mode: 'something_else',
      text: 'Remove this',
      taskStates: states,
    })
    await deleteVaultEntry(id)
    expect(await listVaultEntries('48271930')).toEqual([])
  })
})
