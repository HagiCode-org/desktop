import type { StartupFailureSummary } from '../types/startup-failure.js'
import path from 'node:path'
import fs from 'node:fs/promises'
import { constants as fsConstants } from 'node:fs'
import log from 'electron-log'
import { electron } from '../electron-api.js'
import { ConfigManager } from './config.js'
import { PathManager } from './path-manager.js'
import { manifestReader, type EntryPoint, type StartResult } from './manifest-reader.js'
import { buildSnapshotLogLines, buildManagedServiceEnv, MANAGED_ENV_VAR_DEFINITIONS, resolveEnvSnapshotLogLevel, type ManagedEnvSnapshotEntry } from './web-service-env.js'
import { buildDesktopSystemVaultEnv, createDesktopSystemVaultPathResolver, SYSTEM_MANAGED_VAULT_ADDITIONAL_DIRECTORIES_ENV_PREFIX } from './system-vault-env.js'
import { loadConsoleEnvironment } from './shell-env-loader.js'
import { desktopHttpClient, type DesktopHttpClient } from './http-client.js'
import { executeCli } from './utils/cli-executor.js'
import { validateFrameworkDependentPayload } from './embedded-runtime.js'
import { evaluateDesktopCompatibility } from './desktop-compatibility.js'
import type { DependencyManagementService } from './dependency-management-service.js'
import { buildAccessUrl, coerceListenHost, DEFAULT_WEB_SERVICE_HOST, normalizeListenHost, resolveProbeHostsForListenHost } from '../types/web-service-network.js'
import type { ActiveRuntimeDescriptor, DistributionMode } from '../types/distribution-mode.js'
import { resolveSteamIntegration, HAGICODE_STEAM_ACHIEVEMENT_SYNC_ENV_KEY } from './steam-integration-env.js'
import { BackendProcessOwner, type BackendProcessLaunch, type BackendProcessSnapshot } from './backend-process-owner.js'
import { HealthProbeBackoff } from './health-probe-backoff.js'
import { DEFAULT_STARTUP_PHASE_WINDOW_MS, resolveStartupTimeouts, WEB_SERVICE_STARTUP_TIMEOUT_ENV_KEY } from './web-service-startup-timeouts.js'

const { app } = electron

export type ProcessStatus = 'running' | 'stopped' | 'error' | 'starting' | 'stopping'

export enum StartupPhase {
  Idle = 'idle',
  CheckingVersion = 'checking_version',
  CheckingDependencies = 'checking_dependencies',
  Spawning = 'spawning',
  WaitingListening = 'waiting_listening',
  HealthCheck = 'health_check',
  Running = 'running',
  Error = 'error',
}

export interface WebServiceConfig {
  port: number
  host: string
  executablePath?: string
  args?: string[]
  env?: Record<string, string>
}

export interface ProcessInfo {
  status: ProcessStatus
  uptime: number
  startTime: number | null
  pid: number | null
  url: string | null
  restartCount: number
  phase: StartupPhase
  phaseMessage?: string
  host: string
  port: number
  slowStart?: boolean
  startupElapsedMs?: number
}

interface WebServiceStateFile {
  schemaVersion?: number
  lastSuccessfulHost?: string
  lastSuccessfulPort?: number
  savedAt?: string
}

interface PreparedServiceEnvironment {
  mergedEnv: NodeJS.ProcessEnv
  managedSnapshot: ManagedEnvSnapshotEntry[]
}

export interface ManagedLaunchContext {
  serviceDllPath: string
  serviceWorkingDirectory: string
  requiredRuntimeLabel?: string
}

interface ResolveManagedLaunchContextOptions {
  logResolvedContext?: boolean
}

export interface StartupClock {
  now(): number
  sleep(ms: number): Promise<void>
}

/** 'listening' and 'healthy' mean the step succeeded; the others end the wait. */
type ReadinessWaitCause = 'listening' | 'healthy' | 'exited' | 'deadline' | 'aborted'

/** One spawn of the owned backend and the readiness wait that follows it. */
interface StartupAttemptState {
  spawnAt: number
  deadline: number
  limitMs: number
  /** Moves forward on the first backend output; the slow-start window is measured from here. */
  phaseAnchor: number
  firstOutputAt: number | null
  listened: boolean
  slowStart: boolean
  lastSlowEmitAt: number
}

const STARTUP_PORT_POLL_INTERVAL_MS = 500
const STARTUP_HEALTH_POLL_INTERVAL_MS = 1_000
const SLOW_START_REFRESH_INTERVAL_MS = 5_000
const PORT_PROBE_TIMEOUT_MS = 5_000
const WAITING_LISTENING_MESSAGE = 'Waiting for the owned backend to start listening...'

const realStartupClock: StartupClock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

function toWholeSeconds(ms: number): number {
  return Math.floor(ms / 1000)
}

async function probeTcpPort(host: string, port: number): Promise<boolean> {
  const net = await import('node:net')
  return await new Promise<boolean>((resolve) => {
    const socket = new net.Socket()
    socket.setTimeout(PORT_PROBE_TIMEOUT_MS)

    socket.on('connect', () => {
      socket.destroy()
      resolve(true)
    })

    socket.on('timeout', () => {
      socket.destroy()
      resolve(false)
    })

    socket.on('error', () => {
      socket.destroy()
      resolve(false)
    })

    socket.connect(port, host)
  })
}

interface WebServiceManagerDeps {
  configManager?: ConfigManager | null
  httpClient?: DesktopHttpClient
  dependencyManagementService?: DependencyManagementService | null
  backendProcessOwner?: BackendProcessOwner
  pathManager?: WebServicePathManager
  resolveLaunchContext?: typeof resolveManagedLaunchContextForRuntimeRoot
  prepareServiceEnvironment?: () => Promise<NodeJS.ProcessEnv>
  startupTimeoutMs?: number
  startupPhaseWindowMs?: number
  startupClock?: StartupClock
  probePort?: (host: string, port: number) => Promise<boolean>
  shutdownTimeoutMs?: number
  maxRestartAttempts?: number
  resolveTurboEngineDlcProgramOption?: (() => { enabled: boolean | null; source: string | null } | null) | null
}

type WebServicePathManager = Pick<
  PathManager,
  | 'getRuntimeDataHome'
  | 'getCurrentPlatform'
  | 'getDesktopLogsDirectory'
  | 'getDesktopAppsRoot'
  | 'getDesktopConfigDirectory'
  | 'getEmbeddedDotnetPath'
  | 'getInstalledVersionPath'
  | 'getPaths'
  | 'getDataDirectory'
  | 'getAppSettingsPath'
>

export interface StartupFailureInfo {
  summary: string
  log: string
  port: number
  timestamp: string
  truncated: boolean
}

type ManagedLaunchErrorCode = 'invalid-service-payload' | 'desktop-incompatible'

class ManagedLaunchError extends Error {
  code: ManagedLaunchErrorCode

  constructor(code: ManagedLaunchErrorCode, message: string) {
    super(message)
    this.name = 'ManagedLaunchError'
    this.code = code
  }
}

class StartupSummaryError extends Error {
  constructor(
    message: string,
    readonly failureSummary: StartupFailureSummary,
  ) {
    super(message)
    this.name = 'StartupSummaryError'
  }
}

export async function resolveManagedLaunchContextForRuntimeRoot(
  activeVersionPath: string,
  desktopVersion: string = app.getVersion(),
  options: ResolveManagedLaunchContextOptions = {},
): Promise<ManagedLaunchContext> {
  const manifest = await manifestReader.readManifest(activeVersionPath)
  const desktopCompatibility = evaluateDesktopCompatibility(manifest, desktopVersion)
  if (!desktopCompatibility.compatible) {
    throw new ManagedLaunchError('desktop-incompatible', desktopCompatibility.reason ?? 'Package requires a newer Desktop version.')
  }

  const payloadValidation = await validateFrameworkDependentPayload(activeVersionPath, manifest)
  if (!payloadValidation.startable) {
    throw new ManagedLaunchError('invalid-service-payload', `Invalid service payload: ${payloadValidation.message ?? 'framework-dependent payload validation failed.'}`)
  }

  if (options.logResolvedContext) {
    log.info('[WebService] Managed entry point:', payloadValidation.payloadPaths.serviceDllPath)
    log.info('[WebService] Managed working directory:', path.dirname(payloadValidation.payloadPaths.serviceDllPath))
    if (payloadValidation.requirement?.effectiveLabel) {
      log.info('[WebService] Required ASP.NET Core runtime:', payloadValidation.requirement.effectiveLabel)
    }
  }

  return {
    serviceDllPath: payloadValidation.payloadPaths.serviceDllPath,
    serviceWorkingDirectory: path.dirname(payloadValidation.payloadPaths.serviceDllPath),
    requiredRuntimeLabel: payloadValidation.requirement?.effectiveLabel,
  }
}

