/**
 * The preload bridges of the web demo. They stand in for `src/preload/`, keep their state in memory and in
 * sessionStorage (closing the tab resets the demo), and never reach a file, a process or a network service.
 * `__tests__/bridges.test.ts` fails when the renderer calls a method that is missing here.
 *
 * The bridges an edition may not have (`subscription`, `turboEngineLicense`, `msstoreDonationItem`) are left
 * out, so the app hides those features. `docs/web-demo.md` lists the scenarios (ports, versions, retries) that
 * make the failure states reachable.
 */
import { DEFAULT_DESKTOP_LANGUAGE, normalizeDesktopLanguageCode, type DesktopLanguageCode } from '../shared/desktop-languages.js'
import type { NotificationParams, NotificationResult, NotificationShownPayload, NotificationTransport } from '../shared/api.js'
import type { DesktopBootstrapSnapshot } from '../types/bootstrap.js'
import type { DebugOptionsBridge, DebugOptionsSettings } from '../types/debug-options.js'
import type { DependencyManagementBridge, DependencyManagementSnapshot } from '../types/dependency-management.js'
import { createDefaultDistributionModeState } from '../types/distribution-mode.js'
import type { LogDirectoryBridge, LogDirectoryTarget, LogDirectoryTargetStatus } from '../types/log-directory.js'
import type { DownloadProgress, LegalDocumentType, OnboardingShowPayload, OnboardingTriggerResult } from '../types/onboarding.js'
import type { RuntimeDataPathBridge, RuntimeDataPathPreset, RuntimeDataPathSettingsSnapshot } from '../types/runtime-data-path.js'
import type { ServiceRegion, ServiceRegionState } from '../types/service-region.js'
import type { StoreLicenseSnapshot, StoreLicensePurchaseOutcome } from '../types/store-license.js'
import { createDefaultSubscriptionSnapshot, type SubscriptionBridge, type SubscriptionSnapshot } from '../types/subscription.js'
import { createDefaultTurboEngineLicenseSnapshot, type TurboEngineLicenseBridge, type TurboEngineLicenseSnapshot } from '../types/turboengine-license.js'
import type { SystemDiagnosticBridge, SystemDiagnosticResult } from '../types/system-diagnostic.js'
import type { VersionDownloadMode, VersionInstallStage, VersionDownloadProgress } from '../types/version-download.js'
import { buildAccessUrl, DEFAULT_WEB_SERVICE_HOST, DEFAULT_WEB_SERVICE_PORT, normalizeListenHost } from '../types/web-service-network.js'
import { CONSOLE_VIEW_NAMES, type ConsoleOutputEvent, type ConsoleResult, type ConsoleState, type ConsoleTransportStatus } from '../shared/console-types.js'
import * as data from './data.js'
import { STRINGS } from './strings.js'

export const STORAGE_KEY = 'hagicode-desktop-web-demo-v1'

/** The console shortcut of the desktop app: `CommandOrControl+Alt+Shift+K` (Cmd on macOS, Ctrl elsewhere). */
export const CONSOLE_ACCELERATOR = 'CommandOrControl+Alt+Shift+K'

/** The keyboard event fields the console shortcut reads. */
export interface ConsoleKeyEvent {
  key: string
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

/** Whether a key press is the console shortcut on this platform: Cmd+Alt+Shift+K on macOS, Ctrl+Alt+Shift+K elsewhere. */
export function isConsoleShortcut(event: ConsoleKeyEvent, platform: data.DemoPlatform): boolean {
  if (event.key.toLowerCase() !== 'k' || !event.altKey || !event.shiftKey) return false
  return platform === 'osx' ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
}

/**
 * A platform the visitor asks for in the address (`?platform=windows`), so a Linux or macOS browser can show the
 * Windows view (the code page block, the Windows platform strings). Unknown values are ignored.
 */
export function platformFromSearch(search: string): data.DemoPlatform | null {
  const value = new URLSearchParams(search).get('platform')?.toLowerCase()
  return data.DEMO_PLATFORMS.find((platform) => platform === value) ?? null
}

/** The platform the banner's switch goes to next: Linux, Windows, macOS, then Linux again. */
export function nextDemoPlatform(platform: data.DemoPlatform): data.DemoPlatform {
  return data.DEMO_PLATFORMS[(data.DEMO_PLATFORMS.indexOf(platform) + 1) % data.DEMO_PLATFORMS.length]
}

/** The address of the same page with `platform` set, so a reload shows that platform's view. Other parts are kept. */
export function addressForPlatform(href: string, platform: data.DemoPlatform): string {
  const url = new URL(href)
  url.searchParams.set('platform', platform)
  return url.toString()
}

/**
 * Stored before a guided tour that starts the service: the seed with the managed toolchain already found, so that Start
 * starts the service instead of opening Dependency management.
 */
export const TOUR_STATE = JSON.stringify({ toolchainFound: true })

/**
 * `?scenarios=1` shows the retained scenarios: the demo-only buttons, the dependency alert that blocks the first Start,
 * the region prompt and the in-app web view. Without it the demo keeps to one path: start the service, then open Hagicode in a new tab.
 */
export function scenariosFromSearch(search: string): boolean {
  return new URLSearchParams(search).get('scenarios') === '1'
}

/** The shape of `get-web-service-status`; `src/preload/` is not type-checked, so it is not imported from there. */
export interface DemoProcessInfo {
  status: 'running' | 'stopped'
  phase: 'idle' | 'checking_version' | 'checking_dependencies' | 'spawning' | 'waiting_listening' | 'health_check' | 'running' | 'error'
  uptime: number
  startTime: number | null
  pid: number | null
  url: string | null
  restartCount: number
  host: string
  port: number
}

/** A startup phase event, as `web-service-startup-phase` sends it. */
interface StartupPhaseEvent {
  phase: DemoProcessInfo['phase']
  message?: string
  timestamp: number
  slow?: boolean
  elapsedMs?: number
}

/** The update snapshot the update card reads (`versionGetUpdateSnapshot`). */
interface UpdateVersionRef {
  id: string
  version: string
  packageFilename: string
  platform: string
  sourceType?: string
}

interface UpdateSnapshot {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'failed' | 'disabled'
  currentVersion: UpdateVersionRef | null
  latestVersion: UpdateVersionRef | null
  downloadedVersionId: string | null
  lastCheckedAt: string | null
  lastUpdatedAt: string | null
  disabledReason: 'settings-disabled' | 'portable-mode' | 'steam-mode' | 'no-package-source' | null
  cachedArchives: Array<{
    versionId: string
    version: string
    packageFilename: string
    cachePath: string
    retainedAt: string
    verifiedAt: string
    fileSize: number
    sourceType?: string
  }>
  failure: { message: string; at: string } | null
}

interface DemoState {
  installed: string[]
  active: string | null
  /** A status other than `installed-ready`, by version. */
  status: Partial<Record<string, data.InstalledStatus>>
  /** Install and reinstall calls so far, by version: the first ones fail when `INSTALL_FAILURES` says so. */
  attempts: Partial<Record<string, number>>
  /** Uninstall calls that failed so far, by version. */
  uninstallAttempts: Partial<Record<string, number>>
  updateFailure: { message: string; at: string } | null
  running: boolean
  startedAt: number | null
  restartCount: number
  /** The next stop fails (set by a start from the stopped state on `STOP_FAILS_ONCE_PORT`). */
  stopFailurePending: boolean
  /** The web app has written its logs: the service has started once (the logs folder exists from then on). */
  logsWritten: boolean
  /** The next page load shows the startup error shell (demo only, see `showStartupError`); Retry clears it. */
  startupError: boolean
  /** The vanishing version (`data.VANISHING_VERSION`) has gone once, so the list dropped it. */
  vanished: boolean
  /** When the visitor closed the rating prompt. */
  ratingDismissedAt: string | null
  host: string
  port: number
  region: ServiceRegionState
  mirrorEnabled: boolean
  autoUpdate: { enabled: boolean; retainedArchiveCount: number }
  runtimeDataPreset: RuntimeDataPathPreset
  debug: DebugOptionsSettings
  sourceId: string
  diagnostic: SystemDiagnosticResult | null
  /** Diagnostic runs so far: the outcome follows the run number (see `systemDiagnostic.run`). */
  diagnosticRuns: number
  /** Visits to Dependency management so far: each visit reads the metadata afresh (see `data.DEPENDENCY_READINGS`). */
  dependencyVisits: number
  /**
   * Node.js and npm are in the managed toolchain. They are missing until the first visit to Dependency management has
   * read them, so the dashboard's readiness check blocks Start until then (see `docs/web-demo.md`, Scenarios).
   */
  toolchainFound: boolean
  /** Npm mirror saves that failed so far (see `data.MIRROR_SAVE_FAILURES`). */
  mirrorSaveFailures: number
  /** The first-run wizard is due: it shows at the next start, until the visitor finishes or skips it. */
  onboardingPending: boolean
  /** The sponsor plan's license as the page reads it, and how many refreshes and purchases the visit made. */
  subscription: LicenseProgress<SubscriptionSnapshot>
  /** TurboEngine's license, counted the same way. */
  turboEngine: LicenseProgress<TurboEngineLicenseSnapshot>
  /** The saved package sources (the list the source tab shows), and the id of the one in use. */
  sources: data.DemoPackageSource[]
  /** Switches to the custom source that failed so far (see `data.CUSTOM_SOURCE_ID`). */
  sourceSwitchFailures: number
}

/** A license as the visitor has seen it: the snapshot once read, and the steps taken so far. */
export interface LicenseProgress<TSnapshot> {
  snapshot: TSnapshot | null
  refreshes: number
  purchases: number
}

export type DemoStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export interface DemoOptions {
  storage?: DemoStorage | null
  /** How long the simulated work takes; tests pass an immediate one. */
  delay?: (ms: number) => Promise<void>
  platform?: data.DemoPlatform
  /** The Desktop version the demo shows. */
  version?: string
  language?: DesktopLanguageCode
  /** An action the demo cannot do, where the app itself might show nothing. */
  onNotice?: (message: string) => void
  onLanguage?: (language: DesktopLanguageCode) => void
  openUrl?: (url: string) => void
  /** Seeds the demo so that nothing stands between the visitor and a running service (see `scenariosFromSearch`). */
  mainPath?: boolean
}

/** The first of the browser's languages that the app supports, else the app's default. */
export function browserLanguage(tags: readonly string[]): DesktopLanguageCode {
  for (const tag of tags) {
    const found = normalizeDesktopLanguageCode(tag)
    if (found) return found
  }
  return DEFAULT_DESKTOP_LANGUAGE
}

export function browserPlatform(userAgent: string): data.DemoPlatform {
  if (/windows/i.test(userAgent)) return 'windows'
  return /mac os|macintosh/i.test(userAgent) ? 'osx' : 'linux'
}

const NODE_PLATFORMS = { linux: 'linux', windows: 'win32', osx: 'darwin' } as const

const NOTIFICATION_TRANSPORT: Record<data.DemoPlatform, NotificationTransport> = {
  linux: 'linux-libnotify',
  windows: 'windows-toast',
  osx: 'macos-notification-center',
}

/** Stands in for the installed app's own service: the web app with made-up data (`repos/web`, `web/src/web-demo`). */
export const WEB_DEMO_URL = 'https://web-demo.hagicode.com'

/** A web address the visitor's browser can open. A local one would reach the visitor's own machine. */
export function isPublicWebUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url)
    return (protocol === 'https:' || protocol === 'http:') && !['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(hostname)
  } catch {
    return false
  }
}

