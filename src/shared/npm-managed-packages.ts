import { coerce, gte, satisfies, valid, validRange } from 'semver';
import type { AgentCliId } from '../types/agent-cli-catalog.js';
import type {
  AgentCliMetadataEntry,
  AgentCliMetadataInstallerPlatform,
  AgentCliMetadataReadResult,
} from '../types/agent-cli-metadata.js';
import type {
  ManagedExternalCliMetadata,
  ManagedNpmPackageCategory,
  ManagedNpmPackageDefinition,
  ManagedNpmPackageId,
  ManagedNpmPackageStatusSnapshot,
  DependencyManagementSnapshot,
  DependencyReadinessPackageSummary,
  DependencyReadinessSummary,
} from '../types/dependency-management.js';
import {
  runtimeManagedPackageManifestPackages,
  type RuntimeManagedPackageManifestEntry,
} from './generated/managed-package-manifest.js';

/**
 * Desktop presentation data for the managed npm packages.
 *
 * Install specs, minimum and recommended versions, installers and website links for the required
 * tools (OpenSpec, Skills, HAGI CLI) and the Agent CLIs are NOT stored here. They come from
 * `agent-cli-metadata.json` in the installed Server package (see `buildManagedNpmPackageDefinitions`).
 * `packageName` and `binName` are identity used to display a row while the metadata is unavailable.
 */
export interface ManagedNpmPackagePresentation {
  id: ManagedNpmPackageId;
  /** Entry id in `agent-cli-metadata.json`. Absent for packages outside the Server metadata scope. */
  metadataId?: string;
  packageName: string;
  binName: string;
  displayName: string;
  descriptionKey: string;
  category: ManagedNpmPackageCategory;
  agentCliId?: AgentCliId;
  /** Grouping: required tools are the "Required tools" group. */
  required?: boolean;
  /** External CLIs are probed through their installed executable instead of an npm package.json. */
  externalVersionProbe?: string[];
}

export const managedNpmPackagePresentations: readonly ManagedNpmPackagePresentation[] = [
  {
    id: 'openspec',
    metadataId: 'openspec',
    packageName: '@fission-ai/openspec',
    binName: 'openspec',
    displayName: 'OpenSpec',
    descriptionKey: 'dependencyManagement.packages.openspec.description',
    category: 'workflow',
    required: true,
  },
  {
    id: 'skills',
    metadataId: 'skills',
    packageName: 'skills',
    binName: 'skills',
    displayName: 'Skills',
    descriptionKey: 'dependencyManagement.packages.skills.description',
    category: 'workflow',
    required: true,
  },
  {
    id: 'hagi-cli',
    metadataId: 'hagi-cli',
    packageName: '@hagicode/cli',
    binName: 'hagi',
    displayName: 'HAGI CLI',
    descriptionKey: 'dependencyManagement.packages.hagiCli.description',
    category: 'workflow',
    required: true,
  },
  {
    id: 'claude-code',
    metadataId: 'claude-code',
    packageName: '@anthropic-ai/claude-code',
    binName: 'claude',
    displayName: 'Claude Code',
    descriptionKey: 'dependencyManagement.packages.claudeCode.description',
    category: 'agent-cli',
    agentCliId: 'claude-code',
  },
  {
    id: 'codex',
    metadataId: 'codex',
    packageName: '@openai/codex',
    binName: 'codex',
    displayName: 'Codex',
    descriptionKey: 'dependencyManagement.packages.codex.description',
    category: 'agent-cli',
    agentCliId: 'codex',
  },
  {
    id: 'pi',
    metadataId: 'pi',
    packageName: '@earendil-works/pi-coding-agent',
    binName: 'pi',
    displayName: 'PI',
    descriptionKey: 'dependencyManagement.packages.pi.description',
    category: 'agent-cli',
    agentCliId: 'pi',
  },
  {
    id: 'github-copilot',
    metadataId: 'copilot',
    packageName: '@github/copilot',
    binName: 'copilot',
    displayName: 'GitHub Copilot',
    descriptionKey: 'dependencyManagement.packages.githubCopilot.description',
    category: 'agent-cli',
    agentCliId: 'copilot',
  },
  {
    id: 'codebuddy',
    metadataId: 'codebuddy',
    packageName: '@tencent-ai/codebuddy-code',
    binName: 'codebuddy',
    displayName: 'CodeBuddy',
    descriptionKey: 'dependencyManagement.packages.codebuddy.description',
    category: 'agent-cli',
    agentCliId: 'codebuddy',
  },
  {
    id: 'opencode',
    metadataId: 'opencode',
    packageName: '@opencode/cli',
    binName: 'opencode',
    displayName: 'OpenCode',
    descriptionKey: 'dependencyManagement.packages.opencode.description',
    category: 'agent-cli',
    agentCliId: 'opencode',
  },
  {
    id: 'qoder',
    metadataId: 'qoder',
    packageName: '@qoder-ai/qodercli',
    binName: 'qodercli',
    displayName: 'QoderCLI',
    descriptionKey: 'dependencyManagement.packages.qoder.description',
    category: 'agent-cli',
    agentCliId: 'qoder',
  },
  {
    id: 'gemini',
    metadataId: 'gemini',
    packageName: '@google/gemini-cli',
    binName: 'gemini',
    displayName: 'Gemini',
    descriptionKey: 'dependencyManagement.packages.gemini.description',
    category: 'agent-cli',
    agentCliId: 'gemini',
  },
  {
    id: 'oh-my-pi',
    metadataId: 'omp',
    packageName: '@oh-my-pi/pi-coding-agent',
    binName: 'omp',
    displayName: 'Oh My Pi',
    descriptionKey: 'dependencyManagement.packages.ohMyPi.description',
    category: 'agent-cli',
    agentCliId: 'pi',
    externalVersionProbe: ['--version'],
  },
  {
    // Optional developer tool: listed in the metadata "tools" list, never in "clis", never required.
    id: 'tokscale',
    metadataId: 'tokscale',
    packageName: '@tokscale/cli',
    binName: 'tokscale',
    displayName: 'Tokscale',
    descriptionKey: 'dependencyManagement.packages.tokscale.description',
    category: 'developer-tool',
  },
];

