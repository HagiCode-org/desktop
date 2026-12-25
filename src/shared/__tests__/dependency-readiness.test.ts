import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { minVersion } from 'semver'
import {
  buildManagedNpmPackageDefinitions,
  buildUnavailableManagedNpmPackageDefinitions,
  evaluateDependencyReadiness,
  evaluateWebServiceStartReadiness,
  getManagedPackageRequiredVersionRange,
  isManagedPackageVersionSatisfied,
} from '../npm-managed-packages.js'
import type {
  ManagedCliRequirementsStatus,
  ManagedNpmPackageId,
  ManagedNpmPackageDefinition,
  ManagedNpmPackageStatus,
  ManagedNpmPackageStatusSnapshot,
  DependencyManagementSnapshot,
} from '../../types/dependency-management.js'
import { readyAgentCliRequirements, seedAgentCliMetadataEntries, unavailableAgentCliRequirements } from './agent-cli-metadata.fixture.js'

const managedNpmPackages = buildManagedNpmPackageDefinitions(readyAgentCliRequirements())
const optionalManagedNpmPackages = managedNpmPackages.filter((item) => item.category !== 'agent-cli')
const npmInstallableAgentCliPackages = managedNpmPackages.filter((item) => item.category === 'agent-cli' && Boolean(item.agentCliId))

const READY_REQUIREMENTS: ManagedCliRequirementsStatus = { status: 'ready', path: '/server/agent-cli-metadata.json' }

function createSnapshot(
  statusOverrides: Partial<Record<ManagedNpmPackageId, ManagedNpmPackageStatus>>,
  versionOverrides: Partial<Record<ManagedNpmPackageId, string | null>> = {},
  definitionOverrides: Partial<Record<ManagedNpmPackageId, Partial<ManagedNpmPackageDefinition>>> = {},
  requirements: ManagedCliRequirementsStatus = READY_REQUIREMENTS,
  definitions: readonly ManagedNpmPackageDefinition[] = managedNpmPackages,
): DependencyManagementSnapshot {
  const packages: ManagedNpmPackageStatusSnapshot[] = definitions.map((definition) => {
    const effectiveDefinition = {
      ...definition,
      ...definitionOverrides[definition.id],
    }
    const status = statusOverrides[definition.id] ?? 'installed'
    const requiredVersionRange = getManagedPackageRequiredVersionRange(effectiveDefinition)
    const version = status === 'installed' ? (versionOverrides[definition.id] ?? minVersion(requiredVersionRange ?? '')?.version ?? '1.0.0') : null

    return {
      id: definition.id,
      definition: effectiveDefinition,
      status,
      version,
      packageRoot: `/managed/${definition.id}`,
      executablePath: status === 'installed' ? `/managed/bin/${definition.binName}` : null,
    }
  })

  return {
    requirements,
    environment: {
      available: true,
      toolchainRoot: '/managed',
      nodeRuntimeRoot: '/managed/node',
      nodeVersion: 'v24.0.0',
      nodeMajorVersion: '24',
      npmGlobalPrefix: '/managed/node',
      npmGlobalBinRoot: '/managed/node/bin',
      npmGlobalModulesRoot: '/managed/node/lib/node_modules',
      npmCacheRoot: '/managed/node/npmCache',
      node: {
        status: 'available',
        executablePath: '/managed/node/bin/node',
        version: 'v24.0.0',
      },
      npm: {
        status: 'available',
        executablePath: '/managed/node/bin/npm',
        version: '10.9.2',
      },
    },
    packages,
    vendoredRuntimes: [],
    activeRuntimeActivation: null,
    mirrorSettings: {
      enabled: false,
      registryUrl: null,
    },
    generatedAt: '2026-04-26T00:00:00.000Z',
  }
}

