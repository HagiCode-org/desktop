import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CONSOLE_CHANNELS, type ConsoleResult } from '../../../../shared/console-types.js'
import { ConsoleManager } from '../../../console/console-manager.js'
import { OverlayTransport } from '../../../console/console-transport.js'
import { createConsoleWindowSender, registerConsoleHandlers, type ConsoleIpcMain } from '../consoleHandlers.js'

function fakeIpc() {
  const listeners = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const ipc: ConsoleIpcMain = {
    handle: (channel, listener) => {
      listeners.set(channel, listener)
    },
  }
  return {
    ipc,
    invoke: (channel: string, ...args: unknown[]) => {
      const listener = listeners.get(channel)
      assert.ok(listener, `no handler registered for ${channel}`)
      return listener({}, ...args)
    },
  }
}

function fakeWindow() {
  const sent: { channel: string; payload: unknown }[] = []
  return {
    sent,
    window: {
      isDestroyed: () => false,
      webContents: {
        send: (channel: string, payload: unknown) => {
          sent.push({ channel, payload })
        },
      },
    } as unknown as import('electron').BrowserWindow,
  }
}

const silentLogger = { info() {}, warn() {}, error() {} }

function createManager(sender: ReturnType<typeof createConsoleWindowSender>) {
  const overlay = new OverlayTransport({ sink: (line) => sender.sendLine(line) })
  return new ConsoleManager({
    shortcut: { register: () => true, unregister: () => {} },
    overlay,
    execute: async (command) => ({ ok: true, message: `ran ${command.word}`, effects: [] }),
    emitVisibility: (visible) => sender.sendVisibility(visible),
    emitEffect: (effect) => sender.sendEffect(effect),
    logger: silentLogger,
  })
}

describe('console IPC handlers', () => {
  it('submit returns the result of the line and get-state returns the state', async () => {
    const { ipc, invoke } = fakeIpc()
    const { window } = fakeWindow()
    const sender = createConsoleWindowSender(() => window)
    const manager = createManager(sender)
    await manager.start()
    registerConsoleHandlers({ manager, ipcMain: ipc })

    const submitted = (await invoke(CONSOLE_CHANNELS.submit, 'service start')) as { success: true; result: ConsoleResult }
    assert.equal(submitted.success, true)
    assert.equal(submitted.result.message, 'ran service start')

    const state = (await invoke(CONSOLE_CHANNELS.getState)) as { visible: boolean; transports: Record<string, string> }
    assert.equal(state.visible, false)
    assert.equal(state.transports.overlay, 'connected')
  })

  it('rejects a non-string line without running anything', async () => {
    const { ipc, invoke } = fakeIpc()
    const { window, sent } = fakeWindow()
    const manager = createManager(createConsoleWindowSender(() => window))
    await manager.start()
    registerConsoleHandlers({ manager, ipcMain: ipc })

    const response = (await invoke(CONSOLE_CHANNELS.submit, 42)) as { success: false; error: string }
    assert.equal(response.success, false)
    assert.deepEqual(sent, [])
  })

  it('output lines, effects and visibility reach the window', async () => {
    const { ipc, invoke } = fakeIpc()
    const { window, sent } = fakeWindow()
    const sender = createConsoleWindowSender(() => window)
    const manager = createManager(sender)
    await manager.start()
    registerConsoleHandlers({ manager, ipcMain: ipc })

    await invoke(CONSOLE_CHANNELS.submit, 'view settings')
    manager.toggle()

    const outputs = sent.filter((entry) => entry.channel === CONSOLE_CHANNELS.output).map((entry) => entry.payload)
    assert.deepEqual(outputs[0], { type: 'line', text: '> view settings' })
    assert.deepEqual(outputs[1], { type: 'line', text: 'ok  ran view' })

    const visibility = sent.filter((entry) => entry.channel === CONSOLE_CHANNELS.visibility).map((entry) => entry.payload)
    assert.deepEqual(visibility, [{ visible: true }])
  })

  it('sends nothing when the window is gone', () => {
    const sender = createConsoleWindowSender(() => null)
    assert.doesNotThrow(() => {
      sender.sendLine('ok  x')
      sender.sendVisibility(true)
    })
  })
})
