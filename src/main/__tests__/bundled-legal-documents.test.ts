import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { BUNDLED_LEGAL_DOCUMENTS, selectOfflineLegalSource } from '../bundled-legal-documents.js'

describe('bundled legal documents', () => {
  it('carries both documents the consent step requires', () => {
    assert.deepEqual(
      BUNDLED_LEGAL_DOCUMENTS.documents.map((document) => document.documentType),
      ['eula', 'privacy-policy'],
    )
  })

  it('uses the bundled copy on a fresh install or when the cache is older', () => {
    assert.equal(selectOfflineLegalSource(null), 'bundled')
    assert.equal(selectOfflineLegalSource({ ...BUNDLED_LEGAL_DOCUMENTS, publishedAt: '2026-01-01T00:00:00.000Z' }), 'bundled')
  })

  it('keeps a cache that is at least as new as the bundled copy', () => {
    assert.equal(selectOfflineLegalSource(BUNDLED_LEGAL_DOCUMENTS), 'cache')
    assert.equal(selectOfflineLegalSource({ ...BUNDLED_LEGAL_DOCUMENTS, publishedAt: '2099-01-01T00:00:00.000Z' }), 'cache')
  })
})