describe('dependency readiness evaluation', () => {
  it('groups optional and npm-installable Agent CLI packages from the managed catalog, with no required group', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex'])

    assert.equal('requiredPackages' in summary, false)
    assert.equal('requiredReady' in summary, false)
    assert.deepEqual(
      summary.optionalPackages.map((item) => item.id),
      ['tokscale', 'impeccable'],
    )
    assert.deepEqual(
      summary.agentCliPackages.map((item) => item.id),
      ['claude-code', 'codex', 'pi', 'github-copilot', 'codebuddy', 'opencode', 'qoder', 'oh-my-pi'],
    )
  })

  it('is ready with neither OpenSpec nor Skills in the catalog or the snapshot', () => {
    const ids = managedNpmPackages.map((item) => item.id as string)
    assert.equal(ids.includes('openspec'), false)
    assert.equal(ids.includes('skills'), false)

    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex'])

    assert.equal(summary.environmentAvailable, true)
    assert.equal(summary.agentCliReady, true)
    assert.equal(summary.ready, true)
    assert.deepEqual(summary.blockingReasons, [])
  })

  it('is ready with unreadable Server metadata, because readiness no longer depends on it', () => {
    const unavailableDefinitions = buildManagedNpmPackageDefinitions(unavailableAgentCliRequirements())
    const summary = evaluateDependencyReadiness(createSnapshot({}, {}, {}, unavailableRequirements(), unavailableDefinitions), [])

    assert.equal(summary.requirementsAvailable, false)
    assert.equal(summary.ready, true)
    assert.deepEqual(summary.blockingReasons, [])
  })

  it('blocks readiness on the environment only, never on a bundled tool', () => {
    const snapshot = createSnapshot({})
    const blocked = evaluateDependencyReadiness({ ...snapshot, environment: { ...snapshot.environment, available: false, error: 'Node missing' } }, [])

    assert.equal(blocked.ready, false)
    assert.equal(
      blocked.blockingReasons.some((reason) => reason.code === 'environment-unavailable'),
      true,
    )
    assert.equal(
      blocked.blockingReasons.some((reason) => reason.code === 'server-metadata-unavailable'),
      false,
    )
  })

  it('keeps Agent CLI readiness unchanged when a selected Agent CLI is installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex', 'claude-code'])

    assert.equal(summary.agentCliReady, true)
    assert.equal(summary.ready, true)
    assert.deepEqual(summary.selectedAgentCliPackageIds, ['codex', 'claude-code'])
    assert.deepEqual(summary.installedSelectedAgentCliPackageIds, ['codex', 'claude-code'])
  })

  it('keeps developer tool readiness unchanged: a selected executable developer tool that is missing blocks', () => {
    const developerToolDefinition: Partial<ManagedNpmPackageDefinition> = {
      externalCli: { installers: {}, versionProbe: ['--version'] },
    }
    const summary = evaluateDependencyReadiness(createSnapshot({ tokscale: 'not-installed' }, {}, { tokscale: developerToolDefinition }), ['codex'], ['tokscale'])

    assert.equal(summary.missingSelectedDeveloperToolPackageIds.includes('tokscale'), true)
    assert.equal(summary.ready, false)
    assert.equal(
      summary.blockingReasons.some((reason) => reason.code === 'external-cli-not-ready'),
      true,
    )
  })

  it('does not require PM2 for dependency readiness', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex'])

    assert.equal(
      summary.optionalPackages.every((item) => item.definition.category !== 'agent-cli'),
      true,
    )
    assert.equal(
      managedNpmPackages.some((item) => item.id === 'pm2'),
      false,
    )
    assert.equal(summary.agentCliReady, true)
    assert.equal(summary.ready, true)
  })

  it('does not block base launch readiness when optional dependencies are missing', () => {
    const optionalPackageId = optionalManagedNpmPackages[0]?.id

    if (!optionalPackageId) {
      assert.equal(evaluateDependencyReadiness(createSnapshot({}), ['codex']).optionalPackages.length, 0)
      return
    }

    const summary = evaluateDependencyReadiness(createSnapshot({ [optionalPackageId]: 'not-installed' }), ['codex'])

    assert.equal(summary.agentCliReady, true)
    assert.equal(summary.ready, true)
    assert.equal(
      summary.optionalPackages.some((item) => item.id === optionalPackageId && item.status === 'not-installed'),
      true,
    )
  })

  it('treats Oh My Pi as an Agent CLI', () => {
    const summary = evaluateDependencyReadiness(
      createSnapshot({
        'oh-my-pi': 'not-installed',
      }),
      ['oh-my-pi'],
    )

    assert.equal(summary.agentCliReady, false)
    assert.equal(summary.ready, false)
    assert.deepEqual(summary.missingSelectedAgentCliPackageIds, ['oh-my-pi'])
    assert.equal(
      summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-installed'),
      true,
    )
  })

  it('ignores unknown Agent CLI ids and does not let them satisfy readiness', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['unknown-cli'])

    assert.equal(summary.agentCliReady, false)
    assert.equal(summary.ready, false)
    assert.deepEqual(summary.selectedAgentCliPackageIds, [])
    assert.deepEqual(summary.ignoredSelectedAgentCliPackageIds, ['unknown-cli'])
    assert.equal(
      summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-selected'),
      true,
    )
  })

  it('blocks Agent CLI readiness when selected packages are supported but not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ codex: 'not-installed' }), ['codex'])

    assert.equal(summary.agentCliReady, false)
    assert.equal(summary.ready, false)
    assert.deepEqual(summary.missingSelectedAgentCliPackageIds, ['codex'])
    assert.deepEqual(summary.versionMismatchSelectedAgentCliPackageIds, [])
    assert.equal(
      summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-installed'),
      true,
    )
  })
})

