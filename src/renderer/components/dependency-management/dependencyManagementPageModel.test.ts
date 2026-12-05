import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildBatchInstallCommand,
  filterBatchDefinitions,
  getManagedPackageDisplayStatus,
  getPackageWebsiteLinks,
  getRequirementsUnavailableNoticeKey,
  isManagedPackageOutdated,
  isPackageSelectable,
  shouldShowExistingNpmHagiNotice,
  splitManagedPackageGroups,
} from './dependencyManagementPageModel.js';
import type {
  ManagedNpmPackageDefinition,
  ManagedNpmPackageStatusSnapshot,
} from '../../../types/dependency-management.js';

const definitions: ManagedNpmPackageDefinition[] = [
  {
    id: 'openspec',
    packageName: '@fission-ai/openspec',
    displayName: 'OpenSpec',
    descriptionKey: 'dependencyManagement.packages.openspec.description',
    binName: 'openspec',
    installSpec: '@fission-ai/openspec',
    category: 'workflow',
    required: true,
    requirementsAvailable: true,
  },
  {
    id: 'pi',
    packageName: '@earendil-works/pi-coding-agent',
    displayName: 'PI',
    descriptionKey: 'dependencyManagement.packages.pi.description',
    binName: 'pi',
    installSpec: '@earendil-works/pi-coding-agent@0.78.1',
    installArgs: ['--ignore-scripts'],
    category: 'agent-cli',
    agentCliId: 'pi',
    requirementsAvailable: true,
  },
];

describe('buildBatchInstallCommand', () => {
  it('creates one registry-aware install command per definition', () => {
    assert.equal(
      buildBatchInstallCommand(definitions, 'https://registry.example.test/'),
      [
        'npm install -g --registry https://registry.example.test/ @fission-ai/openspec',
        'npm install -g --ignore-scripts --registry https://registry.example.test/ @earendil-works/pi-coding-agent@0.78.1',
      ].join(' && \\\n'),
    );
  });

  it('uses Windows command continuation syntax', () => {
    assert.match(buildBatchInstallCommand(definitions, null, 'win32'), /openspec\s+&& \^\n/);
  });

  it('generates Windows PowerShell 5.1 commands with quoted arguments and failure guards', () => {
    const command = buildBatchInstallCommand(
      definitions,
      "https://registry.example.test/with'quote",
      'win32',
      'powershell',
    );

    assert.equal(command.split('\n').length, definitions.length * 2);
    assert.match(command, /npm 'install' '-g' '--registry' 'https:\/\/registry\.example\.test\/with''quote' '@fission-ai\/openspec'/);
    assert.equal((command.match(/if \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}/gu) ?? []).length, definitions.length);
    assert.doesNotMatch(command, /&&/u);
  });

  it('keeps non-Windows output unchanged even if PowerShell is selected', () => {
    assert.equal(
      buildBatchInstallCommand(definitions, null, 'linux', 'powershell'),
      [
        'npm install -g @fission-ai/openspec',
        'npm install -g --ignore-scripts @earendil-works/pi-coding-agent@0.78.1',
      ].join(' && \\\n'),
    );
  });
});

