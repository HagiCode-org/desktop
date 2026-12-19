import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { UnknownAction } from '@reduxjs/toolkit'
import { applyConsoleOutput, consoleKeyAction, consoleLineTone, type ConsoleBridgeActions } from '../console-logic.js'

const actions: ConsoleBridgeActions = {
  appendConsoleLines: (lines) => ({ type: 'console/appendConsoleLines', payload: lines }),
  setOnboardingActive: (active) => ({ type: 'onboarding/setActive', payload: active }),
  switchView: (view) => ({ type: 'view/switchView', payload: view }),
}

function recorder() {
  const dispatched: UnknownAction[] = []
  return { dispatched, dispatch: (action: UnknownAction) => dispatched.push(action) }
}

describe('console key handling', () => {
  it('Enter runs the line and Escape closes the console', () => {
    assert.deepEqual(consoleKeyAction('Enter', false), { type: 'submit' })
    assert.deepEqual(consoleKeyAction('Escape', false), { type: 'close' })
  })

  it('ignores other keys and Enter while an IME composition is open', () => {
    assert.deepEqual(consoleKeyAction('a', false), { type: 'none' })
    assert.deepEqual(consoleKeyAction('Enter', true), { type: 'none' })
    assert.deepEqual(consoleKeyAction('Escape', true), { type: 'none' })
  })
})

describe('console scrollback tone', () => {
  it('classifies echoes, failed results, successful results and help rows', () => {
    assert.equal(consoleLineTone('> service start'), 'input')
    assert.equal(consoleLineTone('err unknown command "x", type help'), 'error')
    assert.equal(consoleLineTone('ok  web service starting'), 'result')
    assert.equal(consoleLineTone('      set <key>=<value>'), 'info')
  })
})

describe('console bridge output', () => {
  it('an output line only goes to the scrollback; the guide and views are untouched', () => {
    const { dispatched, dispatch } = recorder()
    applyConsoleOutput({ type: 'line', text: 'ok  web service starting' }, dispatch, actions)

    assert.deepEqual(dispatched, [{ type: 'console/appendConsoleLines', payload: ['ok  web service starting'] }])
  })

  it('a guide-skipped effect closes the onboarding wizard and does not touch the scrollback', () => {
    const { dispatched, dispatch } = recorder()
    applyConsoleOutput({ type: 'effect', effect: { type: 'guide-skipped' } }, dispatch, actions)

    assert.deepEqual(dispatched, [{ type: 'onboarding/setActive', payload: false }])
  })

  it('a switch-view effect switches to the named view', () => {
    const { dispatched, dispatch } = recorder()
    applyConsoleOutput({ type: 'effect', effect: { type: 'switch-view', view: 'settings' } }, dispatch, actions)

    assert.deepEqual(dispatched, [{ type: 'view/switchView', payload: 'settings' }])
  })
})
