import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { minVersion } from 'semver';
import {
  buildManagedNpmPackageDefinitions,
  buildUnavailableManagedNpmPackageDefinitions,
  evaluateDependencyReadiness,
  getManagedPackageRequiredVersionRange,
  isManagedPackageVersionSatisfied,
} from '../npm-managed-packages.js';
import type {
  ManagedCliRequirementsStatus,
  ManagedNpmPackageId,
  ManagedNpmPackageDefinition,
  ManagedNpmPackageStatus,
  ManagedNpmPackageStatusSnapshot,
  DependencyManagementSnapshot,
} from '../../types/dependency-management.js';
import {
  readyAgentCliRequirements,
  seedAgentCliMetadataEntries,
  unavailableAgentCliRequirements,
} from './agent-cli-metadata.fixture.js';

const managedNpmPackages = buildManagedNpmPackageDefinitions(readyAgentCliRequirements());
const requiredManagedNpmPackages = managedNpmPackages.filter((item) => item.required === true);
const optionalManagedNpmPackages = managedNpmPackages.filter(
  (item) => item.required !== true && item.category !== 'agent-cli',
);
const npmInstallableAgentCliPackages = managedNpmPackages.filter(
  (item) => item.category === 'agent-cli' && Boolean(item.agentCliId),
);

const READY_REQUIREMENTS: ManagedCliRequirementsStatus = { status: 'ready', path: '/server/agent-cli-metadata.json' };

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
    };
    const status = statusOverrides[definition.id] ?? 'installed';
    const requiredVersionRange = getManagedPackageRequiredVersionRange(effectiveDefinition);
    const version = status === 'installed'
      ? (
        versionOverrides[definition.id]
        ?? minVersion(requiredVersionRange ?? '')?.version
        ?? '1.0.0'
      )
      : null;

    return {
      id: definition.id,
      definition: effectiveDefinition,
      status,
      version,
      packageRoot: `/managed/${definition.id}`,
      executablePath: status === 'installed' ? `/managed/bin/${definition.binName}` : null,
    };
  });

  return {
    requirements,
    environment: {
      available: true,
      toolchainRoot: '/managed',
      nodeRuntimeRoot: '/managed/node',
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
  };
}

