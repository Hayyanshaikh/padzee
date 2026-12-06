import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import { Pool } from 'pg'
import { OWNER_TOKEN_HEADER, type AiKeyStatus } from '@/lib/ai-settings-client'

const OWNER_TOKEN_PATTERN = /^[A-Za-z0-9-]{16,128}$/
const globalForAiSettings = globalThis as typeof globalThis & { padzeeAiSettingsPool?: Pool }

function getPool() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is not configured.')
  globalForAiSettings.padzeeAiSettingsPool ??= new Pool({ connectionString, max: 5 })
  return globalForAiSettings.padzeeAiSettingsPool
}

function getSecret() {
  const secret = process.env.AI_KEY_ENCRYPTION_SECRET
  if (!secret) throw new Error('AI_KEY_ENCRYPTION_SECRET is not configured.')
  return secret
}

// Keyed hash: a database dump alone cannot be used to match owner tokens without the server secret.
function hashOwnerToken(ownerToken: string) {
  return createHmac('sha256', getSecret()).update(ownerToken).digest('hex')
}

function encryptApiKey(apiKey: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(getSecret()).digest(), iv)
  const encrypted = Buffer.concat([cipher.update(apiKey, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64url')).join('.')
}

function decryptApiKey(payload: string) {
  const [iv, tag, encrypted] = payload.split('.').map(part => Buffer.from(part, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', createHash('sha256').update(getSecret()).digest(), iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')
}

export function toKeyHint(apiKey: string) {
  return `…${apiKey.slice(-4)}`
}

export function readOwnerToken(request: Request) {
  const token = request.headers.get(OWNER_TOKEN_HEADER)
  return token && OWNER_TOKEN_PATTERN.test(token) ? token : null
}

export function missingKeyResponse() {
  return Response.json(
    { error: 'Add your Gemini API key in AI settings to use the assistant.', code: 'NO_API_KEY' },
    { status: 412 },
  )
}

export async function getAiKeyStatus(ownerToken: string): Promise<AiKeyStatus> {
  const { rows } = await getPool().query<{ key_hint: string; updated_at: Date }>(
    'SELECT key_hint, updated_at FROM owner_ai_settings WHERE owner_hash = $1',
    [hashOwnerToken(ownerToken)],
  )
  const row = rows[0]
  return row
    ? { configured: true, hint: row.key_hint, updatedAt: row.updated_at.toISOString() }
    : { configured: false, hint: null, updatedAt: null }
}

export async function getOwnerGeminiKey(ownerToken: string) {
  const { rows } = await getPool().query<{ gemini_key_ciphertext: string }>(
    'SELECT gemini_key_ciphertext FROM owner_ai_settings WHERE owner_hash = $1',
    [hashOwnerToken(ownerToken)],
  )
  return rows[0] ? decryptApiKey(rows[0].gemini_key_ciphertext) : null
}

export async function saveOwnerGeminiKey(ownerToken: string, apiKey: string) {
  await getPool().query(
    `INSERT INTO owner_ai_settings (owner_hash, gemini_key_ciphertext, key_hint, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (owner_hash) DO UPDATE SET
       gemini_key_ciphertext = EXCLUDED.gemini_key_ciphertext,
       key_hint = EXCLUDED.key_hint,
       updated_at = now()`,
    [hashOwnerToken(ownerToken), encryptApiKey(apiKey), toKeyHint(apiKey)],
  )
}

export async function deleteOwnerGeminiKey(ownerToken: string) {
  await getPool().query('DELETE FROM owner_ai_settings WHERE owner_hash = $1', [hashOwnerToken(ownerToken)])
}
