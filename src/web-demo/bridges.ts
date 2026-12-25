/**
 * The preload bridges of the web demo. They stand in for `src/preload/`, keep their state in memory and in
 * sessionStorage (closing the tab resets the demo), and never reach a file, a process or a network service.
 * `__tests__/bridges.test.ts` fails when the renderer calls a method that is missing here.
 *
 * The bridges an edition may not have (`subscription`, `turboEngineLicense`, `msstoreDonationItem`) are left
 * out, so the app hides those features.
 */
import { DEFAULT_DESKTOP_LANGUAGE, normalizeDesktopLanguageCode, type DesktopLanguageCode } from '../shared/desktop-languages.js'
import { OFFICIAL_SERVER_HTTP_INDEX_URL } from '../shared/package-source-defaults.js'
import type { DesktopBootstrapSnapshot } from '../types/bootstrap.js'
import type { DebugOptionsBridge, DebugOptionsSettings } from '../types/debug-options.js'
import type { DependencyManagementBridge } from '../types/dependency-management.js'
import { createDefaultDistributionModeState } from '../types/distribution-mode.js'
import type { LogDirectoryBridge, LogDirectoryTarget } from '../types/log-directory.js'
import type { RuntimeDataPathBridge, RuntimeDataPathPreset, RuntimeDataPathSettingsSnapshot } from '../types/runtime-data-path.js'
import type { ServiceRegion, ServiceRegionState } from '../types/service-region.js'
import type { SystemDiagnosticBridge, SystemDiagnosticResult } from '../types/system-diagnostic.js'
import { buildAccessUrl, DEFAULT_WEB_SERVICE_HOST, DEFAULT_WEB_SERVICE_PORT, normalizeListenHost } from '../types/web-service-network.js'
import * as data from './data.js'
import { STRINGS } from './strings.js'

export const STORAGE_KEY = 'hagicode-desktop-web-demo-v1'

/** The shape of `get-web-service-status`; `src/preload/` is not type-checked, so it is not imported from there. */
export interface DemoProcessInfo {
  status: 'running' | 'stopped'
  phase: 'idle' | 'checking_version' | 'checking_dependencies' | 'spawning' | 'waiting_listening' | 'health_check' | 'running'
  uptime: number
  startTime: number | null
  pid: number | null
  url: string | null
  restartCount: number
  host: string
  port: number
}

