/**
 * The made-up data of the web demo. Nothing here is read from a machine or a service.
 *
 * Machine output (startup logs, probe messages, error details) is written in English, the way the app's own
 * main process writes it. Sentences the demo says to the visitor are in `strings.ts`.
 */
import { buildManagedNpmPackageDefinitions } from '../shared/npm-managed-packages.js'
import { desktopAgentCliCatalog } from '../shared/agent-cli-catalog.js'
import type { AgentCliMetadataEntry, AgentCliMetadataReadResult, AgentCliMetadataUnavailableReason } from '../types/agent-cli-metadata.js'
import type { DependencyManagementSnapshot, ManagedNpmPackageId } from '../types/dependency-management.js'
import type {
  SystemDiagnosticBuiltinRuntimeInfo,
  SystemDiagnosticCommandProbe,
  SystemDiagnosticCommandStatus,
  SystemDiagnosticIssue,
  SystemDiagnosticIssueKind,
  SystemDiagnosticNpmConfigInfo,
  SystemDiagnosticResult,
  SystemDiagnosticRuntimeRow,
} from '../types/system-diagnostic.js'

export const DEMO_PLATFORMS = ['linux', 'windows', 'osx'] as const
export type DemoPlatform = (typeof DEMO_PLATFORMS)[number]

export const DEMO_HOME = '/home/demo'
const DATA_ROOT = `${DEMO_HOME}/.hagicode`
export const demoPaths = {
  data: DATA_ROOT,
  runtimeData: `${DATA_ROOT}/runtime-data`,
  desktopLogs: `${DATA_ROOT}/logs/desktop`,
  serverLogs: `${DATA_ROOT}/logs/web-app`,
}

export const NODE_VERSION = '24.11.1'
const NPM_VERSION = '11.6.2'

export type InstalledStatus = 'installed-ready' | 'payload-invalid' | 'runtime-incompatible' | 'desktop-incompatible'

/** Newest first. The newest one is left for the visitor to install. */
export const SERVER_VERSIONS = ['0.2.16', '0.2.15', '0.2.14', '0.2.13', '0.2.12'] as const
export const INITIAL_INSTALLED = ['0.2.15', '0.2.14']
export const INITIAL_ACTIVE = '0.2.15'

/**
 * The status an installed version has at the start. `0.2.14` has a damaged package; a reinstall repairs it.
 */
export const INITIAL_STATUS: Partial<Record<string, InstalledStatus>> = { '0.2.14': 'payload-invalid' }

/** The status a version has after a successful install or reinstall. Versions not listed are `installed-ready`. */
export const STATUS_AFTER_INSTALL: Partial<Record<string, InstalledStatus>> = {
  '0.2.13': 'desktop-incompatible',
  '0.2.12': 'runtime-incompatible',
}

/**
 * Install and reinstall attempts that fail before one succeeds. The retry runs through the source fallback.
 * The newest version is included, so the update card shows a failure before its retry works.
 */
export const INSTALL_FAILURES: Partial<Record<string, number>> = { '0.2.16': 1, '0.2.14': 1, '0.2.13': 1 }

/** Uninstall attempts that fail before one succeeds (the files are reported as in use). */
export const UNINSTALL_FAILURES: Partial<Record<string, number>> = { '0.2.12': 1 }

/** The desktop version an incompatible version asks for: the next major version of the demo desktop. */
export function requiredDesktopVersion(desktopVersion: string): string {
  const major = Number.parseInt(desktopVersion, 10)
  return `${Number.isNaN(major) ? 1 : major + 1}.0.0`
}

export function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString()
}

const versionAge = (version: string) => SERVER_VERSIONS.indexOf(version as (typeof SERVER_VERSIONS)[number]) * 9 + 2

export function versionId(version: string, platform: DemoPlatform): string {
  return `hagicode-${version}-${platform}-x64`
}

export function availableVersion(version: string, platform: DemoPlatform) {
  return {
    id: versionId(version, platform),
    version,
    platform,
    packageFilename: `${versionId(version, platform)}.zip`,
    releasedAt: daysAgo(versionAge(version)),
    size: 236_000_000,
    channel: 'stable',
    sourceType: 'http-index' as const,
  }
}

