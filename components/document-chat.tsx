'use client'

import { useState, type KeyboardEvent } from 'react'
import { useChat } from '@ai-sdk/react'
import type { UIMessage } from 'ai'
import useSWR from 'swr'
import ReactMarkdown from 'react-markdown'
import { LoaderCircle, Send, Sparkles, X } from 'lucide-react'
import { aiKeyStatusKey, fetchAiKeyStatus, OWNER_TOKEN_HEADER } from '@/lib/ai-settings-client'

type DocumentChatProps = {
  title: string
  ownerToken: string | null
  open: boolean
  disabled: boolean
  getDocumentHtml: () => string
  onClose: () => void
}

type TurnScope = { title: string; question?: string; answer?: string }

function messageText(message: UIMessage) {
  return message.parts.map(part => (part.type === 'text' ? part.text : '')).join('')
}

async function fetchSuggestions(ownerToken: string, html: string, scope: TurnScope): Promise<string[]> {
  if (!html.trim()) return []
  try {
    const response = await fetch('/api/chat/suggestions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', [OWNER_TOKEN_HEADER]: ownerToken },
      body: JSON.stringify({ ...scope, html }),
    })
    if (!response.ok) return []
    const data = await response.json() as { tags: string[] }
    return data.tags
  } catch {
    return []
  }
}

export function DocumentChat({ title, ownerToken, open, disabled, getDocumentHtml, onClose }: DocumentChatProps) {
  const { messages, sendMessage, status, error } = useChat()
  const [input, setInput] = useState('')
  const aiKeyStatus = useSWR(aiKeyStatusKey(ownerToken), fetchAiKeyStatus, { revalidateOnFocus: false })
  const hasKey = aiKeyStatus.data?.configured === true
  const inputDisabled = disabled || !hasKey || !ownerToken
  const busy = status === 'submitted' || status === 'streaming'

  const lastMessage = messages.at(-1)
  const previousMessage = messages.at(-2)
  const completedTurn = !busy && lastMessage?.role === 'assistant' && previousMessage?.role === 'user'
    ? { question: messageText(previousMessage), answer: messageText(lastMessage) }
    : null
  const suggestionScope: TurnScope | null = completedTurn
    ? { title, ...completedTurn }
    : null

  const { data: tags = [] } = useSWR(
    open && !busy && !inputDisabled && suggestionScope && ownerToken ? ['document-chat-tags', ownerToken, suggestionScope] as const : null,
    ([, token, scope]) => fetchSuggestions(token, getDocumentHtml(), scope),
    { revalidateOnFocus: false },
  )

  const ask = (question: string) => {
    const text = question.trim()
    if (!text || busy || inputDisabled || !ownerToken) return
    setInput('')
    void sendMessage(
      { text },
      { headers: { [OWNER_TOKEN_HEADER]: ownerToken }, body: { title, html: getDocumentHtml() } },
    )
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return
    event.preventDefault()
    ask(input)
  }

  return <aside className="ai-panel" aria-label="AI assistant" hidden={!open}>
    <header className="ai-panel-header">
      <div className="ai-panel-heading">
        <span className="ai-panel-title">Ask this note</span>
        <span className="ai-panel-subtitle">Answers come only from this document</span>
      </div>
      <button type="button" className="icon-button" aria-label="Close AI assistant" onClick={onClose}><X /></button>
    </header>
    <div className="ai-messages" role="log" aria-live="polite">
      {aiKeyStatus.data && !hasKey && <p className="ai-key-notice" role="status">Add your Gemini API key in AI settings (bottom left) before asking questions.</p>}
      {messages.length === 0 && <p className="ai-empty"><Sparkles size={14} aria-hidden="true" /> Ask a question about this note.</p>}
      {messages.map(message => <div key={message.id} className={`ai-message is-${message.role}`}>{message.role === 'assistant' ? <div className="ai-markdown"><ReactMarkdown>{messageText(message)}</ReactMarkdown></div> : <p>{messageText(message)}</p>}</div>)}
      {status === 'submitted' && <p className="ai-status" role="status"><LoaderCircle size={13} className="spin" aria-hidden="true" /> Thinking…</p>}
      {error && <p className="ai-error" role="alert">Could not get an answer. Please try again.</p>}
    </div>
    <div className="ai-composer">
      {tags.length > 0 && !busy && <div className="ai-tags" aria-label="Suggested questions">
        {tags.map(tag => <button key={tag} type="button" className="ai-tag" disabled={inputDisabled} onClick={() => ask(tag)}>{tag}</button>)}
      </div>}
      <form className="ai-input-row" onSubmit={event => { event.preventDefault(); ask(input) }}>
        <label className="sr-only" htmlFor="ai-question">Ask a question about this note</label>
        <textarea id="ai-question" className="ai-input" rows={1} value={input} disabled={inputDisabled} placeholder="Ask about this note…" onChange={event => setInput(event.target.value)} onKeyDown={handleKeyDown} />
        <button type="submit" className="ai-send" aria-label="Send question" disabled={inputDisabled || busy || !input.trim()}><Send size={15} /></button>
      </form>
    </div>
  </aside>
}
