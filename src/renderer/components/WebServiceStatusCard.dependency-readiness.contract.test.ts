import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'

const webServiceStatusCardPath = path.resolve(process.cwd(), 'src/renderer/components/WebServiceStatusCard.tsx')

describe('web service status card dependency readiness alert', () => {
  it('evaluates the same start-blocking readiness as the main-process start gate', async () => {
    const source = await fs.readFile(webServiceStatusCardPath, 'utf8')

    assert.match(source, /evaluateWebServiceStartReadiness\(snapshot\)/)
    // An Agent CLI must never be required by the alert: the start gate only checks the managed environment.
    assert.doesNotMatch(source, /npmInstallableAgentCliPackageIds/)
    assert.doesNotMatch(source, /evaluateDependencyReadiness\(/)
  })
})
