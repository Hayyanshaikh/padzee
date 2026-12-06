export type AiKeyStatus = { configured: boolean; hint: string | null; updatedAt: string | null }

export const OWNER_TOKEN_HEADER = 'x-owner-token'

export function aiKeyStatusKey(ownerToken: string | null) {
  return ownerToken ? (['ai-key-status', ownerToken] as const) : null
}

async function requestAiSettings(ownerToken: string, init: RequestInit): Promise<AiKeyStatus> {
  const response = await fetch('/api/ai-settings', {
    ...init,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', [OWNER_TOKEN_HEADER]: ownerToken },
  })
  const data = await response.json().catch(() => null) as (AiKeyStatus & { error?: string }) | null
  if (!response.ok || !data) throw new Error(data?.error ?? 'Could not reach AI settings. Please try again.')
  return data
}

export function fetchAiKeyStatus(key: readonly ['ai-key-status', string]) {
  return requestAiSettings(key[1], { method: 'GET' })
}

export function saveAiKey(ownerToken: string, apiKey: string) {
  return requestAiSettings(ownerToken, { method: 'PUT', body: JSON.stringify({ apiKey }) })
}

export function removeAiKey(ownerToken: string) {
  return requestAiSettings(ownerToken, { method: 'DELETE' })
}
