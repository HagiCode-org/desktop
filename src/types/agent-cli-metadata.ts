/**
 * Managed CLI metadata shipped by the Server release package as `agent-cli-metadata.json`.
 * Desktop reads it from the installed package root before Server starts. The authored file and
 * its JSON Schema live in repos/hagicode-core (`metadata/` and `schemas/agent-cli-metadata-v1.json`).
 */

export const AGENT_CLI_METADATA_FILE_NAME = 'agent-cli-metadata.json';
export const AGENT_CLI_METADATA_SUPPORTED_SCHEMA_VERSION = 1;

/**
 * Entries that must be installed. Their `required` flag in the file is `true`; every other entry is an
 * optional Agent CLI with `required: false`. Kept here so the reader and the presentation catalog agree.
 */
export const REQUIRED_MANAGED_CLI_METADATA_IDS = ['openspec', 'skills'] as const;

/**
 * Entries Desktop no longer manages. An older Server package may still list them; the reader drops them before
 * validation, so a stale entry (with any field values) never makes the whole file unavailable.
 */
export const RETIRED_MANAGED_CLI_METADATA_IDS = ['hagi-cli'] as const;

/**
 * Optional developer tools that may appear in the file's top-level `tools` list. Each has `required: false`,
 * is never an Agent CLI, and is never in `clis`. This list is the reader's whitelist, the same way
 * REQUIRED_MANAGED_CLI_METADATA_IDS is the required set; the Server checkers hold the matching whitelist.
 */
export const OPTIONAL_MANAGED_TOOL_METADATA_IDS = ['tokscale'] as const;

export type AgentCliMetadataInstallerPlatform = 'win32' | 'linux' | 'darwin';

export interface AgentCliMetadataInstaller {
  command: string;
  args: string[];
}

export interface AgentCliMetadataProgression {
  version: string;
  introducedInServer: string;
  note?: string;
}

export interface AgentCliMetadataWebsite {
  homepage: string;
  docs: string;
}

export interface AgentCliMetadataNpmInstall {
  kind: 'npm';
  spec: string;
  args: string[];
}

export interface AgentCliMetadataInstallerInstall {
  kind: 'installers';
  installers: Partial<Record<AgentCliMetadataInstallerPlatform, AgentCliMetadataInstaller>>;
}

export interface AgentCliMetadataEntry {
  id: string;
  packageName: string;
  binName: string;
  required: boolean;
  minimumVersion: string;
  recommendedVersion: string;
  progression: AgentCliMetadataProgression[];
  install: AgentCliMetadataNpmInstall | AgentCliMetadataInstallerInstall;
  website: AgentCliMetadataWebsite;
}

export type AgentCliMetadataUnavailableReason =
  | 'no-server-package'
  | 'file-missing'
  | 'file-unreadable'
  | 'invalid-json'
  | 'invalid-metadata'
  | 'unsupported-schema-version'
  | 'disallowed-installer';

export type AgentCliMetadataReadResult =
  | {
    status: 'ready';
    path: string;
    clis: AgentCliMetadataEntry[];
    /** Optional developer tools from the `tools` list; empty when the file has no such key. */
    tools: AgentCliMetadataEntry[];
  }
  | {
    status: 'unavailable';
    path: string | null;
    reason: AgentCliMetadataUnavailableReason;
    message: string;
  };