describe('managed package minimum version satisfaction', () => {
  // The rule is generic: any definition with a pinned range. The codex definition stands in for it here.
  function pinnedWithRange(requiredVersionRange: string): ManagedNpmPackageDefinition {
    const definition = managedNpmPackages.find((item) => item.id === 'codex')
    if (!definition) {
      throw new Error('codex definition missing from managed catalog')
    }

    return { ...definition, installSpec: `@openai/codex@${requiredVersionRange}`, requiredVersionRange }
  }

  it('treats a bare pinned version as a minimum', () => {
    const definition = pinnedWithRange('1.3.1')
    const cases: Array<[string, boolean]> = [
      ['1.13.2', true],
      ['1.3.2', true],
      ['1.4.0', true],
      ['2.0.0', true],
      ['1.3.1', true],
      ['1.4.0-beta.1', true],
      ['1.3.0', false],
      ['1.2.9', false],
      ['0.99.0', false],
      ['1.3.1-beta.1', false],
    ]

    for (const [installedVersion, expected] of cases) {
      assert.equal(isManagedPackageVersionSatisfied(definition, installedVersion), expected, `installed ${installedVersion} against pin 1.3.1`)
    }
  })

  it('keeps authored range expressions bounded as written', () => {
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('^1.2.0'), '1.13.2'), true)
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('^1.2.0'), '2.0.0'), false)
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('>=1.0.0 <2.0.0'), '2.0.0'), false)
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('>=1.0.0 <3.0.0'), '1.3.1'), true)
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('>=1.0.0 <3.0.0'), '2.1.0'), true)
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('>=1.0.0 <3.0.0'), '3.0.0'), false)
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('=1.3.1'), '1.13.2'), false)
    assert.equal(isManagedPackageVersionSatisfied(pinnedWithRange('=1.3.1'), '1.3.1'), true)
  })

  it('rejects missing or unparseable installed versions and accepts coercible ones', () => {
    const definition = pinnedWithRange('1.3.1')

    assert.equal(isManagedPackageVersionSatisfied(definition, null), false)
    assert.equal(isManagedPackageVersionSatisfied(definition, undefined), false)
    assert.equal(isManagedPackageVersionSatisfied(definition, ''), false)
    assert.equal(isManagedPackageVersionSatisfied(definition, 'not-a-version'), false)
    assert.equal(isManagedPackageVersionSatisfied(definition, '1.13'), true)
  })
})

describe('impeccable optional, unpinned managed package', () => {
  function resolveImpeccableDefinition(): ManagedNpmPackageDefinition {
    const definition = managedNpmPackages.find((item) => item.id === 'impeccable')
    if (!definition) {
      throw new Error('impeccable definition missing from managed catalog')
    }

    return definition
  }

  it('resolves impeccable as optional with a bare install spec and no required version range', () => {
    const definition = resolveImpeccableDefinition()

    assert.equal(
      optionalManagedNpmPackages.some((item) => item.id === 'impeccable'),
      true,
    )
    assert.equal(definition.installSpec, 'impeccable')
    assert.equal(definition.requiredVersionRange, undefined)
    assert.equal(getManagedPackageRequiredVersionRange(definition), null)
  })

  it('accepts an installed impeccable at any version because no range is required', () => {
    const definition = resolveImpeccableDefinition()

    assert.equal(isManagedPackageVersionSatisfied(definition, '1.0.0'), true)
    assert.equal(isManagedPackageVersionSatisfied(definition, '2.1.9'), true)
    assert.equal(isManagedPackageVersionSatisfied(definition, null), true)
  })

  it('never blocks readiness when impeccable is not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ impeccable: 'not-installed' }), ['codex'])

    assert.equal(summary.ready, true)
    assert.equal(
      summary.optionalPackages.some((item) => item.id === 'impeccable' && item.status === 'not-installed'),
      true,
    )
  })

  it('never reports a version mismatch for impeccable at an arbitrary installed version', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}, { impeccable: '1.0.0' }), ['codex'])
    const impeccable = summary.optionalPackages.find((item) => item.id === 'impeccable')

    assert.equal(summary.ready, true)
    assert.equal(impeccable?.versionSatisfied, true)
  })
})

