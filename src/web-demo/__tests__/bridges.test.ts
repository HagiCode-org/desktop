/**
 * The web demo stands in for the preload bridges. These tests fail when the app starts calling a bridge
 * method the demo does not implement, check that the demo keeps the changes a visitor makes, and check the
 * scenarios `docs/web-demo.md` describes (each one reachable by the visitor, and deterministic).
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { SUPPORTED_DESKTOP_LANGUAGE_CODES } from '../../shared/desktop-languages.js'
import {
  buildBatchInstallCommand,
  filterBatchDefinitions,
  getManagedPackageDisplayStatus,
  getManagedPackageRequiredVersion,
  isPackageSelectable,
} from '../../renderer/components/dependency-management/dependencyManagementPageModel.js'
import { evaluateWebServiceStartReadiness } from '../../shared/npm-managed-packages.js'
import { OFFICIAL_INTERNATIONAL_SERVER_HTTP_INDEX_URL } from '../../shared/package-source-defaults.js'
import {
  addressForPlatform,
  browserLanguage,
  createBridges,
  isConsoleShortcut,
  isPublicWebUrl,
  nextDemoPlatform,
  platformFromSearch,
  scenariosFromSearch,
  STORAGE_KEY,
  TOUR_STATE,
  WEB_DEMO_URL,
  type DemoStorage,
} from '../bridges.js'
import * as data from '../data.js'
import { versionId } from '../data.js'
import { STRINGS } from '../strings.js'
import { TOUR_STRINGS, tourList } from '../tours.js'
import { standInForWebView, type WebViewElementLike } from '../web-view.js'
import type { DownloadProgress } from '../../types/onboarding.js'
import { storeLicenseAvailabilityValues, storeLicensePurchaseOutcomeValues, storeLicenseStatusValues } from '../../types/store-license.js'

const SOURCE_ROOT = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Left out on purpose: the donation item (only the Store build has it, and `docs/web-demo-coverage.md` row 58 keeps it
 * out), and calls `src/preload/` does not expose either.
 */
const ABSENT = new Set(['msstoreDonationItem', 'showOpenDialog', 'openDirectoryPicker', 'version.setChannel'])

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

function httpIndexUrl(config: { type: string; indexUrl?: string }): string | undefined {
  return config.type === 'http-index' ? config.indexUrl : undefined
}

/** Records the startup phase events the app receives, in order. */
function recordPhases(electronAPI: ReturnType<typeof createBridges>['electronAPI']) {
  const phases: Array<{ phase: string; message?: string; slow?: boolean; elapsedMs?: number }> = []
  electronAPI.onWebServiceStartupPhaseChange((event: (typeof phases)[number]) => phases.push(event))
  return phases
}

