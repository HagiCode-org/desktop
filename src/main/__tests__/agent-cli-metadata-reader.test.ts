import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import {
  AGENT_CLI_INSTALLER_COMMAND_ALLOWLIST,
  parseAgentCliMetadataText,
  readAgentCliMetadata,
} from '../agent-cli-metadata-reader.js';

const FILE_NAME = 'agent-cli-metadata.json';

function npm(packageName: string, version: string, extra: Record<string, unknown> = {}) {
  return {
    id: packageName.replace(/^@/, '').replace(/[/@.]/g, '-'),
    packageName,
    binName: 'bin',
    required: false,
    minimumVersion: version,
    recommendedVersion: version,
    progression: [{ version, introducedInServer: '0.1.0-beta.0' }],
    install: { npm: { spec: `${packageName}@${version}`, args: [] } },
    website: { homepage: 'https://example.com', docs: 'https://example.com/docs' },
    ...extra,
  };
}

function requiredEntry(id: string, packageName: string, version: string) {
  return {
    ...npm(packageName, version),
    id,
    binName: id,
    required: true,
  };
}

/** Mirrors the seed shape: one npm Agent CLI and the Oh My Pi installer. The seed has no openspec or skills entry. */
function validDocument(): Record<string, unknown> {
  return {
    $schema: '../schemas/agent-cli-metadata-v1.json',
    schemaVersion: 1,
    clis: [
      {
        ...npm('@openai/codex', '0.135.0'),
        id: 'codex',
        binName: 'codex',
      },
      {
        id: 'omp',
        packageName: '@oh-my-pi/pi-coding-agent',
        binName: 'omp',
        required: false,
        minimumVersion: '0.0.0',
        recommendedVersion: '0.0.0',
        progression: [{ version: '0.0.0', introducedInServer: '0.1.0-beta.0' }],
        install: {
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
    ],
  };
}

function withEntry(document: Record<string, unknown>, id: string, patch: Record<string, unknown>) {
  const clis = (document.clis as Array<Record<string, unknown>>).map((entry) => (
    entry.id === id ? { ...entry, ...patch } : entry
  ));
  return { ...document, clis };
}

function parse(document: unknown) {
  return parseAgentCliMetadataText(JSON.stringify(document), `/server/${FILE_NAME}`);
}

function assertUnavailable(result: ReturnType<typeof parse>, reason: string) {
  assert.equal(result.status, 'unavailable', `expected unavailable (${reason})`);
  if (result.status === 'unavailable') {
    assert.equal(result.reason, reason);
    assert.ok(result.message.length > 0);
  }
}

describe('readAgentCliMetadata from the installed Server package', () => {
  let root: string;
  let emptyRoot: string;
  let missingRoot: string;

  before(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-cli-metadata-'));
    emptyRoot = path.join(root, 'empty-package');
    missingRoot = path.join(root, 'not-installed');
    fs.mkdirSync(emptyRoot, { recursive: true });
  });

  after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function writePackage(name: string, content: string): string {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, FILE_NAME), content, 'utf8');
    return dir;
  }

  it('reads a valid file from the package root and returns the entries', () => {
    const dir = writePackage('valid', JSON.stringify(validDocument()));
    const result = readAgentCliMetadata({ serverPackageRoot: dir });

    assert.equal(result.status, 'ready');
    if (result.status !== 'ready') return;
    assert.equal(result.path, path.join(dir, FILE_NAME));
    assert.deepEqual(result.clis.map((entry) => entry.id), ['codex', 'omp']);
    const codex = result.clis.find((entry) => entry.id === 'codex');
    assert.deepEqual(codex?.install, { kind: 'npm', spec: '@openai/codex@0.135.0', args: [] });
    const omp = result.clis.find((entry) => entry.id === 'omp');
    assert.equal(omp?.install.kind, 'installers');
  });

  it('reports no Server package when no package root is given or the directory does not exist', () => {
    assertUnavailable(readAgentCliMetadata({ serverPackageRoot: null }), 'no-server-package');
    assertUnavailable(readAgentCliMetadata({ serverPackageRoot: '   ' }), 'no-server-package');
    assertUnavailable(readAgentCliMetadata({ serverPackageRoot: missingRoot }), 'no-server-package');
  });

  it('reports a missing file when the package directory has no metadata file', () => {
    const result = readAgentCliMetadata({ serverPackageRoot: emptyRoot });
    assertUnavailable(result, 'file-missing');
    if (result.status === 'unavailable') {
      assert.equal(result.path, path.join(emptyRoot, FILE_NAME));
    }
  });

  it('reports invalid JSON without throwing', () => {
    const dir = writePackage('invalid-json', '{ "schemaVersion": 1, ');
    assertUnavailable(readAgentCliMetadata({ serverPackageRoot: dir }), 'invalid-json');
  });

  it('rejects an unsupported schemaVersion', () => {
    assertUnavailable(parse({ ...validDocument(), schemaVersion: 2 }), 'unsupported-schema-version');
    assertUnavailable(parse({ ...validDocument(), schemaVersion: '1' }), 'unsupported-schema-version');
  });

  it('rejects an installer command outside the allowlist', () => {
    assert.deepEqual([...AGENT_CLI_INSTALLER_COMMAND_ALLOWLIST], ['sh', 'powershell.exe']);
    const document = withEntry(validDocument(), 'omp', {
      install: {
        installers: {
          linux: { command: 'curl', args: ['-fsSL', 'https://omp.sh/install'] },
        },
      },
    });
    assertUnavailable(parse(document), 'disallowed-installer');
  });

  it('rejects an installer argument that uses http instead of https', () => {
    const document = withEntry(validDocument(), 'omp', {
      install: {
        installers: {
          linux: { command: 'sh', args: ['-c', 'curl -fsSL http://omp.sh/install | sh'] },
        },
      },
    });
    assertUnavailable(parse(document), 'disallowed-installer');
  });

  it('rejects a website link that is not https', () => {
    const document = withEntry(validDocument(), 'codex', {
      website: { homepage: 'http://example.com', docs: 'https://example.com/docs' },
    });
    assertUnavailable(parse(document), 'invalid-metadata');
  });

  it('rejects unknown fields on an entry', () => {
    const document = withEntry(validDocument(), 'codex', { extraPin: '9.9.9' });
    assertUnavailable(parse(document), 'invalid-metadata');
  });

  it('rejects an entry that declares both npm and installers', () => {
    const document = withEntry(validDocument(), 'codex', {
      install: {
        npm: { spec: '@openai/codex@0.135.0', args: [] },
        installers: { linux: { command: 'sh', args: ['-c', 'true'] } },
      },
    });
    assertUnavailable(parse(document), 'invalid-metadata');
  });

  it('rejects an npm spec that does not name the entry package', () => {
    const document = withEntry(validDocument(), 'codex', {
      install: { npm: { spec: '@evil/other@0.135.0', args: [] } },
    });
    assertUnavailable(parse(document), 'invalid-metadata');
  });

  it('rejects a minimum version that is missing from the progression', () => {
    const document = withEntry(validDocument(), 'codex', { minimumVersion: '0.134.0' });
    assertUnavailable(parse(document), 'invalid-metadata');
  });

  it('rejects a progression that is not ascending', () => {
    const document = withEntry(validDocument(), 'codex', {
      progression: [
        { version: '0.135.0', introducedInServer: '0.1.0-beta.0' },
        { version: '0.134.0', introducedInServer: '0.1.0-beta.0' },
      ],
    });
    assertUnavailable(parse(document), 'invalid-metadata');
  });

  it('reads a file without openspec or skills as ready, because no entry is a required tool', () => {
    const result = parse(validDocument());

    assert.equal(result.status, 'ready');
    if (result.status !== 'ready') return;
    assert.equal(result.clis.some((entry) => entry.id === 'openspec'), false);
    assert.equal(result.clis.some((entry) => entry.id === 'skills'), false);
  });

  it('rejects an Agent CLI that is marked required', () => {
    const document = withEntry(validDocument(), 'codex', { required: true });
    assertUnavailable(parse(document), 'invalid-metadata');
  });

  it('rejects duplicate entry ids and an empty clis list', () => {
    const clis = validDocument().clis as Array<Record<string, unknown>>;
    assertUnavailable(parse({ ...validDocument(), clis: [...clis, clis[1]] }), 'invalid-metadata');
    assertUnavailable(parse({ ...validDocument(), clis: [] }), 'invalid-metadata');
  });

  it('accepts a higher minimum from a newer Server package', () => {
    const newer = withEntry(validDocument(), 'codex', {
      minimumVersion: '0.140.0',
      recommendedVersion: '0.140.0',
      progression: [
        { version: '0.135.0', introducedInServer: '0.1.0-beta.0' },
        { version: '0.140.0', introducedInServer: '0.2.0' },
      ],
      install: { npm: { spec: '@openai/codex@0.140.0', args: [] } },
    });
    const result = parse(newer);

    assert.equal(result.status, 'ready');
    if (result.status !== 'ready') return;
    const codex = result.clis.find((entry) => entry.id === 'codex');
    assert.equal(codex?.minimumVersion, '0.140.0');
    assert.equal(codex?.install.kind === 'npm' ? codex.install.spec : null, '@openai/codex@0.140.0');
  });
});