describe('dependency readiness evaluation', () => {
  it('groups required, optional, and npm-installable Agent CLI packages from the managed catalog', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex']);

    assert.deepEqual(
      summary.requiredPackages.map((item) => item.id),
      ['openspec', 'skills', 'hagi-cli'],
    );
    assert.deepEqual(
      summary.optionalPackages.map((item) => item.id),
      ['tokscale', 'impeccable'],
    );
    assert.deepEqual(
      summary.agentCliPackages.map((item) => item.id),
      ['claude-code', 'codex', 'pi', 'github-copilot', 'codebuddy', 'opencode', 'qoder', 'gemini', 'oh-my-pi'],
    );
  });

  it('blocks readiness when a required package is missing', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ openspec: 'not-installed' }), ['codex']);

    assert.equal(summary.requiredReady, false);
    assert.equal(summary.ready, false);
    assert.deepEqual(summary.missingRequiredPackageIds, ['openspec']);
    assert.deepEqual(summary.versionMismatchRequiredPackageIds, []);
    assert.equal(summary.blockingReasons.some((reason) => reason.code === 'required-packages-missing'), true);
  });

  it('treats catalog-pinned managed package versions as minimum supported versions', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}, { openspec: '1.3.1' }), ['codex']);
    const openspec = summary.requiredPackages.find((item) => item.id === 'openspec');

    assert.equal(openspec?.requiredVersionRange, '1.3.1');
    assert.equal(openspec?.versionSatisfied, true);
    assert.equal(summary.requiredReady, true);
  });

  it('keeps openspec ready when a newer version than the pinned minimum is installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}, { openspec: '1.13.2' }), ['codex']);
    const openspec = summary.requiredPackages.find((item) => item.id === 'openspec');

    assert.equal(openspec?.requiredVersionRange, '1.3.1');
    assert.equal(openspec?.versionSatisfied, true);
    assert.deepEqual(summary.versionMismatchRequiredPackageIds, []);
    assert.equal(summary.requiredReady, true);
    assert.equal(summary.ready, true);
  });

  it('rejects installed versions below a pinned minimum when a snapshot definition explicitly requires one', () => {
    const openspecDefinition = managedNpmPackages.find((definition) => definition.id === 'openspec');
    if (!openspecDefinition) {
      throw new Error('openspec definition missing from managed catalog');
    }

    assert.equal(
      isManagedPackageVersionSatisfied(
        {
          ...openspecDefinition,
          installSpec: '@fission-ai/openspec@1.3.1',
          requiredVersionRange: '1.3.1',
        },
        '1.3.0',
      ),
      false,
    );
  });

  it('does not require PM2 for dependency readiness', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex']);

    assert.equal(summary.optionalPackages.every((item) => item.definition.required !== true), true);
    assert.equal(managedNpmPackages.some((item) => item.id === 'pm2'), false);
    assert.equal(summary.requiredPackages.some((item) => item.packageName === 'pm2'), false);
    assert.equal(summary.requiredReady, true);
    assert.equal(summary.agentCliReady, true);
    assert.equal(summary.ready, true);
  });

  it('does not block base launch readiness when optional dependencies are missing', () => {
    const optionalPackageId = optionalManagedNpmPackages[0]?.id;

    if (!optionalPackageId) {
      assert.equal(evaluateDependencyReadiness(createSnapshot({}), ['codex']).optionalPackages.length, 0);
      return;
    }

    const summary = evaluateDependencyReadiness(createSnapshot({ [optionalPackageId]: 'not-installed' }), ['codex']);

    assert.equal(summary.requiredReady, true);
    assert.equal(summary.agentCliReady, true);
    assert.equal(summary.ready, true);
    assert.equal(summary.optionalPackages.some((item) => item.id === optionalPackageId && item.status === 'not-installed'), true);
  });

  it('treats Oh My Pi as an Agent CLI', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({
      'oh-my-pi': 'not-installed',
    }), ['oh-my-pi']);

    assert.equal(summary.agentCliReady, false);
    assert.equal(summary.ready, false);
    assert.deepEqual(summary.missingSelectedAgentCliPackageIds, ['oh-my-pi']);
    assert.equal(summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-installed'), true);
  });


  it('ignores unknown Agent CLI ids and does not let them satisfy readiness', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['unknown-cli']);

    assert.equal(summary.agentCliReady, false);
    assert.equal(summary.ready, false);
    assert.deepEqual(summary.selectedAgentCliPackageIds, []);
    assert.deepEqual(summary.ignoredSelectedAgentCliPackageIds, ['unknown-cli']);
    assert.equal(summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-selected'), true);
  });

  it('satisfies Agent CLI readiness when a selected supported Agent CLI is installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex', 'claude-code']);

    assert.equal(summary.agentCliReady, true);
    assert.equal(summary.ready, true);
    assert.deepEqual(summary.selectedAgentCliPackageIds, ['codex', 'claude-code']);
    assert.deepEqual(summary.installedSelectedAgentCliPackageIds, ['codex', 'claude-code']);
  });

  it('blocks Agent CLI readiness when selected packages are supported but not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ codex: 'not-installed' }), ['codex']);

    assert.equal(summary.agentCliReady, false);
    assert.equal(summary.ready, false);
    assert.deepEqual(summary.missingSelectedAgentCliPackageIds, ['codex']);
    assert.deepEqual(summary.versionMismatchSelectedAgentCliPackageIds, []);
    assert.equal(summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-installed'), true);
  });
});

describe('managed package minimum version satisfaction', () => {
  function openspecWithRange(requiredVersionRange: string): ManagedNpmPackageDefinition {
    const definition = managedNpmPackages.find((item) => item.id === 'openspec');
    if (!definition) {
      throw new Error('openspec definition missing from managed catalog');
    }

    return { ...definition, installSpec: `@fission-ai/openspec@${requiredVersionRange}`, requiredVersionRange };
  }

  it('treats a bare pinned version as a minimum', () => {
    const definition = openspecWithRange('1.3.1');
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
    ];

    for (const [installedVersion, expected] of cases) {
      assert.equal(
        isManagedPackageVersionSatisfied(definition, installedVersion),
        expected,
        `installed ${installedVersion} against pin 1.3.1`,
      );
    }
  });

  it('keeps authored range expressions bounded as written', () => {
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('^1.2.0'), '1.13.2'), true);
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('^1.2.0'), '2.0.0'), false);
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('>=1.0.0 <2.0.0'), '2.0.0'), false);
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('>=1.0.0 <3.0.0'), '1.3.1'), true);
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('>=1.0.0 <3.0.0'), '2.1.0'), true);
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('>=1.0.0 <3.0.0'), '3.0.0'), false);
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('=1.3.1'), '1.13.2'), false);
    assert.equal(isManagedPackageVersionSatisfied(openspecWithRange('=1.3.1'), '1.3.1'), true);
  });

  it('rejects missing or unparseable installed versions and accepts coercible ones', () => {
    const definition = openspecWithRange('1.3.1');

    assert.equal(isManagedPackageVersionSatisfied(definition, null), false);
    assert.equal(isManagedPackageVersionSatisfied(definition, undefined), false);
    assert.equal(isManagedPackageVersionSatisfied(definition, ''), false);
    assert.equal(isManagedPackageVersionSatisfied(definition, 'not-a-version'), false);
    assert.equal(isManagedPackageVersionSatisfied(definition, '1.13'), true);
  });
});

