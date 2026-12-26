import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'
import { shouldShowRatingPrompt } from '../lib/msstore-rating-prompt.js'

const componentPath = path.resolve(process.cwd(), 'src/renderer/components/HomeStoreRatingPrompt.tsx')
const libPath = path.resolve(process.cwd(), 'src/renderer/lib/msstore-rating-prompt.ts')

describe('HomeStoreRatingPrompt', () => {
  it('gates visibility through shouldShowRatingPrompt and returns null when blocked', async () => {
    const source = await fs.readFile(componentPath, 'utf8')

    assert.match(source, /import \{ shouldShowRatingPrompt \} from '\.\.\/lib\/msstore-rating-prompt\.js'/)
    assert.match(source, /if \(!shouldShowRatingPrompt\(\{ installDate, dismissedAt, isDevMode: import\.meta\.env\.DEV \}\)\)/)
    assert.match(source, /return null/)
  })

  it('opens the review URL via openExternal and surfaces a toast on failure', async () => {
    const source = await fs.readFile(componentPath, 'utf8')

    assert.match(source, /HAGICODE_DESKTOP_WINDOWS_STORE_REVIEW_URL/)
    assert.match(source, /window\.electronAPI\.openExternal\(HAGICODE_DESKTOP_WINDOWS_STORE_REVIEW_URL\)/)
    assert.match(source, /toast\.error\(\s*t\('ratingPrompt\.errors\.openFailed'/)
  })

  it('renders the positive invitation title, body and rate action', async () => {
    const source = await fs.readFile(componentPath, 'utf8')

    assert.match(source, /pages:ratingPrompt\.title/)
    assert.match(source, /pages:ratingPrompt\.description/)
    assert.match(source, /pages:ratingPrompt\.actions\.rate/)
  })

  it('offers a close action that is persisted through the preload bridge', async () => {
    const source = await fs.readFile(componentPath, 'utf8')

    assert.match(source, /window\.electronAPI\.dismissMsstoreRatingPrompt\(\)/)
    assert.match(source, /aria-label=\{t\('pages:ratingPrompt\.actions\.dismiss'\)\}/)
    assert.match(source, /trackEvent\('store_rating_prompt_actioned', \{ action: 'dismiss' \}\)/)
  })

  it('relies on a pure function that hides a dismissed prompt', async () => {
    const libSource = await fs.readFile(libPath, 'utf8')

    assert.match(libSource, /export interface ShouldShowRatingPromptInput \{/)
    assert.match(libSource, /installDate\?: string/)
    assert.match(libSource, /dismissedAt\?: string/)
    assert.equal(shouldShowRatingPrompt({ installDate: '2020-01-01T00:00:00.000Z' }), true)
    assert.equal(shouldShowRatingPrompt({ installDate: '2020-01-01T00:00:00.000Z', dismissedAt: '2020-02-01T00:00:00.000Z' }), false)
    assert.equal(shouldShowRatingPrompt({ dismissedAt: '2020-02-01T00:00:00.000Z', isDevMode: true }), false)
    assert.equal(libSource.includes('isWindowsStoreRuntime'), false)
  })
})
