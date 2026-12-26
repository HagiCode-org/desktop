import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'
import { OFFICIAL_SERVER_HTTP_INDEX_URL } from '../../../../shared/package-source-defaults.js'

const selectorPath = path.resolve(process.cwd(), 'src/renderer/components/PackageSourceSelector.tsx')
const settingsPagePath = path.resolve(process.cwd(), 'src/renderer/components/SettingsPage.tsx')
const slicePath = path.resolve(process.cwd(), 'src/renderer/store/slices/packageSourceSlice.ts')
const managerPath = path.resolve(process.cwd(), 'src/main/package-source-config-manager.ts')
const zhComponentsPath = path.resolve(process.cwd(), 'src/renderer/i18n/generated-locales/zh-CN/components.json')
const enComponentsPath = path.resolve(process.cwd(), 'src/renderer/i18n/generated-locales/en-US/components.json')
const zhPagesPath = path.resolve(process.cwd(), 'src/renderer/i18n/generated-locales/zh-CN/pages.json')
const enPagesPath = path.resolve(process.cwd(), 'src/renderer/i18n/generated-locales/en-US/pages.json')
const githubOAuthSettingsPath = path.resolve(process.cwd(), 'src/renderer/components/settings/GitHubOAuthSettings.tsx')

describe('package source renderer cleanup', () => {
  it('renders mainland, international and local folder as parallel source choices', async () => {
    const selectorSource = await fs.readFile(selectorPath, 'utf8')

    assert.match(selectorSource, /RadioGroup/)
    assert.match(selectorSource, /'mainland', 'international', 'local-folder'/)
    assert.doesNotMatch(selectorSource, /<Select/)
    assert.doesNotMatch(selectorSource, /github-release/)
  })

  it('shows the index URL in a labeled, editable text field', async () => {
    const selectorSource = await fs.readFile(selectorPath, 'utf8')

    assert.match(selectorSource, /<Label htmlFor="http-index-url">/)
    assert.match(selectorSource, /id="http-index-url"/)
    assert.match(selectorSource, /value=\{httpIndexUrl\}/)
    assert.match(selectorSource, /dispatch\(setHttpIndexUrl\(event\.target\.value\)\)/)
    assert.doesNotMatch(selectorSource, /readOnly/)
  })

  it('scans the local folder on request', async () => {
    const selectorSource = await fs.readFile(selectorPath, 'utf8')

    assert.match(selectorSource, /dispatch\(scanFolder\(folderPath\)\)/)
  })

  it('removes github-specific form state from the package source slice', async () => {
    const sliceSource = await fs.readFile(slicePath, 'utf8')

    assert.doesNotMatch(sliceSource, /githubOwner/)
    assert.doesNotMatch(sliceSource, /githubRepo/)
    assert.doesNotMatch(sliceSource, /githubToken/)
  })

  it('uses the shared official index constant across main defaults and renderer surfaces', async () => {
    const [selectorSource, sliceSource, managerSource] = await Promise.all([fs.readFile(selectorPath, 'utf8'), fs.readFile(slicePath, 'utf8'), fs.readFile(managerPath, 'utf8')])

    const selectorStateSource = await fs.readFile(path.resolve(process.cwd(), 'src/renderer/components/packageSourceSelectorState.ts'), 'utf8')
    assert.match(selectorStateSource, /OFFICIAL_SERVER_HTTP_INDEX_URL/)
    assert.match(sliceSource, /OFFICIAL_SERVER_HTTP_INDEX_URL/)
    assert.match(managerSource, /OFFICIAL_SERVER_HTTP_INDEX_URL/)
    assert.match(selectorStateSource, /indexUrl: httpIndexUrl \|\| OFFICIAL_SERVER_HTTP_INDEX_URL/)
    assert.equal(selectorSource.includes(OFFICIAL_SERVER_HTTP_INDEX_URL), false)
    assert.equal(sliceSource.includes(OFFICIAL_SERVER_HTTP_INDEX_URL), false)
    assert.equal(managerSource.includes(OFFICIAL_SERVER_HTTP_INDEX_URL), false)
  })

  it('localizes and switches between both official regional sources', async () => {
    const selectorSource = await fs.readFile(selectorPath, 'utf8')

    const selectorStateSource = await fs.readFile(path.resolve(process.cwd(), 'src/renderer/components/packageSourceSelectorState.ts'), 'utf8')
    assert.match(selectorStateSource, /OFFICIAL_MAINLAND_SERVER_HTTP_INDEX_URL/)
    assert.match(selectorStateSource, /OFFICIAL_INTERNATIONAL_SERVER_HTTP_INDEX_URL/)
    assert.match(selectorSource, /'mainland', 'international', 'local-folder'/)
    assert.match(selectorSource, /`packageSource\.officialSource\.\$\{choice\}`/)
    assert.match(selectorSource, /dispatch\(switchSource\(nextAction.sourceId\)\)/)
  })

  it('removes github source copy and the desktop github oauth settings surface', async () => {
    const [zhRaw, enRaw, zhPagesRaw, enPagesRaw, settingsPageSource] = await Promise.all([
      fs.readFile(zhComponentsPath, 'utf8'),
      fs.readFile(enComponentsPath, 'utf8'),
      fs.readFile(zhPagesPath, 'utf8'),
      fs.readFile(enPagesPath, 'utf8'),
      fs.readFile(settingsPagePath, 'utf8'),
    ])

    const zh = JSON.parse(zhRaw)
    const en = JSON.parse(enRaw)
    const zhPages = JSON.parse(zhPagesRaw)
    const enPages = JSON.parse(enPagesRaw)

    assert.equal('github' in zh.packageSource.sourceType, false)
    assert.equal('github' in en.packageSource.sourceType, false)
    assert.equal(typeof zh.packageSource.officialSource.mainland, 'string')
    assert.equal(typeof zh.packageSource.officialSource.international, 'string')
    assert.equal(typeof en.packageSource.officialSource.mainland, 'string')
    assert.equal(typeof en.packageSource.officialSource.international, 'string')
    assert.equal('github' in zh.packageSource, false)
    assert.equal('github' in en.packageSource, false)
    assert.equal('githubIntegration' in zhPages.settings.tabs, false)
    assert.equal('githubIntegration' in enPages.settings.tabs, false)
    assert.equal('githubOAuth' in zhPages.settings, false)
    assert.equal('githubOAuth' in enPages.settings, false)
    assert.doesNotMatch(settingsPageSource, /githubIntegration/)
    assert.doesNotMatch(settingsPageSource, /GitHubOAuthSettings/)
    await assert.rejects(fs.access(githubOAuthSettingsPath))
  })
})
