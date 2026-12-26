/**
 * The made-up data of the web demo. Nothing here is read from a machine or a service.
 *
 * Machine output (startup logs, probe messages, error details) is written in English, the way the app's own
 * main process writes it. Sentences the demo says to the visitor are in `strings.ts`.
 */
import { buildManagedNpmPackageDefinitions } from '../shared/npm-managed-packages.js'
import { desktopAgentCliCatalog } from '../shared/agent-cli-catalog.js'
import { OFFICIAL_INTERNATIONAL_SERVER_HTTP_INDEX_URL, OFFICIAL_MAINLAND_SERVER_HTTP_INDEX_URL } from '../shared/package-source-defaults.js'
import type { AgentCliMetadataEntry, AgentCliMetadataReadResult, AgentCliMetadataUnavailableReason } from '../types/agent-cli-metadata.js'
import type { DependencyManagementSnapshot, ManagedNpmPackageId } from '../types/dependency-management.js'
import type { StoreLicenseAvailability, StoreLicenseDiagnostic, StoreLicensePurchaseOutcome, StoreLicenseStatus, StoreLicenseSyncSource } from '../types/store-license.js'
import { subscriptionEntitlementNames } from '../types/subscription.js'
import { turboEngineEntitlementNames } from '../types/turboengine-license.js'
import type {
  SystemDiagnosticBuiltinRuntimeInfo,
  SystemDiagnosticWindowsCodePageInfo,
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
/** The platform names the banner's platform switch shows. They are product names, the same in every language. */
export const DEMO_PLATFORM_NAMES: Readonly<Record<DemoPlatform, string>> = { linux: 'Linux', windows: 'Windows', osx: 'macOS' }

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

/**
 * Agent CLIs that install with a per-platform script, not npm. Each platform gets its own shell line, so the batch
 * command shows PowerShell on Windows and a POSIX shell elsewhere. The hosts are fictional.
 */
const INSTALLERS: Partial<Record<string, Partial<Record<'win32' | 'linux' | 'darwin', { command: string; args: string[] }>>>> = {
  omp: {
    win32: { command: 'powershell', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', 'irm https://installers.example.test/omp/install.ps1 | iex'] },
    linux: { command: 'sh', args: ['-c', 'curl -fsSL https://installers.example.test/omp/install.sh | sh'] },
    darwin: { command: 'sh', args: ['-c', 'curl -fsSL https://installers.example.test/omp/install.sh | sh'] },
  },
}

function metadataEntry([id, [packageName, binName, version]]: [string, (typeof PACKAGE_NAMES)[string]]): AgentCliMetadataEntry {
  const page = `https://www.npmjs.com/package/${packageName}`
  const installers = INSTALLERS[id]
  return {
    id,
    packageName,
    binName,
    required: false,
    minimumVersion: MINIMUM_VERSIONS[id] ?? version,
    recommendedVersion: version,
    progression: [],
    install: installers ? { kind: 'installers', installers } : { kind: 'npm', spec: `${packageName}@${version}`, args: [] },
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

/** The managed environment's error while Node.js and npm are missing: the dashboard's readiness check says so, in English like the app's logs. */
export const TOOLCHAIN_MISSING_MESSAGE = 'Desktop managed Node/npm environment is unavailable: node and npm were not found in the managed toolchain.'

/**
 * The managed Node.js and npm. They are missing until `found` is true (see `toolchainFound` in `bridges.ts`), which
 * makes the dashboard's readiness check block Start and send the visitor to Dependency management.
 */
function environmentSnapshot(found: boolean): DependencyManagementSnapshot['environment'] {
  const nodeRoot = `${DATA_ROOT}/toolchain/node`
  const globalRoot = `${DATA_ROOT}/toolchain/npm-global`
  const paths = {
    toolchainRoot: `${DATA_ROOT}/toolchain`,
    nodeRuntimeRoot: nodeRoot,
    nodeMajorVersion: '24',
    npmGlobalPrefix: globalRoot,
    npmGlobalBinRoot: `${globalRoot}/bin`,
    npmGlobalModulesRoot: `${globalRoot}/lib/node_modules`,
    npmCacheRoot: `${DATA_ROOT}/toolchain/npm-cache`,
  }
  if (!found) {
    return {
      available: false,
      source: 'externally-managed',
      ...paths,
      nodeVersion: null,
      node: { status: 'unavailable', executablePath: '', version: null, message: 'node was not found in the managed toolchain' },
      npm: { status: 'unavailable', executablePath: '', version: null, message: 'npm was not found in the managed toolchain' },
      error: TOOLCHAIN_MISSING_MESSAGE,
    }
  }
  return {
    available: true,
    source: 'externally-managed',
    ...paths,
    nodeVersion: NODE_VERSION,
    node: { status: 'available', executablePath: `${nodeRoot}/bin/node`, version: NODE_VERSION },
    npm: { status: 'available', executablePath: `${nodeRoot}/bin/npm`, version: NPM_VERSION },
  }
}

/**
 * The snapshot the Dependency management page and the dashboard read. `found` is whether Node.js and npm are in the
 * managed toolchain; the requirements and the packages do not depend on it.
 */
export function dependencySnapshot(mirrorEnabled: boolean, reading: DependencyReading = 'ready', found = true): DependencyManagementSnapshot {
  const globalRoot = `${DATA_ROOT}/toolchain/npm-global`
  const read = metadataRead(reading)
  return {
    environment: environmentSnapshot(found),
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

/**
 * Start fails with an error the start reports before or outside the startup stages. The card shows it in its banner,
 * from the same result the app gets from its main process. The stages up to `stage` run first, then the error.
 *
 * - 36562: the readiness check read the managed Node/npm as ready, but the start check found them missing (they were
 *   removed in between). The banner shows the main process's text.
 * - 36563: the active version was cleared while the start was on its way (the card still showed it).
 * - 36564: the web service manager is not ready when the start reaches it.
 * - 36565: an error the main process does not classify; the banner shows its message.
 */
export const START_ERROR_PORTS: Readonly<Record<number, { stage: StartupStage; type: string; details: string; code?: 'dependencyRequirementsNotMet' }>> = {
  36562: {
    stage: 'checking_dependencies',
    type: 'dependency-requirements-not-met',
    code: 'dependencyRequirementsNotMet',
    details: 'Desktop managed dependencies are not ready. Open Dependency Management and repair the managed environment before starting the service.',
  },
  36563: { stage: 'checking_version', type: 'no-active-version', details: 'No active version found. Please install and activate a version first.' },
  36564: { stage: 'checking_version', type: 'manager-not-initialized', details: 'Web service manager not initialized' },
  36565: { stage: 'checking_version', type: 'unknown', details: 'spawn demo-server ENOENT: the server file is missing' },
}

/**
 * The service starts on these ports, but the web view's first load of it fails. Retry (the view's own button) loads
 * the page, as the app does after a refused connection is fixed.
 */
export const WEB_LOAD_FAILS_PORT = 36572
/** The web view's first load on this port crashes. Retry loads the page. */
export const WEB_CRASH_PORT = 36573
export type WebViewFirstLoad = 'load-fails' | 'crashes' | null

/** What the web view does on its first load of the running service's port. `null` loads the page at once. */
export function webViewFirstLoad(port: number): WebViewFirstLoad {
  if (port === WEB_LOAD_FAILS_PORT) return 'load-fails'
  return port === WEB_CRASH_PORT ? 'crashes' : null
}
/** The reason the failed load reports, as Electron names it for a refused connection. */
export const WEB_VIEW_ERROR_DESCRIPTION = 'ERR_CONNECTION_REFUSED'
/** Time the web view takes to load the page (the spinner shows meanwhile). */
export const WEB_VIEW_LOAD_MS = 600
/** Time the desktop's startup shell waits for the snapshot, so its loading state shows on a cold start. */
export const BOOTSTRAP_LOADING_MS = 1200
/** Time a background update check takes (the update card shows Checking meanwhile). */
export const UPDATE_CHECK_MS = 1500

/**
 * The result of Open Logs on an installed version: the folder opens, is not found, or cannot be opened. Versions not
 * listed open. Versions that are not installed have no folder, which the app reports as not found.
 */
export const VERSION_LOG_RESULTS: Readonly<Partial<Record<string, 'opened' | 'not-found' | 'error'>>> = {
  '0.2.15': 'opened',
  '0.2.14': 'not-found',
  '0.2.12': 'error',
}

/** The startup shell's error after "Show startup error" (demo only). The text is the app's own kind of message. */
export const STARTUP_ERROR_SUMMARY = 'The data directory could not be prepared'
export const STARTUP_ERROR_DETAILS = `Hagicode Desktop could not write to ${demoPaths.data}. Check the folder permissions, then retry.`

/**
 * The version the list shows as installed, which its files no longer hold when the visitor first switches to it
 * (the folder was cleaned by another program after the list read it). The switch then says it is not installed, and
 * the list drops it. Installing it again works. Versions not listed here never vanish.
 */
export const VANISHING_VERSION = '0.2.16'
/** The text the desktop's main process returns with `errorCode: 'not-installed'`. The page shows its own translation. */
export const VERSION_NOT_INSTALLED_MESSAGE = 'Version not installed'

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

/** The demo's own summaries for the three failures that are not the product's (ports 36557 to 36559), in the visitor's language. */
export interface StartupFailureText {
  startupFailedVersion: string
  startupFailedDependency: string
  startupFailedSpawn: string
}

/**
 * The failure a start reports at `stage`: a summary for the card and the log lines for the failure dialog. The summaries
 * of the first three stages are the demo's own text, passed in `text`; the last two are the product's own summaries.
 */
export function startupFailureDetail(
  stage: StartupStage,
  version: string,
  platform: DemoPlatform,
  port: number,
  text: StartupFailureText,
): StartupFailureDetail {
  switch (stage) {
    case 'checking_version':
      return {
        summary: text.startupFailedVersion,
        lines: [`Error: ENOENT: no such file or directory, open '${serverDir(version, platform)}/package.json'`],
        truncated: false,
      }
    case 'checking_dependencies':
      return {
        summary: text.startupFailedDependency,
        lines: ["Error: managed dependency 'opencode' is required by this version but is not installed"],
        truncated: false,
      }
    case 'spawning':
      return {
        summary: text.startupFailedSpawn,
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

/** The `system` values of the report: what the product reads for each platform (made-up values). */
interface DemoSystemInfo {
  osName: string
  osVersion: string
  osRelease: string
  shell: string
}

/**
 * The `system` section of each platform, as the product fills it (`system-diagnostic-manager.ts`, `collectSystemInfo`):
 * PRETTY_NAME and VERSION_ID from `/etc/os-release` on Linux, `sw_vers` on macOS, Win32_OperatingSystem on Windows.
 * The product writes no other platform section in the report, so the demo writes none either: no PowerShell edition,
 * no MSIX status, no menu bar and no AppImage (see `docs/web-demo.md`, Platform differences).
 */
function platformSystemInfo(platform: NodeJS.Platform): DemoSystemInfo {
  if (platform === 'win32') {
    return { osName: 'Microsoft Windows 11 Pro', osVersion: '10.0.26100', osRelease: '26100', shell: 'C:\\Windows\\system32\\cmd.exe' }
  }
  if (platform === 'darwin') {
    return { osName: 'Demo macOS', osVersion: '15.4', osRelease: '24E-DEMO', shell: '/bin/zsh' }
  }
  return { osName: 'Demo Linux 42', osVersion: '42', osRelease: '6.8.0-demo', shell: '/bin/bash' }
}

/** The `hardware` section of every platform: `os.cpus()` and the memory counters, made up. */
const DEMO_HARDWARE = { cpuModel: 'Demo CPU', cpuCores: 8, cpuArchitecture: 'x64', memoryTotalGb: '32.0', memoryFreeGb: '18.4' } as const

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
  // The product reads the code page only on Windows (`system-diagnostic-manager.ts`, `collectWindowsCodePageInfo`).
  const windowsCodePage: SystemDiagnosticWindowsCodePageInfo | undefined =
    platform === 'win32' ? { activeCodePage: '936', outputEncoding: 'gb2312', shell: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe' } : undefined
  const system = platformSystemInfo(platform)
  // The report has the layout of the product's `formatReport`: named sections of `key=value` lines, in the same order.
  const section = (name: string, lines: Array<string | null>) => [`[${name}]`, ...lines.filter((line): line is string => line !== null), '']
  const npm = builtinRuntimes.npmConfig
  const report = [
    ...section('meta', [
      `generatedAt=${now}`,
      `completedAt=${now}`,
      `platform=${platform}-${DEMO_HARDWARE.cpuArchitecture}`,
      'hostname=demo',
      `status=${status}`,
      `issueCount=${issues.length}`,
      `coverage.requiredByCoreRuntime=${toolchain.map((tool) => tool.command).join(',')}`,
    ]),
    ...section('system', [`os.name=${system.osName}`, `os.version=${system.osVersion}`, `os.release=${system.osRelease}`, `shell=${system.shell}`]),
    ...section('hardware', [
      `cpu.model=${DEMO_HARDWARE.cpuModel}`,
      `cpu.cores=${DEMO_HARDWARE.cpuCores}`,
      `cpu.architecture=${DEMO_HARDWARE.cpuArchitecture}`,
      `memory.totalGb=${DEMO_HARDWARE.memoryTotalGb}`,
      `memory.freeGb=${DEMO_HARDWARE.memoryFreeGb}`,
    ]),
    ...section(
      'agent-cli',
      agentCli.flatMap((probe) => [
        `${probe.cliType}.displayName=${probe.displayName}`,
        `${probe.cliType}.status=${probe.status}`,
        `${probe.cliType}.commandCandidates=${probe.commandCandidates.join(',') || 'none'}`,
        `${probe.cliType}.resolvedPath=${probe.resolvedPath ?? 'unresolved'}`,
        `${probe.cliType}.version=${probe.version ?? 'unknown'}`,
        probe.message ? `${probe.cliType}.message=${probe.message}` : null,
      ]),
    ),
    ...section(
      'toolchain',
      toolchain.flatMap((probe) => [
        `${probe.command}.scope=${probe.scope}`,
        `${probe.command}.status=${probe.status}`,
        `${probe.command}.resolvedPath=${probe.resolvedPath ?? 'unresolved'}`,
        `${probe.command}.version=${probe.version ?? 'unknown'}`,
        probe.message ? `${probe.command}.message=${probe.message}` : null,
      ]),
    ),
    ...section('built-in-runtimes', [
      ...builtinRuntimes.rows.flatMap((row) => [
        `${row.id}.name=${row.name}`,
        `${row.id}.source=${row.source}`,
        `${row.id}.status=${row.status}`,
        `${row.id}.version=${row.version ?? 'unknown'}`,
        `${row.id}.executablePath=${row.executablePath ?? 'unresolved'}`,
        row.manifestPath ? `${row.id}.manifestPath=${row.manifestPath}` : null,
        `${row.id}.summary=${row.summary}`,
      ]),
      `npm.registry=${npm.registry ?? 'unknown'}`,
      `npm.cachePath=${npm.cachePath ?? 'unknown'}`,
      `npm.prefixPath=${npm.prefixPath ?? 'unknown'}`,
      `npm.globalBinRoot=${npm.binRootPath ?? 'unknown'}`,
      `npm.globalModulesRoot=${npm.packageRootPath ?? 'unknown'}`,
      `npm.nodeMajorVersion=${npm.nodeMajorVersion ?? 'unknown'}`,
      `npm.mirrorEnabled=${npm.mirrorEnabled ?? 'unknown'}`,
      `npm.configStatus=${npm.status}`,
      npm.message ? `npm.message=${npm.message}` : null,
    ]),
    ...(windowsCodePage
      ? section('windows-code-page', [`activeCodePage=${windowsCodePage.activeCodePage}`, `outputEncoding=${windowsCodePage.outputEncoding}`, `shell=${windowsCodePage.shell}`])
      : []),
    ...(issues.length > 0 ? section('errors', issues.map((issue) => `${issue.section}.${issue.key}=${issue.kind}: ${issue.message}`)) : []),
  ]
    .join('\n')
    .trim()
  return {
    report,
    summary: { status, completedAt: now, errorCount: issues.length, sectionCount: 4 },
    data: {
      meta: { generatedAt: now, completedAt: now, platform, architecture: 'x64', hostname: 'demo' },
      system,
      hardware: DEMO_HARDWARE,
      agentCli: { probes: agentCli },
      toolchain,
      builtinRuntimes,
      ...(windowsCodePage ? { windowsCodePage } : {}),
      issues,
    },
    coverage: { auditedConsumers: ['web-demo'], requiredCommands: toolchain.map((tool) => tool.command), notes: [] },
  }
}

// --- Store licenses: the sponsor plan and TurboEngine --------------------------------------------------------

/** The fields a license step changes. Anything left out is the default of a successful call (see `bridges.ts`). */
export interface LicenseSnapshotPatch {
  availability?: StoreLicenseAvailability
  status?: StoreLicenseStatus
  isStale?: boolean
  source?: StoreLicenseSyncSource
  expirationDate?: string | null
  renewalDate?: string | null
  diagnostics?: Array<Pick<StoreLicenseDiagnostic, 'code' | 'message' | 'detail'>>
}

/** One refresh call: the state it reads, or a call that fails with this text. */
export type LicenseRefreshStep = { patch: LicenseSnapshotPatch } | { reject: string }

/** One purchase call: the outcome the Store reports, with the state it leaves, or a call that fails with this text. */
export type LicensePurchaseStep = { outcome: StoreLicensePurchaseOutcome; patch?: LicenseSnapshotPatch } | { reject: string }

/** The first snapshot of a visit takes this long, so the page can show its loading state. */
export const LICENSE_LOADING_MS = 1200
export const LICENSE_REFRESH_MS = 1500
export const LICENSE_PURCHASE_MS = 900

/** The text the Store reports when it does not answer (machine text, English, like the other failures). */
const STORE_TIMEOUT = 'Microsoft Store did not answer within 10 seconds.'

const syncNote = (source: StoreLicenseSyncSource) => `sync source: ${source}`

/**
 * What each refresh of the sponsor plan reads, in order, then it repeats. Every state the Store can give is here,
 * so the page shows each one after a few refreshes: stale, a failed call, unavailable and error availability, each
 * status, and then active.
 */
export const SUBSCRIPTION_REFRESH_STEPS: readonly LicenseRefreshStep[] = [
  {
    patch: {
      isStale: true,
      source: 'fallback',
      status: 'inactive',
      diagnostics: [{ code: 'store-stale', message: 'The Store did not confirm this state. The last known state is shown.', detail: syncNote('fallback') }],
    },
  },
  { reject: STORE_TIMEOUT },
  {
    patch: {
      availability: 'store-unavailable',
      status: 'unknown',
      source: 'fallback',
      diagnostics: [{ code: 'store-unavailable', message: 'The Store cannot be reached from this device.' }],
    },
  },
  {
    patch: {
      availability: 'error',
      status: 'unknown',
      source: 'fallback',
      diagnostics: [{ code: 'store-query-failed', message: 'The license query returned an error.' }],
    },
  },
  { patch: { status: 'unknown', source: 'store' } },
  { patch: { status: 'grace-period', source: 'store', expirationDate: daysAgo(-5) } },
  { patch: { status: 'expired', source: 'store', expirationDate: daysAgo(3) } },
  { patch: { status: 'canceled', source: 'store', expirationDate: daysAgo(-20) } },
  { patch: { status: 'pending', source: 'store' } },
  { patch: { status: 'inactive', source: 'store' } },
  { patch: { status: 'active', source: 'store', expirationDate: daysAgo(-30), renewalDate: daysAgo(-30) } },
]

/**
 * What each refresh of TurboEngine reads, in order, then it repeats. TurboEngine is a perpetual license, so it has
 * no expiry steps; its unsupported-runtime availability is shown here.
 */
export const TURBOENGINE_REFRESH_STEPS: readonly LicenseRefreshStep[] = [
  {
    patch: {
      isStale: true,
      source: 'fallback',
      status: 'inactive',
      diagnostics: [{ code: 'store-stale', message: 'The Store did not confirm this license. The last known state is shown.', detail: syncNote('fallback') }],
    },
  },
  { reject: STORE_TIMEOUT },
  {
    patch: {
      availability: 'store-unavailable',
      status: 'unknown',
      source: 'fallback',
      diagnostics: [{ code: 'store-unavailable', message: 'The Store cannot be reached from this device.' }],
    },
  },
  {
    patch: {
      availability: 'unsupported-runtime',
      status: 'unknown',
      source: 'fallback',
      diagnostics: [{ code: 'runtime-unsupported', message: 'This runtime cannot read Store licenses.', detail: syncNote('fallback') }],
    },
  },
  { patch: { status: 'unknown', source: 'store' } },
  { patch: { status: 'inactive', source: 'store' } },
  { patch: { status: 'active', source: 'store' } },
]

/**
 * What each purchase of the sponsor plan does, in order, then it repeats. The purchase is only offered while the
 * plan is not active, so the success step (which makes it active) is the last one of a cycle.
 */
export const SUBSCRIPTION_PURCHASE_STEPS: readonly LicensePurchaseStep[] = [
  { outcome: 'canceled' },
  { outcome: 'network-error' },
  { outcome: 'not-purchased' },
  { outcome: 'server-error' },
  { reject: 'The purchase window could not be opened.' },
  { outcome: 'succeeded', patch: { status: 'active', source: 'store', expirationDate: daysAgo(-30), renewalDate: daysAgo(-30) } },
]

/** What each purchase of TurboEngine does, in order, then it repeats. */
export const TURBOENGINE_PURCHASE_STEPS: readonly LicensePurchaseStep[] = [
  { outcome: 'not-supported' },
  { outcome: 'failed' },
  { outcome: 'already-purchased', patch: { status: 'active', source: 'store' } },
]

/** Fictional license messages the purchase result carries (machine text, English). */
export const PURCHASE_MESSAGES: Partial<Record<StoreLicensePurchaseOutcome, string>> = {
  succeeded: 'The purchase completed in the Microsoft Store.',
  'already-purchased': 'The Microsoft Store reports that this license is already owned.',
  canceled: 'The purchase was canceled before it completed.',
  'not-purchased': 'The Microsoft Store did not complete the purchase.',
  'network-error': 'The Microsoft Store could not be reached during the purchase.',
  'server-error': 'The Microsoft Store returned a server error.',
  'not-supported': 'Purchases are not supported in this runtime.',
  failed: 'The purchase failed.',
}

// --- Package sources ----------------------------------------------------------------------------------------

export type DemoPackageSourceType = 'http-index' | 'local-folder'

export interface DemoPackageSource {
  id: string
  type: DemoPackageSourceType
  name: string
  createdAt: string
  indexUrl?: string
  path?: string
}

export const MAINLAND_SOURCE_ID = 'http-index-default'
export const INTERNATIONAL_SOURCE_ID = 'http-index-international'
/** A saved custom HTTP index. The first switch to it fails, the next one works (see `docs/web-demo.md`). */
export const CUSTOM_SOURCE_ID = 'http-index-team-mirror'
export const CUSTOM_SOURCE_INDEX_URL = 'https://packages.example.test/hagicode/index.json'
export const LOCAL_FOLDER_SOURCE_ID = 'local-folder-demo'

/** The folder the Apply button accepts, and the one whose activation fails. Any other path is refused as missing. */
export const LOCAL_FOLDER_PATH = `${DEMO_HOME}/packages`
export const BROKEN_FOLDER_PATH = `${DEMO_HOME}/packages-broken`
export const SOURCE_ACTIVATION_FAILURE = 'Failed to activate package source'
export const FOLDER_NOT_FOUND = 'Folder does not exist or is not accessible'

/** The packages of the fictional folder. Their names follow the folder layout the app reads (`hagicode-{version}-{platform}-nort.zip`). */
export const LOCAL_FOLDER_VERSIONS = ['0.2.15', '0.2.14', '0.2.12'] as const

const PLATFORM_SUFFIX: Record<DemoPlatform, string> = { linux: 'linux-x64', windows: 'win-x64', osx: 'osx-x64' }

export function folderPackages(platform: DemoPlatform) {
  return LOCAL_FOLDER_VERSIONS.map((version) => {
    const packageFilename = `hagicode-${version}-${PLATFORM_SUFFIX[platform]}-nort.zip`
    return {
      id: `${version}-${platform}-local`,
      version,
      platform,
      packageFilename,
      releasedAt: daysAgo(versionAge(version)),
      size: 236_000_000,
      channel: 'stable',
      sourceType: 'local-folder' as const,
    }
  })
}

/** The saved sources the demo starts with: the two official indexes and one custom index. */
export function seedPackageSources(): DemoPackageSource[] {
  const createdAt = daysAgo(60)
  return [
    { id: MAINLAND_SOURCE_ID, type: 'http-index', name: 'HagiCode Official - Mainland', createdAt, indexUrl: OFFICIAL_MAINLAND_SERVER_HTTP_INDEX_URL },
    { id: INTERNATIONAL_SOURCE_ID, type: 'http-index', name: 'HagiCode Official - International', createdAt, indexUrl: OFFICIAL_INTERNATIONAL_SERVER_HTTP_INDEX_URL },
    { id: CUSTOM_SOURCE_ID, type: 'http-index', name: 'Team mirror (demo)', createdAt, indexUrl: CUSTOM_SOURCE_INDEX_URL },
  ]
}

/** The license feature list each product exposes, as the snapshot's entitlements. */
export const SUBSCRIPTION_ENTITLEMENTS = [...subscriptionEntitlementNames]
export const TURBOENGINE_ENTITLEMENTS = [...turboEngineEntitlementNames]