export interface InstalledValidation {
  startable: boolean
  message?: string
  missingFiles?: string[]
  bundledRuntimeVersion?: string
  desktopCompatibility?: {
    declared: boolean
    compatible: boolean
    requiredVersion?: string
    currentVersion: string
    message?: string
    reason?: string
  }
}

export function installedVersion(version: string, platform: DemoPlatform, active: string | null, status: InstalledStatus, validation: InstalledValidation) {
  const { id, packageFilename } = availableVersion(version, platform)
  return {
    id,
    version,
    platform,
    packageFilename,
    installedPath: `${DATA_ROOT}/server/${id}`,
    installedAt: daysAgo(versionAge(version) - 1),
    status,
    dependencies: [],
    isActive: version === active,
    validation,
  }
}

/** The validation of an installed version whose status is not `installed-ready`. */
export function invalidValidation(status: InstalledStatus, version: string, platform: DemoPlatform, desktopVersion: string): InstalledValidation {
  switch (status) {
    case 'payload-invalid':
      return {
        startable: false,
        message: 'Files of the installed package are missing.',
        missingFiles: ['bin/hagicode-server.js', 'package.json'],
      }
    case 'desktop-incompatible':
      return {
        startable: false,
        desktopCompatibility: {
          declared: true,
          compatible: false,
          requiredVersion: requiredDesktopVersion(desktopVersion),
          currentVersion: desktopVersion,
        },
      }
    case 'runtime-incompatible':
      return {
        startable: false,
        message: `The bundled runtime of ${version} (${platform}) is older than this Desktop supports.`,
        bundledRuntimeVersion: '14.21.3',
      }
    default:
      return { startable: true }
  }
}

// --- Dependencies -------------------------------------------------------------------------------------------

/**
 * The CLIs the demo shows as installed; the rest can be installed on the dependency page. Codex is installed below
 * its minimum (`MINIMUM_VERSIONS`), so the page shows it as needing an upgrade.
 */
export const INSTALLED_PACKAGES: Partial<Record<ManagedNpmPackageId, string>> = {
  'claude-code': '2.1.63',
  codex: '0.98.0',
}

/** Minimum versions the Server metadata sets. A package installed below its minimum is shown as needing an upgrade. */
const MINIMUM_VERSIONS: Partial<Record<string, string>> = {
  'claude-code': '2.0.0',
  codex: '0.100.0',
}

/** Packages whose installed state the probe could not read. They show as unknown, with this reason. */
export const UNKNOWN_PACKAGE_MESSAGES: Partial<Record<ManagedNpmPackageId, string>> = {
  tokscale: 'npm ls did not answer within 10 seconds.',
}

const PACKAGE_NAMES: Record<string, [packageName: string, binName: string, version: string]> = {
  'claude-code': ['@anthropic-ai/claude-code', 'claude', '2.1.63'],
  codex: ['@openai/codex', 'codex', '0.111.0'],
  pi: ['@earendil-works/pi-coding-agent', 'pi', '0.78.1'],
  copilot: ['@github/copilot', 'copilot', '1.0.2'],
  codebuddy: ['@tencent-ai/codebuddy-code', 'codebuddy', '2.53.0'],
  opencode: ['@opencode/cli', 'opencode', '1.2.20'],
  qoder: ['@qoder-ai/qodercli', 'qodercli', '0.1.30'],
  omp: ['@oh-my-pi/pi-coding-agent', 'omp', '13.9.0'],
  tokscale: ['@tokscale/cli', 'tokscale', '1.4.0'],
}

function metadataEntry([id, [packageName, binName, version]]: [string, (typeof PACKAGE_NAMES)[string]]): AgentCliMetadataEntry {
  const page = `https://www.npmjs.com/package/${packageName}`
  return {
    id,
    packageName,
    binName,
    required: false,
    minimumVersion: MINIMUM_VERSIONS[id] ?? version,
    recommendedVersion: version,
    progression: [],
    install: { kind: 'npm', spec: `${packageName}@${version}`, args: [] },
    website: { homepage: page, docs: page },
  }
}

