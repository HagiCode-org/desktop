/** The made-up data of the web demo. Nothing here is read from a machine or a service. */
import { buildManagedNpmPackageDefinitions } from '../shared/npm-managed-packages.js'
import { desktopAgentCliCatalog } from '../shared/agent-cli-catalog.js'
import type { AgentCliMetadataEntry, AgentCliMetadataReadResult } from '../types/agent-cli-metadata.js'
import type { DependencyManagementSnapshot, ManagedNpmPackageId } from '../types/dependency-management.js'
import type { SystemDiagnosticResult } from '../types/system-diagnostic.js'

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

/** Newest first. The newest one is left for the visitor to install. */
export const SERVER_VERSIONS = ['0.2.16', '0.2.15', '0.2.14', '0.2.13'] as const
export const INITIAL_INSTALLED = ['0.2.15', '0.2.14']
export const INITIAL_ACTIVE = '0.2.15'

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

export function installedVersion(version: string, platform: DemoPlatform, active: string | null) {
  const { id, packageFilename } = availableVersion(version, platform)
  return {
    id,
    version,
    platform,
    packageFilename,
    installedPath: `${DATA_ROOT}/server/${id}`,
    installedAt: daysAgo(versionAge(version) - 1),
    status: 'installed-ready' as const,
    dependencies: [],
    isActive: version === active,
    validation: { startable: true },
  }
}

/** The CLIs the demo shows as installed; the rest can be installed on the dependency page. */
export const INSTALLED_PACKAGES: Partial<Record<ManagedNpmPackageId, string>> = {
  'claude-code': '2.1.63',
  codex: '0.111.0',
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
    minimumVersion: version,
    recommendedVersion: version,
    progression: [],
    install: { kind: 'npm', spec: `${packageName}@${version}`, args: [] },
    website: { homepage: page, docs: page },
  }
}

const requirements: AgentCliMetadataReadResult = {
  status: 'ready',
  path: `${DATA_ROOT}/server/agent-cli.json`,
  clis: Object.entries(PACKAGE_NAMES).filter(([id]) => id !== 'tokscale').map(metadataEntry),
  tools: Object.entries(PACKAGE_NAMES).filter(([id]) => id === 'tokscale').map(metadataEntry),
}

export function dependencySnapshot(mirrorEnabled: boolean): DependencyManagementSnapshot {
  const nodeRoot = `${DATA_ROOT}/toolchain/node`
  const globalRoot = `${DATA_ROOT}/toolchain/npm-global`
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
    requirements: { status: 'ready', path: requirements.status === 'ready' ? requirements.path : '' },
    packages: buildManagedNpmPackageDefinitions(requirements).map((definition) => {
      const version = INSTALLED_PACKAGES[definition.id] ?? null
      return {
        id: definition.id,
        definition,
        status: version ? 'installed' : 'not-installed',
        version,
        packageRoot: `${globalRoot}/lib/node_modules/${definition.packageName}`,
        executablePath: version ? `${globalRoot}/bin/${definition.binName}` : null,
      }
    }),
    vendoredRuntimes: [],
    mirrorSettings: { enabled: mirrorEnabled, registryUrl: mirrorEnabled ? 'https://registry.npmmirror.com/' : null },
    activeRuntimeActivation: null,
    bundledTools: [
      { id: 'openspec', displayName: 'OpenSpec', version: '1.6.0' },
      { id: 'skills', displayName: 'Skills', version: '1.5.6' },
    ],
    generatedAt: new Date().toISOString(),
  }
}

export function diagnosticResult(platform: NodeJS.Platform): SystemDiagnosticResult {
  const now = new Date().toISOString()
  const snapshot = dependencySnapshot(false)
  const agentCli = desktopAgentCliCatalog.map((cli) => {
    const installed = snapshot.packages.find((item) => item.definition.agentCliId === cli.id && item.status === 'installed')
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
  const toolchain = [
    ['node', 'Node.js', NODE_VERSION],
    ['npm', 'npm', NPM_VERSION],
    ['git', 'Git', '2.52.0'],
  ].map(([command, displayName, version]) => ({
    command,
    displayName,
    scope: 'required-by-core-runtime' as const,
    status: 'available' as const,
    candidateCommands: [command],
    resolvedPath: `/usr/bin/${command}`,
    version,
    message: null,
  }))
  const report = [
    'Hagicode Desktop system diagnostic (web demo, made-up data)',
    '',
    ...toolchain.map((tool) => `${tool.displayName}: ${tool.version}`),
    ...agentCli.map((cli) => `${cli.displayName}: ${cli.version ?? 'not installed'}`),
  ].join('\n')

  return {
    report,
    summary: { status: 'success', completedAt: now, errorCount: 0, sectionCount: 4 },
    data: {
      meta: { generatedAt: now, completedAt: now, platform, architecture: 'x64', hostname: 'demo' },
      system: { osName: 'Demo OS', osVersion: '1.0', osRelease: '1.0.0', shell: '/bin/bash' },
      hardware: { cpuModel: 'Demo CPU', cpuCores: 8, cpuArchitecture: 'x64', memoryTotalGb: '32.0', memoryFreeGb: '18.4' },
      agentCli: { probes: agentCli },
      toolchain,
      issues: [],
    },
    coverage: { auditedConsumers: ['web-demo'], requiredCommands: toolchain.map((tool) => tool.command), notes: [] },
  }
}
