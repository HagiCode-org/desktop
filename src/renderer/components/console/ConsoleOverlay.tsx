import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSelector } from 'react-redux'
import type { RootState } from '../../store'
import { Button } from '../ui/button'
import { consoleKeyAction, consoleLineTone, type ConsoleLineTone } from './console-logic'

const TONE_CLASS: Record<ConsoleLineTone, string> = {
  input: 'font-medium text-foreground',
  error: 'text-destructive',
  result: 'text-foreground',
  info: 'text-muted-foreground',
}

/**
 * The keyboard console overlay. It shows the scrollback and an input line above every view. The main process
 * owns the state and the HID transport; this component only displays the state and forwards typed lines.
 */
export function ConsoleOverlay() {
  const { t } = useTranslation('console')
  const visible = useSelector((state: RootState) => state.console.visible)
  const lines = useSelector((state: RootState) => state.console.lines)
  const transportStatus = useSelector((state: RootState) => state.console.transportStatus)
  const [draft, setDraft] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(null)

  // Focus the input line when the console opens, and return focus to the previous element when it closes.
  useEffect(() => {
    if (!visible) {
      return
    }
    returnFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    inputRef.current?.focus()
    return () => {
      returnFocusRef.current?.focus()
      returnFocusRef.current = null
    }
  }, [visible])

  // Keep the newest line in view.
  useEffect(() => {
    const node = scrollRef.current
    if (node) {
      node.scrollTop = node.scrollHeight
    }
  }, [lines.length, visible])

  if (!visible) {
    return null
  }

  const hidStatus = transportStatus.hid ?? 'unavailable'

  const submit = () => {
    void window.electronAPI.consoleSubmit(draft)
    setDraft('')
  }

  const close = () => {
    void window.electronAPI.consoleSubmit('close')
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const action = consoleKeyAction(event.key, event.nativeEvent.isComposing)
    if (action.type === 'submit') {
      event.preventDefault()
      submit()
    } else if (action.type === 'close') {
      event.preventDefault()
      close()
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center bg-foreground/20 p-6 pt-16">
      <div role="dialog" aria-label={t('title')} className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-lg">
        <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <h2 className="text-sm font-medium text-foreground">{t('title')}</h2>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>
              {t('hid.label')}: {t(`hid.${hidStatus}`)}
            </span>
            <button
              type="button"
              onClick={close}
              aria-label={t('close')}
              className="rounded-md px-2 py-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              ×
            </button>
          </div>
        </header>

        <div ref={scrollRef} role="log" aria-live="polite" className="h-64 overflow-y-auto px-4 py-3 font-mono text-xs leading-5">
          {lines.length === 0 ? (
            <p className="text-muted-foreground">{t('empty')}</p>
          ) : (
            lines.map((line, index) => (
              <div key={index} className={`whitespace-pre-wrap break-words ${TONE_CLASS[consoleLineTone(line)]}`}>
                {line}
              </div>
            ))
          )}
        </div>

        <div className="border-t border-border p-3">
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              value={draft}
              onChange={(event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              aria-label={t('input')}
              placeholder={t('placeholder')}
              spellCheck={false}
              autoComplete="off"
              className="min-w-0 flex-1 rounded-xl border border-input bg-background px-3 py-2 font-mono text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button type="button" onClick={submit}>
              {t('run')}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t('hint')}</p>
        </div>
      </div>
    </div>
  )
}

export default ConsoleOverlay