export class PCodeWebServiceManager {
  private config: WebServiceConfig
  private readonly configManager: ConfigManager | null
  private readonly httpClient: DesktopHttpClient
  private dependencyManagementService: DependencyManagementService | null
  private readonly resolveTurboEngineDlcProgramOption: (() => { enabled: boolean | null; source: string | null } | null) | null
  private status: ProcessStatus = 'stopped'
  private startTime: number | null = null
  private restartCount: number = 0
  private maxRestartAttempts: number = 3
  private readonly startupTimeoutOverrideMs: number | undefined
  private readonly startupPhaseWindowMs: number
  private readonly startupClock: StartupClock
  private readonly probePort: (host: string, port: number) => Promise<boolean>
  private startupAttempt: StartupAttemptState | null = null
  private stopTimeout: number
  private pathManager: WebServicePathManager
  private currentPhase: StartupPhase = StartupPhase.Idle
  /** Last non-error phase of the current start attempt; the phase a failure happened in (telemetry). */
  private lastNonErrorPhase: StartupPhase | null = null
  private automaticStartListener: (() => void) | null = null
  private activeVersionPath: string | null = null // Path to the active version installation
  private entryPoint: EntryPoint | null = null // EntryPoint from manifest
  private activeVersionId: string | null = null
  private activeRuntime: ActiveRuntimeDescriptor | null = null
  private readonly savedConfigInitialization: Promise<void>
  private lastManagedEnvSnapshot: ManagedEnvSnapshotEntry[] = []
  private readonly healthCheckPaths: readonly string[] = ['/api/health', '/api/health/dual-monitoring', '/api/status']
  private readonly startupLogMaxLines: number = 200
  private readonly startupLogMaxChars: number = 16 * 1024
  private startupLogLines: string[] = []
  private startupLogTruncated: boolean = false
  private lastResolvedServiceEnv: NodeJS.ProcessEnv | null = null
  private lastHealthCheckLogState: 'healthy' | 'unhealthy' | null = null
  private readonly healthProbeBackoff = new HealthProbeBackoff()
  private distributionMode: DistributionMode = 'normal'
  private statusRequestPromise: Promise<ProcessInfo> | null = null
  private readonly backendProcessOwner: BackendProcessOwner
  private readonly orphanReconciliation: Promise<void>
  private orphanReconciliationError: Error | null = null
  private lifecycleQueue: Promise<void> = Promise.resolve()
  private cleanupPromise: Promise<void> | null = null
  private ownedBackend: BackendProcessSnapshot | null = null
  private explicitStopInProgress = false
  private explicitStopRequested = false
  private lastBackendWasRunning = false
  private readonly resolveLaunchContext: typeof resolveManagedLaunchContextForRuntimeRoot
  private readonly prepareServiceEnvironmentOverride?: () => Promise<NodeJS.ProcessEnv>