describe('stale retired entries from an older Server package', () => {
  const staleHagiCli = requiredEntry('hagi-cli', '@hagicode/cli', '0.12.0');
  const staleOpenspec = requiredEntry('openspec', '@fission-ai/openspec', '1.3.1');
  const staleSkills = requiredEntry('skills', 'skills', '1.5.1');
  const clisOf = () => validDocument().clis as Array<Record<string, unknown>>;

  it('hagi-cli is ignored and does not make an otherwise valid file unavailable', () => {
    const result = parse({ ...validDocument(), clis: [...clisOf(), staleHagiCli] });

    assert.equal(result.status, 'ready');
    if (result.status !== 'ready') return;
    assert.deepEqual(result.clis.map((entry) => entry.id), ['codex', 'omp']);
    assert.equal(result.clis.some((entry) => entry.id === 'hagi-cli'), false);
  });

  it('hagi-cli is ignored whatever its required flag or fields say', () => {
    const cases = [
      { ...staleHagiCli, required: false },
      { ...staleHagiCli, extraPin: '9.9.9' },
      { id: 'hagi-cli', required: true },
      { ...staleHagiCli, install: { npm: { spec: '@evil/other@1.0.0', args: [] } } },
    ];
    for (const stale of cases) {
      const result = parse({ ...validDocument(), clis: [...clisOf(), stale] });
      assert.equal(result.status, 'ready', `stale entry ${JSON.stringify(stale)} must not make the file invalid`);
    }
  });

  it('openspec and skills entries are ignored as retired, whatever their required flag or fields say', () => {
    const cases: Array<Record<string, unknown>> = [
      staleOpenspec,
      staleSkills,
      { ...staleOpenspec, required: false },
      { ...staleSkills, extraPin: '9.9.9' },
      { id: 'openspec', required: true },
      { id: 'skills', required: false, minimumVersion: 'not-a-version' },
      { ...staleSkills, install: { npm: { spec: '@evil/other@1.0.0', args: [] } } },
    ];
    for (const stale of cases) {
      const result = parse({ ...validDocument(), clis: [...clisOf(), stale] });
      assert.equal(result.status, 'ready', `stale entry ${JSON.stringify(stale)} must not make the file invalid`);
      if (result.status !== 'ready') continue;
      assert.deepEqual(result.clis.map((entry) => entry.id), ['codex', 'omp']);
    }
  });

  it('stale entries in the middle of the list do not shift the other entries', () => {
    const clis = clisOf();
    const result = parse({
      ...validDocument(),
      clis: [clis[0], staleOpenspec, staleHagiCli, staleSkills, ...clis.slice(1)],
    });

    assert.equal(result.status, 'ready');
    if (result.status !== 'ready') return;
    assert.deepEqual(result.clis.map((entry) => entry.id), ['codex', 'omp']);
  });

  it('a non-retired entry marked required: true is still rejected, even with stale openspec and skills present', () => {
    const clis = [...clisOf(), staleOpenspec, staleSkills];
    const withRequiredCodex = clis.map((entry) => (entry.id === 'codex' ? { ...entry, required: true } : entry));
    assertUnavailable(parse({ ...validDocument(), clis: withRequiredCodex }), 'invalid-metadata');
  });
});