describe('HAGI CLI is not a managed package', () => {
  const hasId = (items: readonly { id: string }[], id: string) => items.some((item) => item.id === id)

  it('is absent from the managed catalog and from every readiness group', () => {
    assert.equal(hasId(managedNpmPackages, 'hagi-cli'), false)
    assert.equal(
      managedNpmPackages.some((item) => item.packageName === '@hagicode/cli'),
      false,
    )
    assert.equal(hasId(optionalManagedNpmPackages, 'hagi-cli'), false)
    assert.equal(hasId(npmInstallableAgentCliPackages, 'hagi-cli'), false)

    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex'])
    assert.equal(hasId(summary.optionalPackages, 'hagi-cli'), false)
    assert.equal(hasId(summary.agentCliPackages, 'hagi-cli'), false)
  })

  it('is ready when the managed environment and selected Agent CLI are available and the HAGI CLI is not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex'])

    assert.equal(summary.ready, true)
    assert.equal(
      summary.blockingReasons.some((reason) => (reason.packageIds as readonly string[] | undefined)?.includes('hagi-cli')),
      false,
    )
  })
})

describe('Agent CLI minimum versions come from the metadata only', () => {
  it('follows a higher minimum for an Agent CLI from a newer Server package without a Desktop change', () => {
    const newer = readyAgentCliRequirementsWith('codex', { minimumVersion: '0.200.0', recommendedVersion: '0.200.0' })
    const definitions = buildManagedNpmPackageDefinitions(newer)
    const summary = evaluateDependencyReadiness(createSnapshot({}, { codex: '0.135.0' }, {}, READY_REQUIREMENTS, definitions), ['codex'])

    assert.equal(summary.agentCliPackages.find((item) => item.id === 'codex')?.requiredVersionRange, '0.200.0')
    assert.deepEqual(summary.versionMismatchSelectedAgentCliPackageIds, ['codex'])
    assert.equal(summary.agentCliReady, false)
    assert.equal(summary.ready, false)
  })
})

describe('managed CLI metadata unavailable', () => {
  const unavailableDefinitions = buildManagedNpmPackageDefinitions(unavailableAgentCliRequirements())
  const unknownStatuses = Object.fromEntries(unavailableDefinitions.map((item) => [item.id, 'unknown'])) as Partial<Record<ManagedNpmPackageId, ManagedNpmPackageStatus>>

  it('keeps presentation rows and leaves install specs empty while unavailable', () => {
    const definitions = buildUnavailableManagedNpmPackageDefinitions()
    const codex = definitions.find((item) => item.id === 'codex')

    assert.equal(codex?.requirementsAvailable, false)
    assert.equal(codex?.installSpec, '')
    assert.equal(codex?.requiredVersionRange, undefined)
    assert.equal(
      definitions.some((item) => (item.id as string) === 'openspec'),
      false,
    )
    assert.equal(
      definitions.some((item) => (item.id as string) === 'hagi-cli'),
      false,
    )
    assert.equal(unavailableDefinitions.length, managedNpmPackages.length)
  })

  it('does not block readiness because of unavailable metadata', () => {
    const summary = evaluateDependencyReadiness(createSnapshot(unknownStatuses, {}, {}, unavailableRequirements(), unavailableDefinitions), [])

    assert.equal(summary.requirementsAvailable, false)
    assert.equal(summary.ready, true)
    assert.deepEqual(summary.blockingReasons, [])
  })

  it('never blocks on Agent CLI rows when metadata is unavailable, even with a selected Agent CLI', () => {
    const summary = evaluateDependencyReadiness(createSnapshot(unknownStatuses, {}, {}, unavailableRequirements(), unavailableDefinitions), ['codex', 'claude-code'])

    assert.equal(summary.agentCliReady, true)
    assert.equal(
      summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-installed'),
      false,
    )
    assert.deepEqual(summary.blockingReasons, [])
    assert.equal(summary.ready, true)
  })

  it('reports unavailable rows as unknown rather than outdated', () => {
    const summary = evaluateDependencyReadiness(createSnapshot(unknownStatuses, {}, {}, unavailableRequirements(), unavailableDefinitions), ['codex'])

    assert.equal(summary.versionMismatchSelectedAgentCliPackageIds.length, 0)
    assert.equal(
      summary.agentCliPackages.every((item) => item.status === 'unknown'),
      true,
    )
  })

  it('treats a managed package missing from the snapshot as unavailable instead of ready', () => {
    const summary = evaluateDependencyReadiness(
      createSnapshot(
        {},
        {},
        {},
        READY_REQUIREMENTS,
        managedNpmPackages.filter((item) => item.id !== 'claude-code'),
      ),
      ['claude-code'],
    )

    assert.equal(summary.missingSelectedAgentCliPackageIds.includes('claude-code'), true)
    assert.equal(summary.agentCliReady, false)
    assert.equal(summary.ready, false)
  })
})

