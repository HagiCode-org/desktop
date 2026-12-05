import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildBatchInstallCommand,
  filterBatchDefinitions,
  getAbsentBundledToolIds,
  getManagedPackageDisplayStatus,
  getPackageWebsiteLinks,
  getRequirementsUnavailableNoticeKey,
  isManagedPackageOutdated,
  isPackageSelectable,
  isServerPackageInstalled,
  shouldShowExistingNpmHagiNotice,
  splitManagedPackageGroups,
} from './dependencyManagementPageModel.js';
import type {
  ManagedNpmPackageDefinition,
  ManagedNpmPackageStatusSnapshot,
} from '../../../types/dependency-management.js';

const definitions: ManagedNpmPackageDefinition[] = [
  {
    id: 'example-tool',
    packageName: '@example/tool',
    displayName: 'Example tool',
    descriptionKey: 'dependencyManagement.packages.tokscale.description',
    binName: 'example-tool',
    installSpec: '@example/tool',
    category: 'developer-tool',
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
        'npm install -g --registry https://registry.example.test/ @example/tool',
        'npm install -g --ignore-scripts --registry https://registry.example.test/ @earendil-works/pi-coding-agent@0.78.1',
      ].join(' && \\\n'),
    );
  });

  it('uses Windows command continuation syntax', () => {
    assert.match(buildBatchInstallCommand(definitions, null, 'win32'), /tool\s+&& \^\n/);
  });

  it('generates Windows PowerShell 5.1 commands with quoted arguments and failure guards', () => {
    const command = buildBatchInstallCommand(
      definitions,
      "https://registry.example.test/with'quote",
      'win32',
      'powershell',
    );

    assert.equal(command.split('\n').length, definitions.length * 2);
    assert.match(command, /npm 'install' '-g' '--registry' 'https:\/\/registry\.example\.test\/with''quote' '@example\/tool'/);
    assert.equal((command.match(/if \(\$LASTEXITCODE -ne 0\) \{ exit \$LASTEXITCODE \}/gu) ?? []).length, definitions.length);
    assert.doesNotMatch(command, /&&/u);
  });

  it('keeps non-Windows output unchanged even if PowerShell is selected', () => {
    assert.equal(
      buildBatchInstallCommand(definitions, null, 'linux', 'powershell'),
      [
        'npm install -g @example/tool',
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
  const exampleTool = definitions[0];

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
      buildBatchInstallCommand([exampleTool], null, 'linux'),
      'npm install -g @example/tool',
    );
    assert.equal(
      buildBatchInstallCommand([ohMyPi, exampleTool], null, 'linux'),
      [
        "sh -c 'curl -fsSL https://omp.sh/install | sh'",
        'npm install -g @example/tool',
      ].join(' && \\\n'),
    );
  });
});

describe('managed package outdated status against a pinned minimum', () => {
  const pinnedExampleTool: ManagedNpmPackageDefinition = {
    ...definitions[0],
    installSpec: '@example/tool@1.3.1',
    requiredVersionRange: '1.3.1',
  };

  function createInstalledExampleToolStatus(version: string): ManagedNpmPackageStatusSnapshot {
    return {
      id: 'example-tool',
      definition: pinnedExampleTool,
      status: 'installed',
      version,
      packageRoot: '/managed/example-tool',
      executablePath: '/managed/bin/example-tool',
    };
  }

  it('does not mark a version above the pinned minimum as outdated', () => {
    const item = createInstalledExampleToolStatus('1.13.2');

    assert.equal(isManagedPackageOutdated(item), false);
    assert.equal(getManagedPackageDisplayStatus(item), 'installed');
  });

  it('marks a version below the pinned minimum as outdated', () => {
    const item = createInstalledExampleToolStatus('1.3.0');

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
  const unavailableBase: ManagedNpmPackageDefinition = {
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
    assert.equal(isPackageSelectable(statusOf(unavailableBase)), false);
    assert.equal(isPackageSelectable(statusOf(definitions[0])), true);
  });

  it('explains every blocked row with the single unavailable-requirements note, with no required-tool variant', () => {
    assert.equal(getRequirementsUnavailableNoticeKey(unavailableBase), 'dependencyManagement.requirements.optionalUnavailable');
    assert.equal(getRequirementsUnavailableNoticeKey(unavailableAgent), 'dependencyManagement.requirements.optionalUnavailable');
  });

  it('keeps unavailable definitions out of the batch command', () => {
    const filtered = filterBatchDefinitions([definitions[0], unavailableBase, definitions[1], unavailableAgent]);
    assert.deepEqual(filtered.map((definition) => definition.id), ['example-tool', 'pi']);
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

  it('splits base dependencies and optional Agent CLIs, with no required group', () => {
    const developerTool = statusOf({
      ...definitions[0],
      id: 'impeccable',
      packageName: 'impeccable',
      displayName: 'Impeccable',
      category: 'developer-tool',
    });
    const groups = splitManagedPackageGroups([statusOf(definitions[0]), developerTool, statusOf(definitions[1])]);
    assert.equal('requiredPackages' in groups, false);
    assert.deepEqual(groups.basePackages.map((item) => item.id), ['example-tool', 'impeccable']);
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
    requirementsAvailable: true,
  };

  it('lands in the base developer-tool group and never in the Agent CLI group', () => {
    const groups = splitManagedPackageGroups([statusOf(definitions[0]), statusOf(tokscale), statusOf(definitions[1])]);
    assert.equal(groups.basePackages.some((item) => item.id === 'tokscale'), true);
    assert.equal('requiredPackages' in groups, false);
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

describe('bundled Server tools block helpers', () => {
  it('lists the bundled tool ids that the snapshot does not carry, in display order', () => {
    assert.deepEqual(getAbsentBundledToolIds([]), ['openspec', 'skills']);
    assert.deepEqual(
      getAbsentBundledToolIds([{ id: 'openspec', displayName: 'OpenSpec', version: '2.3.0' }]),
      ['skills'],
    );
    assert.deepEqual(
      getAbsentBundledToolIds([
        { id: 'skills', displayName: 'Skills', version: null },
        { id: 'openspec', displayName: 'OpenSpec', version: '2.3.0' },
      ]),
      [],
    );
  });

  it('treats a Server package as installed unless the metadata reader found no package root', () => {
    assert.equal(isServerPackageInstalled({ status: 'ready', path: '/server/agent-cli-metadata.json', clis: [], tools: [] }), true);
    assert.equal(
      isServerPackageInstalled({ status: 'unavailable', path: '/server/agent-cli-metadata.json', reason: 'file-missing', message: '' }),
      true,
    );
    assert.equal(
      isServerPackageInstalled({ status: 'unavailable', path: null, reason: 'no-server-package', message: '' }),
      false,
    );
  });
});
