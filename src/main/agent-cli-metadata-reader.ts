import fs from 'node:fs';
import path from 'node:path';
import {
  AGENT_CLI_METADATA_FILE_NAME,
  AGENT_CLI_METADATA_SUPPORTED_SCHEMA_VERSION,
  OPTIONAL_MANAGED_TOOL_METADATA_IDS,
  REQUIRED_MANAGED_CLI_METADATA_IDS,
  RETIRED_MANAGED_CLI_METADATA_IDS,
  type AgentCliMetadataEntry,
  type AgentCliMetadataInstallerPlatform,
  type AgentCliMetadataReadResult,
  type AgentCliMetadataUnavailableReason,
} from '../types/agent-cli-metadata.js';

/**
 * Commands an installer entry may run. Installers only run after an explicit user action.
 * `sh` and `powershell.exe` are the two commands the shipped file uses today (Oh My Pi).
 * Add a command here only with a review; a path or a shell string is never accepted as a command.
 */
export const AGENT_CLI_INSTALLER_COMMAND_ALLOWLIST: readonly string[] = ['sh', 'powershell.exe'];

const ROOT_KEYS = ['$schema', 'schemaVersion', 'clis', 'tools'] as const;
const ENTRY_KEYS = [
  'id',
  'packageName',
  'binName',
  'required',
  'minimumVersion',
  'recommendedVersion',
  'progression',
  'install',
  'website',
] as const;
const PROGRESSION_KEYS = ['version', 'introducedInServer', 'note'] as const;
const NPM_INSTALL_KEYS = ['spec', 'args'] as const;
const INSTALLERS_KEYS = ['win32', 'linux', 'darwin'] as const;
const INSTALLER_KEYS = ['command', 'args'] as const;
const WEBSITE_KEYS = ['homepage', 'docs'] as const;

const ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/u;
const PACKAGE_NAME_PATTERN = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/u;
const BIN_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/u;
const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;

class AgentCliMetadataValidationError extends Error {
  constructor(
    readonly reason: AgentCliMetadataUnavailableReason,
    detail: string,
  ) {
    super(detail);
    this.name = 'AgentCliMetadataValidationError';
  }
}

export interface ReadAgentCliMetadataOptions {
  /** Root directory of the installed Server package that Desktop would start. */
  serverPackageRoot: string | null | undefined;
}

/**
 * Reads `agent-cli-metadata.json` from the root of the installed Server package with the local file
 * system only. Never throws: every failure becomes an `unavailable` result with a reason.
 */
export function readAgentCliMetadata(options: ReadAgentCliMetadataOptions): AgentCliMetadataReadResult {
  const root = options.serverPackageRoot?.trim();
  if (!root || !fs.existsSync(root)) {
    return unavailable('no-server-package', null, 'No Server package is installed, so Agent CLI metadata cannot be read.');
  }

  const filePath = path.join(root, AGENT_CLI_METADATA_FILE_NAME);
  let text: string;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return unavailable('file-missing', filePath, `${AGENT_CLI_METADATA_FILE_NAME} is missing from the Server package.`);
    }
    return unavailable('file-unreadable', filePath, `${AGENT_CLI_METADATA_FILE_NAME} could not be read: ${(error as Error).message}`);
  }

  return parseAgentCliMetadataText(text, filePath);
}

/**
 * Parses and validates the text of an `agent-cli-metadata.json` file. Exported for tests.
 */
export function parseAgentCliMetadataText(text: string, filePath: string | null = null): AgentCliMetadataReadResult {
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch (error) {
    return unavailable('invalid-json', filePath, `${AGENT_CLI_METADATA_FILE_NAME} is not valid JSON: ${(error as Error).message}`);
  }

  try {
    const { clis, tools } = validateAgentCliMetadataDocument(document);
    return { status: 'ready', path: filePath ?? AGENT_CLI_METADATA_FILE_NAME, clis, tools };
  } catch (error) {
    if (error instanceof AgentCliMetadataValidationError) {
      return unavailable(error.reason, filePath, `${AGENT_CLI_METADATA_FILE_NAME} is unusable: ${error.message}`);
    }
    throw error;
  }
}