function events<T extends unknown[]>() {
  const listeners = new Set<(...args: T) => void>()
  return {
    on: (callback: (...args: T) => void) => {
      listeners.add(callback)
      return () => void listeners.delete(callback)
    },
    emit: (...args: T) => listeners.forEach((callback) => callback(...args)),
  }
}

export function createBridges({
  storage = null,
  delay = (ms) => new Promise((done) => setTimeout(done, ms)),
  platform = 'linux',
  version: desktopVersion = '0.0.0',
  language = DEFAULT_DESKTOP_LANGUAGE,
  onNotice = () => {},
  onLanguage = () => {},
  openUrl = () => {},
  mainPath = false,
}: DemoOptions = {}) {
  const seed = (): DemoState => ({
    installed: [...data.INITIAL_INSTALLED],
    active: data.INITIAL_ACTIVE,
    status: { ...data.INITIAL_STATUS },
    attempts: {},
    uninstallAttempts: {},
    updateFailure: null,
    running: false,
    startedAt: null,
    restartCount: 0,
    stopFailurePending: false,
    logsWritten: false,
    startupError: false,
    vanished: false,
    ratingDismissedAt: null,
    host: DEFAULT_WEB_SERVICE_HOST,
    port: DEFAULT_WEB_SERVICE_PORT,
    // Not explicit: the dashboard asks for the region once per launch, as it does on a fresh install. Off the main path.
    region: { region: language.startsWith('zh') ? 'CN' : 'INTERNATIONAL', isExplicit: mainPath },
    mirrorEnabled: false,
    autoUpdate: { enabled: true, retainedArchiveCount: 2 },
    runtimeDataPreset: 'userData-runtime-data',
    debug: { useIgnoreScriptsForManagedNpm: false, skipPurchaseSimulateSuccess: false },
    sourceId: data.MAINLAND_SOURCE_ID,
    diagnostic: null,
    diagnosticRuns: 0,
    dependencyVisits: 0,
    toolchainFound: mainPath,
    mirrorSaveFailures: 0,
    onboardingPending: false,
    subscription: { snapshot: null, refreshes: 0, purchases: 0 },
    turboEngine: { snapshot: null, refreshes: 0, purchases: 0 },
    sources: data.seedPackageSources(),
    sourceSwitchFailures: 0,
  })
  const load = (): DemoState => {
    try {
      const stored = storage?.getItem(STORAGE_KEY)
      if (stored) return { ...seed(), ...(JSON.parse(stored) as Partial<DemoState>) }
    } catch {
      // Blocked or damaged storage: the demo starts from the seed.
    }
    return seed()
  }
  const state = load()
  const save = () => {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(state))
    } catch {
      // Storage is optional; the state still lives in memory.
    }
  }

  let currentLanguage = language
  const resolve = <T>(value: T): Promise<T> => Promise.resolve(value)
  const text = () => STRINGS[currentLanguage]
  const unsupported = () => STRINGS[currentLanguage].unsupported
  const notify = () => onNotice(unsupported())
  const refused = () => {
    notify()
    return resolve({ success: false, error: unsupported() })
  }
  // Opening a folder needs the desktop app; the banner says so, and the app shows its own "could not open" toast.
  const refusedOpenFolder = (_target?: unknown) => {
    onNotice(text().openFolder)
    return resolve({ success: false, error: 'open_failed' as const })
  }

  const openWebDemo = () => {
    openUrl(WEB_DEMO_URL)
    return resolve({ success: true })
  }

  const statusChanged = events<[DemoProcessInfo]>()
  /** The view the app should show (`view-change`); the in-app web view is one of them. */
  const viewChanged = events<[string]>()
  const phaseChanged = events<[StartupPhaseEvent]>()
  const installedChanged = events<[ReturnType<typeof installedVersions>]>()
  const activeChanged = events<[ReturnType<typeof activeVersion>]>()
  const installProgress = events<[VersionDownloadProgress]>()
  const updateChanged = events<[UpdateSnapshot]>()
  const notificationShown = events<[NotificationShownPayload]>()
  const sourceChanged = events<[unknown]>()
  const regionChanged = events<[ServiceRegionState]>()
  const onboardingShow = events<[OnboardingShowPayload]>()
  const wizardDownload = events<[DownloadProgress]>()
  const subscribe = () => () => {}

  /** The install that is downloading the newest version right now, which the update card shows as downloading. */
  let updating: string | null = null
  const statusOf = (version: string): data.InstalledStatus => state.status[version] ?? 'installed-ready'
  const installedVersions = () =>
    data.SERVER_VERSIONS.filter((v) => state.installed.includes(v)).map((v) =>
      data.installedVersion(v, platform, state.active, statusOf(v), data.invalidValidation(statusOf(v), v, platform, desktopVersion)),
    )
  const activeVersion = () => installedVersions().find((v) => v.isActive) ?? null
  const findVersion = (id: string) => data.SERVER_VERSIONS.find((v) => v === id || data.versionId(v, platform) === id)
  const versionRef = (v: { id: string; version: string; packageFilename: string; platform: string; sourceType?: string }): UpdateVersionRef => ({
    id: v.id,
    version: v.version,
    packageFilename: v.packageFilename,
    platform: v.platform,
    sourceType: v.sourceType,
  })
  /** A background update check is running (not kept: a reload ends it). See `checkForUpdates`. */
  let checking = false
  const updateSnapshot = (): UpdateSnapshot => {
    const latest = data.availableVersion(data.SERVER_VERSIONS[0], platform)
    const current = activeVersion()
    const base: UpdateSnapshot = {
      status: 'idle',
      currentVersion: current ? versionRef(current) : null,
      latestVersion: versionRef(latest),
      downloadedVersionId: null,
      lastCheckedAt: data.daysAgo(0),
      lastUpdatedAt: null,
      disabledReason: null,
      cachedArchives: [],
      failure: null,
    }
    if (!state.autoUpdate.enabled) return { ...base, status: 'disabled', disabledReason: 'settings-disabled' }
    if (checking) return { ...base, status: 'checking' }
    if (updating) return { ...base, status: 'downloading' }
    if (state.updateFailure) return { ...base, status: 'failed', failure: state.updateFailure }
    if (current?.version === latest.version) return base
    if (state.installed.includes(latest.version)) {
      const archive = {
        versionId: latest.id,
        version: latest.version,
        packageFilename: latest.packageFilename,
        cachePath: `${data.demoPaths.data}/cache/updates/${latest.packageFilename}`,
        retainedAt: data.daysAgo(0),
        verifiedAt: data.daysAgo(0),
        fileSize: latest.size,
        sourceType: latest.sourceType,
      }
      return { ...base, status: 'ready', downloadedVersionId: latest.id, cachedArchives: [archive] }
    }
    return { ...base, status: 'ready' }
  }
  const publishVersions = () => {
    save()
    installedChanged.emit(installedVersions())
    activeChanged.emit(activeVersion())
    updateChanged.emit(updateSnapshot())
  }
  /**
   * Demo only: the app has no way to leave a version installed but not active, so no control in the page does this.
   * The banner's button calls it, and the installed versions then get their own uninstall controls, which the app
   * already has for non-active versions. The app's Switch brings an active version back.
   */
  const clearActiveVersion = (): boolean => {
    if (!state.active) return false
    if (state.running) {
      onNotice(text().clearActiveNeedsStop)
      return false
    }
    state.active = null
    publishVersions()
    onNotice(text().clearActiveDone)
    return true
  }

  /**
   * Demo only: the app checks for newer versions in the background, and the update card shows Checking while it does.
   * The banner's button starts a check. It takes `UPDATE_CHECK_MS`, then the card shows what the check found. With
   * Background Updates off the app does not check, so the demo says so.
   */
  const checkForUpdates = (): boolean => {
    if (!state.autoUpdate.enabled) {
      onNotice(text().checkUpdatesOff)
      return false
    }
    if (checking) return false
    checking = true
    updateChanged.emit(updateSnapshot())
    void delay(data.UPDATE_CHECK_MS).then(() => {
      checking = false
      updateChanged.emit(updateSnapshot())
    })
    return true
  }

  /** Demo only: the next page load shows the startup error shell (`startupErrorSnapshot`). The banner reloads the page. */
  const showStartupError = (): void => {
    state.startupError = true
    save()
  }

  /** Installed ten days before the visit, so the rating prompt is due until the visitor closes it. */
  const ratingPromptState = () => ({ installDate: data.daysAgo(10), ...(state.ratingDismissedAt ? { dismissedAt: state.ratingDismissedAt } : {}) })

  const processInfo = (): DemoProcessInfo => ({
    status: state.running ? 'running' : 'stopped',
    phase: state.running ? 'running' : 'idle',
    uptime: state.startedAt ? Date.now() - state.startedAt : 0,
    startTime: state.startedAt,
    pid: state.running ? 4242 : null,
    url: state.running ? buildAccessUrl(state.host, state.port) : null,
    restartCount: state.restartCount,
    host: state.host,
    port: state.port,
  })

  /**
   * Walks the startup stages in order. The port picks the scenario: a failing port stops at its stage with an
   * `error` phase and a startup failure, the slow port waits longer in `waiting_listening`, and any other port starts.
   */
  const startService = async () => {
    if (!state.active) return { success: false as const, error: { type: 'no-active-version', details: '' } }
    const version = state.active
    const port = state.port
    const failStage = data.STARTUP_FAILURE_PORTS[port] as data.StartupStage | undefined
    const stamp = (line: string) => `[${new Date().toISOString()}] ${line}`
    const scenario = data.START_ERROR_PORTS[port]
    if (scenario) {
      // The stages up to the one the error comes from, then the error the main process reports, with no log.
      for (const stage of data.STARTUP_STAGES.slice(0, data.STARTUP_STAGES.indexOf(scenario.stage) + 1)) {
        phaseChanged.emit({ phase: stage, timestamp: Date.now() })
        await delay(350)
      }
      phaseChanged.emit({ phase: 'error', message: scenario.details, timestamp: Date.now() })
      const { type, details, code } = scenario
      return { success: false as const, error: { type, details, ...(code ? { code } : {}) } }
    }
    state.logsWritten = true
    save()
    // The header makes a copied log say which version and address it is for.
    const log: string[] = [stamp(`Starting hagicode ${version} on ${state.host}:${port}`)]
    for (const stage of data.STARTUP_STAGES) {
      phaseChanged.emit({ phase: stage, timestamp: Date.now() })
      log.push(stamp(data.startupStageLine(stage, version, platform, port)))
      if (port === data.SLOW_START_PORT && stage === 'waiting_listening') {
        await delay(data.SLOW_START_NOTICE_MS)
        phaseChanged.emit({ phase: stage, timestamp: Date.now(), slow: true, elapsedMs: data.SLOW_START_NOTICE_MS })
        await delay(data.SLOW_START_WAIT_MS - data.SLOW_START_NOTICE_MS)
      } else {
        await delay(350)
      }
      if (stage === failStage) {
        const detail = data.startupFailureDetail(stage, version, platform, port, text())
        const lines = [...log, ...detail.lines.map(stamp)]
        const kept = detail.truncated ? lines.slice(-data.TRUNCATED_LOG_LINES) : lines
        phaseChanged.emit({ phase: 'error', message: detail.summary, timestamp: Date.now() })
        return {
          success: false as const,
          error: { type: 'startup-failed', details: detail.summary },
          startupFailure: {
            summary: detail.summary,
            log: (detail.truncated ? [data.truncatedLogMarker(), ...kept] : kept).join('\n'),
            port,
            timestamp: new Date().toISOString(),
            truncated: detail.truncated,
          },
        }
      }
    }
    // Arms the failing stop only when the service was stopped: a start on a running service (the card's Start
    // after a failed stop) must not arm it again, or the visitor could never stop it.
    if (!state.running) state.stopFailurePending = port === data.STOP_FAILS_ONCE_PORT
    state.running = true
    state.startedAt = Date.now()
    save()
    phaseChanged.emit({ phase: 'running', timestamp: Date.now() })
    statusChanged.emit(processInfo())
    return { success: true as const }
  }
  const stopService = async () => {
    await delay(500)
    if (state.stopFailurePending) {
      // Fails once; the next stop goes through, so the visitor can retry.
      state.stopFailurePending = false
      save()
      return false
    }
    state.running = false
    state.startedAt = null
    save()
    statusChanged.emit(processInfo())
    return true
  }

  /**
   * Installs a version. The first attempts of the versions in `INSTALL_FAILURES` fail after the download has
   * started; the retry runs through the source fallback. Returns the result the app expects.
   */
  const runInstall = async (version: string, autoSwitch: boolean, isUpdate: boolean) => {
    const total = data.availableVersion(version, platform).size
    const attempt = (state.attempts[version] ?? 0) + 1
    state.attempts[version] = attempt
    const failing = attempt <= (data.INSTALL_FAILURES[version] ?? 0)
    const mode: VersionDownloadMode = attempt > 1 ? 'source-fallback' : 'http-direct'
    const progress = (stage: VersionInstallStage, percentage: number, message?: string, verified?: boolean) =>
      installProgress.emit({
        stage,
        percentage,
        current: (total * percentage) / 100,
        total,
        mode,
        ...(message ? { message } : {}),
        ...(verified === undefined ? {} : { verified }),
      })

    progress('queued', 0)
    await delay(400)
    progress('downloading', 15, mode === 'source-fallback' ? 'source-fallback-active' : 'direct-http')
    await delay(400)
    progress('downloading', 55)
    await delay(400)
    if (failing) {
      progress('error', 55)
      if (isUpdate) state.updateFailure = { message: data.DOWNLOAD_FAILURE_MESSAGE, at: new Date().toISOString() }
      return { success: false, autoSwitched: false, activeVersionId: null as string | null }
    }

    progress('downloading', 90)
    await delay(400)
    progress('verifying', 94, 'sha256-verifying')
    await delay(400)
    progress('verifying', 96, 'sha256-verified', true)
    progress('extracting', 98, 'extracting-package')
    await delay(400)
    const autoSwitched = autoSwitch && !state.running
    if (autoSwitched) {
      progress('switching', 99, 'switching-active-version')
      await delay(400)
    }
    progress('completed', 100, 'installation-complete')

    if (!state.installed.includes(version)) state.installed.push(version)
    state.status[version] = data.STATUS_AFTER_INSTALL[version] ?? 'installed-ready'
    if (autoSwitched) state.active = version
    if (isUpdate) state.updateFailure = null
    return { success: true, autoSwitched, activeVersionId: state.active ? data.versionId(state.active, platform) : null }
  }
  const install = async (version: string, autoSwitch = false) => {
    const isUpdate = version === data.SERVER_VERSIONS[0]
    if (isUpdate) {
      updating = version
      updateChanged.emit(updateSnapshot())
    }
    const result = await runInstall(version, autoSwitch, isUpdate)
    updating = null
    publishVersions()
    return result
  }

  const availableVersions = () => data.SERVER_VERSIONS.map((v) => data.availableVersion(v, platform))

  // --- Package sources: the saved list, the one in use, a folder that activates or fails -----------------------
  const sourceConfig = (source: data.DemoPackageSource) => ({
    id: source.id,
    type: source.type,
    name: source.name,
    createdAt: source.createdAt,
    ...(source.type === 'http-index' ? { indexUrl: source.indexUrl } : { path: source.path }),
  })
  const activeSource = () => state.sources.find((source) => source.id === state.sourceId) ?? state.sources[0]
  /** Makes a source the one in use, and tells the source tab. */
  const activateSource = (source: data.DemoPackageSource) => {
    state.sourceId = source.id
    save()
    sourceChanged.emit(sourceConfig(source))
    return resolve({ success: true as const })
  }
  /** Saves a source, replacing the one with the same id, and makes it the one in use. */
  const saveSource = (source: data.DemoPackageSource) => {
    state.sources = [...state.sources.filter((item) => item.id !== source.id), source]
    return activateSource(source)
  }

  // --- Store licenses: the sponsor plan and TurboEngine. Each refresh and purchase moves one step on. -----------
  const subscriptionChanged = events<[SubscriptionSnapshot]>()
  const turboEngineChanged = events<[TurboEngineLicenseSnapshot]>()
  const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

  /** The snapshot a successful call leaves: the patch over the defaults of a successful call (`supported`, fresh, no diagnostics). */
  function licenseAfter<T extends StoreLicenseSnapshot>(current: T, patch: data.LicenseSnapshotPatch, entitlements: readonly string[]): T {
    const now = new Date().toISOString()
    const status = patch.status ?? current.status
    const source = patch.source ?? current.source
    return {
      ...current,
      availability: patch.availability ?? 'supported',
      status,
      isStale: patch.isStale ?? false,
      source,
      entitlements: status === 'active' ? [...entitlements] : [],
      expirationDate: patch.expirationDate !== undefined ? patch.expirationDate : current.expirationDate,
      renewalDate: patch.renewalDate !== undefined ? patch.renewalDate : current.renewalDate,
      lastCheckedAt: now,
      lastSuccessfulSyncAt: source === 'store' ? now : current.lastSuccessfulSyncAt,
      diagnostics: (patch.diagnostics ?? []).map((diagnostic) => ({ ...diagnostic, recordedAt: now })),
    }
  }

  const subscriptionSnapshot = (): SubscriptionSnapshot => {
    if (!state.subscription.snapshot) {
      state.subscription.snapshot = createDefaultSubscriptionSnapshot({ source: 'initial', status: 'inactive' })
      save()
    }
    return state.subscription.snapshot
  }
  const turboEngineSnapshot = (): TurboEngineLicenseSnapshot => {
    if (!state.turboEngine.snapshot) {
      state.turboEngine.snapshot = createDefaultTurboEngineLicenseSnapshot({ source: 'initial', status: 'inactive' })
      save()
    }
    return state.turboEngine.snapshot
  }

  /** The first read of a visit takes a moment, so the page shows its loading state; later reads answer at once. */
  const licenseRead = async <T>(read: () => T, firstRead: boolean): Promise<T> => {
    if (firstRead) await delay(data.LICENSE_LOADING_MS)
    return clone(read())
  }

  /** Runs one refresh step of a license: a failed call throws, a successful one leaves the snapshot the step gives. */
  // `read` is called after the delay, so overlapping calls never overwrite each other's progress.
  const licenseRefresh = async <T extends StoreLicenseSnapshot>(
    read: () => LicenseProgress<T>,
    steps: readonly data.LicenseRefreshStep[],
    current: () => T,
    entitlements: readonly string[],
    emit: (snapshot: T) => void,
    write: (next: LicenseProgress<T>) => void,
  ): Promise<T> => {
    await delay(data.LICENSE_REFRESH_MS)
    const progress = read()
    const step = steps[progress.refreshes % steps.length]
    if ('reject' in step) {
      write({ ...progress, refreshes: progress.refreshes + 1 })
      save()
      throw new Error(step.reject)
    }
    const next = licenseAfter(current(), step.patch, entitlements)
    write({ ...progress, refreshes: progress.refreshes + 1, snapshot: next })
    save()
    emit(next)
    return clone(next)
  }

  /** Runs one purchase step: the Store reports its outcome; a successful one may make the license active. */
  const licensePurchase = async <T extends StoreLicenseSnapshot>(
    read: () => LicenseProgress<T>,
    steps: readonly data.LicensePurchaseStep[],
    current: () => T,
    entitlements: readonly string[],
    emit: (snapshot: T) => void,
    write: (next: LicenseProgress<T>) => void,
  ): Promise<{ outcome: StoreLicensePurchaseOutcome; message: string; snapshot: T }> => {
    await delay(data.LICENSE_PURCHASE_MS)
    const progress = read()
    const step = steps[progress.purchases % steps.length]
    if ('reject' in step) {
      write({ ...progress, purchases: progress.purchases + 1 })
      save()
      throw new Error(step.reject)
    }
    const next = step.patch ? licenseAfter(current(), step.patch, entitlements) : current()
    write({ ...progress, purchases: progress.purchases + 1, snapshot: next })
    save()
    emit(next)
    return { outcome: step.outcome, message: data.PURCHASE_MESSAGES[step.outcome] ?? '', snapshot: clone(next) }
  }

  const subscriptionBridge: SubscriptionBridge = {
    getSnapshot: () => licenseRead(subscriptionSnapshot, !state.subscription.snapshot),
    verifyStartup: async () => {
      await delay(data.LICENSE_PURCHASE_MS)
      return clone(subscriptionSnapshot())
    },
    refresh: () =>
      licenseRefresh(
        () => state.subscription,
        data.SUBSCRIPTION_REFRESH_STEPS,
        subscriptionSnapshot,
        data.SUBSCRIPTION_ENTITLEMENTS,
        subscriptionChanged.emit,
        (next) => {
          state.subscription = next
        },
      ),
    purchase: () =>
      licensePurchase(
        () => state.subscription,
        data.SUBSCRIPTION_PURCHASE_STEPS,
        subscriptionSnapshot,
        data.SUBSCRIPTION_ENTITLEMENTS,
        subscriptionChanged.emit,
        (next) => {
          state.subscription = next
        },
      ),
    onDidChange: subscriptionChanged.on,
  }

  const turboEngineLicenseBridge: TurboEngineLicenseBridge = {
    getSnapshot: () => licenseRead(turboEngineSnapshot, !state.turboEngine.snapshot),
    verifyStartup: async () => {
      await delay(data.LICENSE_PURCHASE_MS)
      return clone(turboEngineSnapshot())
    },
    refresh: () =>
      licenseRefresh(
        () => state.turboEngine,
        data.TURBOENGINE_REFRESH_STEPS,
        turboEngineSnapshot,
        data.TURBOENGINE_ENTITLEMENTS,
        turboEngineChanged.emit,
        (next) => {
          state.turboEngine = next
        },
      ),
    purchase: () =>
      licensePurchase(
        () => state.turboEngine,
        data.TURBOENGINE_PURCHASE_STEPS,
        turboEngineSnapshot,
        data.TURBOENGINE_ENTITLEMENTS,
        turboEngineChanged.emit,
        (next) => {
          state.turboEngine = next
        },
      ),
    onDidChange: turboEngineChanged.on,
  }

  // --- Keyboard console: the same output and commands as the desktop app's console, with the demo's services -----
  const consoleOutput = events<[ConsoleOutputEvent]>()
  const consoleVisibility = events<[{ visible: boolean }]>()
  let consoleVisible = false
  // The desktop app's transports: the overlay is connected, and there is no HID device behind the demo.
  const consoleState = (): ConsoleState => ({
    visible: consoleVisible,
    accelerator: CONSOLE_ACCELERATOR,
    shortcutRegistered: true,
    transports: { overlay: 'connected', hid: 'disconnected' as ConsoleTransportStatus },
  })
  const setConsoleVisible = (visible: boolean) => {
    if (visible === consoleVisible) return
    consoleVisible = visible
    consoleVisibility.emit({ visible })
  }
  /** Writes a result as the app does: `ok  ` or `err ` on the first row, the rest indented. */
  const emitConsoleResult = (result: ConsoleResult) => {
    const [first, ...rest] = result.message.split('\n')
    consoleOutput.emit({ type: 'line', text: `${result.ok ? 'ok  ' : 'err '}${first}` })
    for (const row of rest) consoleOutput.emit({ type: 'line', text: `      ${row}` })
    for (const effect of result.effects) consoleOutput.emit({ type: 'effect', effect })
  }
  const consoleHelp = () =>
    [
      'service start                  start the web service with the active version',
      'service stop                   stop the web service',
      'service restart                restart the web service',
      'view <name>                    switch to a view',
      'help                           show this list (also "?")',
      'close                          hide the console',
      'settings:',
      `  ${text().consoleSettingsNote}`,
    ].join('\n')
  /** The commands the demo answers. The others name the product's command, which needs the desktop app. */
  const runConsoleCommand = async (line: string): Promise<ConsoleResult> => {
    const [word = '', ...args] = line.split(/\s+/)
    const name = word.toLowerCase()
    if (name === 'help' || name === '?') return args.length === 0 ? { ok: true, message: consoleHelp(), effects: [] } : { ok: false, message: 'usage: help', effects: [] }
    if (name === 'close') return { ok: true, message: 'console closed', effects: [] }
    if (name === 'service') {
      const action = args[0]?.toLowerCase()
      if (args.length !== 1 || !['start', 'stop', 'restart'].includes(action)) return { ok: false, message: 'usage: service start|stop|restart', effects: [] }
      if (action === 'start') {
        const started = await startService()
        return started.success
          ? { ok: true, message: 'web service starting', effects: [] }
          : { ok: false, message: started.startupFailure?.summary ?? 'web service start failed', effects: [] }
      }
      if (action === 'stop') return (await stopService()) ? { ok: true, message: 'web service stopped', effects: [] } : { ok: false, message: 'web service stop failed', effects: [] }
      const restarted = await electronAPI.restartWebService()
      return restarted ? { ok: true, message: 'web service restarted', effects: [] } : { ok: false, message: 'web service restart failed', effects: [] }
    }
    if (name === 'view') {
      if (args.length !== 1) return { ok: false, message: 'usage: view <name>', effects: [] }
      const view = args[0].toLowerCase()
      if (!(CONSOLE_VIEW_NAMES as readonly string[]).includes(view)) {
        return { ok: false, message: `unknown view "${view}" (valid views: ${CONSOLE_VIEW_NAMES.join(', ')})`, effects: [] }
      }
      return { ok: true, message: `switched to ${view}`, effects: [{ type: 'switch-view', view: view as (typeof CONSOLE_VIEW_NAMES)[number] }] }
    }
    if (['guide', 'defaults', 'setup', 'set'].includes(name)) return { ok: false, message: text().consoleUnavailable, effects: [] }
    return { ok: false, message: `unknown command "${word}", type help`, effects: [] }
  }

  /** Toggles the console, as the shortcut does in the app. */
  const toggleConsole = () => setConsoleVisible(!consoleVisible)

  /** The reading of the visit the page is on. Saves made on the page keep it, so the page does not change under the visitor. */
  const pageReading = () => data.dependencyReadingForVisit(state.dependencyVisits)
  const dependencyManagement: DependencyManagementBridge = {
    // The page reads its snapshot once per visit, so each visit follows the next reading of the cycle.
    getSnapshot: async (): Promise<DependencyManagementSnapshot> => {
      state.dependencyVisits += 1
      // This visit still reports Node.js and npm as they were before it; every later read finds them (`toolchainFound`).
      const found = state.toolchainFound
      state.toolchainFound = true
      save()
      await delay(data.DEPENDENCY_LOADING_MS)
      if (pageReading() === 'load-failed') throw new Error(data.DEPENDENCY_LOAD_FAILURE_MESSAGE)
      return data.dependencySnapshot(state.mirrorEnabled, pageReading(), found)
    },
    // The dashboard reads its readiness through this call too, so it reports the ready metadata, and Node.js and npm once found.
    refresh: () => resolve(data.dependencySnapshot(state.mirrorEnabled, 'ready', state.toolchainFound)),
    getMirrorSettings: () => resolve(data.dependencySnapshot(state.mirrorEnabled).mirrorSettings),
    setMirrorSettings: async ({ enabled }): Promise<DependencyManagementSnapshot> => {
      await delay(400)
      // The first save that turns the mirror on fails; the page shows the message and the retry saves.
      if (enabled && state.mirrorSaveFailures < data.MIRROR_SAVE_FAILURES) {
        state.mirrorSaveFailures += 1
        save()
        throw new Error(text().mirrorSaveFailed)
      }
      state.mirrorEnabled = enabled
      save()
      return data.dependencySnapshot(enabled, pageReading(), state.toolchainFound)
    },
    // The app has no vendored runtime (`VendoredRuntimeId` is `never`), so these are never reached.
    enableVendoredRuntime: () => Promise.reject(new Error(unsupported())),
    startVendoredRuntime: () => Promise.reject(new Error(unsupported())),
    stopVendoredRuntime: () => Promise.reject(new Error(unsupported())),
    restartVendoredRuntime: () => Promise.reject(new Error(unsupported())),
    repairVendoredRuntime: () => Promise.reject(new Error(unsupported())),
    openVendoredRuntimePath: () => Promise.reject(new Error(unsupported())),
    onVendoredRuntimeActivationProgress: subscribe,
  }

  /**
   * The desktop logs always exist. The web app's logs folder is the managed server logs folder, whichever version is
   * active (`logDirectoryHandlers.ts`), so it is missing only until the first start writes it. An unavailable target
   * has its reason, as the app reports it: with no log and no active version, that is `no_active_version`.
   */
  const logTargets = (): LogDirectoryTargetStatus[] => {
    const webApp: LogDirectoryTargetStatus = state.logsWritten
      ? { target: 'web-app', available: true, exists: true, path: data.demoPaths.serverLogs }
      : { target: 'web-app', available: false, exists: false, path: data.demoPaths.serverLogs, reason: state.active ? 'logs_not_found' : 'no_active_version' }
    return [{ target: 'desktop', available: true, exists: true, path: data.demoPaths.desktopLogs }, webApp]
  }
  const logDirectory: LogDirectoryBridge = {
    listTargets: () => resolve(logTargets()),
    // An unavailable target is refused with its reason, as the app does. The app disables Open for it, so the
    // banner has nothing to say. An available one needs the desktop app to open the folder.
    open: (target: LogDirectoryTarget) => {
      const status = logTargets().find((item) => item.target === target)
      if (status && !status.available) return resolve({ success: false, error: status.reason })
      return refusedOpenFolder(target)
    },
  }

  /**
   * Opens a version's logs folder, with the result the app gets for it (`data.VERSION_LOG_RESULTS`). A version that is
   * not installed has no folder. The demo cannot open a folder, so a success says so in the banner, and the app shows
   * its own toast. The app never returns `no_active_version` for a version's logs, so the demo does not either.
   */
  const openVersionLogs = (versionId: string): Promise<{ success: boolean; error?: string }> => {
    const version = findVersion(versionId)
    if (!version || !state.installed.includes(version)) return resolve({ success: false, error: 'logs_not_found' as const })
    const result = data.VERSION_LOG_RESULTS[version] ?? 'opened'
    if (result === 'not-found') return resolve({ success: false, error: 'logs_not_found' as const })
    if (result === 'error') return resolve({ success: false, error: 'open_failed' as const })
    onNotice(text().logsOpened)
    return resolve({ success: true })
  }

  const runtimeDataSettings = (): RuntimeDataPathSettingsSnapshot => {
    const path = state.runtimeDataPreset === 'home-runtime-data' ? `${data.DEMO_HOME}/hagicode-runtime-data` : data.demoPaths.runtimeData
    const root = { logicalPath: path, displayPath: path, physicalPath: null, virtualizationKind: 'none' as const }
    return {
      configuredPreset: state.runtimeDataPreset,
      effectivePreset: state.runtimeDataPreset,
      configuredRoot: root,
      effectiveRoot: root,
      environmentOverrideActive: false,
      environmentOverride: null,
      lockedByRuntime: false,
    }
  }
  const runtimeDataPath: RuntimeDataPathBridge = {
    getSettings: () => resolve(runtimeDataSettings()),
    setPreset: (preset) => {
      const previousPreset = state.runtimeDataPreset
      state.runtimeDataPreset = preset
      save()
      return resolve({
        status: previousPreset === preset ? 'unchanged' : 'restarted',
        previousPreset,
        nextPreset: preset,
        restartAttempted: false,
        restartCompleted: false,
        settings: runtimeDataSettings(),
      })
    },
  }

  const debugSettings = () => ({ ...state.debug, msstoreInstallAgeDays: null })
  const debugOptions: DebugOptionsBridge = {
    getSettings: () => resolve(debugSettings()),
    setSettings: (nextSettings) => {
      const previousSettings = state.debug
      state.debug = nextSettings
      save()
      return resolve({ status: 'saved', previousSettings, nextSettings, restartAttempted: false, restartCompleted: false, settings: debugSettings() })
    },
  }

  const systemDiagnostic: SystemDiagnosticBridge = {
    getLast: () => resolve(state.diagnostic),
    // The outcome follows the run number (see `data.DIAGNOSTIC_CYCLE`), and the cycle repeats.
    run: async () => {
      const run = state.diagnosticRuns
      state.diagnosticRuns += 1
      save()
      await delay(900)
      const outcome = data.DIAGNOSTIC_CYCLE[run % data.DIAGNOSTIC_CYCLE.length]
      if (outcome === 'run-failed') throw new Error(data.DIAGNOSTIC_RUN_FAILURE_MESSAGE)
      state.diagnostic = data.diagnosticResult(NODE_PLATFORMS[platform], outcome, state.mirrorEnabled)
      save()
      return state.diagnostic
    },
  }

  const bootstrapSnapshot = (): DesktopBootstrapSnapshot => ({
    status: 'ready',
    stage: 'shell-ready',
    summary: 'Web demo',
    dataDirectory: null,
    diagnostics: [],
    recovery: { canRetry: true, canOpenDesktopLogs: false },
    generatedAt: new Date().toISOString(),
  })

  /**
   * Demo only: the shell's error after "Show startup error". The data directory cannot be written, so the app's shell
   * offers Retry (which clears it) and the desktop logs.
   */
  const startupErrorSnapshot = (): DesktopBootstrapSnapshot => ({
    status: 'error',
    stage: 'data-directory-ready',
    summary: data.STARTUP_ERROR_SUMMARY,
    details: data.STARTUP_ERROR_DETAILS,
    dataDirectory: null,
    diagnostics: [
      {
        code: 'write-test-failed',
        operation: 'write-test',
        summary: 'Write test failed',
        detail: 'EACCES: permission denied (demo)',
        requestedPath: null,
        normalizedPath: data.demoPaths.data,
        fallbackUsed: false,
      },
    ],
    recovery: { canRetry: true, canOpenDesktopLogs: true },
    generatedAt: new Date().toISOString(),
  })

  /** Whether the first-run wizard is due at this start. */
  const triggerResult = (): OnboardingTriggerResult =>
    state.onboardingPending
      ? { shouldShow: true, mode: 'full', runtimeProvisioned: false, metadataSource: 'remote' }
      : { shouldShow: false, mode: 'none', runtimeProvisioned: true, metadataSource: 'remote' }

  const electronAPI = {
    bootstrap: {
      // A cold start has no cached snapshot, so the shell shows its loading state until the snapshot is read.
      getCachedSnapshot: () => null,
      getSnapshot: async () => {
        await delay(data.BOOTSTRAP_LOADING_MS)
        return state.startupError ? startupErrorSnapshot() : bootstrapSnapshot()
      },
      refresh: () => {
        state.startupError = false
        save()
        return resolve(bootstrapSnapshot())
      },
      openDesktopLogs: () => logDirectory.open('desktop'),
    },
    cloudTelemetry: {
      status: () => resolve(null),
      error: () => resolve(undefined),
      event: () => resolve(undefined),
      identify: () => resolve(undefined),
    },
    getAppVersion: () => resolve(desktopVersion),
    getVersionInfo: () => resolve({ desktopVersion, windowsStoreVersion: null, buildBranch: 'main', buildCommit: 'web-demo' }),
    getDistributionMode: () => resolve('normal' as const),
    getDistributionModeState: () => resolve(createDefaultDistributionModeState()),
    getMsstoreRatingPromptState: () => resolve(ratingPromptState()),
    dismissMsstoreRatingPrompt: () => {
      state.ratingDismissedAt = new Date().toISOString()
      save()
      return resolve(ratingPromptState())
    },
    getPlatform: () => resolve(NODE_PLATFORMS[platform]),
    showWindow: () => resolve(undefined),
    hideWindow: () => resolve(undefined),
    languageChanged: (next: string) => {
      currentLanguage = normalizeDesktopLanguageCode(next) ?? currentLanguage
      onLanguage(currentLanguage)
      return resolve({ success: true })
    },
    openExternal: (url: string) => {
      const serviceUrl = processInfo().url
      if (serviceUrl && url.startsWith(serviceUrl)) return openWebDemo()
      if (!isPublicWebUrl(url)) return refused()
      openUrl(url)
      return resolve({ success: true })
    },
    // On the main path, opening Hagicode opens the web demo in a new tab. With the retained scenarios, the running
    // service shows the in-app web view (the page is a placeholder, see `web-view.ts`); other addresses, or none, open
    // the tab. `openUrl` must run before any await, so the browser still counts the visitor's click.
    openHagicodeInApp: (url?: string) => {
      const serviceUrl = processInfo().url
      if (!mainPath && serviceUrl && url?.startsWith(serviceUrl)) {
        viewChanged.emit('web')
        return resolve({ success: true })
      }
      return openWebDemo()
    },
    recordInterfaceOpeningMethod: () => resolve(undefined),
    switchView: () => resolve({ success: true }),
    getCurrentView: () => resolve('system'),
    onViewChange: viewChanged.on,

    // Server and web service
    startServer: async () => (await startService()).success,
    stopServer: stopService,
    getServerStatus: () => resolve(processInfo().status),
    onServerStatusChange: subscribe,
    getWebServiceStatus: () => resolve(processInfo()),
    startWebService: startService,
    stopWebService: stopService,
    restartWebService: async () => {
      // Counted once per click, as the card shows it; a failed stop ends the restart.
      state.restartCount += 1
      save()
      if (!(await stopService())) return false
      return (await startService()).success
    },
    getWebServiceVersion: () => resolve(state.active ?? 'unknown'),
    getWebServiceUrl: () => resolve(processInfo().url),
    setWebServiceConfig: ({ host, port }: { host?: string; port?: number }) => {
      const nextHost = host === undefined ? state.host : normalizeListenHost(host)
      const nextPort = port ?? state.port
      if (!nextHost) return resolve({ success: false, error: unsupported(), errorCode: 'invalid-listen-host' as const })
      if (!Number.isInteger(nextPort) || nextPort < 1 || nextPort > 65535) return resolve({ success: false, error: unsupported(), errorCode: 'invalid-port' as const })
      state.host = nextHost
      state.port = nextPort
      save()
      return resolve({ success: true, error: null })
    },
    onWebServiceStatusChange: statusChanged.on,
    onWebServiceStartupPhaseChange: phaseChanged.on,
    onTrayStartService: subscribe,
    onTrayStopService: subscribe,

    // Versions
    versionList: () => resolve(availableVersions()),
    versionGetInstalled: () => resolve(installedVersions()),
    versionGetActive: () => resolve(activeVersion()),
    versionSwitch: async (id: string) => {
      const version = findVersion(id)
      if (version === data.VANISHING_VERSION && version && state.installed.includes(version) && !state.vanished) {
        // The list read the version, then its files were gone: the switch finds nothing, and the list drops it.
        state.vanished = true
        state.installed = state.installed.filter((v) => v !== version)
        save()
        publishVersions()
        return { success: false, errorCode: 'not-installed' as const, error: data.VERSION_NOT_INSTALLED_MESSAGE }
      }
      if (!version || !state.installed.includes(version)) {
        return { success: false, errorCode: 'not-installed' as const, error: data.VERSION_NOT_INSTALLED_MESSAGE }
      }
      const status = statusOf(version)
      if (status === 'desktop-incompatible') {
        // No error text: the app shows its own upgrade guidance next to the version.
        const desktopCompatibility = data.invalidValidation(status, version, platform, desktopVersion).desktopCompatibility
        return { success: false, errorCode: 'desktop-incompatible' as const, desktopCompatibility }
      }
      if (status !== 'installed-ready') return { success: false, errorCode: 'unknown' as const, error: text().switchRefused }
      await delay(400)
      state.active = version
      publishVersions()
      return { success: true }
    },
    versionInstall: async (id: string) => {
      const version = findVersion(id)
      return version ? { success: (await install(version)).success } : refused()
    },
    versionReinstall: async (id: string) => {
      const version = findVersion(id)
      return version ? (await install(version)).success : false
    },
    versionUninstall: (id: string) => {
      const version = findVersion(id)
      if (!version || !state.installed.includes(version)) return resolve(false)
      // The page refuses the active version itself; the main process would refuse it too.
      if (version === state.active) return resolve(false)
      const tries = state.uninstallAttempts[version] ?? 0
      state.uninstallAttempts[version] = tries + 1
      if (tries < (data.UNINSTALL_FAILURES[version] ?? 0)) {
        onNotice(text().uninstallLocked)
        save()
        return resolve(false)
      }
      state.installed = state.installed.filter((v) => v !== version)
      publishVersions()
      return resolve(true)
    },
    versionOpenLogs: openVersionLogs,
    versionSetChannel: () => resolve({ success: true }),
    versionGetUpdateSnapshot: () => resolve(updateSnapshot()),
    versionGetAutoUpdateSettings: () => resolve(state.autoUpdate),
    versionSetAutoUpdateSettings: (settings: DemoState['autoUpdate']) => {
      state.autoUpdate = settings
      save()
      updateChanged.emit(updateSnapshot())
      return resolve(settings)
    },
    onInstalledVersionsChanged: installedChanged.on,
    onActiveVersionChanged: activeChanged.on,
    onVersionListChanged: subscribe,
    onVersionUpdateChanged: updateChanged.on,
    onVersionInstallProgress: installProgress.on,

    // Packages and package sources
    checkPackageInstallation: () => resolve(undefined),
    installWebServicePackage: async (id: string, options?: { autoSwitchWhenIdle?: boolean }) => {
      const version = findVersion(id)
      return version ? install(version, options?.autoSwitchWhenIdle) : { success: false, autoSwitched: false, activeVersionId: null }
    },
    getAvailableVersions: () => resolve([...data.SERVER_VERSIONS]),
    onPackageInstallProgress: installProgress.on,
    packageSource: {
      getConfig: () => resolve(sourceConfig(activeSource())),
      getAllConfigs: () => resolve(state.sources.map(sourceConfig)),
      // The local folder is saved as it is typed, as the app does (it does not validate the path). The failing folder
      // is refused at activation, so the source tab shows the activation failure.
      setConfig: (config: { type: data.DemoPackageSourceType; name?: string; path?: string; indexUrl?: string }) => {
        if (config.type === 'local-folder') {
          if (config.path === data.BROKEN_FOLDER_PATH) return resolve({ success: false as const, error: data.SOURCE_ACTIVATION_FAILURE })
          return saveSource({ id: data.LOCAL_FOLDER_SOURCE_ID, type: 'local-folder', name: config.name ?? 'Local folder', createdAt: data.daysAgo(0), path: config.path ?? '' })
        }
        const existing = state.sources.find((source) => source.type === 'http-index' && source.indexUrl === config.indexUrl)
        if (existing) return activateSource(existing)
        return saveSource({ id: `http-index-custom-${state.sources.length + 1}`, type: 'http-index', name: config.name ?? config.indexUrl ?? '', createdAt: data.daysAgo(0), indexUrl: config.indexUrl })
      },
      // The first switch to the custom index fails, as an index that cannot be activated does; the next one works.
      switchSource: (sourceId: string) => {
        const source = state.sources.find((item) => item.id === sourceId)
        if (!source) return resolve({ success: false as const })
        if (source.id === data.CUSTOM_SOURCE_ID && state.sourceSwitchFailures < 1) {
          state.sourceSwitchFailures += 1
          save()
          return resolve({ success: false as const })
        }
        return activateSource(source)
      },
      validateConfig: () => resolve({ valid: true, isValid: true }),
      // The source tab's folder scan button.
      scanFolder: (folder: string) =>
        resolve(
          folder === data.LOCAL_FOLDER_PATH
            ? { success: true as const, versions: data.folderPackages(platform), count: data.LOCAL_FOLDER_VERSIONS.length }
            : { success: false as const, error: data.FOLDER_NOT_FOUND, versions: [] },
        ),
      fetchHttpIndex: () => resolve({ success: true, versions: availableVersions(), count: data.SERVER_VERSIONS.length }),
      onConfigChange: sourceChanged.on,
    },
    serviceRegion: {
      get: () => resolve(state.region),
      set: (region: ServiceRegion) => {
        state.region = { region, isExplicit: true }
        save()
        regionChanged.emit(state.region)
        return resolve({ success: true, state: state.region })
      },
      resetPreference: () => {
        state.region = seed().region
        save()
        regionChanged.emit(state.region)
        return resolve({ success: true, state: state.region })
      },
      onDidChange: regionChanged.on,
    },

    // Store licenses: the sponsor plan and TurboEngine (the app creates these only in the Store build; the demo offers them).
    subscription: subscriptionBridge,
    turboEngineLicense: turboEngineLicenseBridge,

    // Dependencies and tools
    dependencyManagement,
    hagiNode: {
      getMetadata: () => {
        const { environment } = data.dependencySnapshot(state.mirrorEnabled)
        return resolve({
          nodeVersion: environment.nodeVersion,
          nodeMajorVersion: environment.nodeMajorVersion,
          npmGlobalPath: environment.npmGlobalPrefix,
          npmGlobalBinPath: environment.npmGlobalBinRoot,
          npmGlobalModulesPath: environment.npmGlobalModulesRoot,
        })
      },
    },
    checkDependencies: () => resolve([]),
    getMissingDependencies: () => resolve([]),
    getAllDependencies: () => resolve([]),
    getDependencyList: () => resolve([]),
    installDependency: () => {
      notify()
      return resolve(false)
    },
    installSingleDependency: refused,
    installFromManifest: refused,
    logDirectory,
    runtimeDataPath,
    debugOptions,
    systemDiagnostic,
    clipboard: {
      readText: () => navigator.clipboard.readText(),
      writeText: (text: string) => navigator.clipboard.writeText(text),
    },
    llmGetPromptGuidance: () =>
      resolve({ success: false as const, error: unsupported(), errorCode: 'PROMPT_NOT_FOUND' as const, entryPoint: 'smartConfig' as const, attemptedPaths: [], supportedTools: [] }),

    // The first-run wizard is not due on a fresh visit. Restarting it from Settings makes it due, and it stays due
    // until the visitor finishes or skips it. Its download only simulates the transfer: nothing is installed.
    checkTriggerCondition: () => resolve(triggerResult()),
    resetOnboarding: () => {
      state.onboardingPending = true
      save()
      onboardingShow.emit({ mode: 'full', runtimeProvisioned: false })
      return resolve({ success: true })
    },
    getLegalDocuments: (locale: string) => {
      const language = normalizeDesktopLanguageCode(locale) ?? currentLanguage
      const titles = STRINGS[language]
      return resolve(data.legalDocumentsPayload(language, { eula: titles.eulaTitle, 'privacy-policy': titles.privacyTitle }))
    },
    openLegalDocument: (documentType: LegalDocumentType) => {
      openUrl(data.legalPageUrl(documentType, currentLanguage))
      return resolve({ success: true })
    },
    acceptLegalDocuments: (_payload?: unknown) => resolve({ success: true }),
    declineLegalDocuments: () => {
      // The app quits here; the demo only closes the wizard, and it is due again at the next start.
      onNotice(text().legalDeclined)
      return resolve({ success: true })
    },
    skipOnboarding: () => {
      state.onboardingPending = false
      save()
      return resolve({ success: true })
    },
    completeOnboarding: (_version?: string) => {
      state.onboardingPending = false
      save()
      return resolve({ success: true })
    },
    downloadPackage: async () => {
      const version = data.SERVER_VERSIONS[0]
      for (const progress of data.DOWNLOAD_PROGRESS_STEPS) {
        await delay(data.DOWNLOAD_STEP_MS)
        wizardDownload.emit(data.downloadProgressEvent(version, platform, progress))
      }
      return { success: true, version }
    },
    startService: refused,
    recoverServiceStartup: refused,
    onOnboardingShow: onboardingShow.on,
    onOnboardingOpenHagicode: subscribe,
    onOnboardingSwitchToWeb: subscribe,
    onDownloadProgress: wizardDownload.on,
    onDependencyProgress: subscribe,
    onServiceProgress: subscribe,
    onScriptOutput: subscribe,

    // Keyboard console: the shortcut toggles it (see `toggleConsole`), and its commands answer as the app's do.
    consoleSubmit: async (line: string) => {
      if (typeof line !== 'string') return { success: false as const, error: 'console line must be a string' }
      const trimmed = line.trim()
      if (!trimmed) return { success: true as const, result: null }
      consoleOutput.emit({ type: 'line', text: `> ${trimmed}` })
      if (trimmed.toLowerCase() === 'close') {
        setConsoleVisible(false)
        emitConsoleResult({ ok: true, message: 'console closed', effects: [] })
        return { success: true as const, result: { ok: true, message: 'console closed', effects: [] } }
      }
      const result = await runConsoleCommand(trimmed)
      emitConsoleResult(result)
      return { success: true as const, result }
    },
    consoleGetState: () => resolve(consoleState()),
    onConsoleOutput: consoleOutput.on,
    onConsoleVisibility: consoleVisibility.on,
  }

  // Notifications reach the operating system in the app. The demo has none to show, so it reports the send and
  // the shown event, as the app would after a real send. A click needs a notification on screen, so it is not sent.
  let notificationCount = 0
  const hagihub = {
    sendNotification: async (_params: NotificationParams): Promise<NotificationResult> => {
      notificationCount += 1
      const notificationId = `web-demo-notification-${notificationCount}`
      const transport = NOTIFICATION_TRANSPORT[platform]
      await delay(300)
      notificationShown.emit({ notificationId, transport })
      return { success: true, notificationId, transport }
    },
    onNotificationClicked: subscribe,
    onNotificationShown: notificationShown.on,
  }

  return {
    electronAPI,
    hagiNode: electronAPI.hagiNode,
    hagihub,
    toggleConsole,
    clearActiveVersion,
    checkForUpdates,
    showStartupError,
    /** The web view's first load on the running port (see `web-view.ts`). */
    webViewFirstLoad: (): data.WebViewFirstLoad => data.webViewFirstLoad(state.port),
  }
}