  constructor(config: WebServiceConfig, deps: WebServiceManagerDeps = {}) {
    this.config = {
      ...config,
      host: coerceListenHost(config.host),
    }
    this.configManager = deps.configManager ?? null
    this.httpClient = deps.httpClient ?? desktopHttpClient
    this.pathManager = deps.pathManager ?? PathManager.getInstance()
    this.resolveLaunchContext = deps.resolveLaunchContext ?? resolveManagedLaunchContextForRuntimeRoot
    this.prepareServiceEnvironmentOverride = deps.prepareServiceEnvironment
    this.startupTimeoutOverrideMs = deps.startupTimeoutMs
    this.startupPhaseWindowMs = deps.startupPhaseWindowMs ?? DEFAULT_STARTUP_PHASE_WINDOW_MS
    this.startupClock = deps.startupClock ?? realStartupClock
    this.probePort = deps.probePort ?? probeTcpPort
    this.stopTimeout = deps.shutdownTimeoutMs ?? 10_000
    this.maxRestartAttempts = deps.maxRestartAttempts ?? 3
    this.dependencyManagementService = deps.dependencyManagementService ?? null
    this.resolveTurboEngineDlcProgramOption = deps.resolveTurboEngineDlcProgramOption ?? null
    this.backendProcessOwner =
      deps.backendProcessOwner ??
      new BackendProcessOwner(path.join(this.pathManager.getRuntimeDataHome(), 'backend-process.json'), {
        onOutput: (stream, text) => {
          this.noteBackendOutput(text)
          this.appendDiagnosticOutput(`Backend ${stream}`, text)
        },
        onError: (message, error) => {
          this.appendStartupLogLine(message)
          log.error('[WebService][BackendProcessOwner]', message, error)
        },
        onExit: (code, signal) => {
          const exitSummary = `Owned backend exited (code=${code ?? 'n/a'}, signal=${signal ?? 'none'}).`
          this.appendStartupLogLine(exitSummary)
          if (this.lastBackendWasRunning && !this.explicitStopRequested && !this.explicitStopInProgress && !this.cleanupPromise) {
            this.scheduleUnexpectedBackendRestart()
          }
        },
      })
    this.orphanReconciliation = this.backendProcessOwner.reconcileOrphan().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      this.orphanReconciliationError = new Error(`Unable to safely reconcile a previous Desktop-owned backend: ${message}`)
      this.status = 'error'
      this.currentPhase = StartupPhase.Error
      this.appendStartupLogLine(this.orphanReconciliationError.message)
      log.error('[WebService] Backend orphan reconciliation failed:', error)
    })

    this.savedConfigInitialization = this.initializeSavedConfig().catch((error) => {
      log.error('[WebService] Failed to initialize saved bind config:', error)
    })
  }

  /**
   * Set entry point for service operations
   * @param entryPoint - EntryPoint object from manifest
   */
  setEntryPoint(entryPoint: EntryPoint | null): void {
    this.entryPoint = entryPoint
    log.info('[WebService] EntryPoint set:', entryPoint)
  }

  setDistributionMode(distributionMode: DistributionMode): void {
    this.distributionMode = distributionMode
    log.info('[WebService] Distribution mode set:', { distributionMode })
  }

  /**
   * Called when the manager starts the service on its own (an unexpected backend exit), so the
   * telemetry start funnel records a `trigger: auto` request for it.
   */
  setAutomaticStartListener(listener: (() => void) | null): void {
    this.automaticStartListener = listener
  }

  setDependencyManagementService(dependencyManagementService: DependencyManagementService | null): void {
    this.dependencyManagementService = dependencyManagementService
  }

  /**
   * Set the active version installation path
   * @param versionId - Version ID (e.g., "hagicode-0.1.0-alpha.9-linux-x64-nort")
   */
  setActiveVersion(versionId: string): void {
    this.setActiveRuntime({
      kind: 'installed-version',
      rootPath: this.pathManager.getInstalledVersionPath(versionId),
      versionId,
      versionLabel: versionId,
      displayName: versionId,
      isReadOnly: false,
    })
  }

  /** Root of the Server package that Desktop would start, or null when no package is active. */
  getActiveServerPackageRoot(): string | null {
    return this.activeVersionPath
  }

  setActiveRuntime(runtime: ActiveRuntimeDescriptor | null): void {
    this.activeRuntime = runtime
    this.activeVersionId = runtime?.versionId ?? null
    this.activeVersionPath = runtime?.rootPath ?? null
    this.lastHealthCheckLogState = null

    if (runtime) {
      log.info('[WebService] Active runtime set:', {
        kind: runtime.kind,
        rootPath: runtime.rootPath,
        versionId: runtime.versionId ?? null,
      })
      return
    }

    log.info('[WebService] Active runtime cleared')
  }

  /**
   * Clear the active version (when no version is installed)
   */
  clearActiveVersion(): void {
    this.setActiveRuntime(null)
  }

  private getStateFilePath(): string {
    return this.pathManager.getPaths().webServiceConfig
  }

  private async readStateFile(): Promise<WebServiceStateFile> {
    const paths = this.pathManager.getPaths()
    const statePath = this.getStateFilePath()

    try {
      await fs.mkdir(paths.config, { recursive: true })
      const content = await fs.readFile(statePath, 'utf-8')
      const parsed = JSON.parse(content) as WebServiceStateFile
      return this.normalizeStateFile(parsed)
    } catch (error) {
      const errno = (error as NodeJS.ErrnoException).code
      if (errno !== 'ENOENT') {
        log.warn('[WebService] Failed to read state file, fallback to empty state:', error)
      }
      return {}
    }
  }

  private async writeStateFile(nextState: WebServiceStateFile): Promise<void> {
    const paths = this.pathManager.getPaths()
    const statePath = this.getStateFilePath()

    await fs.mkdir(paths.config, { recursive: true })
    await fs.writeFile(statePath, JSON.stringify(nextState, null, 2), 'utf-8')
  }

  private async updateStateFile(mutator: (state: WebServiceStateFile) => WebServiceStateFile): Promise<void> {
    const current = await this.readStateFile()
    const next = mutator(current)
    await this.writeStateFile(next)
  }

  private normalizeStateFile(state: WebServiceStateFile | null | undefined): WebServiceStateFile {
    if (!state || typeof state !== 'object') {
      return {}
    }

    return {
      ...state,
      lastSuccessfulHost: coerceListenHost(state.lastSuccessfulHost),
    }
  }

  private async ensureSavedConfigInitialized(): Promise<void> {
    await this.savedConfigInitialization
  }

  private async runLifecycleExclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.lifecycleQueue.then(operation, operation)
    this.lifecycleQueue = result.then(
      () => undefined,
      () => undefined,
    )
    return await result
  }

  private resetStartupLogBuffer(): void {
    this.startupLogLines = []
    this.startupLogTruncated = false
  }

  private appendStartupLogLine(line: string): void {
    const normalized = line.trim()
    if (!normalized) {
      return
    }

    this.startupLogLines.push(normalized)

    if (this.startupLogLines.length > this.startupLogMaxLines) {
      this.startupLogLines = this.startupLogLines.slice(-this.startupLogMaxLines)
      this.startupLogTruncated = true
    }
  }

  private appendDiagnosticOutput(label: string, content: string): void {
    const lines = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(-5)

    for (const line of lines) {
      this.appendStartupLogLine(`${label}: ${line}`)
    }
  }

  private buildStartupFailureInfo(summary: string): StartupFailureInfo {
    const timestamp = new Date().toISOString()
    const fallbackLog = summary || 'Service startup failed without additional output.'
    const lines = this.startupLogLines.length > 0 ? [...this.startupLogLines] : [fallbackLog]
    let logContent = lines.join('\n')

    if (logContent.length > this.startupLogMaxChars) {
      logContent = logContent.slice(logContent.length - this.startupLogMaxChars)
      this.startupLogTruncated = true
    }

    if (this.startupLogTruncated) {
      logContent = `${logContent}\n[Startup log truncated - showing most recent output]`
    }

    return {
      summary,
      log: logContent.trim() || fallbackLog,
      port: this.config.port,
      timestamp,
      truncated: this.startupLogTruncated,
    }
  }

  private buildStartupFailureResult(summary: string, failureSummary?: StartupFailureSummary): StartResult {
    const failure = this.buildStartupFailureInfo(summary)
    return {
      success: false,
      resultSession: {
        exitCode: -1,
        stdout: '',
        stderr: failure.summary,
        duration: 0,
        timestamp: failure.timestamp,
        success: false,
        errorMessage: failure.summary,
        port: failure.port,
      },
      parsedResult: {
        success: false,
        errorMessage: failure.summary,
        rawOutput: failure.log,
        port: failure.port,
      },
      port: failure.port,
      failedPhase: this.lastNonErrorPhase ?? undefined,
      ...(failureSummary ? { failureSummary } : {}),
    }
  }

  private async resolveDirectBackendLaunchContext(): Promise<ManagedLaunchContext> {
    if (!this.activeVersionPath) {
      throw new Error('No active version set')
    }

    const desktopVersion = app?.getVersion?.() ?? '0.0.0'
    const context = await this.resolveLaunchContext(this.activeVersionPath, desktopVersion, {
      logResolvedContext: true,
    })
    return context
  }

  private async resolveManagedDotnetExecutable(): Promise<string> {
    const executablePath = path.resolve(this.pathManager.getEmbeddedDotnetPath())
    const stats = await fs.stat(executablePath)
    if (!stats.isFile()) {
      throw new Error(`Managed .NET executable is not a file: ${executablePath}`)
    }
    if (process.platform !== 'win32') {
      await fs.access(executablePath, fsConstants.X_OK)
    }
    return executablePath
  }

  /**
   * PATH audit (bundled OpenSpec and Skills): Desktop does not compose `PATH` for the Server process. It inherits the
   * base env (process env, console env, config env) and never prepends the managed npm bin directory, so a managed
   * copy cannot shadow the Server package's `bin/`.
   */
  private buildServiceEnvironment(baseEnv: NodeJS.ProcessEnv | undefined): NodeJS.ProcessEnv {
    return {
      ...this.config.env,
      ...baseEnv,
      ASPNETCORE_ENVIRONMENT: baseEnv?.ASPNETCORE_ENVIRONMENT ?? this.config.env?.ASPNETCORE_ENVIRONMENT ?? 'Production',
      ASPNETCORE_URLS: buildAccessUrl(this.config.host, this.config.port),
    }
  }

  private isStartupTransitionActive(): boolean {
    return (
      this.status === 'starting' ||
      this.currentPhase === StartupPhase.CheckingVersion ||
      this.currentPhase === StartupPhase.CheckingDependencies ||
      this.currentPhase === StartupPhase.Spawning ||
      this.currentPhase === StartupPhase.WaitingListening ||
      this.currentPhase === StartupPhase.HealthCheck
    )
  }

  syncExternalStartupPhase(phase: StartupPhase, message?: string): void {
    switch (phase) {
      case StartupPhase.Idle:
        this.status = 'stopped'
        this.startTime = null
        this.restartCount = 0
        this.lastBackendWasRunning = false
        break
      case StartupPhase.CheckingVersion:
      case StartupPhase.CheckingDependencies:
      case StartupPhase.Spawning:
      case StartupPhase.WaitingListening:
      case StartupPhase.HealthCheck:
        this.status = 'starting'
        break
      case StartupPhase.Running:
        this.status = 'running'
        break
      case StartupPhase.Error:
        this.status = 'error'
        break
      default:
        break
    }

    this.emitPhase(phase, message)
  }

  /**
   * Check if the port is available using system commands (faster and more reliable)
   * @returns Promise resolving to true if port is available, false if in use, null if check failed
   */
  private async checkPortWithSystemCommand(port: number): Promise<boolean | null> {
    const platform = process.platform

    let command = ''
    let args: string[] = []
    let shell = false

    if (platform === 'linux') {
      // Use ss command (modern replacement for netstat)
      command = 'sh'
      args = ['-c', `ss -tuln | grep ":${port} " || true`]
    } else if (platform === 'darwin') {
      // Use lsof on macOS
      command = 'sh'
      args = ['-c', `lsof -i :${port} || true`]
    } else if (platform === 'win32') {
      // Use netstat on Windows; findstr returns exit code 1 when not found.
      command = 'netstat'
      args = ['-an']
      shell = true
    }

    if (!command) {
      // Fallback to node check if no system command available
      return null
    }

    const result = await executeCli({
      command,
      args,
      shell,
      windowsHide: true,
      metadata: { component: 'WebServiceManager', operation: 'checkPortWithSystemCommand', port },
    })

    if (!result.success && platform !== 'win32') {
      return null
    }

    const stdout =
      platform === 'win32'
        ? result.stdout
            .split(/\r?\n/)
            .filter((line) => line.includes(`:${port} `))
            .join('\n')
        : result.stdout
    const hasOutput = stdout.trim().length > 0

    return !hasOutput
  }

  /**
   * Check if the port is available
   * First tries system command for quick check, then falls back to node's net module
   * @returns Promise resolving to true if port is available, false if in use
   */
  public async checkPortAvailable(port?: number): Promise<boolean> {
    await this.ensureSavedConfigInitialized()
    const targetPort = port ?? this.config.port
    // Try system command first (faster)
    const systemCheck = await this.checkPortWithSystemCommand(targetPort)
    if (systemCheck !== null) {
      return systemCheck
    }

    // Fallback to node's net module
    const net = await import('node:net')
    return new Promise((resolve) => {
      const server = net.createServer()

      server.once('error', () => {
        resolve(false) // Port is in use
      })

      server.once('listening', () => {
        server.close()
        resolve(true) // Port is available
      })

      server.listen(targetPort, this.config.host)
    })
  }

  /**
   * Emit phase update to renderer
   */
  private emitPhase(phase: StartupPhase, message?: string): void {
    // Keep the last working phase before an error replaces it, so failures can report it.
    if (phase !== StartupPhase.Error) this.lastNonErrorPhase = phase
    // Store phase for getStatus()
    this.currentPhase = phase

    // Emit to renderer via IPC
    // Note: Need to access mainWindow from main module
    // This will be handled through a callback or event emitter in a full implementation
    this.sendStartupPhaseEvent({
      phase,
      message,
      timestamp: Date.now(),
      slow: false,
    })

    log.info('[WebService] Phase:', phase, message || '')
  }

  private sendStartupPhaseEvent(payload: { phase: StartupPhase; message?: string; timestamp: number; slow: boolean; elapsedMs?: number }): void {
    if ((global as any).mainWindow) {
      ;(global as any).mainWindow.webContents.send('web-service-startup-phase', payload)
    }
  }

  private resolveProbeHosts(host: string): string[] {
    return resolveProbeHostsForListenHost(host)
  }

  private buildHealthCheckUrls(port: number): string[] {
    const hosts = this.resolveProbeHosts(this.config.host)
    return hosts.flatMap((host) => this.healthCheckPaths.map((path) => `http://${host}:${port}${path}`))
  }

  /**
   * Wait for port to be listening
   */
  private async waitForPortListening(attempt: StartupAttemptState): Promise<ReadinessWaitCause> {
    let probeAttempt = 0
    const probeHosts = this.resolveProbeHosts(this.config.host)

    log.info('[WebService] Waiting for port listening:', `${this.config.host}:${this.config.port}`, 'probeHosts:', probeHosts, 'limit ms:', attempt.limitMs)

    while (this.startupClock.now() < attempt.deadline) {
      if (this.isStartupAborted()) {
        return 'aborted'
      }
      if (!this.ownedBackend?.isAlive()) {
        return 'exited'
      }
      probeAttempt++
      for (const probeHost of probeHosts) {
        if (await this.probePort(probeHost, this.config.port)) {
          attempt.listened = true
          log.info('[WebService] Port is listening on attempt:', probeAttempt, 'host:', probeHost)
          return 'listening'
        }
        log.debug('[WebService] Port not ready on attempt:', probeAttempt, 'host:', probeHost)
      }

      this.refreshStartupProgress(attempt)
      await this.startupClock.sleep(this.startupPollDelayMs(attempt, STARTUP_PORT_POLL_INTERVAL_MS))
    }

    log.error('[WebService] Port listening timeout after', probeAttempt, 'attempts')
    return 'deadline'
  }

  /**
   * Perform HTTP health check on the web service
   */
  private async performHealthCheck(port: number = this.config.port): Promise<boolean> {
    const urls = this.buildHealthCheckUrls(port)
    let lastErrorMessage = 'No health check endpoint responded'

    for (const url of urls) {
      try {
        const response = await this.httpClient.requestText(url, {
          timeoutMs: 5000,
          validateStatus: () => true,
        })
        if (response.status >= 200 && response.status < 300) {
          if (this.lastHealthCheckLogState !== 'healthy') {
            log.info(this.lastHealthCheckLogState === 'unhealthy' ? '[WebService] Health check recovered:' : '[WebService] Health check passed:', url, 'status:', response.status)
          }
          this.lastHealthCheckLogState = 'healthy'
          return true
        }
        lastErrorMessage = `HTTP ${response.status}`
        log.debug('[WebService] Health endpoint not ready:', url, 'status:', response.status)
      } catch (error) {
        if (error instanceof Error) {
          lastErrorMessage = error.message
          log.debug('[WebService] Health endpoint request failed:', url, 'error:', error.message)
        } else {
          lastErrorMessage = 'Unknown error'
          log.debug('[WebService] Health endpoint request failed with unknown error:', url)
        }
      }
    }

    const failureDetails = {
      port,
      host: this.config.host,
      urlsTried: urls,
      reason: lastErrorMessage,
    }

    if (this.lastHealthCheckLogState !== 'unhealthy') {
      log.warn('[WebService] Health check failed after trying all endpoints:', failureDetails)
    } else {
      log.debug('[WebService] Health check still failing after trying all endpoints:', failureDetails)
    }
    this.lastHealthCheckLogState = 'unhealthy'
    return false
  }

  private getEnvSnapshotLogLevel(mergedEnv: NodeJS.ProcessEnv): 'off' | 'summary' | 'detailed' {
    return resolveEnvSnapshotLogLevel(mergedEnv.HAGICODE_WEB_SERVICE_ENV_LOG_LEVEL)
  }

  private async readExistingServiceConfig(): Promise<Record<string, unknown> | null> {
    const configPath = this.getConfigFilePath()
    try {
      const yaml = await import('js-yaml')
      const content = await fs.readFile(configPath, 'utf-8')
      const parsed = yaml.load(content)
      if (typeof parsed === 'object' && parsed !== null) {
        return parsed as Record<string, unknown>
      }
      return null
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        log.warn('[WebService] Failed to read existing config for env mapping:', error)
      }
      return null
    }
  }

  private logManagedEnvSnapshot(mergedEnv: NodeJS.ProcessEnv, entries: ManagedEnvSnapshotEntry[]): void {
    const level = this.getEnvSnapshotLogLevel(mergedEnv)
    if (level === 'off') {
      return
    }

    log.info('[WebService] Injected environment snapshot:', {
      mode: 'env',
      total: entries.length,
      required: MANAGED_ENV_VAR_DEFINITIONS.filter((item) => item.required).length,
    })

    const lines = buildSnapshotLogLines(entries, level)
    for (const line of lines) {
      log.info(line)
    }
  }

  private async prepareServiceEnvironment(): Promise<PreparedServiceEnvironment> {
    if (this.prepareServiceEnvironmentOverride) {
      const mergedEnv = await this.prepareServiceEnvironmentOverride()
      return {
        mergedEnv,
        managedSnapshot: [],
      }
    }

    const existingConfig = await this.readExistingServiceConfig()
    const consoleEnv = await loadConsoleEnvironment()
    const existingEnv = { ...process.env, ...consoleEnv, ...this.config.env }
    const dataDir = this.pathManager.getDataDirectory()
    const systemVaultEnv = await buildDesktopSystemVaultEnv({
      pathResolver: createDesktopSystemVaultPathResolver(this.pathManager),
    })
    const steamIntegration = resolveSteamIntegration({
      distributionMode: this.distributionMode,
      env: process.env,
    })
    const turboEngineDlcProgramOption = this.resolveTurboEngineDlcProgramOption?.() ?? null

    for (const warning of systemVaultEnv.warnings) {
      log.warn('[WebService][SystemVaultEnv]', warning)
    }

    const buildResult = buildManagedServiceEnv({
      host: this.config.host,
      port: this.config.port,
      dataDir,
      currentDesktopLanguage: this.configManager?.getCurrentLanguage() ?? null,
      turboEngineDlcEnabled: turboEngineDlcProgramOption?.enabled ?? null,
      turboEngineDlcSource: turboEngineDlcProgramOption?.source ?? null,
      steamIntegrationEnabled: steamIntegration.integrationEnabled,
      steamIntegrationSource: steamIntegration.integrationSource === 'distribution-mode' ? 'distribution-mode' : 'disabled-non-steam',
      steamAchievementSyncEnabled: steamIntegration.achievementSyncEnabled,
      steamAchievementSyncSource: steamIntegration.achievementSyncSource,
      systemVaultEnvEntries: systemVaultEnv.envEntries,
      yamlConfig: existingConfig,
      existingEnv,
    })

    log.info('[WebService][SteamEnv] Resolved Steam backend flags:', {
      distributionMode: this.distributionMode,
      integrationEnabled: steamIntegration.integrationEnabled,
      integrationSource: steamIntegration.integrationSource,
      achievementSyncEnabled: steamIntegration.achievementSyncEnabled,
      achievementSyncSource: steamIntegration.achievementSyncSource,
      hasHagicodeEnvAchievementSyncValue: typeof process.env[HAGICODE_STEAM_ACHIEVEMENT_SYNC_ENV_KEY] === 'string',
    })

    if (buildResult.errors.length > 0) {
      throw new Error(`Environment mapping validation failed: ${buildResult.errors.join('; ')}`)
    }

    for (const warning of buildResult.warnings) {
      log.warn('[WebService][Env]', warning)
    }

    const mergedEnv: NodeJS.ProcessEnv = {
      ...process.env,
      ...consoleEnv,
      ...this.config.env,
    }

    // Desktop owns this env contract and injects it only into the managed
    // backend child process, so inherited process-level values must not leak.
    for (const key of Object.keys(mergedEnv)) {
      if (MANAGED_ENV_VAR_DEFINITIONS.some((item) => item.key === key) || key.startsWith(SYSTEM_MANAGED_VAULT_ADDITIONAL_DIRECTORIES_ENV_PREFIX) || key === 'DATADIR' || key === 'DataDir') {
        delete mergedEnv[key]
      }
    }

    Object.assign(mergedEnv, buildResult.injectedEnv)

    if (Object.keys(consoleEnv).length > 0) {
      log.info('[WebService] Console environment merged for startup:', {
        envCount: Object.keys(consoleEnv).length,
        source: process.platform === 'win32' ? 'powershell-profile' : 'shell-startup-files',
      })
    }

    this.lastManagedEnvSnapshot = buildResult.snapshot
    this.logManagedEnvSnapshot(mergedEnv, buildResult.snapshot)

    return {
      mergedEnv,
      managedSnapshot: buildResult.snapshot,
    }
  }

  /**
   * Start the web service process with the pinned dotnet host
   * @returns StartResult with service URL and port information
   */
  async start(): Promise<StartResult> {
    return await this.runLifecycleExclusive(async () => await this.startInternal())
  }

  private async startInternal(): Promise<StartResult> {
    await this.ensureSavedConfigInitialized()
    await this.orphanReconciliation
    this.resetStartupLogBuffer()
    this.lastNonErrorPhase = null
    this.appendStartupLogLine(`Starting service with configured host ${this.config.host} and port ${this.config.port}`)

    // A manual Desktop start gets a fresh automatic-restart budget.
    this.restartCount = 0
    this.lastBackendWasRunning = false
    this.healthProbeBackoff.reset()

    const currentOwned = this.backendProcessOwner.snapshot
    const runtime = this.activeRuntime
    if (currentOwned && runtime && this.status === 'running' && currentOwned.identity.runtimeIdentity === this.getRuntimeIdentity(runtime)) {
      const currentStatus = await this.getStatusInternal()
      if (currentStatus.status === 'running') {
        this.lastBackendWasRunning = true
        return this.buildSuccessfulStartResult('Desktop-owned backend is already healthy.')
      }
    }

    if (currentOwned) {
      log.warn('[WebService] Existing owned backend detected before start; stopping it before launching current version.')
      this.appendStartupLogLine('Existing service runtime detected; stopping before launching current version')
      const stopped = await this.stopInternal()
      if (!stopped) {
        this.status = 'error'
        this.emitPhase(StartupPhase.Error, 'Failed to stop existing service runtime')
        this.appendStartupLogLine('Start aborted: failed to stop existing service runtime')
        return this.buildStartupFailureResult('Failed to stop existing service runtime', { code: 'stopExistingFailed' })
      }
    }

    if (this.restartCount >= this.maxRestartAttempts) {
      log.error('[WebService] Max restart attempts reached')
      this.status = 'error'
      this.emitPhase(StartupPhase.Error, 'Max restart attempts reached')
      this.appendStartupLogLine(`Start aborted: max restart attempts reached (${this.maxRestartAttempts})`)
      return this.buildStartupFailureResult('Max restart attempts reached', { code: 'maxRestartAttempts' })
    }

    if (!this.activeVersionPath) {
      log.error('[WebService] No active version path set')
      this.status = 'error'
      this.emitPhase(StartupPhase.Error, 'No active version')
      this.appendStartupLogLine('Start failed: no active version set')
      return this.buildStartupFailureResult('No active version set', { code: 'noActiveVersion' })
    }

    return await this.runDirectLifecycleTransition('start')
  }

  private getRuntimeIdentity(runtime: ActiveRuntimeDescriptor): string {
    return `${runtime.kind}:${path.resolve(runtime.rootPath)}:${runtime.versionId ?? ''}`
  }

  private buildSuccessfulStartResult(stdout: string): StartResult {
    const url = buildAccessUrl(this.config.host, this.config.port)
    return {
      success: true,
      resultSession: {
        exitCode: 0,
        stdout,
        stderr: '',
        duration: Date.now() - (this.startTime ?? Date.now()),
        timestamp: new Date().toISOString(),
        success: true,
        port: this.config.port,
        url,
      },
      parsedResult: {
        success: true,
        rawOutput: 'Desktop-owned backend passed HTTP health verification.',
        port: this.config.port,
        url,
      },
      url,
      port: this.config.port,
    }
  }

  /**
   * Wait for the health check until the shared startup deadline
   */
  private async waitForHealthCheck(attempt: StartupAttemptState): Promise<ReadinessWaitCause> {
    while (this.startupClock.now() < attempt.deadline) {
      if (this.isStartupAborted()) {
        return 'aborted'
      }
      if (!this.ownedBackend?.isAlive()) {
        return 'exited'
      }
      const isHealthy = await this.performHealthCheck()
      if (isHealthy) {
        return 'healthy'
      }
      await this.startupClock.sleep(this.startupPollDelayMs(attempt, STARTUP_HEALTH_POLL_INTERVAL_MS))
    }

    return 'deadline'
  }

  /**
   * Stop the web service process
   */
  async stop(): Promise<boolean> {
    this.explicitStopRequested = true
    return await this.runLifecycleExclusive(async () => await this.stopInternal())
  }

  private async stopInternal(): Promise<boolean> {
    try {
      await this.orphanReconciliation
      this.explicitStopInProgress = true
      this.status = 'stopping'
      this.lastHealthCheckLogState = null
      log.info('[WebService] Stopping web service...')
      await this.backendProcessOwner.stop(this.stopTimeout)
      this.ownedBackend = null

      this.status = 'stopped'
      this.lastResolvedServiceEnv = null
      this.startTime = null
      this.restartCount = 0
      this.lastBackendWasRunning = false
      this.currentPhase = StartupPhase.Idle
      this.lastHealthCheckLogState = null
      this.healthProbeBackoff.reset()
      log.info('[WebService] Stopped successfully')
      return true
    } catch (error) {
      log.error('[WebService] Failed to stop:', error)
      this.status = 'error'
      this.appendStartupLogLine(`Backend shutdown failed: ${error instanceof Error ? error.message : String(error)}`)
      return false
    } finally {
      this.explicitStopInProgress = false
      this.explicitStopRequested = false
    }
  }

  /**
   * Restart the web service
   */
  async restart(): Promise<StartResult> {
    this.explicitStopRequested = true
    return await this.runLifecycleExclusive(async () => {
      log.info('[WebService] Restarting web service...')
      this.restartCount = 0
      const stopped = await this.stopInternal()
      if (!stopped) {
        return this.buildStartupFailureResult('Failed to stop the owned backend before restart.', { code: 'stopBeforeRestartFailed' })
      }
      return await this.runDirectLifecycleTransition('restart')
    })
  }

  /**
   * Get current process status
   */
  async getStatus(): Promise<ProcessInfo> {
    if (this.statusRequestPromise) {
      return await this.statusRequestPromise
    }

    this.statusRequestPromise = this.getStatusInternal().finally(() => {
      this.statusRequestPromise = null
    })

    return await this.statusRequestPromise
  }

  private async getStatusInternal(): Promise<ProcessInfo> {
    await this.ensureSavedConfigInitialized()
    await this.orphanReconciliation

    if (this.orphanReconciliationError) {
      this.status = 'error'
      this.currentPhase = StartupPhase.Error
      return this.buildProcessInfo()
    }

    if (this.explicitStopRequested || this.explicitStopInProgress || this.status === 'stopping') {
      this.status = 'stopping'
      return this.buildProcessInfo()
    }

    const owned = this.backendProcessOwner.snapshot
    if (!owned || !owned.isAlive()) {
      const restartUnexpectedExit = this.lastBackendWasRunning && !this.explicitStopRequested && !this.cleanupPromise
      this.ownedBackend = null
      this.startTime = null
      if (restartUnexpectedExit) {
        this.scheduleUnexpectedBackendRestart()
      } else if (!this.isStartupTransitionActive() && this.currentPhase !== StartupPhase.Error) {
        this.status = 'stopped'
        this.currentPhase = StartupPhase.Idle
      }
      return this.buildProcessInfo()
    }

    if (!this.activeRuntime) {
      this.status = 'error'
      this.currentPhase = StartupPhase.Error
      this.appendStartupLogLine('An owned backend is running but no active runtime is selected.')
      return this.buildProcessInfo()
    }

    this.ownedBackend = owned
    const startupTransitionActive = this.isStartupTransitionActive()
    // Between backoff probes the last result stands. Startup keeps its own pacing.
    if (!startupTransitionActive && !this.healthProbeBackoff.shouldProbe(Date.now())) {
      return this.buildProcessInfo()
    }

    const probeStartedAt = Date.now()
    const healthCheckPassed = await this.performHealthCheck()
    if (healthCheckPassed) {
      this.healthProbeBackoff.reset()
      this.status = 'running'
      this.currentPhase = StartupPhase.Running
      this.lastBackendWasRunning = true
      this.startTime = owned.startTime
      this.lastBackendWasRunning = true
    } else if (startupTransitionActive && this.currentPhase !== StartupPhase.Error) {
      this.status = 'starting'
      this.currentPhase = StartupPhase.HealthCheck
      this.startTime = owned.startTime
    } else {
      if (!startupTransitionActive) {
        this.healthProbeBackoff.recordFailure(probeStartedAt)
      }
      this.status = 'error'
      this.currentPhase = StartupPhase.Error
      this.appendStartupLogLine('The owned backend process is alive, but HTTP health verification failed.')
    }
    return this.buildProcessInfo()
  }

  private buildProcessInfo(): ProcessInfo {
    const attempt = this.startupAttempt
    const slowStartElapsedMs = attempt && attempt.slowStart && !attempt.listened && this.status === 'starting' ? this.startupClock.now() - attempt.spawnAt : null
    return {
      status: this.status,
      uptime: this.startTime ? Date.now() - this.startTime : 0,
      startTime: this.startTime,
      pid: this.backendProcessOwner.snapshot?.pid ?? null,
      url: this.status === 'running' ? buildAccessUrl(this.config.host, this.config.port) : null,
      restartCount: this.restartCount,
      phase: this.currentPhase,
      port: this.config.port,
      host: this.config.host,
      ...(slowStartElapsedMs !== null ? { slowStart: true, startupElapsedMs: slowStartElapsedMs } : {}),
    }
  }

  private scheduleUnexpectedBackendRestart(): void {
    if (this.restartCount >= this.maxRestartAttempts) {
      this.status = 'error'
      this.currentPhase = StartupPhase.Error
      this.appendStartupLogLine(`Automatic backend restart budget exhausted after ${this.restartCount} retries.`)
      this.lastBackendWasRunning = false
      return
    }

    this.restartCount += 1
    const attempt = this.restartCount
    this.lastBackendWasRunning = false
    this.status = 'starting'
    this.currentPhase = StartupPhase.CheckingVersion
    this.appendStartupLogLine(`Unexpected backend exit; scheduling automatic restart ${attempt}/${this.maxRestartAttempts}.`)
    try {
      this.automaticStartListener?.()
    } catch {
      /* telemetry never affects the automatic restart */
    }
    void this.runLifecycleExclusive(async () => {
      if (this.explicitStopRequested || this.cleanupPromise || this.backendProcessOwner.snapshot) {
        return
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(attempt * 1_000, 5_000)))
      if (this.explicitStopRequested || this.cleanupPromise || this.backendProcessOwner.snapshot) {
        return
      }
      const result = await this.runDirectLifecycleTransition('restart')
      if (!result.success) {
        this.status = 'error'
        this.currentPhase = StartupPhase.Error
      }
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      this.status = 'error'
      this.currentPhase = StartupPhase.Error
      this.appendStartupLogLine(`Automatic backend restart failed: ${message}`)
      log.error('[WebService] Automatic backend restart failed:', error)
    })
  }

  private async runDirectLifecycleTransition(action: 'start' | 'restart'): Promise<StartResult> {
    this.status = 'starting'
    this.lastHealthCheckLogState = null
    this.emitPhase(StartupPhase.CheckingVersion, 'Validating installed server version...')
    log.info('[WebService] Starting the Desktop-owned backend:', {
      host: this.config.host,
      port: this.config.port,
      action,
    })

    try {
      await this.orphanReconciliation
      if (this.orphanReconciliationError) {
        throw this.orphanReconciliationError
      }

      const startupLimitMs = await this.resolveStartupLimitMs()
      const launchContext = await this.resolveDirectBackendLaunchContext()
      this.appendStartupLogLine(`Managed entry point: ${launchContext.serviceDllPath}`)
      this.appendStartupLogLine(`Managed working directory: ${launchContext.serviceWorkingDirectory}`)
      if (launchContext.requiredRuntimeLabel) {
        this.appendStartupLogLine(`Required ASP.NET Core runtime: ${launchContext.requiredRuntimeLabel}`)
      }

      this.emitPhase(StartupPhase.CheckingDependencies, 'Preparing the managed .NET runtime and service environment...')
      const prepared = await this.prepareServiceEnvironment()
      const serviceEnv = this.buildServiceEnvironment(prepared.mergedEnv)
      this.lastResolvedServiceEnv = serviceEnv
      this.appendStartupLogLine(`ASPNETCORE_URLS=${serviceEnv.ASPNETCORE_URLS}`)
      this.appendStartupLogLine(`ASPNETCORE_ENVIRONMENT=${serviceEnv.ASPNETCORE_ENVIRONMENT}`)

      const dotnetExecutable = await this.resolveManagedDotnetExecutable()
      const available = await this.checkPortAvailable(this.config.port)
      if (!available) {
        throw new StartupSummaryError(this.buildPortInUseMessage(), { code: 'portInUse', params: { port: this.config.port } })
      }

      const runtime = this.activeRuntime
      if (!runtime) {
        throw new Error('No active runtime set.')
      }
      const launch: BackendProcessLaunch = {
        executablePath: dotnetExecutable,
        args: [launchContext.serviceDllPath, ...(this.config.args ?? [])],
        workingDirectory: launchContext.serviceWorkingDirectory,
        env: serviceEnv,
        runtimeIdentity: this.getRuntimeIdentity(runtime),
        runtimeRoot: runtime.rootPath,
        serviceDllPath: launchContext.serviceDllPath,
        port: this.config.port,
      }

      this.appendStartupLogLine(`Startup limit ${toWholeSeconds(startupLimitMs)} s`)
      this.appendStartupLogLine(`Managed .NET executable: ${dotnetExecutable}`)

      // An alive backend that misses the deadline gets one retry from the restart budget.
      let slowRetryUsed = false
      for (let attemptNumber = 1; ; attemptNumber += 1) {
        this.emitPhase(StartupPhase.Spawning, attemptNumber > 1 ? 'Retrying the owned backend start...' : action === 'restart' ? 'Restarting the owned backend...' : 'Starting the owned backend...')
        this.ownedBackend = await this.backendProcessOwner.start(launch)
        this.startTime = this.ownedBackend.startTime
        this.restartCount = Math.max(this.restartCount, 0)
        const attempt = this.beginStartupAttempt(startupLimitMs)

        this.emitPhase(StartupPhase.WaitingListening, WAITING_LISTENING_MESSAGE)
        let stage: 'listening' | 'health' = 'listening'
        let readiness = await this.waitForPortListening(attempt)
        if (readiness === 'listening') {
          stage = 'health'
          this.emitPhase(StartupPhase.HealthCheck, 'Verifying the owned backend health endpoint...')
          readiness = await this.waitForHealthCheck(attempt)
        }

        if (readiness === 'aborted') {
          return this.abortStartup()
        }
        if (readiness === 'healthy') {
          break
        }

        const alive = this.ownedBackend?.isAlive() ?? false
        const elapsedMs = this.startupClock.now() - attempt.spawnAt
        const timedOutAlive = readiness === 'deadline' && alive
        const timeout = {
          stage,
          limitMs: attempt.limitMs,
          elapsedMs,
          pid: this.ownedBackend?.pid ?? null,
          firstOutputMs: attempt.firstOutputAt === null ? null : attempt.firstOutputAt - attempt.spawnAt,
        }
        const summary = timedOutAlive
          ? this.describeStartupTimeout(timeout)
          : stage === 'listening'
            ? 'Owned backend exited before it began listening.'
            : 'Owned backend exited before passing its HTTP health check.'
        const failureSummary: StartupFailureSummary = timedOutAlive
          ? this.localizeStartupTimeout(timeout)
          : { code: stage === 'listening' ? 'exitedBeforeListening' : 'exitedBeforeHealth' }
        this.appendStartupLogLine(summary)
        await this.stopBackendAfterStartupFailure()
        this.endStartupAttempt()

        if (timedOutAlive && !slowRetryUsed && this.restartCount < this.maxRestartAttempts) {
          slowRetryUsed = true
          this.restartCount += 1
          const retryMessage = `Owned backend was still alive after ${toWholeSeconds(elapsedMs)} s without becoming ready; retrying ${this.restartCount}/${this.maxRestartAttempts}.`
          log.warn('[WebService]', retryMessage)
          this.appendStartupLogLine(retryMessage)
          if (!(await this.checkPortAvailable(this.config.port))) {
            throw new StartupSummaryError(this.buildPortInUseMessage(), { code: 'portInUse', params: { port: this.config.port } })
          }
          continue
        }

        this.status = 'error'
        this.emitPhase(StartupPhase.Error, summary)
        return this.buildStartupFailureResult(summary, failureSummary)
      }

      this.endStartupAttempt()
      this.status = 'running'
      this.currentPhase = StartupPhase.Running
      await this.saveLastSuccessfulConfig()
      this.emitPhase(StartupPhase.Running, 'Service is running')
      log.info('[WebService] Desktop-owned backend is healthy:', {
        pid: this.ownedBackend?.pid ?? null,
        port: this.config.port,
      })
      return this.buildSuccessfulStartResult(this.startupLogLines.join('\n'))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      log.error('[WebService] Direct backend startup failed:', error)
      this.appendStartupLogLine(`Direct backend startup failed: ${message}`)
      const stopError = await this.stopBackendAfterStartupFailure()
      const summary = stopError ? `${message}; cleanup also failed: ${stopError}` : message
      this.status = 'error'
      this.currentPhase = StartupPhase.Error
      this.emitPhase(StartupPhase.Error, summary)
      // A cleanup failure adds detail that only the raw summary carries.
      return this.buildStartupFailureResult(summary, !stopError && error instanceof StartupSummaryError ? error.failureSummary : undefined)
    }
  }

  private async resolveStartupLimitMs(): Promise<number> {
    const state = await this.readStateFile()
    const resolved = resolveStartupTimeouts({
      depsTimeoutMs: this.startupTimeoutOverrideMs,
      envValue: process.env[WEB_SERVICE_STARTUP_TIMEOUT_ENV_KEY],
      isFirstLaunch: !state.lastSuccessfulPort,
      phaseWindowMs: this.startupPhaseWindowMs,
    })
    if (resolved.warning) {
      log.warn('[WebService]', resolved.warning)
      this.appendStartupLogLine(resolved.warning)
    }
    return resolved.startupLimitMs
  }

  private buildPortInUseMessage(): string {
    return `Port ${this.config.port} is already in use by a process Desktop does not own. Stop that service before starting Hagicode Server; Desktop will not adopt a port-only listener.`
  }

  private isStartupAborted(): boolean {
    return this.explicitStopRequested || this.cleanupPromise !== null
  }

  private beginStartupAttempt(limitMs: number): StartupAttemptState {
    const spawnAt = this.startupClock.now()
    const attempt: StartupAttemptState = {
      spawnAt,
      deadline: spawnAt + limitMs,
      limitMs,
      phaseAnchor: spawnAt,
      firstOutputAt: null,
      listened: false,
      slowStart: false,
      lastSlowEmitAt: 0,
    }
    this.startupAttempt = attempt
    return attempt
  }

  private endStartupAttempt(): void {
    this.startupAttempt = null
  }

  /**
   * A stop, restart, or quit ends the wait without a failure: the stop path owns cleanup.
   */
  private abortStartup(): StartResult {
    this.endStartupAttempt()
    this.appendStartupLogLine('Startup stopped before the owned backend became ready.')
    return this.buildStartupFailureResult('Startup was stopped before the owned backend became ready.', { code: 'startupStopped' })
  }

  /**
   * The first output line counts as progress: it re-anchors the slow-start window but never moves the deadline.
   */
  private noteBackendOutput(text: string): void {
    const attempt = this.startupAttempt
    if (!attempt || attempt.firstOutputAt !== null || text.trim().length === 0) {
      return
    }
    const now = this.startupClock.now()
    attempt.firstOutputAt = now
    attempt.phaseAnchor = now
    this.appendStartupLogLine(`Backend first output after ${toWholeSeconds(now - attempt.spawnAt)} s`)
  }

  /**
   * Publishes the slow-start indication once the port has stayed closed for the phase window.
   */
  private refreshStartupProgress(attempt: StartupAttemptState): void {
    if (attempt.listened) {
      return
    }
    const now = this.startupClock.now()
    const quietMs = now - attempt.phaseAnchor
    if (quietMs < this.startupPhaseWindowMs) {
      return
    }
    if (attempt.slowStart && now - attempt.lastSlowEmitAt < SLOW_START_REFRESH_INTERVAL_MS) {
      return
    }
    if (!attempt.slowStart) {
      this.appendStartupLogLine(`No progress for ${toWholeSeconds(quietMs)} s; the owned backend is still alive, so startup continues.`)
    }
    attempt.slowStart = true
    attempt.lastSlowEmitAt = now
    this.sendStartupPhaseEvent({
      phase: StartupPhase.WaitingListening,
      message: WAITING_LISTENING_MESSAGE,
      timestamp: Date.now(),
      slow: true,
      elapsedMs: now - attempt.spawnAt,
    })
  }

  private startupPollDelayMs(attempt: StartupAttemptState, intervalMs: number): number {
    return Math.min(intervalMs, Math.max(0, attempt.deadline - this.startupClock.now()))
  }

  private describeStartupTimeout(input: { stage: 'listening' | 'health'; limitMs: number; elapsedMs: number; pid: number | null; firstOutputMs: number | null }): string {
    const lead = input.stage === 'listening' ? `Owned backend did not listen on ${this.config.host}:${this.config.port}` : 'Owned backend failed its HTTP health check'
    const firstOutput = input.firstOutputMs === null ? 'no output received' : `first output after ${toWholeSeconds(input.firstOutputMs)} s`
    return `${lead} within the ${toWholeSeconds(input.limitMs)} s startup limit (elapsed ${toWholeSeconds(input.elapsedMs)} s, backend still alive, pid ${input.pid ?? 'unknown'}, ${firstOutput}).`
  }

  private localizeStartupTimeout(input: { stage: 'listening' | 'health'; limitMs: number; elapsedMs: number; pid: number | null; firstOutputMs: number | null }): StartupFailureSummary {
    const kind = input.stage === 'listening' ? 'listen' : 'health'
    const params = {
      host: this.config.host,
      port: this.config.port,
      limit: toWholeSeconds(input.limitMs),
      elapsed: toWholeSeconds(input.elapsedMs),
      pid: input.pid ?? '-',
    }

    return input.firstOutputMs === null ? { code: `${kind}TimeoutNoOutput`, params } : { code: `${kind}Timeout`, params: { ...params, firstOutput: toWholeSeconds(input.firstOutputMs) } }
  }

  private async stopBackendAfterStartupFailure(): Promise<string | null> {
    try {
      await this.backendProcessOwner.stop(this.stopTimeout)
      this.ownedBackend = null
      this.startTime = null
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.appendStartupLogLine(`Failed to clean up the backend after startup failure: ${message}`)
      return message
    }
  }

  /**
   * Get the web service version
   */
  async getVersion(): Promise<string> {
    try {
      if (this.activeRuntime?.rootPath) {
        const manifestPath = path.join(this.activeRuntime.rootPath, 'manifest.json')
        try {
          const manifestContent = await fs.readFile(manifestPath, 'utf-8')
          const manifest = JSON.parse(manifestContent)
          if (manifest.package && manifest.package.version) {
            return manifest.package.version
          }
        } catch {
          log.warn('[WebService] Failed to read manifest from active runtime:', {
            runtimeKind: this.activeRuntime.kind,
            runtimeRoot: this.activeRuntime.rootPath,
            distributionMode: this.distributionMode,
          })
        }
      }

      log.info('[WebService] Falling back to unknown version because runtime metadata is unavailable', {
        activeRuntimeRoot: this.activeRuntime?.rootPath ?? null,
        distributionMode: this.distributionMode,
      })
      return 'unknown'
    } catch (error) {
      log.error('[WebService] Failed to get version:', error)
      return 'unknown'
    }
  }

  /**
   * Update configuration
   */
  async updateConfig(config: Partial<WebServiceConfig>): Promise<void> {
    await this.ensureSavedConfigInitialized()
    const oldPort = this.config.port
    const oldHost = this.config.host
    const nextHost = config.host !== undefined ? normalizeListenHost(config.host) : undefined

    if (config.host !== undefined && !nextHost) {
      throw new Error('Invalid listen host. Supported values: localhost, 127.0.0.1, 0.0.0.0, or a valid IPv4 address.')
    }

    if (config.port !== undefined && (config.port < 1024 || config.port > 65535)) {
      throw new Error('Port must be between 1024 and 65535.')
    }

    this.config = {
      ...this.config,
      ...config,
      host: nextHost ?? this.config.host,
      env: config.env ? { ...this.config.env, ...config.env } : this.config.env,
    }

    if ((config.port !== undefined && config.port !== oldPort) || (nextHost !== undefined && nextHost !== oldHost)) {
      await this.saveConfig(this.config.host, this.config.port)
    }

    if ((config.port !== undefined && config.port !== oldPort) || (nextHost !== undefined && nextHost !== oldHost)) {
      log.info('[WebService] Host/port updated in memory.')
    }
  }

  /**
   * Reset restart count
   */
  resetRestartCount(): void {
    this.restartCount = 0
  }

  /**
   * Get the config file path for the current platform
   * Uses active version path if available, otherwise falls back to old path
   */
  private getConfigFilePath(): string {
    // Use active version path if available
    if (this.activeVersionPath) {
      return path.join(this.activeVersionPath, 'config', 'appsettings.yml')
    }

    // Fallback to old path (for backward compatibility)
    const currentPlatform = this.pathManager.getCurrentPlatform()
    return this.pathManager.getAppSettingsPath(currentPlatform)
  }

  /**
   * Load saved bind host and port from the state file.
   */
  private async loadSavedConfig(): Promise<{ host: string; port: number | null }> {
    const state = await this.readStateFile()
    return {
      host: coerceListenHost(state.lastSuccessfulHost),
      port: state.lastSuccessfulPort || null,
    }
  }

  /**
   * Save configured host and port to the state file
   */
  private async saveConfig(host: string, port: number): Promise<void> {
    try {
      await this.updateStateFile((state) => ({
        ...state,
        schemaVersion: Math.max(3, state.schemaVersion || 0),
        lastSuccessfulHost: host,
        lastSuccessfulPort: port,
        savedAt: new Date().toISOString(),
      }))
      log.info('[WebService] Saved bind config to state file:', { host, port })
    } catch (error) {
      log.error('[WebService] Error saving bind config:', error)
    }
  }

  /**
   * Save last successful bind config to the state file
   */
  private async saveLastSuccessfulConfig(): Promise<void> {
    try {
      await this.updateStateFile((state) => ({
        ...state,
        schemaVersion: Math.max(3, state.schemaVersion || 0),
        lastSuccessfulHost: this.config.host,
        lastSuccessfulPort: this.config.port,
        savedAt: new Date().toISOString(),
      }))
      log.info('[WebService] Saved successful bind config:', {
        host: this.config.host,
        port: this.config.port,
      })
    } catch (error) {
      log.error('[WebService] Failed to save bind configuration:', error)
      // Don't throw - host/port persistence is not critical
    }
  }

  /**
   * Migrate config from legacy location
   */
  private async migrateLegacyConfig(): Promise<void> {
    const paths = this.pathManager.getPaths()
    const legacyPath = path.join(paths.userData, 'web-service-config.json')
    const newPath = paths.webServiceConfig

    try {
      // Check if legacy config exists
      await fs.access(legacyPath)

      log.info('[WebService] Migrating config from legacy location')
      const content = await fs.readFile(legacyPath, 'utf-8')

      // Ensure new config directory exists
      await fs.mkdir(paths.config, { recursive: true })

      // Copy to new location
      await fs.writeFile(newPath, content, 'utf-8')

      // Delete legacy file
      await fs.unlink(legacyPath)

      log.info('[WebService] Config migration completed')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        // No legacy config, nothing to migrate
        log.info('[WebService] No legacy config found, skipping migration')
      } else {
        log.error('[WebService] Config migration failed:', error)
        // Continue with new config location
      }
    }
  }

  /**
   * Initialize saved bind configuration
   */
  private async initializeSavedConfig(): Promise<void> {
    try {
      // Run migration first (one-time operation)
      await this.migrateLegacyConfig()

      const { host: savedHost, port: savedPort } = await this.loadSavedConfig()
      if (savedHost !== this.config.host) {
        log.info('[WebService] Using saved host:', savedHost)
        this.config.host = savedHost
      }

      if (savedPort && savedPort !== this.config.port) {
        log.info('[WebService] Using saved port:', savedPort)
        this.config.port = savedPort
      }
    } catch (error) {
      log.error('[WebService] Failed to load saved bind config:', error)
    }
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    if (!this.cleanupPromise) {
      this.explicitStopRequested = true
      this.cleanupPromise = this.runLifecycleExclusive(async () => {
        await this.stopInternal()
      })
    }
    await this.cleanupPromise
  }
}