const requirements: AgentCliMetadataReadResult = {
  status: 'ready',
  path: `${DATA_ROOT}/server/agent-cli.json`,
  clis: Object.entries(PACKAGE_NAMES)
    .filter(([id]) => id !== 'tokscale')
    .map(metadataEntry),
  tools: Object.entries(PACKAGE_NAMES)
    .filter(([id]) => id === 'tokscale')
    .map(metadataEntry),
}

/**
 * What the Server metadata reader reports on each visit to Dependency management, in order: the first visit is the
 * happy path, the next one fails to load, then each reason the reader gives, one per visit, and then it repeats.
 */
export type DependencyReading = 'ready' | 'load-failed' | AgentCliMetadataUnavailableReason
export const DEPENDENCY_READINGS: readonly DependencyReading[] = [
  'ready',
  'load-failed',
  'no-server-package',
  'file-missing',
  'file-unreadable',
  'invalid-json',
  'invalid-metadata',
  'unsupported-schema-version',
  'disallowed-installer',
]

/** The reading of a visit, counted from 1. Before the first visit the reading is ready. */
export function dependencyReadingForVisit(visit: number): DependencyReading {
  return visit < 1 ? 'ready' : DEPENDENCY_READINGS[(visit - 1) % DEPENDENCY_READINGS.length]
}

/** Machine text for each reason, as the metadata reader writes it (English, like the app's own logs). */
export const REQUIREMENTS_UNAVAILABLE_MESSAGES: Record<AgentCliMetadataUnavailableReason, string> = {
  'no-server-package': 'No Server package is installed, so there is no agent-cli.json to read.',
  'file-missing': `ENOENT: no such file or directory, open '${DATA_ROOT}/server/agent-cli.json'`,
  'file-unreadable': `EACCES: permission denied, open '${DATA_ROOT}/server/agent-cli.json'`,
  'invalid-json': `Unexpected token } in JSON at position 412 in '${DATA_ROOT}/server/agent-cli.json'`,
  'invalid-metadata': "Entry 'codex' has no installSpec.",
  'unsupported-schema-version': 'schemaVersion 3 is not supported; this Desktop reads schemaVersion 1.',
  'disallowed-installer': "Installer command 'sh' for 'claude-code' is not in the Desktop catalog.",
}

/** How long the page waits for its snapshot, so that the loading state shows. */
export const DEPENDENCY_LOADING_MS = 600
export const DEPENDENCY_LOAD_FAILURE_MESSAGE = 'Failed to read the dependency snapshot: the npm probe timed out.'

/** The first save that turns the npm mirror on fails; the retry saves. */
export const MIRROR_SAVE_FAILURES = 1

/** The Server metadata read result of a reading. */
function metadataRead(reading: DependencyReading): AgentCliMetadataReadResult {
  if (reading === 'ready' || reading === 'load-failed') return requirements
  return {
    status: 'unavailable',
    reason: reading,
    message: REQUIREMENTS_UNAVAILABLE_MESSAGES[reading],
    path: reading === 'no-server-package' ? null : requirements.path,
  }
}

