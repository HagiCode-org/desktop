/**
 * The web demo stands in for the preload bridges. These tests fail when the app starts calling a bridge
 * method the demo does not implement, and check that the demo keeps the changes a visitor makes.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { SUPPORTED_DESKTOP_LANGUAGE_CODES } from '../../shared/desktop-languages.js'
import { browserLanguage, createBridges, isPublicWebUrl, WEB_DEMO_URL, type DemoStorage } from '../bridges.js'
import { versionId } from '../data.js'
import { STRINGS } from '../strings.js'

const SOURCE_ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** Left out on purpose: features an edition may not have, and calls `src/preload/` does not expose either. */
const ABSENT = new Set(['subscription', 'turboEngineLicense', 'msstoreDonationItem', 'showOpenDialog', 'openDirectoryPicker', 'version.setChannel'])

const isAbsent = (call: string) => ABSENT.has(call) || ABSENT.has(call.split('.')[0])

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sources(full)
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : []
  })
}

/** Every `window.electronAPI.<member>[.<member>]` call written in the renderer. */
function rendererCalls(): string[] {
  const calls = new Set<string>()
  const pattern = /\belectronAPI\??\.([A-Za-z]+)(?:\??\.([A-Za-z]+))?!?(?:\?\.)?\(/g
  for (const file of sources(path.join(SOURCE_ROOT, 'renderer'))) {
    for (const [, first, second] of fs.readFileSync(file, 'utf8').matchAll(pattern)) {
      calls.add([first, second].filter(Boolean).join('.'))
    }
  }
  return [...calls].sort()
}

/**
 * The namespaces of `electronAPI` in the preload (`dependencyManagement.refresh`, ...). The renderer often holds
 * a namespace in a variable first, which the scan of its calls does not see.
 */
function preloadNamespaceMembers(): string[] {
  const file = path.join(SOURCE_ROOT, 'preload/index.ts')
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const objects = new Map<string, ts.ObjectLiteralExpression>()
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
      objects.set(node.name.getText(source), node.initializer)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  const keys = (object: ts.ObjectLiteralExpression) => object.properties.flatMap((property) => (property.name ? [property.name.getText(source)] : []))
  const api = objects.get('electronAPI')
  assert.ok(api, 'src/preload/index.ts no longer declares electronAPI')
  return api.properties.flatMap((property) => {
    if (!property.name || !ts.isPropertyAssignment(property)) return []
    const value = property.initializer
    const namespace = ts.isObjectLiteralExpression(value) ? value : ts.isIdentifier(value) ? objects.get(value.text) : undefined
    return namespace ? keys(namespace).map((key) => `${property.name.getText(source)}.${key}`) : []
  })
}

const lookup = (target: object, call: string): unknown => call.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown> | undefined)?.[key], target)

function memoryStorage(): DemoStorage {
  const values = new Map<string, string>()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => void values.set(key, value), removeItem: (key) => void values.delete(key) }
}

const immediately = () => Promise.resolve()

describe('web demo bridges', () => {
  it('implement every bridge call of the renderer', () => {
    const { electronAPI } = createBridges()
    const calls = [...new Set([...rendererCalls(), ...preloadNamespaceMembers()])]
    assert.ok(calls.length > 60, `only ${calls.length} calls found`)
    assert.deepEqual(
      calls.filter((call) => !isAbsent(call) && typeof lookup(electronAPI, call) !== 'function'),
      [],
    )
  })

  it('leave out the features an edition may not have', () => {
    const api = createBridges().electronAPI as Record<string, unknown>
    for (const feature of ['subscription', 'turboEngineLicense', 'msstoreDonationItem']) assert.equal(api[feature], undefined)
  })

  it('start and stop the service, and keep it across a reload', async () => {
    const storage = memoryStorage()
    const { electronAPI } = createBridges({ storage, delay: immediately })
    const statuses: string[] = []
    electronAPI.onWebServiceStatusChange((status) => statuses.push(status.status))

    assert.equal((await electronAPI.startWebService()).success, true)
    assert.equal((await createBridges({ storage }).electronAPI.getWebServiceStatus()).status, 'running')
    await electronAPI.stopWebService()
    assert.deepEqual(statuses, ['running', 'stopped'])
  })

  it('install, switch to and uninstall a version', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    const newest = versionId('0.2.16', 'linux')
    const stages: string[] = []
    electronAPI.onPackageInstallProgress((progress) => stages.push(progress.stage))

    assert.equal((await electronAPI.installWebServicePackage(newest)).success, true)
    assert.equal(stages.at(-1), 'completed')
    assert.equal(await electronAPI.versionUninstall(versionId('0.2.15', 'linux')), false, 'the active version stays')
    assert.equal((await electronAPI.versionSwitch(newest)).success, true)
    assert.equal((await electronAPI.versionGetActive())?.version, '0.2.16')
    assert.equal(await electronAPI.versionUninstall(versionId('0.2.15', 'linux')), true)
    assert.deepEqual(
      (await electronAPI.versionGetInstalled()).map((item) => item.version),
      ['0.2.16', '0.2.14'],
    )
  })

  it('say why when an action needs the desktop app, and never open a local address', async () => {
    const notices: string[] = []
    const opened: string[] = []
    const { electronAPI } = createBridges({ language: 'en-US', onNotice: (message) => notices.push(message), openUrl: (url) => opened.push(url) })

    assert.equal((await electronAPI.openExternal('http://localhost:36556')).success, false)
    assert.equal((await electronAPI.openExternal('https://hagicode.com/')).success, true)
    assert.deepEqual(notices, [STRINGS['en-US'].unsupported])
    assert.deepEqual(opened, ['https://hagicode.com/'])
    assert.equal(isPublicWebUrl('not a url'), false)
  })

  it('open the web demo where the app would open its own service', async () => {
    const opened: string[] = []
    const { electronAPI } = createBridges({ delay: async () => {}, openUrl: (url) => opened.push(url) })
    await electronAPI.startWebService()
    const { url } = await electronAPI.getWebServiceStatus()

    assert.equal((await electronAPI.openHagicodeInApp()).success, true)
    assert.equal((await electronAPI.openExternal(url!)).success, true)
    assert.deepEqual(opened, [WEB_DEMO_URL, WEB_DEMO_URL])
  })

  it('follow the language the app switches to', async () => {
    const changes: string[] = []
    const notices: string[] = []
    const { electronAPI } = createBridges({ onLanguage: (language) => changes.push(language), onNotice: (message) => notices.push(message) })
    await electronAPI.languageChanged('ja-JP')
    await electronAPI.versionOpenLogs()
    assert.deepEqual(changes, ['ja-JP'])
    assert.deepEqual(notices, [STRINGS['ja-JP'].unsupported])
  })

  it('take the language of the browser, else the app default', () => {
    assert.equal(browserLanguage(['en-GB']), 'en-US')
    assert.equal(browserLanguage(['zh-TW']), 'zh-Hant')
    assert.equal(browserLanguage(['it-IT', 'de-AT']), 'de-DE')
    assert.equal(browserLanguage(['it-IT']), 'zh-CN')
  })

  it('have the demo text in every Desktop language', () => {
    assert.deepEqual(Object.keys(STRINGS).sort(), [...SUPPORTED_DESKTOP_LANGUAGE_CODES].sort())
    for (const text of Object.values(STRINGS)) assert.ok(Object.values(text).every(Boolean))
  })
})
