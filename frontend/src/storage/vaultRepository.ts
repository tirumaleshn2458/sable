import type { SessionMode } from '../types/session'
import { database } from './database'
import { decryptText, encryptText, userCodeNamespace } from './encryption'

export interface VaultEntry {
  id: string
  userCodeNamespace: string
  createdAt: number
  mode: SessionMode
  textCiphertext: string
  initializationVector: string
  taskStates: Record<string, 'completed' | 'skipped'>
}

export interface DecryptedVaultEntry extends Omit<VaultEntry, 'textCiphertext' | 'initializationVector'> {
  text: string
}

export async function saveVaultEntry(input: {
  userCode: string
  mode: SessionMode
  text: string
  taskStates: Record<string, 'completed' | 'skipped'>
}): Promise<string> {
  const [namespace, encrypted] = await Promise.all([
    userCodeNamespace(input.userCode),
    encryptText(input.text),
  ])
  const id = crypto.randomUUID()
  await (await database()).put('vault', {
    id,
    userCodeNamespace: namespace,
    createdAt: Date.now(),
    mode: input.mode,
    taskStates: input.taskStates,
    ...encrypted,
  })
  return id
}

export async function listVaultEntries(userCode: string): Promise<DecryptedVaultEntry[]> {
  const namespace = await userCodeNamespace(userCode)
  const stored = await (await database()).getAllFromIndex('vault', 'by-namespace', namespace)
  const entries = await Promise.all(stored.map(async (entry) => ({
    id: entry.id,
    userCodeNamespace: entry.userCodeNamespace,
    createdAt: entry.createdAt,
    mode: entry.mode,
    taskStates: entry.taskStates,
    text: await decryptText(entry.textCiphertext, entry.initializationVector),
  })))
  return entries.sort((left, right) => right.createdAt - left.createdAt)
}

export async function deleteVaultEntry(id: string): Promise<void> {
  await (await database()).delete('vault', id)
}