describe('impeccable optional, unpinned managed package', () => {
  function resolveImpeccableDefinition(): ManagedNpmPackageDefinition {
    const definition = managedNpmPackages.find((item) => item.id === 'impeccable');
    if (!definition) {
      throw new Error('impeccable definition missing from managed catalog');
    }

    return definition;
  }

  it('resolves impeccable as optional with a bare install spec and no required version range', () => {
    const definition = resolveImpeccableDefinition();

    assert.equal(requiredManagedNpmPackages.some((item) => item.id === 'impeccable'), false);
    assert.equal(optionalManagedNpmPackages.some((item) => item.id === 'impeccable'), true);
    assert.equal(definition.installSpec, 'impeccable');
    assert.equal(definition.requiredVersionRange, undefined);
    assert.equal(getManagedPackageRequiredVersionRange(definition), null);
  });

  it('accepts an installed impeccable at any version because no range is required', () => {
    const definition = resolveImpeccableDefinition();

    assert.equal(isManagedPackageVersionSatisfied(definition, '1.0.0'), true);
    assert.equal(isManagedPackageVersionSatisfied(definition, '2.1.9'), true);
    assert.equal(isManagedPackageVersionSatisfied(definition, null), true);
  });

  it('never blocks required readiness when impeccable is not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ impeccable: 'not-installed' }), ['codex']);

    assert.equal(summary.requiredReady, true);
    assert.equal(summary.ready, true);
    assert.equal(summary.missingRequiredPackageIds.includes('impeccable'), false);
    assert.equal(summary.versionMismatchRequiredPackageIds.includes('impeccable'), false);
  });

  it('never reports a version mismatch for impeccable at an arbitrary installed version', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}, { impeccable: '1.0.0' }), ['codex']);

    assert.equal(summary.requiredReady, true);
    assert.equal(summary.ready, true);
    assert.equal(summary.missingRequiredPackageIds.includes('impeccable'), false);
    assert.equal(summary.versionMismatchRequiredPackageIds.includes('impeccable'), false);
  });
});

