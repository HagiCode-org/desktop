/**
 * The console's allow-list of settings. A key is settable and loadable by `defaults load` only when it is
 * in this table, and `help` is generated from it. Secrets, paths and package sources are not listed.
 *
 * Every key is backed by a control on the settings page (`VersionUpdateSettings`) and is read live by the
 * main process (`VersionUpdateManager` reads the config on each check), so `set` takes effect immediately.
 * Language, theme and the interface opening method are not in this first version: they need renderer-side
 * refresh or have no default value to load.
 */

export type ConsoleSettingKey = 'versionAutoUpdate.enabled' | 'versionAutoUpdate.retainedArchiveCount'

/** The only config writes the allow-list uses. The main process implements it over `ConfigManager`. */
export interface ConsoleSettingsPort {
  setVersionAutoUpdateEnabled(enabled: boolean): void
  setRetainedArchiveCount(count: number): void
}

/** `ok` carries the text that was applied; `allowed` describes the accepted values for an invalid input. */
export type ConsoleSettingResult = { readonly ok: true; readonly applied: string } | { readonly ok: false; readonly allowed: string }

export interface ConsoleSettingDefinition {
  readonly key: ConsoleSettingKey
  /** One-line description shown by `help`. */
  readonly description: string
  /** Accepted values, shown when a value is rejected and by `help`. */
  readonly allowed: string
  /** Raw text applied by `defaults load`. Matches the config default. */
  readonly defaultRaw: string
  /** Validates the raw text and writes it through the port. A failing port write throws. */
  apply(port: ConsoleSettingsPort, raw: string): ConsoleSettingResult
}

const TRUE_VALUES: readonly string[] = ['on', 'true']
const FALSE_VALUES: readonly string[] = ['off', 'false']
const POSITIVE_INTEGER = /^\d+$/

const ENABLED_ALLOWED = 'on, off'
const RETAINED_ALLOWED = 'a whole number of at least 1'

export const CONSOLE_SETTINGS: readonly ConsoleSettingDefinition[] = [
  {
    key: 'versionAutoUpdate.enabled',
    description: 'download new versions in the background',
    allowed: ENABLED_ALLOWED,
    defaultRaw: 'on',
    apply(port, raw) {
      const normalized = raw.trim().toLowerCase()
      if (TRUE_VALUES.includes(normalized)) {
        port.setVersionAutoUpdateEnabled(true)
        return { ok: true, applied: 'on' }
      }
      if (FALSE_VALUES.includes(normalized)) {
        port.setVersionAutoUpdateEnabled(false)
        return { ok: true, applied: 'off' }
      }
      return { ok: false, allowed: ENABLED_ALLOWED }
    },
  },
  {
    key: 'versionAutoUpdate.retainedArchiveCount',
    description: 'number of downloaded version archives to keep',
    allowed: RETAINED_ALLOWED,
    defaultRaw: '5',
    apply(port, raw) {
      const trimmed = raw.trim()
      const count = Number.parseInt(trimmed, 10)
      if (!POSITIVE_INTEGER.test(trimmed) || count < 1) {
        return { ok: false, allowed: RETAINED_ALLOWED }
      }
      port.setRetainedArchiveCount(count)
      return { ok: true, applied: String(count) }
    },
  },
]

/** Finds an allow-listed setting. Keys match case-insensitively; anything else returns undefined. */
export function findConsoleSetting(key: string): ConsoleSettingDefinition | undefined {
  const normalized = key.trim().toLowerCase()
  return CONSOLE_SETTINGS.find((setting) => setting.key.toLowerCase() === normalized)
}
