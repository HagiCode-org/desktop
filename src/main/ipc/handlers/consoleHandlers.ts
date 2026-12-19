import type { BrowserWindow } from 'electron'
import { electron } from '../../../electron-api.js'
import { CONSOLE_CHANNELS, type ConsoleEffect, type ConsoleOutputEvent, type ConsoleResult, type ConsoleState, type ConsoleVisibilityEvent } from '../../../shared/console-types.js'
import type { ConsoleManager } from '../../console/console-manager.js'

/** The part of `ipcMain` the console handlers use. Injected in tests; defaults to Electron's `ipcMain`. */
export interface ConsoleIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void
}

export interface ConsoleHandlerDeps {
  manager: ConsoleManager
  ipcMain?: ConsoleIpcMain
}

/** Registers `console:submit` (runs one overlay line and returns its result) and `console:get-state`. */
export function registerConsoleHandlers(deps: ConsoleHandlerDeps): void {
  const ipc: ConsoleIpcMain = deps.ipcMain ?? (electron.ipcMain as unknown as ConsoleIpcMain)

  ipc.handle(CONSOLE_CHANNELS.submit, async (_event, line: unknown): Promise<{ success: true; result: ConsoleResult | null } | { success: false; error: string }> => {
    if (typeof line !== 'string') {
      return { success: false, error: 'console line must be a string' }
    }
    try {
      return { success: true, result: await deps.manager.submitFromOverlay(line) }
    } catch (error) {
      return { success: false, error: error instanceof Error ? error.message : String(error) }
    }
  })

  ipc.handle(CONSOLE_CHANNELS.getState, async (): Promise<ConsoleState> => deps.manager.getState())
}

export interface ConsoleWindowSender {
  sendLine(text: string): void
  sendEffect(effect: ConsoleEffect): void
  sendVisibility(visible: boolean): void
}

/**
 * Sends console output and visibility to the current main window. The window is looked up at send time,
 * so a window recreated on `activate` keeps receiving events. Nothing is sent when no live window exists.
 */
export function createConsoleWindowSender(getWindow: () => BrowserWindow | null): ConsoleWindowSender {
  const send = (channel: string, payload: ConsoleOutputEvent | ConsoleVisibilityEvent): void => {
    const window = getWindow()
    if (!window || (typeof window.isDestroyed === 'function' && window.isDestroyed())) {
      return
    }
    window.webContents.send(channel, payload)
  }

  return {
    sendLine: (text) => send(CONSOLE_CHANNELS.output, { type: 'line', text }),
    sendEffect: (effect) => send(CONSOLE_CHANNELS.output, { type: 'effect', effect }),
    sendVisibility: (visible) => send(CONSOLE_CHANNELS.visibility, { visible }),
  }
}
