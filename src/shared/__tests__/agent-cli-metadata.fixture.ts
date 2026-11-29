import type {
  AgentCliMetadataEntry,
  AgentCliMetadataReadResult,
} from '../../types/agent-cli-metadata.js';

/**
 * Test fixture mirroring the seed `repos/hagicode-core/metadata/agent-cli-metadata.json` (schemaVersion 1).
 * It is a copy for tests only; Desktop never reads these values from source.
 */
function npmEntry(
  id: string,
  packageName: string,
  binName: string,
  version: string,
  options: { required?: boolean; args?: string[]; homepage: string; docs: string },
): AgentCliMetadataEntry {
  return {
    id,
    packageName,
    binName,
    required: options.required === true,
    minimumVersion: version,
    recommendedVersion: version,
    progression: [{ version, introducedInServer: '0.1.0-beta.0' }],
    install: { kind: 'npm', spec: `${packageName}@${version}`, args: options.args ?? [] },
    website: { homepage: options.homepage, docs: options.docs },
  };
}

export const seedAgentCliMetadataEntries: AgentCliMetadataEntry[] = [
  npmEntry('openspec', '@fission-ai/openspec', 'openspec', '1.3.1', {
    required: true,
    homepage: 'https://openspec.dev',
    docs: 'https://github.com/Fission-AI/OpenSpec',
  }),
  npmEntry('skills', 'skills', 'skills', '1.5.1', {
    required: true,
    homepage: 'https://skills.sh',
    docs: 'https://github.com/vercel-labs/skills',
  }),
  npmEntry('hagi-cli', '@hagicode/cli', 'hagi', '0.12.0', {
    required: true,
    homepage: 'https://docs.hagicode.com',
    docs: 'https://docs.hagicode.com',
  }),
  npmEntry('claude-code', '@anthropic-ai/claude-code', 'claude', '2.1.159', {
    homepage: 'https://docs.anthropic.com/en/docs/claude-code/overview',
    docs: 'https://docs.hagicode.com/related-software-installation/claude-code/setup-claude-code-with-domestic-providers/',
  }),
  npmEntry('codex', '@openai/codex', 'codex', '0.135.0', {
    homepage: 'https://developers.openai.com/codex/cli/',
    docs: 'https://docs.hagicode.com/related-software-installation/codex/setup-codex/',
  }),
  npmEntry('copilot', '@github/copilot', 'copilot', '1.0.56', {
    homepage: 'https://github.com/features/copilot',
    docs: 'https://docs.github.com/copilot/how-tos/use-copilot-agents/copilot-cli',
  }),
  npmEntry('codebuddy', '@tencent-ai/codebuddy-code', 'codebuddy', '2.100.1', {
    homepage: 'https://www.npmjs.com/package/@tencent-ai/codebuddy-code',
    docs: 'https://www.npmjs.com/package/@tencent-ai/codebuddy-code',
  }),
  npmEntry('opencode', '@opencode/cli', 'opencode', '2.2.7', {
    homepage: 'https://opencode.ai',
    docs: 'https://opencode.ai/docs/',
  }),
  npmEntry('qoder', '@qoder-ai/qodercli', 'qodercli', '1.0.10', {
    homepage: 'https://docs.qoder.com',
    docs: 'https://docs.qoder.com/cli/quick-start',
  }),
  npmEntry('gemini', '@google/gemini-cli', 'gemini', '0.44.1', {
    homepage: 'https://github.com/google-gemini/gemini-cli',
    docs: 'https://google-gemini.github.io/gemini-cli/docs/get-started/',
  }),
  npmEntry('pi', '@earendil-works/pi-coding-agent', 'pi', '0.78.1', {
    args: ['--ignore-scripts'],
    homepage: 'https://pi.dev',
    docs: 'https://pi.dev/docs/latest',
  }),
  {
    id: 'omp',
    packageName: '@oh-my-pi/pi-coding-agent',
    binName: 'omp',
    required: false,
    minimumVersion: '18.10.4',
    recommendedVersion: '18.10.4',
    progression: [{ version: '18.10.4', introducedInServer: '0.1.0-beta.0', note: 'Oldest verified OMP version' }],
    install: {
      kind: 'installers',
      installers: {
        darwin: { command: 'sh', args: ['-c', 'curl -fsSL https://omp.sh/install | sh'] },
        linux: { command: 'sh', args: ['-c', 'curl -fsSL https://omp.sh/install | sh'] },
        win32: {
          command: 'powershell.exe',
          args: ['-NoProfile', '-NonInteractive', '-Command', 'irm https://omp.sh/install.ps1 | iex'],
        },
      },
    },
    website: { homepage: 'https://omp.sh', docs: 'https://omp.sh' },
  },
];

/** The optional `tools` list of the seed: tokscale, required false, never in `clis`. */
export const seedAgentCliMetadataTools: AgentCliMetadataEntry[] = [
  {
    id: 'tokscale',
    packageName: '@tokscale/cli',
    binName: 'tokscale',
    required: false,
    minimumVersion: '4.23.0',
    recommendedVersion: '4.23.1',
    progression: [
      { version: '4.23.0', introducedInServer: '0.2.5' },
      { version: '4.23.1', introducedInServer: '0.2.5' },
    ],
    install: { kind: 'npm', spec: '@tokscale/cli@4.23.1', args: [] },
    website: {
      homepage: 'https://github.com/junhoyeo/tokscale#readme',
      docs: 'https://github.com/junhoyeo/tokscale#readme',
    },
  },
];

export function readyAgentCliRequirements(
  clis: AgentCliMetadataEntry[] = seedAgentCliMetadataEntries,
  tools: AgentCliMetadataEntry[] = seedAgentCliMetadataTools,
): AgentCliMetadataReadResult {
  return { status: 'ready', path: '/server/agent-cli-metadata.json', clis, tools };
}

export function unavailableAgentCliRequirements(): AgentCliMetadataReadResult {
  return {
    status: 'unavailable',
    path: '/server/agent-cli-metadata.json',
    reason: 'file-missing',
    message: 'agent-cli-metadata.json is missing from the Server package.',
  };
}
