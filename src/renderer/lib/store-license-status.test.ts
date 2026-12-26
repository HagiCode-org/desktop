import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createDefaultSubscriptionSnapshot } from '../../types/subscription.js'
import { getStartupFailureSummary } from './startupFailureSummary.js'
import { getStoreFailure, getStoreStatusLabelKey } from './store-license-status.js'

describe('store license status', () => {
  it('asks for the Store edition only when the runtime cannot read the Store', () => {
    assert.equal(getStoreStatusLabelKey(false, null, null, 'loading'), 'unsupported.title')
    assert.equal(getStoreStatusLabelKey(true, createDefaultSubscriptionSnapshot({ availability: 'unsupported-runtime' }), null, 'unsupported'), 'unsupported.title')
  })

  it('gives each other cause its own label', () => {
    assert.equal(getStoreStatusLabelKey(true, null, null, 'loading'), 'status.loading')
    assert.equal(getStoreStatusLabelKey(true, null, 'boom', 'loading'), 'status.unknown')
    assert.equal(getStoreStatusLabelKey(true, createDefaultSubscriptionSnapshot({ availability: 'store-unavailable' }), null, 'unsupported'), 'status.unsupported')
    assert.equal(getStoreStatusLabelKey(true, createDefaultSubscriptionSnapshot({ availability: 'error' }), null, 'unsupported'), 'status.error')
    assert.equal(getStoreStatusLabelKey(true, createDefaultSubscriptionSnapshot({ status: 'active' }), null, 'active'), 'status.active')
  })

  it('reports what the Store said only when there is no earlier state to show', () => {
    const diagnostics = [{ code: 'store-unavailable', message: 'unavailable', detail: 'timeout', recordedAt: '2026-01-01T00:00:00.000Z' }]

    assert.equal(getStoreFailure(createDefaultSubscriptionSnapshot({ availability: 'store-unavailable', diagnostics })), 'timeout')
    assert.equal(getStoreFailure(createDefaultSubscriptionSnapshot({ availability: 'store-unavailable', diagnostics, lastSuccessfulSyncAt: '2026-01-01T00:00:00.000Z' })), null)
    assert.equal(getStoreFailure(createDefaultSubscriptionSnapshot({ diagnostics })), null)
  })
})

describe('startup failure summary', () => {
  it('translates a named failure and keeps the text of an unnamed one', () => {
    const translate = (key: string, params?: Record<string, string | number>) => `${key} ${params?.port ?? ''}`.trim()

    assert.equal(getStartupFailureSummary(translate, { summary: 'raw', summaryCode: 'portInUse', summaryParams: { port: 36556 } }), 'webServiceStatus.startupFailureSummaries.portInUse 36556')
    assert.equal(getStartupFailureSummary(translate, { summary: 'raw' }), 'raw')
  })
})