describe('web demo main path', () => {
  it('names the guided tour and its steps in the visitor language', () => {
    for (const language of SUPPORTED_DESKTOP_LANGUAGE_CODES) {
      const { title, summary, card, start, running } = TOUR_STRINGS[language].startService
      const [tour] = tourList(language)
      assert.deepEqual([tour.title, tour.summary], [title, summary], language)
      assert.deepEqual(
        tour.steps.map((step) => [step.title, step.body]),
        [card, start, running].map((step) => [step.title, step.body]),
        language,
      )
    }
  })

  it('starts the service on the first click and opens Hagicode in a new tab', async () => {
    const opened: string[] = []
    const views: string[] = []
    const { electronAPI } = createBridges({ mainPath: true, delay: async () => {}, openUrl: (url) => opened.push(url) })
    electronAPI.onViewChange((view: string) => views.push(view))
    assert.equal((await electronAPI.serviceRegion.get()).isExplicit, true)
    assert.equal((await electronAPI.startWebService()).success, true)
    const { url } = await electronAPI.getWebServiceStatus()
    const opening = electronAPI.openHagicodeInApp(url!)
    assert.deepEqual(opened, [WEB_DEMO_URL], 'opens during the click, before any await')
    assert.equal((await opening).success, true)
    assert.deepEqual(views, [])
  })

  it('shows the retained scenarios only when the address asks for them', () => {
    assert.equal(scenariosFromSearch('?scenarios=1'), true)
    assert.equal(scenariosFromSearch('?tour=start-service'), false)
  })
})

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

  it('leave out the donation item, and offer the sponsor plan and TurboEngine license bridges', () => {
    const api = createBridges().electronAPI as Record<string, unknown>
    assert.equal(api.msstoreDonationItem, undefined)
    assert.equal(typeof (api.subscription as { getSnapshot?: unknown }).getSnapshot, 'function')
    assert.equal(typeof (api.turboEngineLicense as { getSnapshot?: unknown }).getSnapshot, 'function')
  })

  it('lets a guided tour start the service at once, with no visit to Dependency management', async () => {
    const values = new Map([[STORAGE_KEY, TOUR_STATE]])
    const storage: DemoStorage = {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => void values.set(key, value),
      removeItem: (key) => void values.delete(key),
    }
    const { electronAPI } = createBridges({ storage, delay: immediately })
    const { environment } = await electronAPI.dependencyManagement.refresh()
    assert.equal(environment.available, true)
    assert.equal((await electronAPI.startWebService()).success, true)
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

    // The first download of the newest version fails (see docs/web-demo.md, Scenarios); the retry succeeds.
    assert.equal((await electronAPI.installWebServicePackage(newest)).success, false)
    assert.equal(stages.at(-1), 'error')
    assert.equal((await electronAPI.installWebServicePackage(newest)).success, true)
    assert.equal(stages.at(-1), 'completed')
    assert.equal(await electronAPI.versionUninstall(versionId('0.2.15', 'linux')), false, 'the active version stays')
    // The first switch finds the files gone (see VANISHING_VERSION); a reinstall brings the version back for the switch.
    assert.equal((await electronAPI.versionSwitch(newest)).errorCode, 'not-installed')
    await electronAPI.installWebServicePackage(newest)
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

  it('show the in-app web view for the running service, and open the web demo in a browser', async () => {
    const opened: string[] = []
    const views: string[] = []
    const { electronAPI } = createBridges({ delay: async () => {}, openUrl: (url) => opened.push(url) })
    electronAPI.onViewChange((view) => views.push(view))
    await electronAPI.startWebService()
    const { url } = await electronAPI.getWebServiceStatus()

    // In the app, the service's own address switches the view to the web view; no tab opens.
    assert.equal((await electronAPI.openHagicodeInApp(url!)).success, true)
    assert.deepEqual(views, ['web'])
    assert.deepEqual(opened, [])
    // In a browser, and for any other address, the web demo opens in a new tab.
    assert.equal((await electronAPI.openExternal(url!)).success, true)
    assert.equal((await electronAPI.openHagicodeInApp()).success, true)
    assert.deepEqual(opened, [WEB_DEMO_URL, WEB_DEMO_URL])
  })

  it('follow the language the app switches to', async () => {
    const changes: string[] = []
    const notices: string[] = []
    const { electronAPI } = createBridges({ onLanguage: (language) => changes.push(language), onNotice: (message) => notices.push(message) })
    await electronAPI.languageChanged('ja-JP')
    await electronAPI.logDirectory.open('desktop')
    assert.deepEqual(changes, ['ja-JP'])
    assert.deepEqual(notices, [STRINGS['ja-JP'].openFolder])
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

  // --- Scenarios (docs/web-demo.md) ---------------------------------------------------------------------------

  it('fail a start at the stage the port selects, with a log for the failure dialog', async () => {
    for (const [port, stage] of Object.entries(data.STARTUP_FAILURE_PORTS)) {
      const { electronAPI } = createBridges({ delay: immediately, language: 'en-US' })
      const phases = recordPhases(electronAPI)
      await electronAPI.setWebServiceConfig({ port: Number(port) })

      const result = await electronAPI.startWebService()
      assert.equal(result.success, false, `port ${port} starts`)
      assert.equal(result.error?.type, 'startup-failed')
      assert.equal(result.error?.details, result.startupFailure?.summary)
      assert.equal(result.startupFailure?.port, Number(port))
      assert.match(result.startupFailure?.timestamp ?? '', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/)
      assert.ok(result.startupFailure?.log.includes(port), 'the log names the port')

      // The stages up to the failing one, then the error phase.
      const stages = data.STARTUP_STAGES.slice(0, data.STARTUP_STAGES.indexOf(stage) + 1)
      assert.deepEqual(
        phases.map((event) => event.phase),
        [...stages, 'error'],
      )
      assert.equal((await electronAPI.getWebServiceStatus()).status, 'stopped')
    }
  })

  it('give the demo summaries of ports 36557 to 36559 in every Desktop language', async () => {
    const summaryKeys = { 36557: 'startupFailedVersion', 36558: 'startupFailedDependency', 36559: 'startupFailedSpawn' } as const
    for (const language of SUPPORTED_DESKTOP_LANGUAGE_CODES) {
      for (const key of Object.values(summaryKeys)) {
        assert.ok(STRINGS[language][key].length > 0, `${language} ${key} has text`)
        if (language !== 'en-US') assert.notEqual(STRINGS[language][key], STRINGS['en-US'][key], `${language} ${key} is translated`)
      }
      const { electronAPI } = createBridges({ delay: immediately, language })
      for (const [port, key] of Object.entries(summaryKeys)) {
        await electronAPI.setWebServiceConfig({ port: Number(port) })
        const result = await electronAPI.startWebService()
        assert.equal(result.startupFailure?.summary, STRINGS[language][key], `${language} port ${port} summary`)
        assert.equal(result.error?.details, STRINGS[language][key], `${language} port ${port} banner`)
      }
    }
  })

  it('keep only the last lines of a truncated log, and say so first', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    await electronAPI.setWebServiceConfig({ port: 36561 })
    const truncated = (await electronAPI.startWebService()).startupFailure
    assert.equal(truncated?.truncated, true)
    const lines = truncated?.log.split('\n') ?? []
    assert.equal(lines[0], data.truncatedLogMarker())
    assert.equal(lines.length, 1 + data.TRUNCATED_LOG_LINES)

    await electronAPI.setWebServiceConfig({ port: 36560 })
    const full = (await electronAPI.startWebService()).startupFailure
    assert.equal(full?.truncated, false)
    assert.equal(full?.log.includes('[Startup log truncated'), false)
  })

  it('show a slow-start notice in waiting_listening on the slow port, then run', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    const phases = recordPhases(electronAPI)
    await electronAPI.setWebServiceConfig({ port: data.SLOW_START_PORT })

    assert.equal((await electronAPI.startWebService()).success, true)
    const slow = phases.find((event) => event.slow)
    assert.equal(slow?.phase, 'waiting_listening')
    assert.equal(slow?.elapsedMs, data.SLOW_START_NOTICE_MS)
    assert.equal(phases.at(-1)?.phase, 'running')
  })

  it('fail the first stop on the stop port, and let the retry stop the service', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    await electronAPI.setWebServiceConfig({ port: data.STOP_FAILS_ONCE_PORT })
    assert.equal((await electronAPI.startWebService()).success, true)

    assert.equal(await electronAPI.stopWebService(), false)
    assert.equal((await electronAPI.getWebServiceStatus()).status, 'running')
    assert.equal(await electronAPI.stopWebService(), true)
    assert.equal((await electronAPI.getWebServiceStatus()).status, 'stopped')
  })

  it('let a start on the running service go through without arming the failing stop again', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    await electronAPI.setWebServiceConfig({ port: data.STOP_FAILS_ONCE_PORT })
    assert.equal((await electronAPI.startWebService()).success, true)
    assert.equal(await electronAPI.stopWebService(), false)

    assert.equal((await electronAPI.startWebService()).success, true)
    assert.equal(await electronAPI.stopWebService(), true)
    assert.equal((await electronAPI.getWebServiceStatus()).status, 'stopped')
  })

  it('count each restart the visitor asks for', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    await electronAPI.startWebService()
    assert.equal(await electronAPI.restartWebService(), true)
    assert.equal(await electronAPI.restartWebService(), true)
    const status = await electronAPI.getWebServiceStatus()
    assert.equal(status.restartCount, 2)
    assert.equal(status.status, 'running')
  })

  it('fail the first install of a version, and let the retry come through the source fallback', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    const progress: Array<{ stage: string; mode: string; message?: string }> = []
    electronAPI.onPackageInstallProgress((event) => progress.push(event))
    const id = versionId('0.2.13', 'linux')

    assert.equal((await electronAPI.installWebServicePackage(id)).success, false)
    assert.equal(progress.at(-1)?.stage, 'error')
    assert.ok(progress.every((event) => event.mode === 'http-direct'))

    progress.length = 0
    assert.equal((await electronAPI.installWebServicePackage(id)).success, true)
    assert.ok(progress.some((event) => event.mode === 'source-fallback' && event.message === 'source-fallback-active'))
    assert.equal(progress.at(-1)?.stage, 'completed')
  })

  it('install a version the desktop cannot run, with its status and the reason', async () => {
    const { electronAPI } = createBridges({ delay: immediately, version: '1.2.0' })
    const id = versionId('0.2.13', 'linux')
    await electronAPI.installWebServicePackage(id)
    await electronAPI.installWebServicePackage(id)

    const installed = (await electronAPI.versionGetInstalled()).find((item) => item.version === '0.2.13')
    assert.equal(installed?.status, 'desktop-incompatible')
    assert.equal(installed?.validation?.desktopCompatibility?.compatible, false)
    assert.equal(installed?.validation?.desktopCompatibility?.requiredVersion, '2.0.0')
  })

  it('start with a damaged package reported as payload-invalid, and repair it with a reinstall', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    const id = versionId('0.2.14', 'linux')
    const before = (await electronAPI.versionGetInstalled()).find((item) => item.version === '0.2.14')
    assert.equal(before?.status, 'payload-invalid')
    assert.equal(before?.validation?.startable, false)
    assert.ok(before?.validation?.missingFiles?.length)

    assert.equal(await electronAPI.versionReinstall(id), false, 'the first reinstall fails')
    assert.equal(await electronAPI.versionReinstall(id), true, 'the retry succeeds')
    const after = (await electronAPI.versionGetInstalled()).find((item) => item.version === '0.2.14')
    assert.equal(after?.status, 'installed-ready')
  })

  it('refuse to switch to a version with the reason the app shows', async () => {
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US', version: '1.2.0' })
    assert.equal((await electronAPI.versionSwitch(versionId('0.2.16', 'linux'))).errorCode, 'not-installed')

    await electronAPI.installWebServicePackage(versionId('0.2.13', 'linux'))
    await electronAPI.installWebServicePackage(versionId('0.2.13', 'linux'))
    const incompatible = await electronAPI.versionSwitch(versionId('0.2.13', 'linux'))
    assert.equal(incompatible.errorCode, 'desktop-incompatible')
    assert.equal(incompatible.error, undefined, 'the app writes the upgrade guidance itself')
    assert.deepEqual(incompatible.desktopCompatibility, { declared: true, compatible: false, requiredVersion: '2.0.0', currentVersion: '1.2.0' })

    await electronAPI.installWebServicePackage(versionId('0.2.12', 'linux'))
    const runtime = await electronAPI.versionSwitch(versionId('0.2.12', 'linux'))
    assert.equal(runtime.errorCode, 'unknown')
    assert.equal(runtime.error, STRINGS['en-US'].switchRefused)
  })

  it('refuse to uninstall the active version, and a locked version with its reason', async () => {
    const notices: string[] = []
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US', onNotice: (message) => notices.push(message) })

    assert.equal(await electronAPI.versionUninstall(versionId('0.2.15', 'linux')), false)
    assert.equal(notices.length, 0, 'the page explains the refusal itself')

    const runtimeOld = versionId('0.2.12', 'linux')
    await electronAPI.installWebServicePackage(runtimeOld)
    assert.equal(await electronAPI.versionUninstall(runtimeOld), false, 'the first uninstall finds the files in use')
    assert.equal(notices.at(-1), STRINGS['en-US'].uninstallLocked)
    assert.equal(await electronAPI.versionUninstall(runtimeOld), true, 'the retry removes it')
  })

  it('show the update card as ready, downloading, failed and disabled', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    const statuses: string[] = []
    electronAPI.onVersionUpdateChanged((snapshot) => statuses.push(snapshot.status))
    const newest = versionId('0.2.16', 'linux')

    assert.equal((await electronAPI.versionGetUpdateSnapshot()).status, 'ready')
    assert.equal((await electronAPI.versionGetUpdateSnapshot()).downloadedVersionId, null)

    assert.equal((await electronAPI.installWebServicePackage(newest)).success, false)
    assert.deepEqual(statuses.slice(-2), ['downloading', 'failed'])
    const failed = await electronAPI.versionGetUpdateSnapshot()
    assert.equal(failed.status, 'failed')
    assert.ok(failed.failure?.message)

    assert.equal((await electronAPI.installWebServicePackage(newest)).success, true)
    const ready = await electronAPI.versionGetUpdateSnapshot()
    assert.equal(ready.status, 'ready')
    assert.equal(ready.failure, null)
    assert.equal(ready.downloadedVersionId, newest)

    // The first switch finds the files gone (see VANISHING_VERSION); the reinstall brings the version back for the switch.
    await electronAPI.versionSwitch(newest)
    await electronAPI.installWebServicePackage(newest)
    await electronAPI.versionSwitch(newest)
    assert.equal((await electronAPI.versionGetUpdateSnapshot()).status, 'idle')

    await electronAPI.versionSetAutoUpdateSettings({ enabled: false, retainedArchiveCount: 2 })
    const disabled = await electronAPI.versionGetUpdateSnapshot()
    assert.equal(disabled.status, 'disabled')
    assert.equal(disabled.disabledReason, 'settings-disabled')
  })

  it('run the diagnostic in a fixed cycle: partial failure, failed run, success', async () => {
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US' })

    const partial = await electronAPI.systemDiagnostic.run()
    assert.equal(partial.summary.status, 'partial-failure')
    assert.equal(partial.summary.errorCount, 2)
    assert.deepEqual(
      partial.data.issues.map((issue) => [issue.kind, issue.section, issue.key]),
      [
        ['missing', 'toolchain', 'git'],
        ['error', 'agentCli', 'codex'],
      ],
    )
    assert.equal(partial.data.toolchain.find((tool) => tool.command === 'git')?.status, 'missing')
    assert.equal(partial.data.agentCli.probes.find((probe) => probe.cliType === 'codex')?.status, 'error')

    await assert.rejects(electronAPI.systemDiagnostic.run(), { message: data.DIAGNOSTIC_RUN_FAILURE_MESSAGE })
    assert.equal((await electronAPI.systemDiagnostic.getLast())?.summary.status, 'partial-failure', 'the last result is kept')

    const success = await electronAPI.systemDiagnostic.run()
    assert.equal(success.summary.status, 'success')
    assert.deepEqual(success.data.issues, [])
    assert.equal(success.data.agentCli.probes.find((probe) => probe.cliType === 'codex')?.status, 'available')
    assert.deepEqual(
      success.data.builtinRuntimes?.rows.map((row) => row.status),
      ['unknown', 'healthy', 'healthy'],
    )
  })

  it('show the npm mirror as a warning in the runtime matrix', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    // The first save that turns the mirror on fails once, so the visitor retries before the diagnostic runs.
    await assert.rejects(electronAPI.dependencyManagement.setMirrorSettings({ enabled: true }))
    await electronAPI.dependencyManagement.setMirrorSettings({ enabled: true })
    // A fresh demo: this is the first run of the cycle, a partial failure, and the npm row shows the mirror.
    const result = await electronAPI.systemDiagnostic.run()
    const npm = result.data.builtinRuntimes?.rows.find((row) => row.id === 'npm')
    assert.equal(npm?.status, 'warning')
    assert.equal(result.data.builtinRuntimes?.npmConfig.mirrorEnabled, true)
  })

  it('start with each start-error reason of the banner, on its own port, with no failure dialog', async () => {
    const ports = [...Object.keys(data.START_ERROR_PORTS), ...Object.keys(data.STARTUP_FAILURE_PORTS), data.SLOW_START_PORT, data.STOP_FAILS_ONCE_PORT].map(Number)
    assert.equal(new Set(ports).size, ports.length, 'no two scenarios share a port')
    assert.deepEqual(
      new Set(Object.values(data.START_ERROR_PORTS).map((scenario) => scenario.type)),
      new Set(['dependency-requirements-not-met', 'no-active-version', 'manager-not-initialized', 'unknown']),
    )

    for (const [port, scenario] of Object.entries(data.START_ERROR_PORTS)) {
      const { electronAPI } = createBridges({ delay: immediately, language: 'en-US' })
      const phases = recordPhases(electronAPI)
      await electronAPI.setWebServiceConfig({ port: Number(port) })

      const result = await electronAPI.startWebService()
      assert.equal(result.success, false, `port ${port} starts`)
      assert.deepEqual(result.error, { type: scenario.type, details: scenario.details, ...(scenario.code ? { code: scenario.code } : {}) })
      assert.equal(result.startupFailure, undefined, 'the banner shows it, not the failure dialog')
      const stages = data.STARTUP_STAGES.slice(0, data.STARTUP_STAGES.indexOf(scenario.stage) + 1)
      assert.deepEqual(
        phases.map((event) => event.phase),
        [...stages, 'error'],
      )
      assert.equal((await electronAPI.getWebServiceStatus()).status, 'stopped')
    }
  })

  it('list the web app logs as unavailable with their reason, until a start has written them', async () => {
    const notices: string[] = []
    const { electronAPI, clearActiveVersion } = createBridges({ delay: immediately, language: 'en-US', onNotice: (message) => notices.push(message) })
    const targets = async () => Object.fromEntries((await electronAPI.logDirectory.listTargets()).map((status) => [status.target, status]))

    const first = await targets()
    assert.equal(first.desktop?.available, true)
    assert.equal(first['web-app']?.available, false)
    assert.equal(first['web-app']?.reason, 'logs_not_found')
    assert.equal(first['web-app']?.path, data.demoPaths.serverLogs, 'the folder it would open')
    assert.deepEqual(await electronAPI.logDirectory.open('web-app'), { success: false, error: 'logs_not_found' })
    assert.equal(notices.length, 0, 'an unavailable target is refused with its reason, not the banner')

    assert.equal((await electronAPI.startWebService()).success, true)
    await electronAPI.stopWebService()
    assert.equal((await targets())['web-app']?.available, true, 'the first start writes the logs')

    // The logs folder does not depend on the active version, so clearing it keeps the web app's logs available.
    assert.equal(clearActiveVersion(), true)
    const noActive = (await targets())['web-app']
    assert.equal(noActive?.available, true, 'the web app logs stay after the active version is cleared')
    assert.equal(noActive?.reason, undefined)
    assert.equal(noActive?.path, data.demoPaths.serverLogs)

    // An available target is refused by the banner, as the demo always did.
    assert.equal((await electronAPI.logDirectory.open('desktop')).success, false)
    assert.equal(notices.at(-1), STRINGS['en-US'].openFolder)
    assert.equal((await electronAPI.logDirectory.open('web-app')).success, false)
    assert.equal(notices.at(-1), STRINGS['en-US'].openFolder)
  })

  it('find a version gone when the visitor switches to it, drop it from the list, and take it back on a reinstall', async () => {
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US' })
    const id = versionId(data.VANISHING_VERSION, 'linux')
    await electronAPI.installWebServicePackage(id)
    await electronAPI.installWebServicePackage(id)
    assert.equal((await electronAPI.versionGetInstalled()).some((item) => item.id === id), true)

    assert.deepEqual(await electronAPI.versionSwitch(id), { success: false, errorCode: 'not-installed', error: data.VERSION_NOT_INSTALLED_MESSAGE })
    assert.equal((await electronAPI.versionGetInstalled()).some((item) => item.id === id), false, 'the list drops it')

    await electronAPI.installWebServicePackage(id)
    assert.equal((await electronAPI.versionSwitch(id)).success, true, 'the reinstalled version switches')
  })

  it('send a notification and report it shown with the platform transport', async () => {
    for (const [platform, transport] of [
      ['linux', 'linux-libnotify'],
      ['windows', 'windows-toast'],
    ] as const) {
      const shown: unknown[] = []
      const bridges = createBridges({ delay: immediately, platform })
      bridges.hagihub.onNotificationShown((payload) => shown.push(payload))

      const result = await bridges.hagihub.sendNotification({ title: 'Test', body: 'Test', level: 'info' })
      assert.equal(result.success, true)
      assert.equal(result.transport, transport)
      assert.deepEqual(shown, [{ notificationId: result.notificationId, transport }])
    }
  })

  it('refuse to open a folder on this computer, with a message that says why', async () => {
    const notices: string[] = []
    const { electronAPI } = createBridges({ language: 'en-US', onNotice: (message) => notices.push(message) })

    const logs = await electronAPI.logDirectory.open('desktop')
    assert.equal(logs.success, false)
    assert.equal(logs.error, 'open_failed')
    // Version logs open in the demo (see the version logs test below), so only the log quick access and the startup shell refuse.
    assert.equal((await electronAPI.bootstrap.openDesktopLogs()).success, false)
    assert.deepEqual(notices, [STRINGS['en-US'].openFolder, STRINGS['en-US'].openFolder])
    assert.notEqual(STRINGS['en-US'].openFolder, STRINGS['en-US'].unsupported)
  })

  // --- Round 2 scenarios (docs/web-demo.md) ------------------------------------------------------------------

  it('ask for the service region until the visitor chooses, and keep the choice across a reload', async () => {
    const storage = memoryStorage()
    const { electronAPI } = createBridges({ storage, delay: immediately, language: 'zh-CN' })
    assert.deepEqual(await electronAPI.serviceRegion.get(), { region: 'CN', isExplicit: false })
    assert.deepEqual(await createBridges({ storage }).electronAPI.serviceRegion.get(), { region: 'CN', isExplicit: false }, 'a reload asks again')

    const changes: unknown[] = []
    electronAPI.serviceRegion.onDidChange((state) => changes.push(state))
    assert.equal((await electronAPI.serviceRegion.set('INTERNATIONAL')).success, true)
    assert.deepEqual(changes, [{ region: 'INTERNATIONAL', isExplicit: true }])
    assert.deepEqual(await createBridges({ storage }).electronAPI.serviceRegion.get(), { region: 'INTERNATIONAL', isExplicit: true })

    await electronAPI.serviceRegion.resetPreference()
    assert.equal((await electronAPI.serviceRegion.get()).isExplicit, false, 'resetting the preference asks again')
  })

  it('read the dependency page once per visit: ready, a failed load, each reason of the metadata reader, then ready', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    const readings: string[] = []
    for (let visit = 1; visit <= data.DEPENDENCY_READINGS.length + 1; visit += 1) {
      try {
        const snapshot = await electronAPI.dependencyManagement.getSnapshot()
        readings.push(snapshot.requirements.status === 'ready' ? 'ready' : snapshot.requirements.reason)
      } catch (error) {
        assert.equal((error as Error).message, data.DEPENDENCY_LOAD_FAILURE_MESSAGE)
        readings.push('load-failed')
      }
    }
    assert.deepEqual(readings, [...data.DEPENDENCY_READINGS, 'ready'])
    assert.equal(new Set(readings).size, data.DEPENDENCY_READINGS.length, 'every reason is reached')
  })

  it('show the unavailable metadata of each reason with no package selectable, so the batch command stays closed', async () => {
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US' })
    const visit = () => electronAPI.dependencyManagement.getSnapshot().catch(() => null)
    assert.equal((await visit())?.requirements.status, 'ready')
    assert.equal(await visit(), null, 'the second visit fails to load')

    const reasons = data.DEPENDENCY_READINGS.filter((reading) => reading !== 'ready' && reading !== 'load-failed')
    for (const reason of reasons) {
      const snapshot = await visit()
      const requirements = snapshot?.requirements
      if (requirements?.status !== 'unavailable') throw new Error(`visit reads ${reason}`)
      assert.equal(requirements.reason, reason)
      assert.equal(requirements.message, data.REQUIREMENTS_UNAVAILABLE_MESSAGES[reason])
      assert.equal(requirements.path === null, reason === 'no-server-package')
      // Agent CLIs need the Server metadata, so none of them can be picked or batched. The static developer tool does not.
      const agentClis = snapshot?.packages.filter((item) => item.definition.category === 'agent-cli') ?? []
      assert.ok(agentClis.length > 0 && agentClis.every((item) => !isPackageSelectable(item) && item.definition.installSpec === ''))
      assert.deepEqual(
        filterBatchDefinitions(snapshot?.packages.map((item) => item.definition) ?? []).map((definition) => definition.id),
        ['impeccable'],
      )
    }
  })

  it('show an installed CLI below its minimum as needing an upgrade, an unknown package, a recommended version and an npm hagi', async () => {
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US' })
    const snapshot = await electronAPI.dependencyManagement.getSnapshot()

    const codex = snapshot.packages.find((item) => item.id === 'codex')
    assert.equal(codex?.status, 'installed')
    assert.equal(getManagedPackageDisplayStatus(codex!), 'outdated')
    assert.equal(getManagedPackageRequiredVersion(codex!), '0.100.0')
    assert.equal(codex?.definition.recommendedVersion, '0.111.0')
    assert.equal(getManagedPackageDisplayStatus(snapshot.packages.find((item) => item.id === 'claude-code')!), 'installed')

    const tokscale = snapshot.packages.find((item) => item.id === 'tokscale')
    assert.equal(tokscale?.status, 'unknown')
    assert.equal(tokscale?.version, null)
    assert.equal(tokscale?.message, data.UNKNOWN_PACKAGE_MESSAGES.tokscale)

    assert.equal(snapshot.existingNpmHagi?.packageRoot, `${data.demoPaths.data}/toolchain/npm-global/lib/node_modules/@hagicode/cli`)
    assert.ok(filterBatchDefinitions(snapshot.packages.map((item) => item.definition)).some((definition) => definition.id === 'codex'), 'codex can go into a batch command')
  })

  it('fail the first save that turns the npm mirror on, and let the retry save', async () => {
    const storage = memoryStorage()
    const { electronAPI } = createBridges({ storage, delay: immediately, language: 'en-US' })
    await assert.rejects(electronAPI.dependencyManagement.setMirrorSettings({ enabled: true }), { message: STRINGS['en-US'].mirrorSaveFailed })
    assert.equal((await electronAPI.dependencyManagement.getMirrorSettings()).enabled, false, 'the failed save changes nothing')

    const saved = await electronAPI.dependencyManagement.setMirrorSettings({ enabled: true })
    assert.equal(saved.mirrorSettings.enabled, true)
    assert.equal((await createBridges({ storage }).electronAPI.dependencyManagement.getMirrorSettings()).enabled, true, 'the saved setting survives a reload')
    assert.equal((await electronAPI.dependencyManagement.setMirrorSettings({ enabled: false })).mirrorSettings.enabled, false, 'turning it off never fails')
  })

  it('keep the visit the page is on when the mirror is saved, so the reading does not change under the visitor', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    await electronAPI.dependencyManagement.getSnapshot().catch(() => null)
    await electronAPI.dependencyManagement.getSnapshot().catch(() => null)
    const reading = await electronAPI.dependencyManagement.getSnapshot()
    assert.equal(reading.requirements.status, 'unavailable', 'the third visit reads the first reason')

    await assert.rejects(electronAPI.dependencyManagement.setMirrorSettings({ enabled: true }))
    const saved = await electronAPI.dependencyManagement.setMirrorSettings({ enabled: true })
    assert.equal(saved.requirements.status, 'unavailable')
    assert.equal((await electronAPI.dependencyManagement.refresh()).requirements.status, 'ready', 'the dashboard readiness reads the ready metadata')
  })

  it('report Node.js and npm missing to the dashboard until the first visit to Dependency management finds them', async () => {
    const storage = memoryStorage()
    const { electronAPI } = createBridges({ storage, delay: immediately, language: 'en-US' })
    // The dashboard's readiness is the product's own evaluation of the snapshot, which decides whether Start goes ahead.
    const readiness = async () => evaluateWebServiceStartReadiness(await electronAPI.dependencyManagement.refresh())

    const before = await readiness()
    assert.equal(before.environmentAvailable, false)
    assert.equal(before.ready, false)
    assert.deepEqual(
      before.blockingReasons.map((reason) => reason.code),
      ['environment-unavailable'],
    )

    // The visit that Start sends the visitor to still reports them missing, with the page's ready requirements.
    const visit = await electronAPI.dependencyManagement.getSnapshot()
    assert.equal(visit.environment.available, false)
    assert.equal(visit.environment.nodeVersion, null)
    assert.equal(visit.environment.node.status, 'unavailable')
    assert.equal(visit.requirements.status, 'ready')

    assert.equal((await readiness()).ready, true, 'from then on the dashboard finds them')
    assert.equal((await createBridges({ storage }).electronAPI.dependencyManagement.refresh()).environment.available, true, 'and a reload keeps it')
  })

  it('clear the active version from the banner, so the dashboard has none, and every installed version can be uninstalled', async () => {
    const storage = memoryStorage()
    const notices: string[] = []
    const { electronAPI, clearActiveVersion } = createBridges({ storage, delay: immediately, language: 'en-US', onNotice: (message) => notices.push(message) })

    assert.equal(clearActiveVersion(), true)
    assert.deepEqual(notices, [STRINGS['en-US'].clearActiveDone])
    assert.equal(await electronAPI.versionGetActive(), null)
    assert.deepEqual(
      (await electronAPI.versionGetInstalled()).map((item) => item.version),
      ['0.2.15', '0.2.14'],
      'the installed versions stay',
    )
    assert.equal((await electronAPI.startWebService()).success, false, 'Start has no version to run')
    assert.equal(clearActiveVersion(), false, 'there is no active version left to clear')

    // Switch brings an active version back, and then the same version can be cleared again.
    assert.equal((await electronAPI.versionSwitch(versionId('0.2.15', 'linux'))).success, true)
    assert.equal((await electronAPI.versionGetActive())?.version, '0.2.15')
    assert.equal(clearActiveVersion(), true)

    // Non-active versions have their own uninstall control, so both can go, and the dashboard then has no version at all.
    assert.equal(await electronAPI.versionUninstall(versionId('0.2.15', 'linux')), true)
    assert.equal(await electronAPI.versionUninstall(versionId('0.2.14', 'linux')), true)
    assert.deepEqual(await electronAPI.versionGetInstalled(), [])
    assert.equal(await createBridges({ storage }).electronAPI.versionGetActive(), null, 'a reload keeps the cleared state')
  })

  it('keep the active version while the service runs, and say why in the banner', async () => {
    const notices: string[] = []
    const { electronAPI, clearActiveVersion } = createBridges({ delay: immediately, language: 'en-US', onNotice: (message) => notices.push(message) })
    assert.equal((await electronAPI.startWebService()).success, true)

    assert.equal(clearActiveVersion(), false)
    assert.deepEqual(notices, [STRINGS['en-US'].clearActiveNeedsStop])
    assert.equal((await electronAPI.versionGetActive())?.version, '0.2.15')
  })

  it('show the first-run wizard after a restart from Settings, and keep it due until the visitor finishes or skips it', async () => {
    const storage = memoryStorage()
    const { electronAPI } = createBridges({ storage, delay: immediately, language: 'en-US' })
    assert.equal((await electronAPI.checkTriggerCondition()).shouldShow, false, 'a fresh visit does not show it')

    const shown: unknown[] = []
    electronAPI.onOnboardingShow((payload) => shown.push(payload))
    assert.equal((await electronAPI.resetOnboarding()).success, true)
    assert.deepEqual(shown, [{ mode: 'full', runtimeProvisioned: false }])
    assert.equal((await createBridges({ storage }).electronAPI.checkTriggerCondition()).shouldShow, true, 'the next start shows it again')

    await electronAPI.skipOnboarding()
    assert.equal((await createBridges({ storage }).electronAPI.checkTriggerCondition()).shouldShow, false, 'skipping ends it')

    await electronAPI.resetOnboarding()
    await electronAPI.completeOnboarding('0.2.16')
    assert.equal((await createBridges({ storage }).electronAPI.checkTriggerCondition()).shouldShow, false, 'finishing ends it')
  })

  it('keep the wizard due after declining the legal documents, and say what declining does in the desktop app', async () => {
    const notices: string[] = []
    const storage = memoryStorage()
    const { electronAPI } = createBridges({ storage, delay: immediately, language: 'en-US', onNotice: (message) => notices.push(message) })
    await electronAPI.resetOnboarding()

    assert.equal((await electronAPI.declineLegalDocuments()).success, true)
    assert.deepEqual(notices, [STRINGS['en-US'].legalDeclined])
    assert.equal((await createBridges({ storage }).electronAPI.checkTriggerCondition()).shouldShow, true)
  })

  it('list the two legal documents in the visitor language, open their public pages, and accept them', async () => {
    const opened: string[] = []
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US', openUrl: (url) => opened.push(url) })
    const payload = await electronAPI.getLegalDocuments('ja-JP')

    assert.equal(payload.resolvedLocale, 'ja-JP')
    assert.deepEqual(
      payload.documents.map((document) => document.documentType),
      ['eula', 'privacy-policy'],
    )
    assert.deepEqual(
      payload.documents.map((document) => document.title),
      [STRINGS['ja-JP'].eulaTitle, STRINGS['ja-JP'].privacyTitle],
    )
    assert.ok(payload.documents.every((document) => isPublicWebUrl(document.browserOpenUrl)))
    assert.deepEqual(
      payload.documents.map((document) => document.browserOpenUrl),
      [data.LEGAL_PAGES.eula, data.LEGAL_PAGES['privacy-policy']],
      'a locale without its own page gets the canonical page',
    )

    assert.equal((await electronAPI.openLegalDocument('privacy-policy')).success, true)
    assert.deepEqual(opened, ['https://docs.hagicode.com/en/legal/privacy-policy/'], 'English opens the /en/ page')
    assert.equal(data.legalPageUrl('eula', 'en-US'), 'https://docs.hagicode.com/en/legal/eula/')
    assert.equal(data.legalPageUrl('eula', 'zh-CN'), 'https://docs.hagicode.com/legal/eula/')
    assert.equal((await electronAPI.acceptLegalDocuments({ mode: 'full', locale: 'ja-JP', documents: [] })).success, true)
  })

  it('simulate the package download with progress, speed and time left, and install nothing', async () => {
    const { electronAPI } = createBridges({ delay: immediately })
    const events: DownloadProgress[] = []
    electronAPI.onDownloadProgress((event: DownloadProgress) => events.push(event))

    assert.deepEqual(await electronAPI.downloadPackage(), { success: true, version: '0.2.16' })
    assert.deepEqual(
      events.map((event) => event.progress),
      [...data.DOWNLOAD_PROGRESS_STEPS],
    )
    const middle = events[2]
    assert.ok(middle.speed > 0 && middle.remainingSeconds > 0 && middle.downloadedBytes < middle.totalBytes, 'a step in the middle moves and has time left')
    assert.ok(events.every((event, index) => index === 0 || event.downloadedBytes > events[index - 1].downloadedBytes), 'the bytes only grow')
    assert.deepEqual(
      { speed: events.at(-1)?.speed, remainingSeconds: events.at(-1)?.remainingSeconds, version: events.at(-1)?.version },
      { speed: 0, remainingSeconds: 0, version: '0.2.16' },
    )
    assert.deepEqual(
      (await electronAPI.versionGetInstalled()).map((item) => item.version),
      ['0.2.15', '0.2.14'],
    )
  })

  it('run the diagnostic cycle, and its toolchain run shows node in error, npm missing and git in error', async () => {
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US' })
    const partial = await electronAPI.systemDiagnostic.run()
    const codex = partial.data.agentCli.probes.find((probe) => probe.cliType === 'codex')
    assert.equal(codex?.status, 'error')
    assert.ok(codex?.resolvedPath && codex.version === null, 'an errored probe keeps its path, without a version')
    await assert.rejects(electronAPI.systemDiagnostic.run(), { message: data.DIAGNOSTIC_RUN_FAILURE_MESSAGE })
    await electronAPI.systemDiagnostic.run()

    const problems = await electronAPI.systemDiagnostic.run()
    assert.equal(problems.summary.status, 'partial-failure')
    assert.deepEqual(
      problems.data.toolchain.map((tool) => [tool.command, tool.status]),
      [
        ['node', 'error'],
        ['npm', 'missing'],
        ['git', 'error'],
      ],
    )
    assert.deepEqual(
      problems.data.issues.map((issue) => [issue.kind, issue.section, issue.key]),
      [
        ['error', 'toolchain', 'node'],
        ['missing', 'toolchain', 'npm'],
        ['error', 'toolchain', 'git'],
      ],
    )
    assert.equal(problems.data.builtinRuntimes?.rows.find((row) => row.id === 'node')?.status, 'invalid')
    assert.equal(problems.data.builtinRuntimes?.rows.find((row) => row.id === 'npm')?.status, 'missing')

    const probes = problems.data.agentCli.probes
    const claude = probes.find((probe) => probe.cliType === 'claude-code')
    assert.ok(claude?.status === 'available' && claude.version && claude.resolvedPath, 'an available probe has a version and a path')
    assert.equal(probes.find((probe) => probe.cliType === 'opencode')?.status, 'missing')

    assert.equal((await electronAPI.systemDiagnostic.run()).summary.status, 'partial-failure', 'the cycle repeats')
  })

  it('show the sponsor plan and TurboEngine license, and read the first snapshot of a visit after a delay', async () => {
    const waits: number[] = []
    const { electronAPI } = createBridges({ storage: memoryStorage(), delay: (ms) => (waits.push(ms), Promise.resolve()) })
    const first = await electronAPI.subscription.getSnapshot()
    const second = await electronAPI.subscription.getSnapshot()
    assert.equal(first.status, 'inactive')
    assert.equal(first.availability, 'supported')
    assert.equal(first.source, 'initial')
    assert.equal(second.source, 'initial')
    assert.deepEqual(waits, [data.LICENSE_LOADING_MS], 'only the first read waits, so the page can show its loading state')
    const turbo = await electronAPI.turboEngineLicense.getSnapshot()
    assert.equal(turbo.productId, 'Hagicode.TurboEngine')
    assert.equal(turbo.licenseKind, 'perpetual')
  })

  it('walk the sponsor plan and TurboEngine through every Store state the enums list, then repeat', async () => {
    const { electronAPI } = createBridges({ storage: memoryStorage(), delay: immediately })
    const availability = new Set<string>()
    const status = new Set<string>()
    const source = new Set<string>()
    let rejected = 0
    const read = async (refresh: () => Promise<{ availability: string; status: string; source: string }>, steps: number) => {
      for (let i = 0; i < steps; i += 1) {
        try {
          const snapshot = await refresh()
          availability.add(snapshot.availability)
          status.add(snapshot.status)
          source.add(snapshot.source)
        } catch {
          rejected += 1
        }
      }
    }
    await read(() => electronAPI.subscription.refresh(), data.SUBSCRIPTION_REFRESH_STEPS.length)
    await read(() => electronAPI.turboEngineLicense.refresh(), data.TURBOENGINE_REFRESH_STEPS.length)
    for (const value of storeLicenseAvailabilityValues) assert.ok(availability.has(value), `availability ${value} is reached`)
    for (const value of storeLicenseStatusValues) assert.ok(status.has(value), `status ${value} is reached`)
    assert.deepEqual([...source].sort(), ['fallback', 'store'], 'the sync sources the refreshes give (initial is the first read)')
    assert.equal(rejected, 2, 'each license has one refresh that fails, at its second step')
    // The cycle repeats: the next refresh is the stale step again.
    assert.equal((await electronAPI.subscription.refresh()).isStale, true)
  })

  it('show each purchase outcome, a failed purchase call included, and make the license active on success', async () => {
    const { electronAPI } = createBridges({ storage: memoryStorage(), delay: immediately })
    const outcomes: string[] = []
    let rejected = 0
    for (let i = 0; i < data.SUBSCRIPTION_PURCHASE_STEPS.length; i += 1) {
      try {
        outcomes.push((await electronAPI.subscription.purchase()).outcome)
      } catch {
        rejected += 1
      }
    }
    for (let i = 0; i < data.TURBOENGINE_PURCHASE_STEPS.length; i += 1) {
      try {
        outcomes.push((await electronAPI.turboEngineLicense.purchase()).outcome)
      } catch {
        rejected += 1
      }
    }
    assert.deepEqual([...new Set(outcomes)].sort(), [...storeLicensePurchaseOutcomeValues].sort())
    assert.equal(rejected, 1)
    const subscription = await electronAPI.subscription.getSnapshot()
    assert.equal(subscription.status, 'active')
    assert.ok(subscription.entitlements.includes('sponsorBadge'))
    assert.equal((await electronAPI.turboEngineLicense.getSnapshot()).status, 'active')
  })

  it('keep the license steps across a reload, and a reset brings the first step back', async () => {
    const storage = memoryStorage()
    await createBridges({ storage, delay: immediately }).electronAPI.subscription.refresh()
    const reloaded = createBridges({ storage, delay: immediately }).electronAPI
    assert.equal((await reloaded.subscription.getSnapshot()).isStale, true)
    await assert.rejects(reloaded.subscription.refresh(), /did not answer/)
    assert.equal((await createBridges({ storage, delay: immediately }).electronAPI.subscription.refresh()).availability, 'store-unavailable')

    storage.removeItem(STORAGE_KEY)
    const reset = createBridges({ storage, delay: immediately }).electronAPI
    const snapshot = await reset.subscription.getSnapshot()
    assert.equal(snapshot.isStale, false)
    assert.equal(snapshot.status, 'inactive')
    assert.equal(snapshot.source, 'initial')
  })

  it('switch between the official indexes and the saved custom one, and fail the first switch to the custom one', async () => {
    const { electronAPI } = createBridges({ storage: memoryStorage(), delay: immediately })
    assert.deepEqual(
      (await electronAPI.packageSource.getAllConfigs()).map((config) => config.id),
      [data.MAINLAND_SOURCE_ID, data.INTERNATIONAL_SOURCE_ID, data.CUSTOM_SOURCE_ID],
    )
    assert.equal((await electronAPI.packageSource.switchSource(data.INTERNATIONAL_SOURCE_ID)).success, true)
    assert.equal(httpIndexUrl(await electronAPI.packageSource.getConfig()), OFFICIAL_INTERNATIONAL_SERVER_HTTP_INDEX_URL)
    assert.equal((await electronAPI.packageSource.switchSource(data.CUSTOM_SOURCE_ID)).success, false, 'the first switch fails')
    assert.equal((await electronAPI.packageSource.getConfig()).id, data.INTERNATIONAL_SOURCE_ID, 'the source in use stays')
    assert.equal((await electronAPI.packageSource.switchSource(data.CUSTOM_SOURCE_ID)).success, true, 'the next switch works')
    assert.equal((await electronAPI.packageSource.getConfig()).id, data.CUSTOM_SOURCE_ID)
  })

  it('save a local folder, refuse the activation of the broken folder, and scan the folder for its packages', async () => {
    const { electronAPI } = createBridges({ storage: memoryStorage(), delay: immediately })
    const refused = await electronAPI.packageSource.setConfig({ type: 'local-folder', name: 'Local folder', path: data.BROKEN_FOLDER_PATH })
    assert.deepEqual(refused, { success: false, error: data.SOURCE_ACTIVATION_FAILURE })
    assert.equal((await electronAPI.packageSource.getConfig()).id, data.MAINLAND_SOURCE_ID, 'a refused folder changes nothing')

    assert.equal((await electronAPI.packageSource.setConfig({ type: 'local-folder', name: 'Local folder', path: data.LOCAL_FOLDER_PATH })).success, true)
    const config = await electronAPI.packageSource.getConfig()
    assert.equal(config.type, 'local-folder')
    assert.equal('path' in config ? config.path : undefined, data.LOCAL_FOLDER_PATH)

    const scan = await electronAPI.packageSource.scanFolder(data.LOCAL_FOLDER_PATH)
    assert.equal(scan.success, true)
    assert.deepEqual(
      scan.versions.map((item) => item.version),
      [...data.LOCAL_FOLDER_VERSIONS],
    )
    assert.ok(scan.versions.every((item) => item.packageFilename === `hagicode-${item.version}-linux-x64-nort.zip`))
    assert.equal((await electronAPI.packageSource.scanFolder(`${data.DEMO_HOME}/missing`)).success, false)
  })

  it('open the console with the shortcut, answer its help, service and view commands, and close it', async () => {
    const bridges = createBridges({ storage: memoryStorage(), delay: immediately, language: 'en-US' })
    const { electronAPI } = bridges
    const lines: string[] = []
    const effects: unknown[] = []
    const visible: boolean[] = []
    electronAPI.onConsoleOutput((event) => (event.type === 'line' ? lines.push(event.text) : effects.push(event.effect)))
    electronAPI.onConsoleVisibility((event) => visible.push(event.visible))

    assert.equal((await electronAPI.consoleGetState()).visible, false)
    bridges.toggleConsole()
    const state = await electronAPI.consoleGetState()
    assert.equal(state.visible, true)
    assert.equal(state.accelerator, 'CommandOrControl+Alt+Shift+K')
    assert.deepEqual(state.transports, { overlay: 'connected', hid: 'disconnected' })

    await electronAPI.consoleSubmit('help')
    assert.ok(lines.includes('> help'), 'the input is echoed')
    assert.ok(lines.some((line) => line.startsWith('ok  service start')), 'help lists the service commands')
    await electronAPI.consoleSubmit('service start')
    assert.equal((await electronAPI.getWebServiceStatus()).status, 'running')
    assert.ok(lines.includes('ok  web service starting'))
    await electronAPI.consoleSubmit('service stop')
    assert.equal((await electronAPI.getWebServiceStatus()).status, 'stopped')
    assert.ok(lines.includes('ok  web service stopped'))
    await electronAPI.consoleSubmit('view subscription')
    assert.deepEqual(effects, [{ type: 'switch-view', view: 'subscription' }])
    await electronAPI.consoleSubmit('set versionAutoUpdate.enabled=off')
    assert.ok(lines.includes('err not available in the web demo'))
    await electronAPI.consoleSubmit('service sideways')
    assert.ok(lines.includes('err usage: service start|stop|restart'))
    await electronAPI.consoleSubmit('nonsense')
    assert.ok(lines.includes('err unknown command "nonsense", type help'))

    await electronAPI.consoleSubmit('close')
    assert.deepEqual(visible, [true, false])
    assert.equal((await electronAPI.consoleGetState()).visible, false)
    assert.deepEqual(await electronAPI.consoleSubmit('   '), { success: true, result: null })

    const zh: string[] = []
    const zhConsole = createBridges({ storage: memoryStorage(), delay: immediately, language: 'zh-CN' }).electronAPI
    zhConsole.onConsoleOutput((event) => (event.type === 'line' ? zh.push(event.text) : undefined))
    await zhConsole.consoleSubmit('help')
    assert.ok(zh.some((line) => line.includes(STRINGS['zh-CN'].consoleSettingsNote)), 'the help note is in the visitor language')
    await zhConsole.consoleSubmit('guide')
    assert.ok(zh.includes(`err ${STRINGS['zh-CN'].consoleUnavailable}`), 'the unavailable command is in the visitor language')
  })

  it('take the console shortcut on Ctrl+Alt+Shift+K, and on Cmd+Alt+Shift+K on macOS only', () => {
    const ctrl = { ctrlKey: true, altKey: true, shiftKey: true, metaKey: false }
    const cmd = { ctrlKey: false, altKey: true, shiftKey: true, metaKey: true }
    assert.equal(isConsoleShortcut({ key: 'K', ...ctrl }, 'linux'), true)
    assert.equal(isConsoleShortcut({ key: 'k', ...ctrl }, 'windows'), true)
    assert.equal(isConsoleShortcut({ key: 'k', ...ctrl }, 'osx'), false)
    assert.equal(isConsoleShortcut({ key: 'k', ...cmd }, 'osx'), true)
    assert.equal(isConsoleShortcut({ key: 'k', ...cmd }, 'linux'), false)
    assert.equal(isConsoleShortcut({ key: 'j', ...ctrl }, 'linux'), false)
    assert.equal(isConsoleShortcut({ key: 'k', ...ctrl, shiftKey: false }, 'linux'), false)
  })

  it('show the Windows view from the address, and ignore other values', () => {
    assert.equal(platformFromSearch('?platform=windows'), 'windows')
    assert.equal(platformFromSearch('?platform=OSX'), 'osx')
    assert.equal(platformFromSearch('?platform=plan9'), null)
    assert.equal(platformFromSearch(''), null)
  })

  it('move the banner switch through the platforms in turn, and keep the rest of the address', () => {
    assert.equal(nextDemoPlatform('linux'), 'windows')
    assert.equal(nextDemoPlatform('windows'), 'osx')
    assert.equal(nextDemoPlatform('osx'), 'linux')
    assert.equal(addressForPlatform('https://desktop-demo.example.test/app?lang=en#top', 'osx'), 'https://desktop-demo.example.test/app?lang=en&platform=osx#top')
    assert.equal(addressForPlatform('https://desktop-demo.example.test/app?platform=linux', 'windows'), 'https://desktop-demo.example.test/app?platform=windows')
  })

  it('name the platform the banner switch goes to with a placeholder in every Desktop language', () => {
    for (const [language, text] of Object.entries(STRINGS)) {
      assert.equal(text.showPlatform.split('{platform}').length, 2, `${language} has one {platform}`)
      assert.match(text.showPlatform.replace('{platform}', data.DEMO_PLATFORM_NAMES.osx), /macOS/, `${language} shows the platform name`)
    }
  })

  it('show the code page block in the diagnostic on Windows only', async () => {
    const windows = createBridges({ platform: 'windows', storage: memoryStorage(), delay: immediately }).electronAPI
    const onWindows = await windows.systemDiagnostic.run()
    assert.deepEqual(onWindows.data.windowsCodePage, { activeCodePage: '936', outputEncoding: 'gb2312', shell: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' })
    assert.match(onWindows.report, /\[windows-code-page\]\nactiveCodePage=936\n/)

    const onLinux = await createBridges({ storage: memoryStorage(), delay: immediately }).electronAPI.systemDiagnostic.run()
    assert.equal(onLinux.data.windowsCodePage, undefined)
    assert.doesNotMatch(onLinux.report, /windows-code-page/)
  })

  it('show each platform the system values the product reports, and its own installer in the batch command', async () => {
    // The product writes these sections in this order on every platform; only the values and the Windows block differ.
    const common = ['[meta]', '[system]', '[hardware]', '[agent-cli]', '[toolchain]', '[built-in-runtimes]']
    const cases = [
      {
        platform: 'linux' as const,
        sections: ['[system]\nos.name=Demo Linux 42\nos.version=42\n', '[hardware]\ncpu.model=Demo CPU\n'],
        // The Linux values come from /etc/os-release and lscpu; the product prints no section named after them.
        absent: ['[windows-', '[macos-', '[linux-', 'AppImage', 'menu', 'msix'],
        installer: 'install.sh',
        otherInstaller: 'install.ps1',
        batch: ' && \\\n',
      },
      {
        platform: 'osx' as const,
        sections: ['[system]\nos.name=Demo macOS\nos.version=15.4\nos.release=24E-DEMO\n'],
        absent: ['[windows-', '[linux-', '[macos-', 'menu', 'Cmd+', 'bash'],
        installer: 'install.sh',
        otherInstaller: 'install.ps1',
        batch: ' && \\\n',
      },
      {
        platform: 'windows' as const,
        sections: [
          '[system]\nos.name=Microsoft Windows 11 Pro\nos.version=10.0.26100\nos.release=26100\n',
          '[windows-code-page]\nactiveCodePage=936\noutputEncoding=gb2312\nshell=C:\\Program Files\\PowerShell\\7\\pwsh.exe\n',
        ],
        // The product does not print the PowerShell edition or version, nor an MSIX status (see docs/web-demo.md).
        absent: ['[macos-', '[linux-', '[windows-powershell]', 'version=7.4.6', 'msix', 'AppImage', 'menu'],
        installer: 'install.ps1',
        otherInstaller: 'install.sh',
        batch: ' && ^\n',
      },
    ]
    for (const item of cases) {
      const { electronAPI } = createBridges({ platform: item.platform, storage: memoryStorage(), delay: immediately })
      const { report } = await electronAPI.systemDiagnostic.run()
      for (const section of item.sections) assert.ok(report.includes(section), `${item.platform} report shows ${section}`)
      for (const other of item.absent) assert.equal(report.includes(other), false, `${item.platform} report has no ${other}`)
      // The first run has issues, so the report ends with the errors section; only Windows adds its code page block.
      const headers = [...report.matchAll(/^\[([a-z-]+)\]$/gm)].map((match) => `[${match[1]}]`)
      assert.deepEqual(headers, item.platform === 'windows' ? [...common, '[windows-code-page]', '[errors]'] : [...common, '[errors]'], `${item.platform} section order`)

      const snapshot = await electronAPI.dependencyManagement.getSnapshot()
      const batch = buildBatchInstallCommand(filterBatchDefinitions(snapshot.packages.map((status) => status.definition)), null, await electronAPI.getPlatform())
      assert.ok(batch.includes(item.installer), `${item.platform} batch command runs ${item.installer}`)
      assert.equal(batch.includes(item.otherInstaller), false, `${item.platform} batch command has no ${item.otherInstaller}`)
      assert.ok(batch.includes(item.batch), `${item.platform} batch command uses its own line continuation`)
    }
  })

  it('ask the rating prompt for an install ten days old, so the prompt is due as the app shows it after a week', async () => {
    const { electronAPI } = createBridges({ storage: memoryStorage() })
    const state = await electronAPI.getMsstoreRatingPromptState()
    assert.ok(state.installDate, 'an install date is given')
    assert.ok(Date.now() - Date.parse(state.installDate) >= 7 * 86_400_000)
  })

  it('keep a closed rating prompt closed for the rest of the visit', async () => {
    const storage = memoryStorage()
    const first = createBridges({ storage }).electronAPI
    assert.equal((await first.getMsstoreRatingPromptState()).dismissedAt, undefined)
    const { dismissedAt } = await first.dismissMsstoreRatingPrompt()
    assert.ok(dismissedAt)
    assert.equal((await createBridges({ storage }).electronAPI.getMsstoreRatingPromptState()).dismissedAt, dismissedAt)
  })

  it('report no active version for the web app logs when there is neither a log nor a version', async () => {
    const { electronAPI, clearActiveVersion } = createBridges({ delay: immediately })
    assert.equal(clearActiveVersion(), true)
    assert.deepEqual(await electronAPI.logDirectory.open('web-app'), { success: false, error: 'no_active_version' })
  })
})