function unavailable(
  reason: AgentCliMetadataUnavailableReason,
  filePath: string | null,
  message: string,
): AgentCliMetadataReadResult {
  return { status: 'unavailable', path: filePath, reason, message };
}

function validateAgentCliMetadataDocument(value: unknown): {
  clis: AgentCliMetadataEntry[];
  tools: AgentCliMetadataEntry[];
} {
  const root = expectRecord(value, 'document', 'invalid-metadata');
  if (!('schemaVersion' in root)) {
    fail('invalid-metadata', 'schemaVersion is missing');
  }
  if (root.schemaVersion !== AGENT_CLI_METADATA_SUPPORTED_SCHEMA_VERSION) {
    fail(
      'unsupported-schema-version',
      `schemaVersion ${JSON.stringify(root.schemaVersion)} is not supported (expected ${AGENT_CLI_METADATA_SUPPORTED_SCHEMA_VERSION})`,
    );
  }
  rejectUnknownKeys(root, ROOT_KEYS, 'document', 'invalid-metadata');
  if ('$schema' in root && typeof root.$schema !== 'string') {
    fail('invalid-metadata', 'document.$schema must be a string');
  }
  if (!Array.isArray(root.clis) || root.clis.length === 0) {
    fail('invalid-metadata', 'clis must be a non-empty array');
  }

  const seenIds = new Set<string>();
  const clis = root.clis.flatMap((item, index) => {
    // A stale entry for a retired tool is ignored whole, so its fields are never validated.
    if (isRetiredEntry(item)) {
      return [];
    }
    const entry = validateEntry(item, `clis[${index}]`);
    if (seenIds.has(entry.id)) {
      fail('invalid-metadata', `clis[${index}].id "${entry.id}" is duplicated`);
    }
    seenIds.add(entry.id);
    return [entry];
  });

  // The required set is exactly the required tools, and only those entries may be required.
  for (const requiredId of REQUIRED_MANAGED_CLI_METADATA_IDS) {
    const entry = clis.find((item) => item.id === requiredId);
    if (!entry || !entry.required) {
      fail('invalid-metadata', `required tool "${requiredId}" must be present with required: true`);
    }
  }
  for (const entry of clis) {
    if (entry.required && !(REQUIRED_MANAGED_CLI_METADATA_IDS as readonly string[]).includes(entry.id)) {
      fail('invalid-metadata', `entry "${entry.id}" may not be required: true`);
    }
    if (!entry.required && (REQUIRED_MANAGED_CLI_METADATA_IDS as readonly string[]).includes(entry.id)) {
      fail('invalid-metadata', `required tool "${entry.id}" must be required: true`);
    }
  }

  const tools = validateOptionalTools(root.tools, seenIds);
  return { clis, tools };
}

/**
 * The optional `tools` list. An absent key reads as an empty list. Each entry is validated with the same field rules as
 * `clis`, must be `required: false`, must be on the optional tool whitelist, and must not repeat an id from `clis` or `tools`.
 */
function validateOptionalTools(value: unknown, cliIds: ReadonlySet<string>): AgentCliMetadataEntry[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    fail('invalid-metadata', 'tools must be an array');
  }
  const seenToolIds = new Set<string>();
  return value.map((item, index) => {
    const where = `tools[${index}]`;
    const entry = validateEntry(item, where);
    if (entry.required) {
      fail('invalid-metadata', `${where}.required must be false: optional developer tools are never required`);
    }
    if (!(OPTIONAL_MANAGED_TOOL_METADATA_IDS as readonly string[]).includes(entry.id)) {
      fail('invalid-metadata', `${where}.id "${entry.id}" is not on the optional tool list`);
    }
    if (seenToolIds.has(entry.id) || cliIds.has(entry.id)) {
      fail('invalid-metadata', `${where}.id "${entry.id}" is duplicated`);
    }
    seenToolIds.add(entry.id);
    return entry;
  });
}