describe('HAGI CLI required managed package', () => {
  it('lists hagi-cli in the required group, not in optional or Agent CLI groups', () => {
    assert.equal(requiredManagedNpmPackages.some((item) => item.id === 'hagi-cli'), true);
    assert.equal(optionalManagedNpmPackages.some((item) => item.id === 'hagi-cli'), false);
    assert.equal(npmInstallableAgentCliPackages.some((item) => item.id === 'hagi-cli'), false);

    const summary = evaluateDependencyReadiness(createSnapshot({}), ['codex']);
    assert.equal(summary.requiredPackages.some((item) => item.id === 'hagi-cli'), true);
    assert.equal(summary.optionalPackages.some((item) => item.id === 'hagi-cli'), false);
  });

  it('blocks readiness and lists hagi-cli when only hagi-cli is not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ 'hagi-cli': 'not-installed' }), ['codex']);

    assert.equal(summary.requiredReady, false);
    assert.equal(summary.ready, false);
    assert.deepEqual(summary.missingRequiredPackageIds, ['hagi-cli']);
    assert.deepEqual(summary.versionMismatchRequiredPackageIds, []);
    const blocking = summary.blockingReasons.find((reason) => reason.code === 'required-packages-missing');
    assert.deepEqual(blocking?.packageIds, ['hagi-cli']);
  });

  it('reports a version mismatch for an installed hagi-cli below the pin', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}, { 'hagi-cli': '0.11.0' }), ['codex']);
    const hagiCli = summary.requiredPackages.find((item) => item.id === 'hagi-cli');

    assert.equal(hagiCli?.versionSatisfied, false);
    assert.deepEqual(summary.versionMismatchRequiredPackageIds, ['hagi-cli']);
    assert.equal(summary.requiredReady, false);
    assert.equal(summary.ready, false);
  });

  it('is ready when hagi-cli is installed at the pinned version', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({}, { 'hagi-cli': '0.12.0' }), ['codex']);
    const hagiCli = summary.requiredPackages.find((item) => item.id === 'hagi-cli');

    assert.equal(hagiCli?.versionSatisfied, true);
    assert.equal(summary.requiredReady, true);
    assert.equal(summary.ready, true);
  });

  it('takes installSpec, minimum and recommended versions from the Server metadata file', () => {
    const definition = managedNpmPackages.find((item) => item.id === 'hagi-cli');
    assert.equal(definition?.installSpec, '@hagicode/cli@0.12.0');
    assert.equal(definition?.requiredVersionRange, '0.12.0');
    assert.equal(definition?.recommendedVersion, '0.12.0');
    assert.equal(definition?.binName, 'hagi');
    assert.equal(definition?.website?.docs, 'https://docs.hagicode.com');
  });

  it('follows a higher minimum from a newer Server package without a Desktop change', () => {
    const newer = readyAgentCliRequirementsWith('hagi-cli', { minimumVersion: '0.13.0', recommendedVersion: '0.13.0' });
    const definitions = buildManagedNpmPackageDefinitions(newer);
    const summary = evaluateDependencyReadiness(
      createSnapshot({}, { 'hagi-cli': '0.12.0' }, {}, READY_REQUIREMENTS, definitions),
      ['codex'],
    );

    assert.equal(summary.requiredPackages.find((item) => item.id === 'hagi-cli')?.requiredVersionRange, '0.13.0');
    assert.deepEqual(summary.versionMismatchRequiredPackageIds, ['hagi-cli']);
    assert.equal(summary.requiredReady, false);
  });
});

describe('managed CLI metadata unavailable', () => {
  const unavailableDefinitions = buildManagedNpmPackageDefinitions(unavailableAgentCliRequirements());
  const unknownStatuses = Object.fromEntries(
    unavailableDefinitions.map((item) => [item.id, 'unknown']),
  ) as Partial<Record<ManagedNpmPackageId, ManagedNpmPackageStatus>>;
  const unavailableRequirements: ManagedCliRequirementsStatus = {
    status: 'unavailable',
    reason: 'file-missing',
    message: 'agent-cli-metadata.json is missing from the Server package.',
    path: '/server/agent-cli-metadata.json',
  };

  it('keeps presentation rows and leaves install specs empty while unavailable', () => {
    const definitions = buildUnavailableManagedNpmPackageDefinitions();
    const codex = definitions.find((item) => item.id === 'codex');
    const hagi = definitions.find((item) => item.id === 'hagi-cli');

    assert.equal(codex?.requirementsAvailable, false);
    assert.equal(codex?.installSpec, '');
    assert.equal(codex?.requiredVersionRange, undefined);
    assert.equal(hagi?.required, true);
    assert.equal(hagi?.requirementsAvailable, false);
    assert.equal(unavailableDefinitions.length, managedNpmPackages.length);
  });

  it('blocks readiness for required tools with the metadata reason, not a version mismatch', () => {
    const summary = evaluateDependencyReadiness(
      createSnapshot(unknownStatuses, {}, {}, unavailableRequirements, unavailableDefinitions),
      [],
    );

    assert.equal(summary.requirementsAvailable, false);
    assert.equal(summary.requiredReady, false);
    assert.equal(summary.ready, false);
    const blocking = summary.blockingReasons.find((reason) => reason.code === 'server-metadata-unavailable');
    assert.equal(blocking?.message, 'Server package metadata unreadable');
    assert.deepEqual(blocking?.packageIds, ['openspec', 'skills', 'hagi-cli']);
    assert.equal(summary.blockingReasons.some((reason) => reason.code === 'required-packages-missing'), false);
  });

  it('never blocks on Agent CLI rows when metadata is unavailable, even with a selected Agent CLI', () => {
    const summary = evaluateDependencyReadiness(
      createSnapshot(unknownStatuses, {}, {}, unavailableRequirements, unavailableDefinitions),
      ['codex', 'claude-code'],
    );

    assert.equal(summary.agentCliReady, true);
    assert.equal(summary.blockingReasons.some((reason) => reason.code === 'agent-cli-not-installed'), false);
    assert.deepEqual(summary.blockingReasons.map((reason) => reason.code), ['server-metadata-unavailable']);
    assert.equal(summary.requiredReady, false);
  });

  it('reports unavailable rows as unknown rather than outdated', () => {
    const summary = evaluateDependencyReadiness(
      createSnapshot(unknownStatuses, {}, {}, unavailableRequirements, unavailableDefinitions),
      ['codex'],
    );

    assert.equal(summary.versionMismatchRequiredPackageIds.length, 0);
    assert.equal(summary.versionMismatchSelectedAgentCliPackageIds.length, 0);
    assert.equal(summary.requiredPackages.every((item) => item.status === 'unknown'), true);
  });

  it('treats a required package missing from the snapshot as unavailable instead of ready', () => {
    const summary = evaluateDependencyReadiness(
      createSnapshot({}, {}, {}, READY_REQUIREMENTS, managedNpmPackages.filter((item) => item.id !== 'skills')),
      ['codex'],
    );

    assert.equal(summary.missingRequiredPackageIds.includes('skills'), true);
    assert.equal(summary.requiredReady, false);
  });
});

