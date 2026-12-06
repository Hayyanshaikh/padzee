import { convertToModelMessages, streamText, type UIMessage } from 'ai'
import { z } from 'zod'
import { ANSWER_RULES, buildSystemPrompt, createGeminiModel, documentFieldsSchema } from '@/lib/document-chat'
import { getOwnerGeminiKey, missingKeyResponse, readOwnerToken } from '@/lib/owner-ai-settings'

export const maxDuration = 30

const MAX_HISTORY_MESSAGES = 12

const chatRequestSchema = documentFieldsSchema.extend({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), parts: z.array(z.object({ type: z.string() }).passthrough()) }).passthrough())
    .min(1)
    .max(30),
})

export async function POST(request: Request) {
  const ownerToken = readOwnerToken(request)
  if (!ownerToken) return Response.json({ error: 'Missing owner token.' }, { status: 401 })

  const parsed = chatRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Invalid request.' }, { status: 400 })

  const apiKey = await getOwnerGeminiKey(ownerToken)
  if (!apiKey) return missingKeyResponse()

  const { title, html, messages } = parsed.data
  const recentMessages = messages.slice(-MAX_HISTORY_MESSAGES) as Array<Omit<UIMessage, 'id'>>

  const result = streamText({
    model: createGeminiModel(apiKey),
    system: buildSystemPrompt(ANSWER_RULES, title, html),
    messages: await convertToModelMessages(recentMessages),
    maxOutputTokens: 1024,
    temperature: 0.2,
    providerOptions: { google: { thinkingConfig: { thinkingLevel: 'low' } } },
  })

  return result.toUIMessageStreamResponse()
}
