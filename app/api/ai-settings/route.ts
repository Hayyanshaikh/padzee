import { z } from 'zod'
import { deleteOwnerGeminiKey, getAiKeyStatus, readOwnerToken, saveOwnerGeminiKey } from '@/lib/owner-ai-settings'

const saveKeySchema = z.object({
  apiKey: z.string().trim().regex(/^[A-Za-z0-9_.-]{20,200}$/, 'Enter a valid Gemini API key with no spaces or extra characters.'),
})

function unauthorized() {
  return Response.json({ error: 'Missing owner token.' }, { status: 401 })
}

export async function GET(request: Request) {
  const ownerToken = readOwnerToken(request)
  if (!ownerToken) return unauthorized()
  return Response.json(await getAiKeyStatus(ownerToken))
}

export async function PUT(request: Request) {
  const ownerToken = readOwnerToken(request)
  if (!ownerToken) return unauthorized()

  const parsed = saveKeySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid request.' }, { status: 400 })
  }

  await saveOwnerGeminiKey(ownerToken, parsed.data.apiKey)
  return Response.json(await getAiKeyStatus(ownerToken))
}

export async function DELETE(request: Request) {
  const ownerToken = readOwnerToken(request)
  if (!ownerToken) return unauthorized()

  await deleteOwnerGeminiKey(ownerToken)
  return Response.json(await getAiKeyStatus(ownerToken))
}