type ManagedNpmPackageStaticDefinition = Omit<
  ManagedNpmPackageDefinition,
  'installSpec' | 'requiredVersionRange' | 'requirementsAvailable'
> & {
  installSpec: string;
  installArgs?: string[];
  requiredVersionRange?: string;
};

/**
 * Packages outside the Server metadata scope. They keep Desktop-owned definitions (Impeccable is an
 * optional developer tool and stays as it was).
 */
const staticManagedNpmPackages = [
  {
    id: 'impeccable',
    packageName: 'impeccable',
    displayName: 'Impeccable',
    descriptionKey: 'dependencyManagement.packages.impeccable.description',
    binName: 'impeccable',
    installSpec: 'impeccable',
    category: 'developer-tool',
  },
] as const satisfies readonly ManagedNpmPackageStaticDefinition[];

function buildInstallSpecFromManifest(
  packageName: string,
  override: RuntimeManagedPackageManifestEntry,
): string {
  const target = override.target?.trim();
  if (!target) {
    return packageName;
  }

  if (target.startsWith('@') || /[@/:]/.test(target)) {
    return target;
  }

  return `${packageName}@${target}`;
}

function applyRuntimeManagedPackageOverride(
  definition: ManagedNpmPackageStaticDefinition,
): ManagedNpmPackageDefinition {
  const override = runtimeManagedPackageManifestPackages[definition.packageName];
  const base: ManagedNpmPackageDefinition = {
    ...definition,
    installSpec: definition.installSpec,
    requirementsAvailable: true,
  };
  if (!override) {
    return base;
  }

  return {
    ...base,
    installSpec: buildInstallSpecFromManifest(definition.packageName, override),
    installArgs: override.installArgs,
    requiredVersionRange: override.version,
  };
}

/** Requirements used when no Server metadata is available; the in-scope rows keep presentation only. */
const UNAVAILABLE_REQUIREMENTS: AgentCliMetadataReadResult = {
  status: 'unavailable',
  path: null,
  reason: 'no-server-package',
  message: 'No Server package is installed, so Agent CLI metadata cannot be read.',
};

