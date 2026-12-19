import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { OverlayTransport } from '../console-transport.js'

describe('OverlayTransport', () => {
  it('delivers a submitted line to the handler and returns its result', async () => {
    const transport = new OverlayTransport({ sink: () => {} })
    const received: string[] = []
    transport.onLine(async (line) => {
      received.push(line)
      return { ok: true, message: 'done', effects: [] }
    })
    await transport.start()

    const result = await transport.submit('view settings')
    assert.deepEqual(received, ['view settings'])
    assert.equal(result?.message, 'done')
  })

  it('writes output lines to the overlay sink while running', async () => {
    const sunk: string[] = []
    const transport = new OverlayTransport({ sink: (line) => sunk.push(line) })
    await transport.start()

    transport.write('ok  guide skipped')
    assert.deepEqual(sunk, ['ok  guide skipped'])
    assert.equal(transport.status(), 'connected')
  })

  it('ignores submissions and output after it stops', async () => {
    const sunk: string[] = []
    const transport = new OverlayTransport({ sink: (line) => sunk.push(line) })
    transport.onLine(async () => ({ ok: true, message: 'x', effects: [] }))
    await transport.start()
    await transport.stop()

    assert.equal(await transport.submit('help'), null)
    transport.write('ignored')
    assert.deepEqual(sunk, [])
    assert.equal(transport.status(), 'disconnected')
  })
})