function readyAgentCliRequirementsWith(
  id: string,
  overrides: { minimumVersion: string; recommendedVersion: string },
) {
  const requirements = readyAgentCliRequirements();
  if (requirements.status !== 'ready') {
    throw new Error('fixture must be ready');
  }
  const clis = requirements.clis.map((entry) => (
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
      : entry
  ));
  return { ...requirements, clis };
}

describe('tokscale optional developer tool from the metadata tools list', () => {
  function resolveTokscaleDefinition(): ManagedNpmPackageDefinition {
    const definition = managedNpmPackages.find((item) => item.id === 'tokscale');
    if (!definition) {
      throw new Error('tokscale definition missing from managed catalog');
    }

    return definition;
  }

  it('takes its install spec and versions from the tools entry, not from a Desktop pin', () => {
    const definition = resolveTokscaleDefinition();

    assert.equal(definition.packageName, '@tokscale/cli');
    assert.equal(definition.binName, 'tokscale');
    assert.equal(definition.category, 'developer-tool');
    assert.equal(definition.installSpec, '@tokscale/cli@4.23.1');
    assert.equal(definition.requiredVersionRange, '4.23.0');
    assert.equal(definition.recommendedVersion, '4.23.1');
    assert.equal(definition.required, false);
    assert.equal(definition.requirementsAvailable, true);
  });

  it('is in the optional set and never in the required or Agent CLI sets', () => {
    assert.equal(optionalManagedNpmPackages.some((item) => item.id === 'tokscale'), true);
    assert.equal(requiredManagedNpmPackages.some((item) => item.id === 'tokscale'), false);
    assert.equal(npmInstallableAgentCliPackages.some((item) => item.id === 'tokscale'), false);
    assert.equal(managedNpmPackages.some((item) => item.id === 'tokscale' && item.category === 'agent-cli'), false);
  });

  it('never blocks readiness when tokscale is not installed', () => {
    const summary = evaluateDependencyReadiness(createSnapshot({ tokscale: 'not-installed' }), ['codex']);

    assert.equal(summary.requiredReady, true);
    assert.equal(summary.agentCliReady, true);
    assert.equal(summary.ready, true);
    assert.equal(summary.missingRequiredPackageIds.includes('tokscale'), false);
    assert.equal(
      summary.optionalPackages.some((item) => item.id === 'tokscale' && item.status === 'not-installed'),
      true,
    );
  });

  it('is an unavailable row with no install action when the metadata has no tokscale entry', () => {
    const definitions = buildManagedNpmPackageDefinitions(readyAgentCliRequirements(seedAgentCliMetadataEntries, []));
    const definition = definitions.find((item) => item.id === 'tokscale');

    assert.ok(definition, 'tokscale row is still listed with presentation data');
    assert.equal(definition.requirementsAvailable, false);
    assert.equal(definition.installSpec, '');
    assert.equal(definition.packageName, '@tokscale/cli');
    assert.equal(definition.category, 'developer-tool');
    assert.equal(definition.required, false);
  });
});
