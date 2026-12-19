import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { describeParseError, parseCommand } from '../command-parser.js'

describe('parseCommand', () => {
  it('parses every command of the closed vocabulary', () => {
    assert.deepEqual(parseCommand('guide skip'), { ok: true, command: { word: 'guide skip' } })
    assert.deepEqual(parseCommand('defaults load'), { ok: true, command: { word: 'defaults load' } })
    assert.deepEqual(parseCommand('setup fast'), { ok: true, command: { word: 'setup fast' } })
    assert.deepEqual(parseCommand('service start'), { ok: true, command: { word: 'service start', action: 'start' } })
    assert.deepEqual(parseCommand('service stop'), { ok: true, command: { word: 'service stop', action: 'stop' } })
    assert.deepEqual(parseCommand('service restart'), { ok: true, command: { word: 'service restart', action: 'restart' } })
    assert.deepEqual(parseCommand('set minimizeToTray=off'), { ok: true, command: { word: 'set', key: 'minimizeToTray', value: 'off' } })
    assert.deepEqual(parseCommand('view settings'), { ok: true, command: { word: 'view', view: 'settings' } })
    assert.deepEqual(parseCommand('help'), { ok: true, command: { word: 'help' } })
    assert.deepEqual(parseCommand('close'), { ok: true, command: { word: 'close' } })
  })

  it('ignores surrounding whitespace and letter case of command words', () => {
    assert.deepEqual(parseCommand('  Service Start '), { ok: true, command: { word: 'service start', action: 'start' } })
    assert.deepEqual(parseCommand('GUIDE   SKIP'), { ok: true, command: { word: 'guide skip' } })
    assert.deepEqual(parseCommand('View Settings'), { ok: true, command: { word: 'view', view: 'settings' } })
    assert.deepEqual(parseCommand('?'), { ok: true, command: { word: 'help' } })
  })

  it('keeps the case of setting keys and values', () => {
    assert.deepEqual(parseCommand('Set startOnStartup = On'), { ok: true, command: { word: 'set', key: 'startOnStartup', value: 'On' } })
  })

  it('splits set at the first equals sign only', () => {
    assert.deepEqual(parseCommand('set a=b=c'), { ok: true, command: { word: 'set', key: 'a', value: 'b=c' } })
  })

  it('returns a typed empty error for empty and whitespace-only lines', () => {
    assert.deepEqual(parseCommand(''), { ok: false, error: { code: 'empty' } })
    assert.deepEqual(parseCommand('   \t '), { ok: false, error: { code: 'empty' } })
    assert.equal(describeParseError({ code: 'empty' }), '')
  })

  it('rejects unknown words and names the word', () => {
    const result = parseCommand('frobnicate')
    assert.deepEqual(result, { ok: false, error: { code: 'unknown-command', word: 'frobnicate' } })
    assert.match(describeParseError(result.ok ? { code: 'empty' } : result.error), /frobnicate.*help/)
  })

  it('rejects wrong arguments with the usage of the command', () => {
    assert.deepEqual(parseCommand('service'), { ok: false, error: { code: 'usage', usage: 'service start|stop|restart' } })
    assert.deepEqual(parseCommand('service pause'), { ok: false, error: { code: 'usage', usage: 'service start|stop|restart' } })
    assert.deepEqual(parseCommand('guide'), { ok: false, error: { code: 'usage', usage: 'guide skip' } })
    assert.deepEqual(parseCommand('view'), { ok: false, error: { code: 'usage', usage: 'view <name>' } })
    assert.deepEqual(parseCommand('help me'), { ok: false, error: { code: 'usage', usage: 'help' } })
  })

  it('rejects set lines without a key, an equals sign or a value', () => {
    assert.deepEqual(parseCommand('set minimizeToTray'), { ok: false, error: { code: 'invalid-set', reason: 'missing-equals' } })
    assert.deepEqual(parseCommand('set =on'), { ok: false, error: { code: 'invalid-set', reason: 'missing-key' } })
    assert.deepEqual(parseCommand('set key='), { ok: false, error: { code: 'invalid-set', reason: 'missing-value' } })
  })
})
