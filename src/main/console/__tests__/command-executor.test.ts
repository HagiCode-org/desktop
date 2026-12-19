import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ConsoleCommand } from '../../../shared/console-types.js'
import { CONSOLE_HELP_COMMANDS, createCommandExecutor, type ConsoleExecutorAdapters, type ConsoleServiceResult } from '../command-executor.js'
import { findConsoleSetting } from '../default-settings.js'
import { parseCommand } from '../command-parser.js'

interface SettingsState {
  enabled: boolean
  retained: number
}

function createHarness(options: {
  alreadySkipped?: boolean
  skipFails?: boolean
  failSettingWrite?: 'enabled' | 'retained'
  startResult?: ConsoleServiceResult
} = {}) {
  const calls: string[] = []
  const settings: SettingsState = { enabled: false, retained: 9 }
  const skipped = { value: options.alreadySkipped === true }
  const adapters: ConsoleExecutorAdapters = {
    onboarding: {
      isSkipped: () => skipped.value,
      skip: async () => {
        calls.push('skip')
        if (options.skipFails) throw new Error('store write failed')
        skipped.value = true
      },
    },
    webService: {
      start: async () => {
        calls.push('start')
        return options.startResult ?? { ok: true }
      },
      stop: async () => {
        calls.push('stop')
        return true
      },
      restart: async () => {
        calls.push('restart')
        return true
      },
    },
    settings: {
      setVersionAutoUpdateEnabled: (enabled) => {
        if (options.failSettingWrite === 'enabled') throw new Error('write refused')
        calls.push('set enabled')
        settings.enabled = enabled
      },
      setRetainedArchiveCount: (count) => {
        if (options.failSettingWrite === 'retained') throw new Error('write refused')
        calls.push('set retained')
        settings.retained = count
      },
    },
  }
  const execute = createCommandExecutor(adapters)
  return { execute: (command: ConsoleCommand) => execute(command), calls, settings, skipped }
}

function commandOf(line: string): ConsoleCommand {
  const parsed = parseCommand(line)
  if (!parsed.ok) throw new Error(`fixture line did not parse: ${line}`)
  return parsed.command
}

describe('command executor', () => {
  it('guide skip marks the guide skipped and asks the renderer to close it', async () => {
    const harness = createHarness()
    const result = await harness.execute(commandOf('guide skip'))

    assert.equal(result.ok, true)
    assert.equal(harness.skipped.value, true)
    assert.deepEqual(result.effects, [{ type: 'guide-skipped' }])
  })

  it('guide skip reports an already skipped guide and leaves the stored state unchanged', async () => {
    const harness = createHarness({ alreadySkipped: true })
    const result = await harness.execute(commandOf('guide skip'))

    assert.equal(result.ok, true)
    assert.match(result.message, /already skipped/)
    assert.deepEqual(harness.calls, [])
  })

  it('defaults load applies every allow-listed key and reports the count', async () => {
    const harness = createHarness()
    const result = await harness.execute(commandOf('defaults load'))

    assert.equal(result.ok, true)
    assert.match(result.message, /\(2 keys\)/)
    assert.deepEqual(harness.settings, { enabled: true, retained: 5 })
  })

  it('defaults load stops at a partial failure, names the key and lists the applied keys', async () => {
    const harness = createHarness({ failSettingWrite: 'retained' })
    const result = await harness.execute(commandOf('defaults load'))

    assert.equal(result.ok, false)
    assert.match(result.message, /failed at versionAutoUpdate\.retainedArchiveCount/)
    assert.match(result.message, /applied: versionAutoUpdate\.enabled/)
    assert.equal(harness.settings.enabled, true)
    assert.equal(harness.settings.retained, 9)
  })

  it('setup fast runs guide skip then defaults load', async () => {
    const harness = createHarness()
    const result = await harness.execute(commandOf('setup fast'))

    assert.equal(result.ok, true)
    assert.equal(harness.skipped.value, true)
    assert.equal(harness.settings.retained, 5)
    assert.deepEqual(result.effects, [{ type: 'guide-skipped' }])
  })

  it('setup fast stops at the first failure and does not load defaults', async () => {
    const harness = createHarness({ skipFails: true })
    const result = await harness.execute(commandOf('setup fast'))

    assert.equal(result.ok, false)
    assert.match(result.message, /setup fast stopped: guide skip failed/)
    assert.equal(harness.calls.some((call) => call.startsWith('set ')), false)
    assert.equal(harness.settings.retained, 9)
  })

  it('service start without an installed version starts nothing and reports it', async () => {
    const harness = createHarness({ startResult: { ok: false, message: 'no version is available; install and activate a version first' } })
    const result = await harness.execute(commandOf('service start'))

    assert.equal(result.ok, false)
    assert.match(result.message, /no version is available/)
  })

  it('view with an unknown name changes nothing and lists the valid names', async () => {
    const harness = createHarness()
    const result = await harness.execute(commandOf('view nowhere'))

    assert.equal(result.ok, false)
    assert.match(result.message, /valid views: system, web/)
    assert.deepEqual(result.effects, [])
  })

  it('view with a known name asks the renderer to switch', async () => {
    const harness = createHarness()
    const result = await harness.execute(commandOf('view settings'))

    assert.deepEqual(result.effects, [{ type: 'switch-view', view: 'settings' }])
  })

  it('set changes an allow-listed key and rejects unknown keys and invalid values without changing anything', async () => {
    const harness = createHarness()

    const valid = await harness.execute(commandOf('set versionAutoUpdate.enabled=on'))
    assert.equal(valid.ok, true)
    assert.equal(harness.settings.enabled, true)
    assert.equal(valid.message, 'versionAutoUpdate.enabled set to on')

    const count = await harness.execute(commandOf('set versionAutoUpdate.retainedArchiveCount=12'))
    assert.equal(count.ok, true)
    assert.equal(harness.settings.retained, 12)

    const unknown = await harness.execute(commandOf('set locale=zzz'))
    assert.equal(unknown.ok, false)
    assert.match(unknown.message, /allowed: versionAutoUpdate\.enabled, versionAutoUpdate\.retainedArchiveCount/)

    const invalidBoolean = await harness.execute(commandOf('set versionAutoUpdate.enabled=maybe'))
    assert.equal(invalidBoolean.ok, false)
    assert.match(invalidBoolean.message, /allowed: on, off/)
    assert.equal(harness.settings.enabled, true)

    const invalidCount = await harness.execute(commandOf('set versionAutoUpdate.retainedArchiveCount=0'))
    assert.equal(invalidCount.ok, false)
    assert.equal(harness.settings.retained, 12)
  })

  it('help lists every documented command and every allowed setting key', async () => {
    const harness = createHarness()
    const result = await harness.execute(commandOf('help'))

    for (const entry of CONSOLE_HELP_COMMANDS) {
      assert.ok(result.message.includes(entry.usage), `help output is missing "${entry.usage}"`)
    }
    for (const key of ['versionAutoUpdate.enabled', 'versionAutoUpdate.retainedArchiveCount']) {
      assert.ok(result.message.includes(key), `help output is missing setting "${key}"`)
    }
  })

  it('allow-list lookup matches keys case-insensitively and rejects anything else', () => {
    assert.equal(findConsoleSetting('VERSIONAUTOUPDATE.ENABLED')?.key, 'versionAutoUpdate.enabled')
    assert.equal(findConsoleSetting('apiKey'), undefined)
    assert.equal(findConsoleSetting('language'), undefined)
    assert.equal(findConsoleSetting('minimizeToTray'), undefined)
  })
})