interface DemoState {
  installed: string[]
  active: string | null
  running: boolean
  startedAt: number | null
  host: string
  port: number
  region: ServiceRegionState
  mirrorEnabled: boolean
  autoUpdate: { enabled: boolean; retainedArchiveCount: number }
  runtimeDataPreset: RuntimeDataPathPreset
  debug: DebugOptionsSettings
  sourceId: string
  diagnostic: SystemDiagnosticResult | null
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
}: DemoOptions = {}) {
  const seed = (): DemoState => ({
    installed: [...data.INITIAL_INSTALLED],
    active: data.INITIAL_ACTIVE,
    running: false,
    startedAt: null,
    host: DEFAULT_WEB_SERVICE_HOST,
    port: DEFAULT_WEB_SERVICE_PORT,
    // Explicit, so that the app does not open with its region question.
    region: { region: language.startsWith('zh') ? 'CN' : 'INTERNATIONAL', isExplicit: true },
    mirrorEnabled: false,
    autoUpdate: { enabled: true, retainedArchiveCount: 2 },
    runtimeDataPreset: 'userData-runtime-data',
    debug: { useIgnoreScriptsForManagedNpm: false, skipPurchaseSimulateSuccess: false },
    sourceId: 'official',
    diagnostic: null,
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
  const unsupported = () => STRINGS[currentLanguage].unsupported
  const notify = () => onNotice(unsupported())
  const refused = () => {
    notify()
    return resolve({ success: false, error: unsupported() })
  }

  const openWebDemo = () => {
    openUrl(WEB_DEMO_URL)
    return resolve({ success: true })
  }

  const statusChanged = events<[DemoProcessInfo]>()
  const phaseChanged = events<[{ phase: DemoProcessInfo['phase']; message?: string; timestamp: number }]>()
  const installedChanged = events<[ReturnType<typeof installedVersions>]>()
  const activeChanged = events<[ReturnType<typeof activeVersion>]>()
  const installProgress = events<[{ current: number; total: number; percentage: number; stage: string; mode: string }]>()
  const sourceChanged = events<[unknown]>()
  const regionChanged = events<[ServiceRegionState]>()
  const subscribe = () => () => {}

  const installedVersions = () => data.SERVER_VERSIONS.filter((v) => state.installed.includes(v)).map((v) => data.installedVersion(v, platform, state.active))
  const activeVersion = () => installedVersions().find((v) => v.isActive) ?? null
  const findVersion = (id: string) => data.SERVER_VERSIONS.find((v) => v === id || data.versionId(v, platform) === id)
  const publishVersions = () => {
    save()
    installedChanged.emit(installedVersions())
    activeChanged.emit(activeVersion())
  }

  const processInfo = (): DemoProcessInfo => ({
    status: state.running ? 'running' : 'stopped',
    phase: state.running ? 'running' : 'idle',
    uptime: state.startedAt ? Date.now() - state.startedAt : 0,
    startTime: state.startedAt,
    pid: state.running ? 4242 : null,
    url: state.running ? buildAccessUrl(state.host, state.port) : null,
    restartCount: 0,
    host: state.host,
    port: state.port,
  })
  const startService = async () => {
    if (!state.active) return { success: false as const, error: { type: 'no-active-version', details: '' } }
    for (const phase of ['checking_version', 'checking_dependencies', 'spawning', 'waiting_listening', 'health_check'] as const) {
      phaseChanged.emit({ phase, timestamp: Date.now() })
      await delay(350)
    }
    state.running = true
    state.startedAt = Date.now()
    save()
    phaseChanged.emit({ phase: 'running', timestamp: Date.now() })
    statusChanged.emit(processInfo())
    return { success: true as const }
  }
  const stopService = async () => {
    await delay(500)
    state.running = false
    state.startedAt = null
    save()
    statusChanged.emit(processInfo())
    return true
  }

  const install = async (version: string, autoSwitch = false) => {
    const total = data.availableVersion(version, platform).size
    for (const [stage, percentage] of [
      ['downloading', 15],
      ['downloading', 55],
      ['downloading', 90],
      ['verifying', 94],
      ['extracting', 98],
      ['completed', 100],
    ] as const) {
      installProgress.emit({ stage, percentage, current: (total * percentage) / 100, total, mode: 'http-direct' })
      await delay(400)
    }
    if (!state.installed.includes(version)) state.installed.push(version)
    const autoSwitched = autoSwitch && !state.running
    if (autoSwitched) state.active = version
    publishVersions()
    return { success: true, autoSwitched, activeVersionId: state.active ? data.versionId(state.active, platform) : null }
  }

  const sourceConfig = () => ({ id: state.sourceId, type: 'http-index' as const, createdAt: data.daysAgo(60), indexUrl: OFFICIAL_SERVER_HTTP_INDEX_URL })
  const availableVersions = () => data.SERVER_VERSIONS.map((v) => data.availableVersion(v, platform))
  const applySource = () => {
    sourceChanged.emit(sourceConfig())
    return resolve({ success: true })
  }

  const dependencyManagement: DependencyManagementBridge = {
    getSnapshot: () => resolve(data.dependencySnapshot(state.mirrorEnabled)),
    refresh: () => resolve(data.dependencySnapshot(state.mirrorEnabled)),
    getMirrorSettings: () => resolve(data.dependencySnapshot(state.mirrorEnabled).mirrorSettings),
    setMirrorSettings: ({ enabled }) => {
      state.mirrorEnabled = enabled
      save()
      return resolve(data.dependencySnapshot(enabled))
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

  const logDirectory: LogDirectoryBridge = {
    listTargets: () =>
      resolve(
        (['desktop', 'web-app'] as LogDirectoryTarget[]).map((target) => ({
          target,
          available: true,
          exists: true,
          path: target === 'desktop' ? data.demoPaths.desktopLogs : data.demoPaths.serverLogs,
        })),
      ),
    open: () => {
      notify()
      return resolve({ success: false, error: 'open_failed' })
    },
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
    run: async () => {
      await delay(900)
      state.diagnostic = data.diagnosticResult(NODE_PLATFORMS[platform])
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

  const electronAPI = {
    bootstrap: {
      getCachedSnapshot: bootstrapSnapshot,
      getSnapshot: () => resolve(bootstrapSnapshot()),
      refresh: () => resolve(bootstrapSnapshot()),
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
    getMsstoreRatingPromptState: () => resolve({}),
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
    openHagicodeInApp: openWebDemo,
    recordInterfaceOpeningMethod: () => resolve(undefined),
    switchView: () => resolve({ success: true }),
    getCurrentView: () => resolve('system'),
    onViewChange: subscribe,

    // Server and web service
    startServer: async () => (await startService()).success,
    stopServer: stopService,
    getServerStatus: () => resolve(processInfo().status),
    onServerStatusChange: subscribe,
    getWebServiceStatus: () => resolve(processInfo()),
    startWebService: startService,
    stopWebService: stopService,
    restartWebService: async () => {
      await stopService()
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
      if (!version || !state.installed.includes(version)) return { success: false, errorCode: 'not-installed' as const }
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
      if (!version || version === state.active) return resolve(false)
      state.installed = state.installed.filter((v) => v !== version)
      publishVersions()
      return resolve(true)
    },
    versionOpenLogs: refused,
    versionSetChannel: () => resolve({ success: true }),
    versionGetUpdateSnapshot: () =>
      resolve({
        status: 'idle' as const,
        currentVersion: activeVersion(),
        latestVersion: data.availableVersion(data.SERVER_VERSIONS[0], platform),
        downloadedVersionId: null,
        lastCheckedAt: data.daysAgo(0),
        lastUpdatedAt: null,
        disabledReason: null,
        cachedArchives: [],
        failure: null,
      }),
    versionGetAutoUpdateSettings: () => resolve(state.autoUpdate),
    versionSetAutoUpdateSettings: (settings: DemoState['autoUpdate']) => {
      state.autoUpdate = settings
      save()
      return resolve(settings)
    },
    onInstalledVersionsChanged: installedChanged.on,
    onActiveVersionChanged: activeChanged.on,
    onVersionListChanged: subscribe,
    onVersionUpdateChanged: subscribe,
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
      getConfig: () => resolve(sourceConfig()),
      getAllConfigs: () => resolve([sourceConfig()]),
      setConfig: applySource,
      switchSource: (sourceId: string) => {
        state.sourceId = sourceId
        save()
        return applySource()
      },
      validateConfig: () => resolve({ valid: true, isValid: true }),
      scanFolder: refused,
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

    // First-run onboarding is finished in the demo, and resetting it needs the desktop app.
    checkTriggerCondition: () => resolve({ shouldShow: false, mode: 'local-version-consent' as const, runtimeProvisioned: true, metadataSource: 'bundled' as const }),
    resetOnboarding: refused,
    getLegalDocuments: refused,
    openLegalDocument: refused,
    acceptLegalDocuments: refused,
    declineLegalDocuments: refused,
    skipOnboarding: refused,
    completeOnboarding: refused,
    downloadPackage: refused,
    startService: refused,
    recoverServiceStartup: refused,
    onOnboardingShow: subscribe,
    onOnboardingOpenHagicode: subscribe,
    onOnboardingSwitchToWeb: subscribe,
    onDownloadProgress: subscribe,
    onDependencyProgress: subscribe,
    onServiceProgress: subscribe,
    onScriptOutput: subscribe,

    // Keyboard console: there is no device behind the demo.
    consoleSubmit: () => {
      notify()
      return resolve({ success: false, error: unsupported() })
    },
    consoleGetState: () => resolve({ visible: false, accelerator: '', shortcutRegistered: false, transports: {} }),
    onConsoleOutput: subscribe,
    onConsoleVisibility: subscribe,
  }

  const hagihub = {
    sendNotification: () => {
      notify()
      return resolve({ success: false, error: unsupported() })
    },
    onNotificationClicked: subscribe,
    onNotificationShown: subscribe,
  }

  return { electronAPI, hagiNode: electronAPI.hagiNode, hagihub }
}
