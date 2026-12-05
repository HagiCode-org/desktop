import {
  getManagedPackageRequiredVersionRange,
  getManagedPackageInstallArgs,
  isManagedPackageVersionSatisfied,
} from '../../../shared/npm-managed-packages.js';
import {
  BUNDLED_SERVER_TOOL_IDS,
} from '../../../types/dependency-management.js';
import type {
  BundledServerToolId,
  BundledServerToolInfo,
  ExistingNpmHagiInstall,
  ManagedCliRequirementsStatus,
  ManagedNpmPackageDefinition,
  ManagedNpmPackageId,
  ManagedNpmPackageStatusSnapshot,
} from '../../../types/dependency-management.js';
import type { DependencyManagementRepairIntent } from '../../store/slices/viewSlice.js';

export type ManagedPackageDisplayStatus = ManagedNpmPackageStatusSnapshot['status'] | 'outdated';
export type BatchCommandShell = 'cmd' | 'powershell';

export function isBatchCommandShell(value: string): value is BatchCommandShell {
  return value === 'cmd' || value === 'powershell';
}

export function isManagedPackageOutdated(item: ManagedNpmPackageStatusSnapshot): boolean {
  return item.status === 'installed' && !isManagedPackageVersionSatisfied(item.definition, item.version);
}

export function getManagedPackageDisplayStatus(item: ManagedNpmPackageStatusSnapshot): ManagedPackageDisplayStatus {
  return isManagedPackageOutdated(item) ? 'outdated' : item.status;
}

export function getManagedPackageRequiredVersion(item: ManagedNpmPackageStatusSnapshot): string | null {
  return getManagedPackageRequiredVersionRange(item.definition);
}

type BatchQuoteStyle = 'posix' | 'cmd' | 'powershell';

export function buildBatchInstallCommand(
  definitions: ManagedNpmPackageDefinition[],
  registryUrl?: string | null,
  platform?: string,
  shell: BatchCommandShell = 'cmd',
): string {
  const isWindows = resolveInstallerPlatform(platform) === 'win32';
  if (isWindows && shell === 'powershell') {
    return definitions
      .flatMap((definition) => [
        buildBatchInstallLine(definition, registryUrl, platform, 'powershell'),
        'if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
      ])
      .join('\n');
  }

  const continuation = isWindows ? ' && ^\n' : ' && \\\n';
  return definitions
    .map((definition) => buildBatchInstallLine(definition, registryUrl, platform, isWindows ? 'cmd' : 'posix'))
    .join(continuation);
}

/**
 * One copy line for a definition. Installer-kind CLIs use the installer the file declares for the
 * current platform; everything else (and any platform without an installer) keeps the npm line.
 */
function buildBatchInstallLine(
  definition: ManagedNpmPackageDefinition,
  registryUrl: string | null | undefined,
  platform: string | undefined,
  style: BatchQuoteStyle,
): string {
  const installerPlatform = resolveInstallerPlatform(platform);
  const installer = installerPlatform ? definition.externalCli?.installers[installerPlatform] : undefined;
  if (installer) {
    return [installer.command, ...installer.args.map((argument) => quoteBatchArgument(argument, style))].join(' ');
  }

  const npmArgs = getManagedPackageInstallArgs(definition, registryUrl);
  return ['npm', ...(style === 'powershell' ? npmArgs.map(quotePowerShellArgument) : npmArgs)].join(' ');
}

/** Maps a platform string to the installer key. Matches "win..." only, so "darwin" is not Windows. */
function resolveInstallerPlatform(platform: string | undefined): 'darwin' | 'linux' | 'win32' | null {
  const normalized = platform?.toLowerCase() ?? '';
  if (normalized === 'win32' || normalized.startsWith('win')) {
    return 'win32';
  }
  return normalized === 'darwin' || normalized === 'linux' ? normalized : null;
}

function quoteBatchArgument(argument: string, style: BatchQuoteStyle): string {
  if (style === 'powershell') {
    return quotePowerShellArgument(argument);
  }
  if (/^[\w@+=:,./-]+$/u.test(argument)) {
    return argument;
  }
  if (style === 'cmd') {
    return `"${argument.replace(/"/gu, '\\"')}"`;
  }
  return `'${argument.replace(/'/gu, "'\\''")}'`;
}

function quotePowerShellArgument(argument: string): string {
  return `'${argument.replace(/'/gu, "''")}'`;
}

export function packageBadgeVariant(item: ManagedNpmPackageStatusSnapshot) {
  const displayStatus = getManagedPackageDisplayStatus(item);

  if (displayStatus === 'installed') {
    return 'default' as const;
  }
  if (displayStatus === 'outdated') {
    return 'secondary' as const;
  }
  if (displayStatus === 'unknown') {
    return 'destructive' as const;
  }
  return 'secondary' as const;
}

