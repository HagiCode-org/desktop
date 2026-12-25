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
  filterBatchDefinitions,
  getManagedPackageDisplayStatus,
  getManagedPackageRequiredVersion,
  isPackageSelectable,
} from '../../renderer/components/dependency-management/dependencyManagementPageModel.js'
import { browserLanguage, createBridges, isPublicWebUrl, WEB_DEMO_URL, type DemoStorage } from '../bridges.js'
import * as data from '../data.js'
import { versionId } from '../data.js'
import { STRINGS } from '../strings.js'
import type { DownloadProgress } from '../../types/onboarding.js'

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

/** Records the startup phase events the app receives, in order. */
function recordPhases(electronAPI: ReturnType<typeof createBridges>['electronAPI']) {
  const phases: Array<{ phase: string; message?: string; slow?: boolean; elapsedMs?: number }> = []
  electronAPI.onWebServiceStartupPhaseChange((event: (typeof phases)[number]) => phases.push(event))
  return phases
}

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

    // The first download of the newest version fails (see docs/web-demo.md, Scenarios); the retry succeeds.
    assert.equal((await electronAPI.installWebServicePackage(newest)).success, false)
    assert.equal(stages.at(-1), 'error')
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

  it('refuse to uninstall the active version and a locked version, each with its reason', async () => {
    const notices: string[] = []
    const { electronAPI } = createBridges({ delay: immediately, language: 'en-US', onNotice: (message) => notices.push(message) })

    assert.equal(await electronAPI.versionUninstall(versionId('0.2.15', 'linux')), false)
    assert.equal(notices.at(-1), STRINGS['en-US'].uninstallActive)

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
    assert.equal((await electronAPI.versionOpenLogs(versionId('0.2.15', 'linux'))).success, false)
    assert.equal((await electronAPI.bootstrap.openDesktopLogs()).success, false)
    assert.deepEqual(notices, [STRINGS['en-US'].openFolder, STRINGS['en-US'].openFolder, STRINGS['en-US'].openFolder])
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
})
