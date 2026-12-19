import { database } from './database'

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  bytes.forEach((byte) => { binary += String.fromCharCode(byte) })
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

async function secret(name: string): Promise<Uint8Array<ArrayBuffer>> {
  const db = await database()
  const existing = await db.get('device', name)
  if (existing) return fromBase64(existing.value)
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  await db.put('device', { name, value: toBase64(bytes) })
  return bytes
}

export async function userCodeNamespace(code: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    await secret('namespace-key'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(code))
  return toBase64(new Uint8Array(digest))
}

export async function encryptText(text: string): Promise<{
  textCiphertext: string
  initializationVector: string
}> {
  const key = await crypto.subtle.importKey('raw', await secret('vault-key'), 'AES-GCM', false, ['encrypt'])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(text),
  )
  return {
    textCiphertext: toBase64(new Uint8Array(ciphertext)),
    initializationVector: toBase64(iv),
  }
}

export async function decryptText(ciphertext: string, initializationVector: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', await secret('vault-key'), 'AES-GCM', false, ['decrypt'])
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(initializationVector) },
    key,
    fromBase64(ciphertext),
  )
  return new TextDecoder().decode(plaintext)
}