export function managedPackageRowClassName(item: ManagedNpmPackageStatusSnapshot): string {
  const displayStatus = getManagedPackageDisplayStatus(item);

  if (displayStatus === 'installed') {
    return 'bg-emerald-500/10 hover:bg-emerald-500/15';
  }

  if (displayStatus === 'outdated') {
    return 'bg-amber-500/10 hover:bg-amber-500/15';
  }

  return 'hover:bg-muted/50';
}

export function prioritizePackagesForRepair(
  packages: readonly ManagedNpmPackageStatusSnapshot[],
  highlightedPackageIds: readonly ManagedNpmPackageId[],
): ManagedNpmPackageStatusSnapshot[] {
  if (highlightedPackageIds.length === 0) {
    return [...packages];
  }

  const highlighted = new Set(highlightedPackageIds);
  const sortWeight = (item: ManagedNpmPackageStatusSnapshot): number => {
    if (!highlighted.has(item.id)) {
      return 2;
    }
    if (item.status === 'installed' && !isManagedPackageOutdated(item)) {
      return 1;
    }
    return 0;
  };

  return [...packages].sort((left, right) => sortWeight(left) - sortWeight(right));
}

export interface DependencyRepairEvaluation {
  ready: boolean;
  pendingPackageIds: ManagedNpmPackageId[];
}

export function evaluateDependencyRepairIntent(
  packages: readonly ManagedNpmPackageStatusSnapshot[],
  intent: Pick<DependencyManagementRepairIntent, 'targetPackageIds'> | null,
): DependencyRepairEvaluation {
  const targetPackageIds = intent?.targetPackageIds ?? [];
  if (targetPackageIds.length === 0) {
    return {
      ready: false,
      pendingPackageIds: [],
    };
  }

  const packageById = new Map(packages.map((item) => [item.id, item]));
  const pendingPackageIds = targetPackageIds.filter((packageId) => {
    const item = packageById.get(packageId);
    return !item || item.status === 'not-installed' || item.status === 'unknown' || isManagedPackageOutdated(item);
  });
  return {
    ready: pendingPackageIds.length === 0,
    pendingPackageIds,
  };
}

export type DependencyManagementSelectionGroup = 'base' | 'agent-cli';

export interface ManagedPackageLink {
  kind: 'homepage' | 'docs';
  url: string;
}

/** A package can be picked for a batch command only when the Server package metadata was readable. */
export function isPackageSelectable(item: ManagedNpmPackageStatusSnapshot): boolean {
  return item.definition.requirementsAvailable;
}

/** Only https links are offered; anything else from the metadata file is dropped. */
export function getPackageWebsiteLinks(definition: ManagedNpmPackageDefinition): ManagedPackageLink[] {
  const website = definition.website;
  if (!website) {
    return [];
  }
  const links: ManagedPackageLink[] = [];
  if (isHttpsUrl(website.homepage)) {
    links.push({ kind: 'homepage', url: website.homepage });
  }
  if (isHttpsUrl(website.docs) && website.docs !== website.homepage) {
    links.push({ kind: 'docs', url: website.docs });
  }
  return links;
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** Translation key for the explanatory note on a row whose requirements cannot be read. */
export function getRequirementsUnavailableNoticeKey(_definition: ManagedNpmPackageDefinition): string {
  return 'dependencyManagement.requirements.optionalUnavailable';
}

export function splitManagedPackageGroups(packages: readonly ManagedNpmPackageStatusSnapshot[]) {
  const agentCliPackages = packages.filter((item) => item.definition.category === 'agent-cli');
  const basePackages = packages.filter((item) => item.definition.category !== 'agent-cli');
  return { basePackages, agentCliPackages };
}

/** Bundled tool ids that the snapshot does not list, in display order. */
export function getAbsentBundledToolIds(bundledTools: readonly BundledServerToolInfo[]): BundledServerToolId[] {
  return BUNDLED_SERVER_TOOL_IDS.filter((id) => !bundledTools.some((tool) => tool.id === id));
}

/** A Server package is installed unless the metadata reader found no package root at all. */
export function isServerPackageInstalled(requirements: ManagedCliRequirementsStatus): boolean {
  return !(requirements.status === 'unavailable' && requirements.reason === 'no-server-package');
}

/** Definitions whose metadata is unavailable never reach the batch install command. */
export function filterBatchDefinitions(definitions: readonly ManagedNpmPackageDefinition[]): ManagedNpmPackageDefinition[] {
  return definitions.filter((definition) => definition.requirementsAvailable);
}

/** The existing-install notice is shown only when an npm-installed `hagi` was detected; it never blocks anything. */
export function shouldShowExistingNpmHagiNotice(
  snapshot: { existingNpmHagi?: ExistingNpmHagiInstall | null } | null | undefined,
): boolean {
  return Boolean(snapshot?.existingNpmHagi);
}