describe('buildBatchInstallCommand for installer-kind CLIs', () => {
  const ohMyPi: ManagedNpmPackageDefinition = {
    id: 'oh-my-pi',
    packageName: '@oh-my-pi/pi-coding-agent',
    displayName: 'Oh My Pi',
    descriptionKey: 'dependencyManagement.packages.ohMyPi.description',
    binName: 'omp',
    installSpec: '@oh-my-pi/pi-coding-agent',
    category: 'agent-cli',
    agentCliId: 'pi',
    requirementsAvailable: true,
    externalCli: {
      installers: {
        darwin: { command: 'sh', args: ['-c', 'curl -fsSL https://omp.sh/install | sh'], shell: false },
        linux: { command: 'sh', args: ['-c', 'curl -fsSL https://omp.sh/install | sh'], shell: false },
        win32: {
          command: 'powershell.exe',
          args: ['-NoProfile', '-NonInteractive', '-Command', 'irm https://omp.sh/install.ps1 | iex'],
          shell: false,
        },
      },
      versionProbe: ['--version'],
    },
  };
  const openspec = definitions[0];

  it('emits the sh -c installer pipeline on linux instead of the npm line', () => {
    assert.equal(
      buildBatchInstallCommand([ohMyPi], null, 'linux'),
      "sh -c 'curl -fsSL https://omp.sh/install | sh'",
    );
  });

  it('emits the sh -c installer pipeline on darwin', () => {
    assert.equal(
      buildBatchInstallCommand([ohMyPi], 'https://registry.example.test/', 'darwin'),
      "sh -c 'curl -fsSL https://omp.sh/install | sh'",
    );
  });

  it('emits the powershell.exe installer line on win32 with cmd quoting', () => {
    assert.equal(
      buildBatchInstallCommand([ohMyPi], null, 'win32'),
      'powershell.exe -NoProfile -NonInteractive -Command "irm https://omp.sh/install.ps1 | iex"',
    );
  });

  it('emits the powershell.exe installer line on win32 in PowerShell with a failure guard', () => {
    const command = buildBatchInstallCommand([ohMyPi], null, 'win32', 'powershell');

    assert.equal(
      command,
      [
        "powershell.exe '-NoProfile' '-NonInteractive' '-Command' 'irm https://omp.sh/install.ps1 | iex'",
        'if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
      ].join('\n'),
    );
  });

  it('keeps the npm line for a package without an installer and mixes both kinds in one copy', () => {
    assert.equal(
      buildBatchInstallCommand([openspec], null, 'linux'),
      'npm install -g @fission-ai/openspec',
    );
    assert.equal(
      buildBatchInstallCommand([ohMyPi, openspec], null, 'linux'),
      [
        "sh -c 'curl -fsSL https://omp.sh/install | sh'",
        'npm install -g @fission-ai/openspec',
      ].join(' && \\\n'),
    );
  });
});

describe('managed package outdated status against a pinned minimum', () => {
  const pinnedOpenspec: ManagedNpmPackageDefinition = {
    ...definitions[0],
    installSpec: '@fission-ai/openspec@1.3.1',
    requiredVersionRange: '1.3.1',
  };

  function createInstalledOpenspecStatus(version: string): ManagedNpmPackageStatusSnapshot {
    return {
      id: 'openspec',
      definition: pinnedOpenspec,
      status: 'installed',
      version,
      packageRoot: '/managed/openspec',
      executablePath: '/managed/bin/openspec',
    };
  }

  it('does not mark a version above the pinned minimum as outdated', () => {
    const item = createInstalledOpenspecStatus('1.13.2');

    assert.equal(isManagedPackageOutdated(item), false);
    assert.equal(getManagedPackageDisplayStatus(item), 'installed');
  });

  it('marks a version below the pinned minimum as outdated', () => {
    const item = createInstalledOpenspecStatus('1.3.0');

    assert.equal(isManagedPackageOutdated(item), true);
    assert.equal(getManagedPackageDisplayStatus(item), 'outdated');
  });
});

function statusOf(definition: ManagedNpmPackageDefinition): ManagedNpmPackageStatusSnapshot {
  return {
    id: definition.id,
    definition,
    status: 'unknown',
    version: null,
    packageRoot: null,
    executablePath: null,
  };
}

describe('requirements unavailable state', () => {
  const unavailableRequired: ManagedNpmPackageDefinition = {
    ...definitions[0],
    installSpec: '',
    requirementsAvailable: false,
  };
  const unavailableAgent: ManagedNpmPackageDefinition = {
    ...definitions[1],
    installSpec: '',
    requirementsAvailable: false,
  };

  it('blocks selection only for packages whose metadata is unavailable', () => {
    assert.equal(isPackageSelectable(statusOf(unavailableRequired)), false);
    assert.equal(isPackageSelectable(statusOf(definitions[0])), true);
  });

  it('explains the blocked row with the required-tool or optional-tool note', () => {
    assert.equal(getRequirementsUnavailableNoticeKey(unavailableRequired), 'dependencyManagement.requirements.requiredUnavailable');
    assert.equal(getRequirementsUnavailableNoticeKey(unavailableAgent), 'dependencyManagement.requirements.optionalUnavailable');
  });

  it('keeps unavailable definitions out of the batch command', () => {
    const filtered = filterBatchDefinitions([definitions[0], unavailableRequired, definitions[1], unavailableAgent]);
    assert.deepEqual(filtered.map((definition) => definition.id), ['openspec', 'pi']);
  });
});