function isRetiredEntry(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  return (RETIRED_MANAGED_CLI_METADATA_IDS as readonly unknown[]).includes((value as { id?: unknown }).id);
}

function validateEntry(value: unknown, where: string): AgentCliMetadataEntry {
  const entry = expectRecord(value, where, 'invalid-metadata');
  rejectUnknownKeys(entry, ENTRY_KEYS, where, 'invalid-metadata');
  for (const key of ENTRY_KEYS) {
    if (!(key in entry)) {
      fail('invalid-metadata', `${where}.${key} is missing`);
    }
  }

  const id = expectString(entry.id, `${where}.id`, ID_PATTERN);
  const packageName = expectString(entry.packageName, `${where}.packageName`, PACKAGE_NAME_PATTERN);
  const binName = expectString(entry.binName, `${where}.binName`, BIN_NAME_PATTERN);
  if (typeof entry.required !== 'boolean') {
    fail('invalid-metadata', `${where}.required must be a boolean`);
  }
  const minimumVersion = expectString(entry.minimumVersion, `${where}.minimumVersion`, SEMVER_PATTERN);
  const recommendedVersion = expectString(entry.recommendedVersion, `${where}.recommendedVersion`, SEMVER_PATTERN);
  const progression = validateProgression(entry.progression, `${where}.progression`);
  const versions = progression.map((item) => item.version);
  if (!versions.includes(minimumVersion) || !versions.includes(recommendedVersion)) {
    fail('invalid-metadata', `${where}.progression must contain minimumVersion and recommendedVersion`);
  }
  if (compareVersions(minimumVersion, recommendedVersion) > 0) {
    fail('invalid-metadata', `${where}.minimumVersion must not be greater than recommendedVersion`);
  }
  const install = validateInstall(entry.install, `${where}.install`, packageName);
  const website = validateWebsite(entry.website, `${where}.website`);

  return {
    id,
    packageName,
    binName,
    required: entry.required,
    minimumVersion,
    recommendedVersion,
    progression,
    install,
    website,
  };
}

function validateProgression(value: unknown, where: string) {
  if (!Array.isArray(value) || value.length === 0) {
    fail('invalid-metadata', `${where} must be a non-empty array`);
  }
  const items = value.map((item, index) => {
    const record = expectRecord(item, `${where}[${index}]`, 'invalid-metadata');
    rejectUnknownKeys(record, PROGRESSION_KEYS, `${where}[${index}]`, 'invalid-metadata');
    const version = expectString(record.version, `${where}[${index}].version`, SEMVER_PATTERN);
    const introducedInServer = expectString(record.introducedInServer, `${where}[${index}].introducedInServer`, SEMVER_PATTERN);
    if ('note' in record && (typeof record.note !== 'string' || record.note.length === 0)) {
      fail('invalid-metadata', `${where}[${index}].note must be a non-empty string`);
    }
    return {
      version,
      introducedInServer,
      ...(typeof record.note === 'string' ? { note: record.note } : {}),
    };
  });

  for (let index = 1; index < items.length; index += 1) {
    if (compareVersions(items[index - 1].version, items[index].version) >= 0) {
      fail('invalid-metadata', `${where} must be in ascending version order`);
    }
  }
  return items;
}