function buildInstallers(
  installers: Partial<Record<AgentCliMetadataInstallerPlatform, { command: string; args: string[] }>>,
): ManagedExternalCliMetadata['installers'] {
  const mapped: ManagedExternalCliMetadata['installers'] = {};
  for (const platform of ['darwin', 'linux', 'win32'] as const) {
    const installer = installers[platform];
    if (installer) {
      mapped[platform] = { command: installer.command, args: [...installer.args], shell: false };
    }
  }
  return mapped;
}

function buildScopedDefinition(
  presentation: ManagedNpmPackagePresentation,
  requirements: AgentCliMetadataReadResult,
): ManagedNpmPackageDefinition {
  const unavailable: ManagedNpmPackageDefinition = {
    id: presentation.id,
    packageName: presentation.packageName,
    displayName: presentation.displayName,
    descriptionKey: presentation.descriptionKey,
    binName: presentation.binName,
    installSpec: '',
    category: presentation.category,
    ...(presentation.agentCliId ? { agentCliId: presentation.agentCliId } : {}),
    required: presentation.required === true,
    requirementsAvailable: false,
  };

  if (requirements.status !== 'ready' || !presentation.metadataId) {
    return unavailable;
  }

  // Agent CLIs and required tools are in "clis"; optional developer tools are in "tools" (searched after "clis").
  const entry: AgentCliMetadataEntry | undefined =
    requirements.clis.find((item) => item.id === presentation.metadataId)
    ?? requirements.tools.find((item) => item.id === presentation.metadataId);
  if (!entry) {
    return unavailable;
  }

  const base: ManagedNpmPackageDefinition = {
    ...unavailable,
    packageName: entry.packageName,
    binName: entry.binName,
    required: entry.required,
    requiredVersionRange: entry.minimumVersion,
    recommendedVersion: entry.recommendedVersion,
    website: { homepage: entry.website.homepage, docs: entry.website.docs },
    requirementsAvailable: true,
  };

  if (entry.install.kind === 'npm') {
    return {
      ...base,
      installSpec: entry.install.spec,
      ...(entry.install.args.length > 0 ? { installArgs: [...entry.install.args] } : {}),
    };
  }

  // Installer entries run only after an explicit user action (see the install actions in the renderer).
  return {
    ...base,
    installSpec: entry.packageName,
    ...(presentation.externalVersionProbe
      ? {
        externalCli: {
          installers: buildInstallers(entry.install.installers),
          versionProbe: [...presentation.externalVersionProbe],
        },
      }
      : {}),
  };
}

/**
 * Builds every managed npm package definition for a snapshot. In-scope packages take their install
 * spec, versions, installers and links from the Server metadata; while it is unavailable they carry
 * presentation data only, with `requirementsAvailable: false`.
 */
export function buildManagedNpmPackageDefinitions(
  requirements: AgentCliMetadataReadResult,
): readonly ManagedNpmPackageDefinition[] {
  const scoped = managedNpmPackagePresentations.map((presentation) =>
    buildScopedDefinition(presentation, requirements),
  );
  const staticDefinitions = staticManagedNpmPackages.map((definition) =>
    applyRuntimeManagedPackageOverride(definition as ManagedNpmPackageStaticDefinition),
  );
  return [...scoped, ...staticDefinitions];
}

/** Definitions without Server metadata; used where no snapshot is available. */
export function buildUnavailableManagedNpmPackageDefinitions(): readonly ManagedNpmPackageDefinition[] {
  return buildManagedNpmPackageDefinitions(UNAVAILABLE_REQUIREMENTS);
}

const npmInstallableAgentCliPresentations = managedNpmPackagePresentations.filter(
  (presentation) => presentation.category === 'agent-cli' && Boolean(presentation.agentCliId),
);

/** Ids of the Agent CLIs that Desktop can install through npm (presentation data only). */
export const npmInstallableAgentCliPackageIds: readonly ManagedNpmPackageId[] = npmInstallableAgentCliPresentations.map(
  (presentation) => presentation.id,
);