describe('managed package links and grouping', () => {
  it('offers only https links and drops a docs link that repeats the homepage', () => {
    const links = getPackageWebsiteLinks({
      ...definitions[1],
      website: { homepage: 'https://example.test/', docs: 'https://example.test/' },
    });
    assert.deepEqual(links, [{ kind: 'homepage', url: 'https://example.test/' }]);

    const mixed = getPackageWebsiteLinks({
      ...definitions[1],
      website: { homepage: 'http://insecure.test/', docs: 'https://example.test/docs' },
    });
    assert.deepEqual(mixed, [{ kind: 'docs', url: 'https://example.test/docs' }]);
  });

  it('splits required tools, base dependencies and optional Agent CLIs', () => {
    const developerTool = statusOf({
      ...definitions[0],
      id: 'impeccable',
      packageName: 'impeccable',
      displayName: 'Impeccable',
      required: false,
      category: 'developer-tool',
    });
    const groups = splitManagedPackageGroups([statusOf(definitions[0]), developerTool, statusOf(definitions[1])]);
    assert.deepEqual(groups.requiredPackages.map((item) => item.id), ['openspec']);
    assert.deepEqual(groups.basePackages.map((item) => item.id), ['impeccable']);
    assert.deepEqual(groups.agentCliPackages.map((item) => item.id), ['pi']);
  });
});

describe('tokscale in the dependency management page model', () => {
  const tokscale: ManagedNpmPackageDefinition = {
    id: 'tokscale',
    packageName: '@tokscale/cli',
    displayName: 'Tokscale',
    descriptionKey: 'dependencyManagement.packages.tokscale.description',
    binName: 'tokscale',
    installSpec: '@tokscale/cli@4.23.1',
    requiredVersionRange: '4.23.0',
    recommendedVersion: '4.23.1',
    category: 'developer-tool',
    required: false,
    requirementsAvailable: true,
  };

  it('lands in the base developer-tool group and never in the required or Agent CLI groups', () => {
    const groups = splitManagedPackageGroups([statusOf(definitions[0]), statusOf(tokscale), statusOf(definitions[1])]);
    assert.deepEqual(groups.basePackages.map((item) => item.id), ['tokscale']);
    assert.deepEqual(groups.requiredPackages.map((item) => item.id), ['openspec']);
    assert.deepEqual(groups.agentCliPackages.map((item) => item.id), ['pi']);
  });

  it('is selectable when its metadata is available and blocked when the metadata has no tokscale entry', () => {
    assert.equal(isPackageSelectable(statusOf(tokscale)), true);
    assert.equal(isPackageSelectable(statusOf({ ...tokscale, installSpec: '', requirementsAvailable: false })), false);
  });
});

describe('existing npm hagi notice', () => {
  it('is shown when an npm-installed hagi was detected', () => {
    assert.equal(shouldShowExistingNpmHagiNotice({ existingNpmHagi: { packageRoot: '/usr/lib/node_modules/@hagicode/cli' } }), true);
  });

  it('is not shown when no npm-installed hagi is detected, whether the field is null or absent', () => {
    assert.equal(shouldShowExistingNpmHagiNotice({ existingNpmHagi: null }), false);
    assert.equal(shouldShowExistingNpmHagiNotice({}), false);
    assert.equal(shouldShowExistingNpmHagiNotice(null), false);
    assert.equal(shouldShowExistingNpmHagiNotice(undefined), false);
  });
});