export function dependencySnapshot(mirrorEnabled: boolean, reading: DependencyReading = 'ready'): DependencyManagementSnapshot {
  const nodeRoot = `${DATA_ROOT}/toolchain/node`
  const globalRoot = `${DATA_ROOT}/toolchain/npm-global`
  const read = metadataRead(reading)
  return {
    environment: {
      available: true,
      source: 'externally-managed',
      toolchainRoot: `${DATA_ROOT}/toolchain`,
      nodeRuntimeRoot: nodeRoot,
      nodeVersion: NODE_VERSION,
      nodeMajorVersion: '24',
      npmGlobalPrefix: globalRoot,
      npmGlobalBinRoot: `${globalRoot}/bin`,
      npmGlobalModulesRoot: `${globalRoot}/lib/node_modules`,
      npmCacheRoot: `${DATA_ROOT}/toolchain/npm-cache`,
      node: { status: 'available', executablePath: `${nodeRoot}/bin/node`, version: NODE_VERSION },
      npm: { status: 'available', executablePath: `${nodeRoot}/bin/npm`, version: NPM_VERSION },
    },
    requirements:
      read.status === 'ready'
        ? { status: 'ready', path: read.path }
        : { status: 'unavailable', reason: read.reason, message: read.message, path: read.path },
    packages: buildManagedNpmPackageDefinitions(read).map((definition) => {
      const version = INSTALLED_PACKAGES[definition.id] ?? null
      const unknownMessage = UNKNOWN_PACKAGE_MESSAGES[definition.id]
      return {
        id: definition.id,
        definition,
        status: unknownMessage ? 'unknown' : version ? 'installed' : 'not-installed',
        version: unknownMessage ? null : version,
        packageRoot: `${globalRoot}/lib/node_modules/${definition.packageName}`,
        executablePath: version && !unknownMessage ? `${globalRoot}/bin/${definition.binName}` : null,
        ...(unknownMessage ? { message: unknownMessage } : {}),
      }
    }),
    vendoredRuntimes: [],
    mirrorSettings: { enabled: mirrorEnabled, registryUrl: mirrorEnabled ? 'https://registry.npmmirror.com/' : null },
    activeRuntimeActivation: null,
    // Information only: the page says an npm-installed hagi exists beside the Desktop one, and never blocks anything.
    existingNpmHagi: { packageRoot: `${globalRoot}/lib/node_modules/@hagicode/cli` },
    bundledTools:
      reading === 'no-server-package'
        ? []
        : [
            { id: 'openspec', displayName: 'OpenSpec', version: '1.6.0' },
            { id: 'skills', displayName: 'Skills', version: '1.5.6' },
          ],
    generatedAt: new Date().toISOString(),
  }
}

// --- Startup -----------------------------------------------------------------------------------------------

export const STARTUP_STAGES = ['checking_version', 'checking_dependencies', 'spawning', 'waiting_listening', 'health_check'] as const
export type StartupStage = (typeof STARTUP_STAGES)[number]

/** Ports that change how Start goes. Any other port starts normally. The desktop card refuses ports below 1024. */
export const SLOW_START_PORT = 36570
/** The first stop on this port fails, so the install confirmation and the stop retry can be shown. */
export const STOP_FAILS_ONCE_PORT = 36571
/** Start fails at the stage given for the port. */
export const STARTUP_FAILURE_PORTS: Readonly<Record<number, StartupStage>> = {
  36557: 'checking_version',
  36558: 'checking_dependencies',
  36559: 'spawning',
  36560: 'waiting_listening',
  36561: 'health_check',
}
/** How long the slow start waits in `waiting_listening`, and when the slow notice appears in that wait. */
export const SLOW_START_NOTICE_MS = 1200
export const SLOW_START_WAIT_MS = 3600

/** A truncated startup log keeps its last lines and says so first. */
export const TRUNCATED_LOG_LINES = 8
export const truncatedLogMarker = () => `[Startup log truncated to the last ${TRUNCATED_LOG_LINES} lines]`

const serverDir = (version: string, platform: DemoPlatform) => `${DATA_ROOT}/server/${versionId(version, platform)}`

/** The line the app's startup log writes when a stage begins. */
export function startupStageLine(stage: StartupStage, version: string, platform: DemoPlatform, port: number): string {
  switch (stage) {
    case 'checking_version':
      return `Checking installed version ${version} in ${serverDir(version, platform)}`
    case 'checking_dependencies':
      return `Checking managed dependencies (node ${NODE_VERSION}, npm ${NPM_VERSION})`
    case 'spawning':
      return `Spawning the server process from ${serverDir(version, platform)}`
    case 'waiting_listening':
      return `Waiting for the server to listen on 127.0.0.1:${port}`
    case 'health_check':
      return `Waiting for GET http://127.0.0.1:${port}/health`
  }
}

export interface StartupFailureDetail {
  summary: string
  /** The log lines of the failing stage. */
  lines: string[]
  truncated: boolean
}

