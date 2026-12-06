'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { KeyRound, LoaderCircle, X } from 'lucide-react'
import { aiKeyStatusKey, fetchAiKeyStatus, removeAiKey, saveAiKey, type AiKeyStatus } from '@/lib/ai-settings-client'

type AiSettingsDialogProps = {
  ownerToken: string
  onClose: () => void
}

export function AiSettingsDialog({ ownerToken, onClose }: AiSettingsDialogProps) {
  const { mutate } = useSWRConfig()
  const statusKey = aiKeyStatusKey(ownerToken)
  const { data: status, isLoading } = useSWR(statusKey, fetchAiKeyStatus, { revalidateOnFocus: false })
  const [apiKey, setApiKey] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const configured = status?.configured === true

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !pending) onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose, pending])

  const runChange = async (change: () => Promise<AiKeyStatus>) => {
    setPending(true)
    setError('')
    try {
      const next = await change()
      await mutate(statusKey, next, { revalidate: false })
      setApiKey('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not update the key. Please try again.')
    } finally {
      setPending(false)
    }
  }

  const submitKey = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = apiKey.trim()
    if (!trimmed) {
      setError('Paste your Gemini API key first.')
      return
    }
    void runChange(() => saveAiKey(ownerToken, trimmed))
  }

  const removeKey = () => {
    void runChange(() => removeAiKey(ownerToken))
  }

  return <div className="modal-backdrop" role="presentation" onClick={event => { if (event.target === event.currentTarget && !pending) onClose() }}>
    <section className="share-modal ai-settings-modal" role="dialog" aria-modal="true" aria-labelledby="ai-settings-title">
      <button type="button" className="icon-button modal-close" aria-label="Close AI settings" disabled={pending} onClick={onClose}><X /></button>
      <span className="share-modal-icon"><KeyRound size={18} /></span>
      <h2 id="ai-settings-title">AI settings</h2>
      <p>Your Gemini key is encrypted on the server and used only for your own notes. It is never shown again after saving.</p>

      <div className="ai-key-status" role="status">
        {isLoading ? 'Checking your key…' : configured ? `Key saved (${status?.hint})` : 'No key saved yet. Add one to use the AI assistant.'}
      </div>

      <ol className="ai-settings-steps">
        <li>Open <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener noreferrer">Google AI Studio</a> and sign in with your Google account.</li>
        <li>Click &quot;Create API key&quot; and choose a Google Cloud project.</li>
        <li>Copy the key exactly as shown, without extra spaces.</li>
        <li>Paste it below and save it here.</li>
      </ol>

      <form className="ai-settings-form" onSubmit={submitKey}>
        <label htmlFor="gemini-api-key">Gemini API key</label>
        <input
          id="gemini-api-key"
          ref={inputRef}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={apiKey}
          placeholder={configured ? 'Paste a new key to update' : 'Paste your Gemini API key'}
          disabled={pending}
          onChange={event => setApiKey(event.target.value)}
        />
        {error && <p className="ai-settings-error" role="alert">{error}</p>}
        <div className="ai-settings-actions">
          <button type="submit" className="primary-button" disabled={pending || isLoading || !apiKey.trim()}>
            {pending && <LoaderCircle size={14} className="spin" aria-hidden="true" />}
            {configured ? 'Update key' : 'Save key'}
          </button>
          {configured && <button type="button" className="ai-remove-button" disabled={pending} onClick={removeKey}>Remove key</button>}
        </div>
      </form>
    </section>
  </div>
}