export function isManagedNpmPackageId(id: string): id is ManagedNpmPackageId {
  return managedNpmPackagePresentations.some((presentation) => presentation.id === id)
    || staticManagedNpmPackages.some((definition) => definition.id === id);
}

export function findManagedNpmPackage(
  definitions: readonly ManagedNpmPackageDefinition[],
  id: string,
): ManagedNpmPackageDefinition | null {
  return definitions.find((definition) => definition.id === id) ?? null;
}

export function findManagedPackageStatus(
  snapshot: DependencyManagementSnapshot,
  packageId: ManagedNpmPackageId,
): ManagedNpmPackageStatusSnapshot | null {
  return snapshot.packages.find((item) => item.id === packageId) ?? null;
}

export function isNpmInstallableAgentCliPackageId(id: string): id is ManagedNpmPackageId {
  return npmInstallableAgentCliPackageIds.includes(id as ManagedNpmPackageId);
}

export function getSupportedSelectedAgentCliPackageIds(selectedIds: readonly string[]): ManagedNpmPackageId[] {
  const seen = new Set<ManagedNpmPackageId>();
  const supportedIds: ManagedNpmPackageId[] = [];

  for (const id of selectedIds) {
    if (!isNpmInstallableAgentCliPackageId(id) || seen.has(id)) {
      continue;
    }

    seen.add(id);
    supportedIds.push(id);
  }

  return supportedIds;
}

function getManagedPackageAuthoredVersionSelector(
  definition: ManagedNpmPackageDefinition,
): string | null {
  if (definition.requiredVersionRange) {
    return definition.requiredVersionRange;
  }

  const installSpec = definition.installSpec.trim();
  const scopedTargetPrefix = `${definition.packageName}@`;

  if (installSpec === definition.packageName || !installSpec.startsWith(scopedTargetPrefix)) {
    return null;
  }

  return installSpec.slice(scopedTargetPrefix.length).trim() || null;
}

export function getManagedPackageRequiredVersionRange(
  definition: ManagedNpmPackageDefinition,
): string | null {
  const authoredSelector = getManagedPackageAuthoredVersionSelector(definition);
  if (!authoredSelector) {
    return null;
  }

  return validRange(authoredSelector, { includePrerelease: true }) ?? null;
}

export function getManagedPackageInstallArgs(
  definition: ManagedNpmPackageDefinition,
  registryUrl?: string | null,
): string[] {
  return [
    'install',
    '-g',
    ...(definition.installArgs ?? []),
    ...(registryUrl ? ['--registry', registryUrl] : []),
    definition.installSpec,
  ];
}

export function buildManagedPackageGlobalInstallCommand(
  definition: ManagedNpmPackageDefinition,
  registryUrl?: string | null,
): string {
  return `npm ${getManagedPackageInstallArgs(definition, registryUrl).join(' ')}`;
}

export function isManagedPackageVersionSatisfied(
  definition: ManagedNpmPackageDefinition,
  installedVersion: string | null | undefined,
): boolean {
  const requiredVersionRange = getManagedPackageRequiredVersionRange(definition);
  if (!requiredVersionRange) {
    return true;
  }

  if (!installedVersion) {
    return false;
  }

  // Prefer the raw version when it is a valid semver string (preserves prerelease identifiers).
  // Fall back to coerce only for non-standard version strings that need normalisation.
  const normalizedVersion = valid(installedVersion) ?? coerce(installedVersion)?.version;
  if (!normalizedVersion) {
    return false;
  }

  // Test the authored selector: validRange turns `=1.3.1` into `1.3.1`, which would wrongly read as a minimum.
  const authoredSelector = getManagedPackageAuthoredVersionSelector(definition);
  const pinnedVersion = authoredSelector ? valid(authoredSelector) : null;
  return pinnedVersion
    ? gte(normalizedVersion, pinnedVersion)
    : satisfies(normalizedVersion, requiredVersionRange, { includePrerelease: true });
}