/** The failure a start reports at `stage`: a summary for the card and the log lines for the failure dialog. */
export function startupFailureDetail(stage: StartupStage, version: string, platform: DemoPlatform, port: number): StartupFailureDetail {
  switch (stage) {
    case 'checking_version':
      return {
        summary: 'The installed version could not be read.',
        lines: [`Error: ENOENT: no such file or directory, open '${serverDir(version, platform)}/package.json'`],
        truncated: false,
      }
    case 'checking_dependencies':
      return {
        summary: 'A managed dependency is missing.',
        lines: ["Error: managed dependency 'opencode' is required by this version but is not installed"],
        truncated: false,
      }
    case 'spawning':
      return {
        summary: 'Failed to start the server process.',
        lines: [`Error: spawn ${DATA_ROOT}/toolchain/node/bin/node EACCES`],
        truncated: false,
      }
    case 'waiting_listening':
      return {
        summary: 'Owned backend exited before it began listening.',
        lines: [`Error: listen EADDRINUSE: address already in use 127.0.0.1:${port}`, 'Owned backend exited with code 1.'],
        truncated: false,
      }
    case 'health_check':
      return {
        summary: 'Owned backend exited before passing its HTTP health check.',
        lines: [
          `Health check 1/3: GET http://127.0.0.1:${port}/health returned 503`,
          `Health check 2/3: GET http://127.0.0.1:${port}/health returned 503`,
          `Health check 3/3: GET http://127.0.0.1:${port}/health returned 503`,
          'Error: database schema is not ready',
          'Owned backend exited with code 1.',
        ],
        truncated: true,
      }
  }
}

export const DOWNLOAD_FAILURE_MESSAGE = 'Download interrupted: connection reset by the mirror.'

// --- First-run wizard -------------------------------------------------------------------------------------

/** The published legal documents. The pages are public; the wizard only opens them in a new tab. */
export const LEGAL_PUBLISHED_AT = '2026-11-01T00:00:00.000Z'
export const LEGAL_EFFECTIVE_DATE = '2026-11-01'
export const LEGAL_REVISIONS = { eula: '2026.11.1', 'privacy-policy': '2026.11.1' } as const
/** The canonical public page of each document, as the published legal metadata lists it. */
export const LEGAL_PAGES = {
  eula: 'https://docs.hagicode.com/legal/eula/',
  'privacy-policy': 'https://docs.hagicode.com/legal/privacy-policy/',
} as const
export type LegalDocumentKind = keyof typeof LEGAL_PAGES

/** The page a document opens at in a locale: English lives under `/en/`, the other locales use the canonical page. */
export function legalPageUrl(documentType: LegalDocumentKind, locale: string): string {
  const canonical = LEGAL_PAGES[documentType]
  return locale === 'en-US' ? canonical.replace('https://docs.hagicode.com/', 'https://docs.hagicode.com/en/') : canonical
}

/** The payload of `getLegalDocuments`: both documents, the remote source the app reports, and the titles in the visitor's language. */
export function legalDocumentsPayload(locale: string, titles: Record<LegalDocumentKind, string>) {
  const kinds: LegalDocumentKind[] = ['eula', 'privacy-policy']
  return {
    schemaVersion: '1',
    publishedAt: LEGAL_PUBLISHED_AT,
    resolvedLocale: locale,
    source: 'remote' as const,
    cachedAt: null,
    lastSuccessfulFetchAt: LEGAL_PUBLISHED_AT,
    documents: kinds.map((documentType) => ({
      documentType,
      title: titles[documentType],
      effectiveDate: LEGAL_EFFECTIVE_DATE,
      revision: LEGAL_REVISIONS[documentType],
      canonicalUrl: LEGAL_PAGES[documentType],
      browserOpenUrl: legalPageUrl(documentType, locale),
    })),
  }
}

/** The simulated transfer of the newest package: progress steps (percent), and the speed it moves at. */
export const DOWNLOAD_PROGRESS_STEPS = [8, 19, 33, 47, 58, 71, 84, 96, 100] as const
export const DOWNLOAD_STEP_MS = 700
export const DOWNLOAD_BYTES_PER_SECOND = 11_800_000

/** One progress event of the transfer: how much is in, how fast it moves, and the time left at that speed. */
export function downloadProgressEvent(version: string, platform: DemoPlatform, progress: number) {
  const { size, version: packageVersion } = availableVersion(version, platform)
  const downloadedBytes = Math.round((size * progress) / 100)
  return {
    progress,
    downloadedBytes,
    totalBytes: size,
    speed: progress === 100 ? 0 : DOWNLOAD_BYTES_PER_SECOND,
    remainingSeconds: Math.ceil((size - downloadedBytes) / DOWNLOAD_BYTES_PER_SECOND),
    version: packageVersion,
  }
}

