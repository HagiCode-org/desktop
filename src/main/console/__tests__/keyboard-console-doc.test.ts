import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import type { ConsoleCommand } from '../../../shared/console-types.js'
import { CONSOLE_HELP_COMMANDS, createCommandExecutor, type ConsoleExecutorAdapters } from '../command-executor.js'
import { CONSOLE_SETTINGS } from '../default-settings.js'
import { DEFAULT_CONSOLE_ACCELERATOR } from '../console-manager.js'

const doc = readFileSync(new URL('../../../../docs/keyboard-console.md', import.meta.url), 'utf8')

const adapters: ConsoleExecutorAdapters = {
  onboarding: { isSkipped: () => false, skip: async () => undefined },
  webService: {
    start: async () => ({ ok: true }),
    stop: async () => true,
    restart: async () => true,
  },
  settings: {
    setVersionAutoUpdateEnabled: () => undefined,
    setRetainedArchiveCount: () => undefined,
  },
}

describe('keyboard console documentation', () => {
  it('documents every command in the help output', async () => {
    const execute = createCommandExecutor(adapters)
    const help = await execute({ word: 'help' } as ConsoleCommand)
    assert.equal(help.ok, true)
    for (const entry of CONSOLE_HELP_COMMANDS) {
      assert.ok(help.message.includes(entry.usage), `help output lacks "${entry.usage}"`)
      assert.ok(doc.includes(`\`${entry.usage}\``), `docs/keyboard-console.md lacks "${entry.usage}"`)
    }
  })

  it('documents every allow-listed setting key with its default', () => {
    for (const setting of CONSOLE_SETTINGS) {
      assert.ok(doc.includes(`\`${setting.key}\``), `docs lack setting key "${setting.key}"`)
      assert.ok(doc.includes(`\`${setting.defaultRaw}\``), `docs lack default "${setting.defaultRaw}" for ${setting.key}`)
    }
  })

  it('documents the default hotkey', () => {
    assert.ok(doc.includes('`CommandOrControl+Alt+Shift+K`'))
    assert.equal(DEFAULT_CONSOLE_ACCELERATOR, 'CommandOrControl+Alt+Shift+K')
  })
})
