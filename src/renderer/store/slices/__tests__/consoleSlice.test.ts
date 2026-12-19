import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { configureStore } from '@reduxjs/toolkit'
import reducer, { appendConsoleLines, CONSOLE_SCROLLBACK_LIMIT, setConsoleState, setConsoleTransportStatus, setConsoleVisible } from '../consoleSlice.js'

function createStore() {
  return configureStore({ reducer: { console: reducer } })
}

describe('consoleSlice', () => {
  it('starts hidden with an empty scrollback', () => {
    const state = createStore().getState().console
    assert.equal(state.visible, false)
    assert.deepEqual(state.lines, [])
  })

  it('caps the scrollback and keeps the most recent lines', () => {
    const store = createStore()
    const lines = Array.from({ length: CONSOLE_SCROLLBACK_LIMIT + 25 }, (_, index) => `line ${index}`)
    store.dispatch(appendConsoleLines(lines))

    const kept = store.getState().console.lines
    assert.equal(kept.length, CONSOLE_SCROLLBACK_LIMIT)
    assert.equal(kept[0], 'line 25')
    assert.equal(kept[kept.length - 1], `line ${CONSOLE_SCROLLBACK_LIMIT + 24}`)
  })

  it('keeps the cap across several appends', () => {
    const store = createStore()
    for (let batch = 0; batch < 5; batch += 1) {
      store.dispatch(appendConsoleLines(Array.from({ length: 60 }, (_, index) => `${batch}-${index}`)))
    }
    assert.equal(store.getState().console.lines.length, CONSOLE_SCROLLBACK_LIMIT)
    assert.equal(store.getState().console.lines[CONSOLE_SCROLLBACK_LIMIT - 1], '4-59')
  })

  it('updates visibility and a single transport status without touching the others', () => {
    const store = createStore()
    store.dispatch(setConsoleVisible(true))
    store.dispatch(setConsoleState({ visible: false, accelerator: 'CommandOrControl+Alt+Shift+K', shortcutRegistered: true, transports: { overlay: 'connected' } }))
    store.dispatch(setConsoleTransportStatus({ id: 'hid', status: 'unavailable' }))

    const state = store.getState().console
    assert.equal(state.visible, false)
    assert.equal(state.shortcutRegistered, true)
    assert.deepEqual(state.transportStatus, { overlay: 'connected', hid: 'unavailable' })
  })
})