// --- Diagnostic ---------------------------------------------------------------------------------------------

export const DIAGNOSTIC_RUN_FAILURE_MESSAGE = 'The diagnostic probes did not finish: a probe timed out.'

/** What a finished diagnostic run reports. */
export type DiagnosticOutcome = 'success' | 'partial-failure' | 'toolchain-problems'

/**
 * The outcome of each run, in order, and then the cycle repeats. `run-failed` is a run whose probes never finish.
 */
export const DIAGNOSTIC_CYCLE: readonly (DiagnosticOutcome | 'run-failed')[] = ['partial-failure', 'run-failed', 'success', 'toolchain-problems']

type ToolchainCommand = 'node' | 'npm' | 'git'
interface ToolchainProblem {
  status: 'missing' | 'error'
  message: string
}
/** The toolchain probes that fail in each outcome. A probe that is not listed is available. */
const TOOLCHAIN_PROBLEMS: Partial<Record<DiagnosticOutcome, Partial<Record<ToolchainCommand, ToolchainProblem>>>> = {
  'partial-failure': { git: { status: 'missing', message: 'git was not found on PATH.' } },
  'toolchain-problems': {
    node: { status: 'error', message: 'node --version exited with code 1.' },
    npm: { status: 'missing', message: 'npm was not found on PATH.' },
    git: { status: 'error', message: 'git --version timed out after 5 seconds.' },
  },
}

