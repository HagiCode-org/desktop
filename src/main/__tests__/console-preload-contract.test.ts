import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const preloadSource = fs.readFileSync(path.resolve(here, '../../preload/index.ts'), 'utf8')

/** Text of the keyboard console block in the preload bridge, from its comment to the next section. */
function consoleBlock(source: string): string {
  const start = source.indexOf('// Keyboard console APIs')
  assert.ok(start >= 0, 'preload must declare the keyboard console block')
  const end = source.indexOf('// View Management APIs', start)
  assert.ok(end > start, 'keyboard console block must end before the view APIs')
  return source.slice(start, end)
}

describe('preload keyboard console contract', () => {
  it('exposes exactly the four console methods on the bridge', () => {
    const block = consoleBlock(preloadSource)
    for (const name of ['consoleSubmit', 'consoleGetState', 'onConsoleOutput', 'onConsoleVisibility']) {
      assert.match(block, new RegExp(`\\b${name}:`), `bridge is missing ${name}`)
    }
    const exposed = [...block.matchAll(/^ {2}(console\w+|onConsole\w+):/gm)].map((match) => match[1])
    assert.deepEqual(exposed.sort(), ['consoleGetState', 'consoleSubmit', 'onConsoleOutput', 'onConsoleVisibility'])
  })

  it('declares the same four methods in the ElectronAPI interface', () => {
    const interfaceStart = preloadSource.indexOf('interface ElectronAPI {')
    const interfaceBody = preloadSource.slice(interfaceStart, preloadSource.indexOf('\n}\n', interfaceStart))
    for (const name of ['consoleSubmit', 'consoleGetState', 'onConsoleOutput', 'onConsoleVisibility']) {
      assert.match(interfaceBody, new RegExp(`\\b${name}:`), `ElectronAPI interface is missing ${name}`)
    }
  })

  it('uses the shared console channel names, not string literals', () => {
    const block = consoleBlock(preloadSource)
    assert.equal(/'console:/.test(block), false, 'console channels must come from CONSOLE_CHANNELS')
    assert.match(block, /CONSOLE_CHANNELS\.submit/)
    assert.match(block, /CONSOLE_CHANNELS\.output/)
  })

  it('exposes no HID or Node or OS API through the console block', () => {
    const block = consoleBlock(preloadSource)
    for (const forbidden of [/\bhid\b/i, /node-hid/, /\brequire\(/, /\bprocess\./, /\bfs\./, /child_process/, /\bshell\./]) {
      assert.equal(forbidden.test(block), false, `console bridge must not reference ${forbidden}`)
    }
  })

  it('unsubscribe functions remove the same listener they registered', () => {
    const block = consoleBlock(preloadSource)
    assert.match(block, /ipcRenderer\.removeListener\(CONSOLE_CHANNELS\.output, listener\)/)
    assert.match(block, /ipcRenderer\.removeListener\(CONSOLE_CHANNELS\.visibility, listener\)/)
  })
})
