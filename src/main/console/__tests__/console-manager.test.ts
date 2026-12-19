import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ConsoleCommand, ConsoleResult } from '../../../shared/console-types.js'
import { ConsoleManager, type ConsoleCommandAppliedEvent, type GlobalShortcutPort } from '../console-manager.js'
import { OverlayTransport, type ConsoleTransport } from '../console-transport.js'

const okResult = (message = 'done'): ConsoleResult => ({ ok: true, message, effects: [] })

function fakeShortcut(refuse = false) {
  const registrations: string[] = []
  let callback: (() => void) | null = null
  const port: GlobalShortcutPort = {
    register(accelerator, cb) {
      if (refuse) return false
      registrations.push(accelerator)
      callback = cb
      return true
    },
    unregister(accelerator) {
      registrations.splice(registrations.indexOf(accelerator), 1)
    },
  }
  return { port, registrations, press: () => callback?.() }
}

const silentLogger = { info() {}, warn() {}, error() {} }

function createHarness(options: { refuseShortcut?: boolean; execute?: (command: ConsoleCommand) => Promise<ConsoleResult>; extra?: ConsoleTransport[] } = {}) {
  const shortcut = fakeShortcut(options.refuseShortcut)
  const sink: string[] = []
  const visibility: boolean[] = []
  const applied: ConsoleCommandAppliedEvent[] = []
  const overlay = new OverlayTransport({ sink: (line) => sink.push(line) })
  const manager = new ConsoleManager({
    shortcut: shortcut.port,
    overlay,
    transports: options.extra,
    execute: options.execute ?? (async () => okResult('ran')),
    emitVisibility: (visible) => visibility.push(visible),
    emitEffect: () => {},
    onCommandApplied: (event) => applied.push(event),
    logger: silentLogger,
  })
  return { manager, overlay, shortcut, sink, visibility, applied }
}

describe('ConsoleManager', () => {
  it('toggles overlay visibility from the hotkey and reports every change', async () => {
    const harness = createHarness()
    await harness.manager.start()
    assert.deepEqual(harness.shortcut.registrations, ['CommandOrControl+Alt+Shift+K'])

    harness.shortcut.press()
    harness.shortcut.press()
    assert.deepEqual(harness.visibility, [true, false])
    assert.equal(harness.manager.getState().visible, false)
  })

  it('keeps running when the hotkey registration is refused', async () => {
    const harness = createHarness({ refuseShortcut: true })
    await harness.manager.start()

    const state = harness.manager.getState()
    assert.equal(state.shortcutRegistered, false)
    assert.equal(state.transports.overlay, 'connected')

    const result = await harness.manager.submitFromOverlay('help')
    assert.equal(result?.ok, true)
  })

  it('processes two quick lines serially, in arrival order', async () => {
    const order: string[] = []
    const harness = createHarness({
      execute: async (command) => {
        const word = command.word
        order.push(`start ${word}`)
        await new Promise((resolve) => setTimeout(resolve, command.word === 'service start' ? 30 : 1))
        order.push(`end ${word}`)
        return okResult(word)
      },
    })
    await harness.manager.start()

    const first = harness.manager.submitFromOverlay('service start')
    const second = harness.manager.submitFromOverlay('service stop')
    await Promise.all([first, second])

    assert.deepEqual(order, ['start service start', 'end service start', 'start service stop', 'end service stop'])
  })

  it('echoes each line and writes its result to every transport', async () => {
    const harness = createHarness()
    await harness.manager.start()

    await harness.manager.submitFromOverlay('  Help  ')
    assert.equal(harness.sink[0], '> Help')
    assert.equal(harness.sink[1], 'ok  ran')
  })

  it('writes nothing for an empty line', async () => {
    const harness = createHarness()
    await harness.manager.start()

    const result = await harness.manager.submitFromOverlay('   ')
    assert.equal(result, null)
    assert.deepEqual(harness.sink, [])
  })

  it('reports an unknown command as an error and does not execute anything', async () => {
    let executed = false
    const harness = createHarness({
      execute: async () => {
        executed = true
        return okResult()
      },
    })
    await harness.manager.start()

    const result = await harness.manager.submitFromOverlay('frobnicate')
    assert.equal(result?.ok, false)
    assert.equal(executed, false)
    assert.match(harness.sink[harness.sink.length - 1], /^err .*frobnicate/)
  })

  it('keeps the manager running when an extra transport fails to start', async () => {
    const broken: ConsoleTransport = {
      id: 'hid',
      start: async () => {
        throw new Error('binding missing')
      },
      stop: async () => {},
      onLine: () => {},
      write: () => {},
      status: () => 'disconnected',
    }
    const harness = createHarness({ extra: [broken] })
    await harness.manager.start()

    assert.equal(harness.manager.getState().transports.hid, 'unavailable')
    assert.equal(harness.manager.getState().transports.overlay, 'connected')
    harness.shortcut.press()
    assert.equal(harness.manager.isVisible(), true)
  })

  it('records only the command word and outcome for telemetry, never a set value', async () => {
    const harness = createHarness()
    await harness.manager.start()

    await harness.manager.submitFromOverlay('set versionAutoUpdate.retainedArchiveCount=secretvalue')
    await harness.manager.submitFromOverlay('service start')

    const setEvent = harness.applied.find((event) => event.command === 'set')
    assert.ok(setEvent)
    assert.deepEqual(Object.keys(setEvent), ['command', 'outcome'])
    assert.equal(JSON.stringify(harness.applied).includes('secretvalue'), false)
    assert.deepEqual(harness.applied[1], { command: 'service start', outcome: 'success' })
  })
})