function toReadinessPackageSummary(
  definition: ManagedNpmPackageDefinition,
  snapshot: DependencyManagementSnapshot,
): DependencyReadinessPackageSummary {
  const statusSnapshot = findManagedPackageStatus(snapshot, definition.id);
  const effectiveDefinition = statusSnapshot?.definition ?? definition;
  const installedVersion = statusSnapshot?.version ?? null;
  const requiredVersionRange = getManagedPackageRequiredVersionRange(effectiveDefinition);
  const versionSatisfied = effectiveDefinition.externalCli
    ? statusSnapshot?.status === 'installed' && Boolean(statusSnapshot.executablePath) && Boolean(installedVersion)
    : isManagedPackageVersionSatisfied(effectiveDefinition, installedVersion);

  return {
    id: definition.id,
    definition: effectiveDefinition,
    status: statusSnapshot?.status ?? 'unknown',
    installedVersion,
    installSpec: effectiveDefinition.installSpec,
    requiredVersionRange,
    versionSatisfied,
    packageName: effectiveDefinition.packageName,
    message: statusSnapshot?.message,
  };
}

/**
 * Definitions to evaluate: the snapshot's own definitions. A presentation entry missing from the
 * snapshot is evaluated as an unavailable row, so it can never count as ready.
 */
function resolveReadinessDefinitions(snapshot: DependencyManagementSnapshot): ManagedNpmPackageDefinition[] {
  const fallbacks = new Map(
    buildUnavailableManagedNpmPackageDefinitions().map((definition) => [definition.id, definition]),
  );
  const fromSnapshot = new Map(snapshot.packages.map((item) => [item.id, item.definition]));
  const ids = [
    ...snapshot.packages.map((item) => item.id),
    ...Array.from(fallbacks.keys()).filter((id) => !fromSnapshot.has(id)),
  ];
  return ids.map((id) => fromSnapshot.get(id) ?? fallbacks.get(id)!);
}

