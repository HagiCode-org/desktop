import type { BrowserWindow } from 'electron'
import { createConsoleWindowSender, registerConsoleHandlers } from '../ipc/handlers/consoleHandlers.js'
import { createCommandExecutor, type ConsoleOnboardingPort, type ConsoleWebServicePort } from './command-executor.js'
import { ConsoleManager, type ConsoleCommandAppliedEvent, type ConsoleLogger, type GlobalShortcutPort } from './console-manager.js'
import { OverlayTransport } from './console-transport.js'
import type { ConsoleSettingsPort } from './default-settings.js'

export interface KeyboardConsoleDeps {
  /** Electron's `globalShortcut`, passed in so this module does not import Electron. */
  shortcut: GlobalShortcutPort
  /** Returns the current main window at send time, so a recreated window keeps receiving output. */
  getWindow: () => BrowserWindow | null
  onboarding: ConsoleOnboardingPort
  webService: ConsoleWebServicePort
  settings: ConsoleSettingsPort
  trackCommand?: (event: ConsoleCommandAppliedEvent) => void
  logger?: ConsoleLogger
}

/**
 * Builds the console from the main-process services and starts it: overlay transport, executor, manager,
 * IPC handlers and the global hotkey. The console stays hidden until the hotkey is pressed.
 */
export async function startKeyboardConsole(deps: KeyboardConsoleDeps): Promise<ConsoleManager> {
  const sender = createConsoleWindowSender(deps.getWindow)
  const overlay = new OverlayTransport({ sink: (line) => sender.sendLine(line) })
  const execute = createCommandExecutor({
    onboarding: deps.onboarding,
    webService: deps.webService,
    settings: deps.settings,
  })

  const manager = new ConsoleManager({
    shortcut: deps.shortcut,
    overlay,
    execute,
    emitVisibility: (visible) => sender.sendVisibility(visible),
    emitEffect: (effect) => sender.sendEffect(effect),
    onCommandApplied: deps.trackCommand,
    logger: deps.logger,
  })

  registerConsoleHandlers({ manager })
  await manager.start()
  return manager
}