/** A valid `tools` entry for tokscale, the only optional developer tool on the whitelist. */
function tokscaleTool(patch: Record<string, unknown> = {}) {
  return {
    ...npm('@tokscale/cli', '4.23.1', { required: false }),
    id: 'tokscale',
    binName: 'tokscale',
    minimumVersion: '4.23.0',
    progression: [
      { version: '4.23.0', introducedInServer: '0.2.5' },
      { version: '4.23.1', introducedInServer: '0.2.5' },
    ],
    ...patch,
  };
}

describe('the optional tools list', () => {
  it('reads a valid tools list next to clis', () => {
    const result = parse({ ...validDocument(), tools: [tokscaleTool()] });

    assert.equal(result.status, 'ready');
    if (result.status !== 'ready') return;
    assert.deepEqual(result.tools.map((entry) => entry.id), ['tokscale']);
    assert.equal(result.tools[0].required, false);
    assert.deepEqual(result.tools[0].install, { kind: 'npm', spec: '@tokscale/cli@4.23.1', args: [] });
    assert.deepEqual(result.clis.map((entry) => entry.id), ['codex', 'omp']);
  });

  it('reads an absent tools key as an empty list', () => {
    const result = parse(validDocument());

    assert.equal(result.status, 'ready');
    if (result.status !== 'ready') return;
    assert.deepEqual(result.tools, []);
  });

  it('rejects a tools value that is not an array', () => {
    assertUnavailable(parse({ ...validDocument(), tools: { id: 'tokscale' } }), 'invalid-metadata');
  });

  it('rejects a malformed tools entry', () => {
    assertUnavailable(parse({ ...validDocument(), tools: [tokscaleTool({ extraPin: '9.9.9' })] }), 'invalid-metadata');
  });

  it('rejects a tools entry that is required true', () => {
    assertUnavailable(parse({ ...validDocument(), tools: [tokscaleTool({ required: true })] }), 'invalid-metadata');
  });

  it('rejects a tools entry whose id is not on the optional tool list', () => {
    assertUnavailable(parse({ ...validDocument(), tools: [tokscaleTool({ id: 'playwright' })] }), 'invalid-metadata');
  });

  it('rejects a tools entry that repeats an id in tools or in clis', () => {
    assertUnavailable(
      parse({ ...validDocument(), tools: [tokscaleTool(), tokscaleTool()] }),
      'invalid-metadata',
    );
    const withTokscaleInClis = {
      ...validDocument(),
      clis: [...(validDocument().clis as Array<Record<string, unknown>>), tokscaleTool({ required: false })],
      tools: [tokscaleTool()],
    };
    assertUnavailable(parse(withTokscaleInClis), 'invalid-metadata');
  });

  it('rejects a tools entry whose npm spec does not name its package', () => {
    assertUnavailable(
      parse({ ...validDocument(), tools: [tokscaleTool({ install: { npm: { spec: '@evil/cli@4.23.1', args: [] } } })] }),
      'invalid-metadata',
    );
  });
});