export function evaluateDependencyReadiness(
  snapshot: DependencyManagementSnapshot,
  selectedAgentCliPackageIds: readonly string[],
  selectedDeveloperToolPackageIds: readonly string[] = [],
): DependencyReadinessSummary {
  const requirementsAvailable = snapshot.requirements.status === 'ready';
  const definitions = resolveReadinessDefinitions(snapshot);
  const isRequiredDefinition = (definition: ManagedNpmPackageDefinition) => definition.required === true;
  const requiredPackages = definitions
    .filter(isRequiredDefinition)
    .map((definition) => toReadinessPackageSummary(definition, snapshot));
  const optionalPackages = definitions
    .filter((definition) => !isRequiredDefinition(definition) && definition.category !== 'agent-cli')
    .map((definition) => toReadinessPackageSummary(definition, snapshot));
  const agentCliPackages = definitions
    .filter((definition) => definition.category === 'agent-cli' && Boolean(definition.agentCliId))
    .map((definition) => toReadinessPackageSummary(definition, snapshot));
  const selectedSupportedIds = getSupportedSelectedAgentCliPackageIds(selectedAgentCliPackageIds);
  const selectedSupportedSet = new Set(selectedSupportedIds);
  const selectedDeveloperToolIds = selectedDeveloperToolPackageIds.filter(
    (id): id is ManagedNpmPackageId => optionalPackages.some((item) => item.id === id && Boolean(item.definition.externalCli)),
  );
  const missingSelectedDeveloperToolPackageIds = selectedDeveloperToolIds.filter((id) => {
    const item = optionalPackages.find((candidate) => candidate.id === id);
    return item?.status !== 'installed' || !item.versionSatisfied;
  });
  const agentCliPackageById = new Map(agentCliPackages.map((item) => [item.id, item]));
  const installedSelectedAgentCliPackageIds = selectedSupportedIds.filter(
    (id) => agentCliPackageById.get(id)?.status === 'installed',
  );
  const satisfiedSelectedAgentCliPackageIds = selectedSupportedIds.filter((id) => {
    const item = agentCliPackageById.get(id);
    return item?.status === 'installed' && item.versionSatisfied;
  });
  const missingRequiredPackageIds = requiredPackages
    .filter((item) => item.status !== 'installed')
    .map((item) => item.id);
  const versionMismatchRequiredPackageIds = requiredPackages
    .filter((item) => item.status === 'installed' && !item.versionSatisfied)
    .map((item) => item.id);
  const unsatisfiedRequiredPackageIds = Array.from(new Set([
    ...missingRequiredPackageIds,
    ...versionMismatchRequiredPackageIds,
  ]));
  // Without metadata the required tools cannot be checked against a version, so they block as a whole.
  const requiredReady = requirementsAvailable && unsatisfiedRequiredPackageIds.length === 0;
  const missingSelectedAgentCliPackageIds = agentCliPackages
    .filter((item) => selectedSupportedSet.has(item.id) && item.status !== 'installed')
    .map((item) => item.id);
  const versionMismatchSelectedAgentCliPackageIds = agentCliPackages
    .filter((item) => selectedSupportedSet.has(item.id) && item.status === 'installed' && !item.versionSatisfied)
    .map((item) => item.id);
  const unsatisfiedSelectedAgentCliPackageIds = Array.from(new Set([
    ...missingSelectedAgentCliPackageIds,
    ...versionMismatchSelectedAgentCliPackageIds,
  ]));
  const ignoredSelectedAgentCliPackageIds = selectedAgentCliPackageIds.filter(
    (id) => !isNpmInstallableAgentCliPackageId(id),
  );
  // Agent CLIs are optional: while metadata is unavailable they never block.
  const agentCliReady = selectedAgentCliPackageIds.length === 0
    || !requirementsAvailable
    || (selectedSupportedIds.length > 0 && satisfiedSelectedAgentCliPackageIds.length > 0);
  const blockingReasons: DependencyReadinessSummary['blockingReasons'] = [];

  if (!snapshot.environment.available) {
    blockingReasons.push({
      code: 'environment-unavailable',
      message: snapshot.environment.error ?? 'Desktop managed Node/npm environment is unavailable.',
    });
  }

  if (!requirementsAvailable) {
    blockingReasons.push({
      code: 'server-metadata-unavailable',
      message: 'Server package metadata unreadable',
      packageIds: requiredPackages.map((item) => item.id),
    });
  } else if (!requiredReady) {
    blockingReasons.push({
      code: 'required-packages-missing',
      message: 'Required managed npm packages are missing, outdated, or unknown.',
      packageIds: unsatisfiedRequiredPackageIds,
    });
  }

  if (selectedAgentCliPackageIds.length > 0 && selectedSupportedIds.length === 0) {
    blockingReasons.push({
      code: 'agent-cli-not-selected',
      message: 'No selected Agent CLI is supported by Desktop.',
    });
  } else if (requirementsAvailable && selectedSupportedIds.length > 0 && !agentCliReady) {
    blockingReasons.push({
      code: 'agent-cli-not-installed',
      message: 'At least one selected Agent CLI package must be installed at a supported version in the Desktop managed npm environment.',
      packageIds: unsatisfiedSelectedAgentCliPackageIds,
    });
  }
  if (missingSelectedDeveloperToolPackageIds.length > 0) {
    blockingReasons.push({
      code: 'external-cli-not-ready',
      message: 'Selected developer tools must be installed and pass executable validation.',
      packageIds: missingSelectedDeveloperToolPackageIds,
    });
  }

  return {
    environmentAvailable: snapshot.environment.available,
    requirementsAvailable,
    requiredReady,
    agentCliReady,
    ready: snapshot.environment.available && requiredReady && agentCliReady && missingSelectedDeveloperToolPackageIds.length === 0,
    requiredPackages,
    optionalPackages,
    agentCliPackages,
    missingRequiredPackageIds,
    versionMismatchRequiredPackageIds,
    missingSelectedAgentCliPackageIds,
    versionMismatchSelectedAgentCliPackageIds,
    selectedAgentCliPackageIds: selectedSupportedIds,
    installedSelectedAgentCliPackageIds,
    ignoredSelectedAgentCliPackageIds,
    selectedDeveloperToolPackageIds: selectedDeveloperToolIds,
    missingSelectedDeveloperToolPackageIds,
    blockingReasons,
  };
}