/** Runs the queued waits until none is left, so a load and the retry after it both finish. */
function waitQueue() {
  const jobs: Array<() => void> = []
  return {
    wait: (_ms: number, callback: () => void) => void jobs.push(callback),
    flush: () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) job()
    },
  }
}

const settle = () => new Promise((done) => setImmediate(done))

describe('web demo: web view, startup shell, version logs and update check', () => {
  it('fail the first web view load on its port, and let Retry load the page', () => {
    const view: WebViewElementLike = new EventTarget()
    const events: string[] = []
    const failures: Array<{ isTopLevel?: boolean; errorDescription?: string }> = []
    for (const type of ['did-start-loading', 'did-stop-loading', 'did-finish-load', 'did-fail-load', 'crashed']) {
      view.addEventListener(type, (event) => {
        events.push(type)
        if (type === 'did-fail-load') {
          const { isTopLevel, errorDescription } = event as Event & { isTopLevel?: boolean; errorDescription?: string }
          failures.push({ isTopLevel, errorDescription })
        }
      })
    }
    const queue = waitQueue()
    let loaded = 0
    standInForWebView(view, { firstLoad: data.webViewFirstLoad(data.WEB_LOAD_FAILS_PORT), wait: queue.wait, onLoaded: () => (loaded += 1) })
    queue.flush()
    assert.deepEqual(events, ['did-start-loading', 'did-fail-load', 'did-stop-loading'])
    assert.deepEqual(failures, [{ isTopLevel: true, errorDescription: data.WEB_VIEW_ERROR_DESCRIPTION }])
    assert.equal(loaded, 0, 'no page while the load fails')

    view.reload?.()
    queue.flush()
    assert.deepEqual(events.slice(3), ['did-start-loading', 'did-stop-loading', 'did-finish-load'], 'Retry loads the page')
    assert.equal(loaded, 1)
  })

  it('crash the first web view load on its port, and let Retry load the page', () => {
    const view: WebViewElementLike = new EventTarget()
    const events: string[] = []
    for (const type of ['did-start-loading', 'did-stop-loading', 'did-finish-load', 'crashed']) view.addEventListener(type, () => events.push(type))
    const queue = waitQueue()
    standInForWebView(view, { firstLoad: data.webViewFirstLoad(data.WEB_CRASH_PORT), wait: queue.wait })
    queue.flush()
    assert.deepEqual(events, ['did-start-loading', 'crashed'])

    view.reload?.()
    queue.flush()
    assert.deepEqual(events.slice(2), ['did-start-loading', 'did-stop-loading', 'did-finish-load'])
  })

  it('load the page at once on any other port', () => {
    const view: WebViewElementLike = new EventTarget()
    const events: string[] = []
    for (const type of ['did-start-loading', 'did-stop-loading', 'did-finish-load', 'did-fail-load', 'crashed']) view.addEventListener(type, () => events.push(type))
    const queue = waitQueue()
    standInForWebView(view, { firstLoad: data.webViewFirstLoad(36557), wait: queue.wait })
    queue.flush()
    assert.deepEqual(events, ['did-start-loading', 'did-stop-loading', 'did-finish-load'])
    assert.equal(typeof view.reload, 'function', 'Refresh has a reload to call')
    assert.equal(data.webViewFirstLoad(data.WEB_LOAD_FAILS_PORT), 'load-fails')
    assert.equal(data.webViewFirstLoad(data.WEB_CRASH_PORT), 'crashes')
  })

  it('start the service on the web view ports, so the web view is shown', async () => {
    for (const port of [data.WEB_LOAD_FAILS_PORT, data.WEB_CRASH_PORT]) {
      const { electronAPI } = createBridges({ delay: immediately, storage: memoryStorage() })
      await electronAPI.setWebServiceConfig({ port })
      assert.equal((await electronAPI.startWebService()).success, true, `port ${port} starts`)
    }
  })

  it('show the cold start loading state, then the ready snapshot', async () => {
    const { electronAPI, webViewFirstLoad } = createBridges({ delay: immediately, storage: memoryStorage() })
    assert.equal(electronAPI.bootstrap.getCachedSnapshot(), null, 'no cached snapshot on a cold start')
    assert.equal((await electronAPI.bootstrap.getSnapshot()).status, 'ready')
    assert.equal(webViewFirstLoad(), null, 'the default port loads the page at once')
  })

  it('show the startup error shell until Retry clears it, and keep that across a reload', async () => {
    const storage = memoryStorage()
    const first = createBridges({ delay: immediately, storage })
    first.showStartupError()

    const reloaded = createBridges({ delay: immediately, storage })
    const snapshot = await reloaded.electronAPI.bootstrap.getSnapshot()
    assert.equal(snapshot.status, 'error')
    assert.equal(snapshot.summary, data.STARTUP_ERROR_SUMMARY)
    assert.equal(snapshot.details, data.STARTUP_ERROR_DETAILS)
    assert.deepEqual(snapshot.recovery, { canRetry: true, canOpenDesktopLogs: true })
    assert.equal(snapshot.diagnostics[0]?.normalizedPath, data.demoPaths.data)

    assert.equal((await reloaded.electronAPI.bootstrap.refresh()).status, 'ready', 'Retry gives the ready snapshot')
    assert.equal((await createBridges({ delay: immediately, storage }).electronAPI.bootstrap.getSnapshot()).status, 'ready')
  })

  it('open a version logs folder with the result the app gets: opened, not found or an error', async () => {
    const notices: string[] = []
    const { electronAPI } = createBridges({ delay: immediately, storage: memoryStorage(), language: 'en-US', onNotice: (message) => notices.push(message) })
    const opened = await electronAPI.versionOpenLogs(versionId('0.2.15', 'linux'))
    assert.deepEqual(opened, { success: true })
    assert.deepEqual(notices, [STRINGS['en-US'].logsOpened], 'the banner says no folder opens in the demo')

    assert.deepEqual(await electronAPI.versionOpenLogs(versionId('0.2.14', 'linux')), { success: false, error: 'logs_not_found' })
    assert.deepEqual(await electronAPI.versionOpenLogs(versionId('0.2.13', 'linux')), { success: false, error: 'logs_not_found' }, 'not installed has no folder')

    assert.equal((await electronAPI.installWebServicePackage(versionId('0.2.12', 'linux'))).success, true)
    assert.deepEqual(await electronAPI.versionOpenLogs(versionId('0.2.12', 'linux')), { success: false, error: 'open_failed' })
    assert.equal(notices.length, 1, 'the failure adds no banner notice')
  })

  it('never report no_active_version for a version logs folder (the app never assigns it there)', async () => {
    const { electronAPI } = createBridges({ delay: immediately, storage: memoryStorage() })
    for (const version of data.SERVER_VERSIONS) {
      const result = await electronAPI.versionOpenLogs(versionId(version, 'linux'))
      assert.notEqual(result.error, 'no_active_version')
    }
    await electronAPI.versionSwitch(versionId('0.2.14', 'linux'))
    assert.equal((await electronAPI.versionOpenLogs(versionId('0.2.14', 'linux'))).error, 'logs_not_found')
  })

  it('show the update card as checking for a while after the check starts, then what the check found', async () => {
    const waits: Array<() => void> = []
    const { electronAPI, checkForUpdates } = createBridges({ delay: () => new Promise<void>((done) => waits.push(done)), storage: memoryStorage() })
    const statuses: string[] = []
    electronAPI.onVersionUpdateChanged((snapshot) => statuses.push(snapshot.status))

    assert.equal(checkForUpdates(), true)
    assert.equal((await electronAPI.versionGetUpdateSnapshot()).status, 'checking')
    assert.equal(checkForUpdates(), false, 'a second check waits for the first')
    waits.splice(0).forEach((done) => done())
    await settle()
    assert.deepEqual(statuses, ['checking', 'ready'])
    assert.equal((await electronAPI.versionGetUpdateSnapshot()).status, 'ready')
  })

  it('leave the update card disabled, with no check, when Background Updates is off', async () => {
    const notices: string[] = []
    const { electronAPI, checkForUpdates } = createBridges({ delay: immediately, storage: memoryStorage(), language: 'en-US', onNotice: (message) => notices.push(message) })
    await electronAPI.versionSetAutoUpdateSettings({ enabled: false, retainedArchiveCount: 2 })
    assert.equal((await electronAPI.versionGetUpdateSnapshot()).status, 'disabled')
    assert.equal(checkForUpdates(), false)
    assert.deepEqual(notices, [STRINGS['en-US'].checkUpdatesOff])
    assert.equal((await electronAPI.versionGetUpdateSnapshot()).status, 'disabled')
  })

  it('have the new demo text in every Desktop language', () => {
    for (const language of SUPPORTED_DESKTOP_LANGUAGE_CODES) {
      for (const key of ['checkUpdates', 'checkUpdatesOff', 'startupError', 'logsOpened', 'webViewPlaceholder'] as const) {
        assert.ok(STRINGS[language][key].trim().length > 0, `${language} ${key}`)
      }
    }
  })
})