function unavailableRequirements(): ManagedCliRequirementsStatus {
  return {
    status: 'unavailable',
    reason: 'file-missing',
    message: 'agent-cli-metadata.json is missing from the Server package.',
    path: '/server/agent-cli-metadata.json',
  }
}

function readyAgentCliRequirementsWith(id: string, overrides: { minimumVersion: string; recommendedVersion: string }) {
  const requirements = readyAgentCliRequirements()
  if (requirements.status !== 'ready') {
    throw new Error('fixture must be ready')
  }
  const clis = requirements.clis.map((entry) =>
    entry.id === id
      ? {
          ...entry,
          ...overrides,
          progression: [
            { version: entry.minimumVersion, introducedInServer: '0.1.0-beta.0' },
            { version: overrides.minimumVersion, introducedInServer: '0.2.0' },
          ],
          install: { kind: 'npm' as const, spec: `${entry.packageName}@${overrides.minimumVersion}`, args: [] },
        }
      : entry,
  )
  return { ...requirements, clis }
}

describe('tokscale optional developer tool from the metadata tools list', () => {
  function resolveTokscaleDefinition(): ManagedNpmPackageDefinition {
    const definition = managedNpmPackages.find((item) => item.id === 'tokscale')
    if (!definition) {
      throw new Error('tokscale definition missing from managed catalog')
    }

    return definition
  }

  it('takes its install spec and versions from the tools entry, not from a Desktop pin', () => {
    const definition = resolveTokscaleDefinition()

    assert.equal(definition.packageName, '@tokscale/cli')
    assert.equal(definition.binName, 'tokscale')
    assert.equal(definition.category, 'developer-tool')
    assert.equal(definition.installSpec, '@tokscale/cli@4.23.1')
    assert.equal(definition.requiredVersionRange, '4.23.0')
    assert.equal(definition.recommendedVersion, '4.23.1')
    assert.equal(definition.requirementsAvailable, true)
  })

  it('is in the optional set and never in the Agent CLI set', () => {
    assert.equal(
      optionalManagedNpmPackages.some((item) => item.id === 'tokscale'),
      true,
    )
    assert.equal(
      npmInstallableAgentCliPackages.some((item) => item.id === 'tokscale'),
      false,
    )
    assert.equal(
      managedNpmPackages.some((item) => item.id === 'tokscale' && item.category === 'agent-cli'),
      false,
    )
  })

  it('never blocks readiness when tokscale is not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ tokscale: 'not-installed' }), ['codex'])

    assert.equal(summary.agentCliReady, true)
    assert.equal(summary.ready, true)
    assert.equal(
      summary.optionalPackages.some((item) => item.id === 'tokscale' && item.status === 'not-installed'),
      true,
    )
  })

  it('is an unavailable row with no install action when the metadata has no tokscale entry', () => {
    const definitions = buildManagedNpmPackageDefinitions(readyAgentCliRequirements(seedAgentCliMetadataEntries, []))
    const definition = definitions.find((item) => item.id === 'tokscale')

    assert.ok(definition, 'tokscale row is still listed with presentation data')
    assert.equal(definition.requirementsAvailable, false)
    assert.equal(definition.installSpec, '')
    assert.equal(definition.packageName, '@tokscale/cli')
    assert.equal(definition.category, 'developer-tool')
  })
})

describe('web service start readiness (dashboard alert)', () => {
  it('stays ready when no Agent CLI is installed, because the start gate never requires one', () => {
    const snapshot = createSnapshot({ 'claude-code': 'not-installed', codex: 'not-installed', tokscale: 'not-installed', impeccable: 'not-installed' })
    const summary = evaluateWebServiceStartReadiness(snapshot)

    assert.equal(summary.ready, true)
    assert.equal(summary.agentCliReady, true)
    assert.deepEqual(summary.blockingReasons, [])
  })

  it('is not ready only when the managed Node/npm environment is unavailable', () => {
    const snapshot = createSnapshot({})
    const summary = evaluateWebServiceStartReadiness({ ...snapshot, environment: { ...snapshot.environment, available: false, error: 'Node missing' } })

    assert.equal(summary.ready, false)
    assert.deepEqual(
      summary.blockingReasons.map((reason) => reason.code),
      ['environment-unavailable'],
    )
  })
})
