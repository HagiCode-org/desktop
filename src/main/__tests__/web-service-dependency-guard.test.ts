import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'

const mainPath = path.resolve(process.cwd(), 'src/main/main.ts')

describe('web service dependency guard contract', () => {
  it('blocks service startup only when the managed environment is unavailable', async () => {
    const source = await fs.readFile(mainPath, 'utf8')

    assert.match(source, /dependencyManagementService\.getSnapshot\(\)/)
    assert.match(source, /if \(!snapshot\.environment\.available\) \{\s+return \{\s+ok: false/)
    assert.match(source, /await validateRequiredManagedDependenciesForWebServiceStart\(\)\s+if \(!dependencyValidation\.ok\)/)
    assert.match(source, /type: 'dependency-requirements-not-met'/)
    // OpenSpec and Skills ship in the Server package, so package readiness must not block Server start.
    assert.doesNotMatch(source, /evaluateDependencyReadiness\(/)
    assert.equal(source.includes('No blocking principle'), false)
  })
})
