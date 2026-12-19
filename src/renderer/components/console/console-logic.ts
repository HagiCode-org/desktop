import type { UnknownAction } from '@reduxjs/toolkit'
import type { ConsoleOutputEvent, ConsoleViewName } from '../../../shared/console-types.js'

export type ConsoleKeyAction = { readonly type: 'submit' } | { readonly type: 'close' } | { readonly type: 'none' }

/**
 * Maps a key press in the overlay input to an action. Enter runs the line and Escape closes the console.
 * During IME composition Enter confirms the composed text, so it does nothing.
 */
export function consoleKeyAction(key: string, isComposing: boolean): ConsoleKeyAction {
  if (isComposing) {
    return { type: 'none' }
  }
  if (key === 'Enter') {
    return { type: 'submit' }
  }
  if (key === 'Escape') {
    return { type: 'close' }
  }
  return { type: 'none' }
}

export type ConsoleLineTone = 'input' | 'error' | 'result' | 'info'

/**
 * Tone of a scrollback line, from the prefix the main process writes: `> ` echoes input, `err ` is a failed
 * result, `ok  ` a successful one. Other lines (help rows) are informational.
 */
export function consoleLineTone(text: string): ConsoleLineTone {
  if (text.startsWith('> ')) {
    return 'input'
  }
  if (text.startsWith('err ')) {
    return 'error'
  }
  if (text.startsWith('ok  ')) {
    return 'result'
  }
  return 'info'
}

/** Store actions the console bridge needs. Passed in so this module stays free of store imports. */
export interface ConsoleBridgeActions {
  appendConsoleLines(lines: string[]): UnknownAction
  setOnboardingActive(active: boolean): UnknownAction
  switchView(view: ConsoleViewName): UnknownAction
}

/**
 * Applies one `console:output` event. Output lines go to the scrollback. A `guide-skipped` effect closes the
 * onboarding wizard, and a `switch-view` effect switches the view. Nothing else changes.
 */
export function applyConsoleOutput(event: ConsoleOutputEvent, dispatch: (action: UnknownAction) => unknown, actions: ConsoleBridgeActions): void {
  if (event.type === 'line') {
    dispatch(actions.appendConsoleLines([event.text]))
    return
  }
  switch (event.effect.type) {
    case 'guide-skipped':
      dispatch(actions.setOnboardingActive(false))
      return
    case 'switch-view':
      dispatch(actions.switchView(event.effect.view))
      return
  }
}
