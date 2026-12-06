import { generateText, Output } from 'ai'
import { z } from 'zod'
import { buildSystemPrompt, createGeminiModel, documentFieldsSchema, SUGGESTION_RULES } from '@/lib/document-chat'
import { getOwnerGeminiKey, missingKeyResponse, readOwnerToken } from '@/lib/owner-ai-settings'

const suggestionRequestSchema = documentFieldsSchema.extend({
  question: z.string().max(1000).optional(),
  answer: z.string().max(4000).optional(),
})

const suggestionSchema = z.object({
  tags: z.array(z.string().max(40)).max(3),
})

export async function POST(request: Request) {
  const ownerToken = readOwnerToken(request)
  if (!ownerToken) return Response.json({ error: 'Missing owner token.' }, { status: 401 })

  const parsed = suggestionRequestSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Invalid request.' }, { status: 400 })

  const apiKey = await getOwnerGeminiKey(ownerToken)
  if (!apiKey) return missingKeyResponse()

  const { title, html, question, answer } = parsed.data
  const exchange = question && answer
    ? `<latest_exchange>\nQuestion: ${question}\nAnswer: ${answer}\n</latest_exchange>`
    : 'No exchange yet. Cover the main topics of the document.'

  const { output } = await generateText({
    model: createGeminiModel(apiKey),
    output: Output.object({ schema: suggestionSchema }),
    system: buildSystemPrompt(SUGGESTION_RULES, title, html),
    prompt: exchange,
    maxOutputTokens: 1024,
    temperature: 0.4,
    providerOptions: { google: { thinkingConfig: { thinkingLevel: 'low' } } },
  })

  return Response.json({ tags: output.tags.map(tag => tag.trim()).filter(Boolean).slice(0, 3) })
}
