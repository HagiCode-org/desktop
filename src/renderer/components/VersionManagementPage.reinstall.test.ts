import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'

const pagePath = path.resolve(process.cwd(), 'src/renderer/components/VersionManagementPage.tsx')

function extractBlock(source: string, startMarker: string): string {
  const start = source.indexOf(startMarker)
  assert.notEqual(start, -1, `missing marker: ${startMarker}`)
  const next = source.indexOf('\n  const ', start + startMarker.length)
  return source.slice(start, next === -1 ? undefined : next)
}

describe('VersionManagementPage reinstall confirmation', () => {
  it('opens the reinstall dialog instead of dispatching the install thunk directly', async () => {
    const source = await fs.readFile(pagePath, 'utf-8')
    const handler = extractBlock(source, 'const handleReinstall = async')

    assert.match(handler, /setPendingVersionId\(versionId\)/)
    assert.match(handler, /setReinstallDialogOpen\(true\)/)
    assert.doesNotMatch(handler, /dispatch\(installWebServicePackage/)
  })

  it('dispatches the install thunk only from confirmReinstall, for the pending version', async () => {
    const source = await fs.readFile(pagePath, 'utf-8')
    const confirm = extractBlock(source, 'const confirmReinstall = async')

    assert.match(confirm, /if \(!pendingVersionId \|\| isInstallingFromState\)/)
    assert.match(confirm, /dispatch\(installWebServicePackage\(pendingVersionId\)\)/)
    assert.match(confirm, /setReinstallDialogOpen\(false\)/)
    assert.match(confirm, /setPendingVersionId\(null\)/)
  })

  it('wires the dialog confirm button to confirmReinstall and cancel clears pending state', async () => {
    const source = await fs.readFile(pagePath, 'utf-8')
    const dialogStart = source.indexOf('<Dialog open={reinstallDialogOpen}')
    assert.notEqual(dialogStart, -1, 'reinstall dialog missing')
    const dialog = source.slice(dialogStart, dialogStart + 1500)

    assert.match(dialog, /onOpenChange=\{setReinstallDialogOpen\}/)
    assert.match(dialog, /onClick=\{confirmReinstall\}/)
    assert.match(dialog, /setPendingVersionId\(null\)/)
  })
})
