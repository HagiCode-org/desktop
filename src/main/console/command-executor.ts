import { CONSOLE_VIEW_NAMES, type ConsoleCommand, type ConsoleEffect, type ConsoleResult } from '../../shared/console-types.js'
import { CONSOLE_SETTINGS, findConsoleSetting, type ConsoleSettingsPort } from './default-settings.js'

/** Onboarding state the executor needs. Implemented over `OnboardingManager` in the main process. */
export interface ConsoleOnboardingPort {
  isSkipped(): boolean
  skip(): Promise<void>
}

export type ConsoleServiceResult = { readonly ok: true } | { readonly ok: false; readonly message: string }

/** Web service lifecycle, implemented over the same functions the regular IPC handlers use. */
export interface ConsoleWebServicePort {
  start(): Promise<ConsoleServiceResult>
  stop(): Promise<boolean>
  restart(): Promise<boolean>
}

export interface ConsoleExecutorAdapters {
  onboarding: ConsoleOnboardingPort
  webService: ConsoleWebServicePort
  settings: ConsoleSettingsPort
}

/** Help text, one entry per command. The help output and the documentation are checked against this list. */
export const CONSOLE_HELP_COMMANDS: readonly { readonly usage: string; readonly description: string }[] = [
  { usage: 'guide skip', description: 'mark the onboarding guide as skipped and close it' },
  { usage: 'defaults load', description: 'apply the default settings set' },
  { usage: 'setup fast', description: 'guide skip, then defaults load; stops at the first failure' },
  { usage: 'service start', description: 'start the web service with the active version' },
  { usage: 'service stop', description: 'stop the web service' },
  { usage: 'service restart', description: 'restart the web service' },
  { usage: 'set <key>=<value>', description: 'change one allow-listed setting' },
  { usage: 'view <name>', description: 'switch to a view' },
  { usage: 'help', description: 'show this list (also "?")' },
  { usage: 'close', description: 'hide the console' },
]

const ok = (message: string, effects: readonly ConsoleEffect[] = []): ConsoleResult => ({ ok: true, message, effects })
const err = (message: string, effects: readonly ConsoleEffect[] = []): ConsoleResult => ({ ok: false, message, effects })

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Creates the executor. It never imports Electron: every effect on the app goes through the injected adapters,
 * and renderer-side effects are returned as data.
 */
export function createCommandExecutor(adapters: ConsoleExecutorAdapters): (command: ConsoleCommand) => Promise<ConsoleResult> {
  async function guideSkip(): Promise<ConsoleResult> {
    const effects: ConsoleEffect[] = [{ type: 'guide-skipped' }]
    if (adapters.onboarding.isSkipped()) {
      return ok('guide already skipped', effects)
    }
    try {
      await adapters.onboarding.skip()
    } catch (error) {
      return err(`guide skip failed: ${errorText(error)}`)
    }
    return ok('guide skipped', effects)
  }

  function defaultsLoad(): ConsoleResult {
    const applied: string[] = []
    for (const setting of CONSOLE_SETTINGS) {
      const appliedText = () => (applied.length > 0 ? applied.join(', ') : 'none')
      try {
        const result = setting.apply(adapters.settings, setting.defaultRaw)
        if (!result.ok) {
          return err(`defaults load failed at ${setting.key}: default is not valid (applied: ${appliedText()})`)
        }
      } catch (error) {
        return err(`defaults load failed at ${setting.key}: ${errorText(error)} (applied: ${appliedText()})`)
      }
      applied.push(setting.key)
    }
    return ok(`default settings loaded (${applied.length} keys)`)
  }

  async function setupFast(): Promise<ConsoleResult> {
    const skip = await guideSkip()
    if (!skip.ok) {
      return err(`setup fast stopped: ${skip.message}`, skip.effects)
    }
    const defaults = defaultsLoad()
    if (!defaults.ok) {
      return err(`setup fast stopped: ${defaults.message}`, skip.effects)
    }
    return ok(`setup fast done: ${skip.message}; ${defaults.message}`, skip.effects)
  }

  async function serviceCommand(action: 'start' | 'stop' | 'restart'): Promise<ConsoleResult> {
    if (action === 'start') {
      const result = await adapters.webService.start()
      return result.ok ? ok('web service starting') : err(result.message)
    }
    const changed = action === 'stop' ? await adapters.webService.stop() : await adapters.webService.restart()
    return changed ? ok(`web service ${action === 'stop' ? 'stopped' : 'restarted'}`) : err(`web service ${action} failed`)
  }

  function setValue(key: string, value: string): ConsoleResult {
    const setting = findConsoleSetting(key)
    if (!setting) {
      return err(`unknown setting "${key}" (allowed: ${CONSOLE_SETTINGS.map((item) => item.key).join(', ')})`)
    }
    const result = setting.apply(adapters.settings, value)
    if (!result.ok) {
      return err(`invalid value "${value}" for ${setting.key} (allowed: ${result.allowed})`)
    }
    return ok(`${setting.key} set to ${result.applied}`)
  }

  function viewCommand(view: string): ConsoleResult {
    const known = (CONSOLE_VIEW_NAMES as readonly string[]).includes(view)
    if (!known) {
      return err(`unknown view "${view}" (valid views: ${CONSOLE_VIEW_NAMES.join(', ')})`)
    }
    return ok(`switched to ${view}`, [{ type: 'switch-view', view: view as (typeof CONSOLE_VIEW_NAMES)[number] }])
  }

  function helpText(): string {
    const commandLines = CONSOLE_HELP_COMMANDS.map((entry) => `${entry.usage.padEnd(22)} ${entry.description}`)
    const settingLines = CONSOLE_SETTINGS.map((setting) => `  ${setting.key} (${setting.allowed}): ${setting.description}`)
    return [...commandLines, 'settings:', ...settingLines].join('\n')
  }

  return async (command) => {
    switch (command.word) {
      case 'guide skip':
        return guideSkip()
      case 'defaults load':
        return defaultsLoad()
      case 'setup fast':
        return setupFast()
      case 'service start':
      case 'service stop':
      case 'service restart':
        return serviceCommand(command.action)
      case 'set':
        return setValue(command.key, command.value)
      case 'view':
        return viewCommand(command.view)
      case 'help':
        return ok(helpText())
      case 'close':
        return ok('console closed')
    }
  }
}