function validateInstall(value: unknown, where: string, packageName: string): AgentCliMetadataEntry['install'] {
  const install = expectRecord(value, where, 'invalid-metadata');
  const hasNpm = 'npm' in install;
  const hasInstallers = 'installers' in install;
  rejectUnknownKeys(install, ['npm', 'installers'], where, 'invalid-metadata');
  if (hasNpm === hasInstallers) {
    fail('invalid-metadata', `${where} must declare exactly one of npm or installers`);
  }

  if (hasNpm) {
    const npm = expectRecord(install.npm, `${where}.npm`, 'invalid-metadata');
    rejectUnknownKeys(npm, NPM_INSTALL_KEYS, `${where}.npm`, 'invalid-metadata');
    const spec = expectString(npm.spec, `${where}.npm.spec`);
    if (!spec.startsWith(`${packageName}@`)) {
      fail('invalid-metadata', `${where}.npm.spec must start with "${packageName}@"`);
    }
    const args = expectStringArray(npm.args, `${where}.npm.args`);
    return { kind: 'npm', spec, args };
  }

  const installers = expectRecord(install.installers, `${where}.installers`, 'invalid-metadata');
  rejectUnknownKeys(installers, INSTALLERS_KEYS, `${where}.installers`, 'invalid-metadata');
  if (Object.keys(installers).length === 0) {
    fail('invalid-metadata', `${where}.installers must declare at least one platform`);
  }

  const validated: Partial<Record<AgentCliMetadataInstallerPlatform, { command: string; args: string[] }>> = {};
  for (const platform of INSTALLERS_KEYS) {
    if (!(platform in installers)) {
      continue;
    }
    const installer = expectRecord(installers[platform], `${where}.installers.${platform}`, 'invalid-metadata');
    rejectUnknownKeys(installer, INSTALLER_KEYS, `${where}.installers.${platform}`, 'invalid-metadata');
    const command = expectString(installer.command, `${where}.installers.${platform}.command`);
    const args = expectStringArray(installer.args, `${where}.installers.${platform}.args`);
    if (!AGENT_CLI_INSTALLER_COMMAND_ALLOWLIST.includes(command)) {
      fail(
        'disallowed-installer',
        `${where}.installers.${platform}.command "${command}" is not in the allowed command list (${AGENT_CLI_INSTALLER_COMMAND_ALLOWLIST.join(', ')})`,
      );
    }
    if (args.some((arg) => /http:\/\//iu.test(arg))) {
      fail('disallowed-installer', `${where}.installers.${platform}.args must use https URLs only`);
    }
    validated[platform] = { command, args };
  }

  return { kind: 'installers', installers: validated };
}

function validateWebsite(value: unknown, where: string): AgentCliMetadataEntry['website'] {
  const website = expectRecord(value, where, 'invalid-metadata');
  rejectUnknownKeys(website, WEBSITE_KEYS, where, 'invalid-metadata');
  return {
    homepage: expectHttpsUrl(website.homepage, `${where}.homepage`),
    docs: expectHttpsUrl(website.docs, `${where}.docs`),
  };
}

function expectRecord(value: unknown, where: string, reason: AgentCliMetadataUnavailableReason): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(reason, `${where} must be an object`);
  }
  return value as Record<string, unknown>;
}

function rejectUnknownKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
  reason: AgentCliMetadataUnavailableReason,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      fail(reason, `${where} has unknown field "${key}"`);
    }
  }
}

function expectString(value: unknown, where: string, pattern?: RegExp): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail('invalid-metadata', `${where} must be a non-empty string`);
  }
  if (pattern && !pattern.test(value)) {
    fail('invalid-metadata', `${where} has an invalid format: ${value}`);
  }
  return value;
}

function expectStringArray(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || item.length === 0)) {
    fail('invalid-metadata', `${where} must be an array of non-empty strings`);
  }
  return [...(value as string[])];
}

function expectHttpsUrl(value: unknown, where: string): string {
  const url = expectString(value, where);
  if (!url.startsWith('https://')) {
    fail('invalid-metadata', `${where} must be an https URL`);
  }
  return url;
}

function compareVersions(left: string, right: string): number {
  const parse = (version: string) => version.split(/[-+]/u)[0].split('.').map((part) => Number(part));
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) {
      return a[index] - b[index];
    }
  }
  return 0;
}

function fail(reason: AgentCliMetadataUnavailableReason, detail: string): never {
  throw new AgentCliMetadataValidationError(reason, detail);
}