export function diagnosticResult(platform: NodeJS.Platform, outcome: DiagnosticOutcome, mirrorEnabled: boolean): SystemDiagnosticResult {
  const now = new Date().toISOString()
  const snapshot = dependencySnapshot(mirrorEnabled)
  const agentCli = desktopAgentCliCatalog.map((cli) => {
    const installed = snapshot.packages.find((item) => item.definition.agentCliId === cli.id && item.status === 'installed')
    if (outcome === 'partial-failure' && cli.id === 'codex') {
      return {
        cliType: cli.id,
        displayName: cli.displayName,
        status: 'error' as const,
        commandCandidates: [...cli.commandCandidates],
        resolvedPath: installed?.executablePath ?? null,
        version: null,
        message: 'codex --version exited with code 1.',
      }
    }
    return {
      cliType: cli.id,
      displayName: cli.displayName,
      status: installed ? ('available' as const) : ('missing' as const),
      commandCandidates: [...cli.commandCandidates],
      resolvedPath: installed?.executablePath ?? null,
      version: installed?.version ?? null,
      message: null,
    }
  })
  const toolchainProblems: Partial<Record<ToolchainCommand, ToolchainProblem>> = TOOLCHAIN_PROBLEMS[outcome] ?? {}
  const toolchain: SystemDiagnosticCommandProbe[] = [
    ['node', 'Node.js', NODE_VERSION],
    ['npm', 'npm', NPM_VERSION],
    ['git', 'Git', '2.52.0'],
  ].map(([command, displayName, version]) => {
    const problem = toolchainProblems[command as ToolchainCommand]
    const status: SystemDiagnosticCommandStatus = problem?.status ?? 'available'
    return {
      command,
      displayName,
      scope: 'required-by-core-runtime' as const,
      status,
      candidateCommands: [command],
      resolvedPath: status === 'missing' ? null : `/usr/bin/${command}`,
      version: status === 'available' ? version : null,
      message: problem?.message ?? null,
    }
  })
  // The issues are the probes that are not available, and the agent CLIs that errored. A missing agent CLI is not an issue.
  const issues: SystemDiagnosticIssue[] = [
    ...toolchain
      .filter((tool) => tool.status !== 'available')
      .map((tool): SystemDiagnosticIssue => ({
        section: 'toolchain',
        key: tool.command,
        kind: (tool.status === 'missing' ? 'missing' : 'error') as SystemDiagnosticIssueKind,
        message: tool.message ?? '',
      })),
    ...agentCli
      .filter((probe) => probe.status === 'error')
      .map((probe): SystemDiagnosticIssue => ({ section: 'agentCli', key: probe.cliType, kind: 'error', message: probe.message ?? '' })),
  ]
  const nodeProblem = toolchainProblems.node
  const npmProblem = toolchainProblems.npm
  const nodeRow: SystemDiagnosticRuntimeRow = nodeProblem
    ? { id: 'node', name: 'Node.js', source: 'external', status: 'invalid', version: null, executablePath: '/usr/bin/node', manifestPath: null, summary: 'External Node.js command exited with an error.' }
    : { id: 'node', name: 'Node.js', source: 'external', status: 'healthy', version: NODE_VERSION, executablePath: '/usr/bin/node', manifestPath: null, summary: 'External Node.js command was checked.' }
  const npmRow: SystemDiagnosticRuntimeRow = npmProblem
    ? { id: 'npm', name: 'npm', source: 'external', status: 'missing', version: null, executablePath: null, manifestPath: null, summary: 'External npm command was not found.' }
    : {
        id: 'npm',
        name: 'npm',
        source: 'external',
        status: mirrorEnabled ? 'warning' : 'healthy',
        version: NPM_VERSION,
        executablePath: '/usr/bin/npm',
        manifestPath: null,
        summary: mirrorEnabled ? 'npm is configured to use a mirror registry.' : 'External npm command was checked.',
      }
  const npmRegistry = mirrorEnabled ? (snapshot.mirrorSettings.registryUrl ?? null) : 'https://registry.npmjs.org/'
  const npmConfig: SystemDiagnosticNpmConfigInfo = npmProblem
    ? {
        registry: null,
        cachePath: null,
        prefixPath: null,
        binRootPath: null,
        packageRootPath: null,
        nodeMajorVersion: null,
        mirrorEnabled: null,
        source: 'unknown',
        status: 'unknown',
        message: 'npm was not found, so its configuration was not read.',
      }
    : {
        registry: npmRegistry,
        cachePath: snapshot.environment.npmCacheRoot,
        prefixPath: snapshot.environment.npmGlobalPrefix,
        binRootPath: snapshot.environment.npmGlobalBinRoot,
        packageRootPath: snapshot.environment.npmGlobalModulesRoot,
        nodeMajorVersion: '24',
        mirrorEnabled,
        source: 'npm-config',
        status: mirrorEnabled ? 'warning' : 'healthy',
        message: mirrorEnabled ? 'A mirror registry is configured.' : null,
      }
  const builtinRuntimes: SystemDiagnosticBuiltinRuntimeInfo = {
    rows: [
      {
        id: 'dotnet',
        name: '.NET',
        source: 'unknown',
        status: 'unknown',
        version: null,
        executablePath: null,
        summary: '.NET runtime metadata was not resolved from the current environment.',
      },
      nodeRow,
      npmRow,
    ],
    npmConfig,
    managedCommands: [],
  }
  const status = outcome === 'success' ? 'success' : 'partial-failure'
  const report = [
    'Hagicode Desktop system diagnostic (web demo, made-up data)',
    '',
    ...toolchain.map((tool) => `${tool.displayName}: ${tool.status === 'available' ? tool.version : tool.status}`),
    ...agentCli.map((cli) => `${cli.displayName}: ${cli.version ?? cli.message ?? 'not installed'}`),
    ...issues.map((issue) => `Issue [${issue.kind}] ${issue.section}/${issue.key}: ${issue.message}`),
  ].join('\n')
  return {
    report,
    summary: { status, completedAt: now, errorCount: issues.length, sectionCount: 4 },
    data: {
      meta: { generatedAt: now, completedAt: now, platform, architecture: 'x64', hostname: 'demo' },
      system: { osName: 'Demo OS', osVersion: '1.0', osRelease: '1.0.0', shell: '/bin/bash' },
      hardware: { cpuModel: 'Demo CPU', cpuCores: 8, cpuArchitecture: 'x64', memoryTotalGb: '32.0', memoryFreeGb: '18.4' },
      agentCli: { probes: agentCli },
      toolchain,
      builtinRuntimes,
      issues,
    },
    coverage: { auditedConsumers: ['web-demo'], requiredCommands: toolchain.map((tool) => tool.command), notes: [] },
  }
}
