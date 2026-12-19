import { deleteDB, openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { VaultEntry } from './vaultRepository'

interface SableDatabase extends DBSchema {
  vault: {
    key: string
    value: VaultEntry
    indexes: { 'by-namespace': string }
  }
  device: {
    key: string
    value: { name: string; value: string }
  }
}

let databasePromise: Promise<IDBPDatabase<SableDatabase>> | null = null

export function database(): Promise<IDBPDatabase<SableDatabase>> {
  if (!databasePromise) {
    databasePromise = openDB<SableDatabase>('sable-local', 1, {
      upgrade(db) {
        const vault = db.createObjectStore('vault', { keyPath: 'id' })
        vault.createIndex('by-namespace', 'userCodeNamespace')
        db.createObjectStore('device', { keyPath: 'name' })
      },
    })
  }
  return databasePromise
}

export async function resetDatabaseForTests(): Promise<void> {
  if (databasePromise) (await databasePromise).close()
  databasePromise = null
  await deleteDB('sable-local')
}
