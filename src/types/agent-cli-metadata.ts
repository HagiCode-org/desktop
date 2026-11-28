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
export const REQUIRED_MANAGED_CLI_METADATA_IDS = ['openspec', 'skills', 'hagi-cli'] as const;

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
  }
  | {
    status: 'unavailable';
    path: string | null;
    reason: AgentCliMetadataUnavailableReason;
    message: string;
  };
