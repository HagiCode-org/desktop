import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { detectExistingNpmHagi, type ExistingNpmHagiCommandRunner } from '../existing-npm-hagi.js';

function prefixRunner(stdout: string, exitCode = 0): { runner: ExistingNpmHagiCommandRunner; calls: string[][] } {
  const calls: string[][] = [];
  const runner: ExistingNpmHagiCommandRunner = async (command, args) => {
    calls.push([command, ...args]);
    return { exitCode, stdout };
  };
  return { runner, calls };
}

describe('detectExistingNpmHagi', () => {
  let root: string;

  before(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'existing-npm-hagi-'));
  });

  after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function installHagi(prefix: string, platform: NodeJS.Platform): string {
    const packageRoot = platform === 'win32'
      ? path.join(prefix, 'node_modules', '@hagicode', 'cli')
      : path.join(prefix, 'lib', 'node_modules', '@hagicode', 'cli');
    fs.mkdirSync(packageRoot, { recursive: true });
    fs.writeFileSync(path.join(packageRoot, 'package.json'), '{"name":"@hagicode/cli","version":"0.12.0"}\n', 'utf8');
    const binDirectory = platform === 'win32' ? prefix : path.join(prefix, 'bin');
    fs.mkdirSync(binDirectory, { recursive: true });
    fs.writeFileSync(path.join(binDirectory, platform === 'win32' ? 'hagi.cmd' : 'hagi'), '#!/usr/bin/env node\n', 'utf8');
    return packageRoot;
  }

  it('reports an npm-installed hagi under the system global prefix on Linux and macOS', async () => {
    const prefix = path.join(root, 'linux-prefix');
    const packageRoot = installHagi(prefix, 'linux');
    const { runner, calls } = prefixRunner(`${prefix}\n`);

    const result = await detectExistingNpmHagi({ platform: 'linux', runCommand: runner });

    assert.deepEqual(result, { packageRoot });
    assert.deepEqual(calls, [['npm', 'prefix', '-g']]);
  });

  it('reports an npm-installed hagi under the global prefix on Windows', async () => {
    const prefix = path.join(root, 'win-prefix');
    const packageRoot = installHagi(prefix, 'win32');
    const { runner } = prefixRunner(`${prefix}\r\n`);

    const result = await detectExistingNpmHagi({ platform: 'win32', runCommand: runner });

    assert.deepEqual(result, { packageRoot });
  });

  it('reports nothing when the package is not under the prefix, so no notice is shown', async () => {
    const emptyPrefix = path.join(root, 'empty-prefix');
    fs.mkdirSync(emptyPrefix, { recursive: true });
    const { runner } = prefixRunner(`${emptyPrefix}\n`);

    assert.equal(await detectExistingNpmHagi({ platform: 'linux', runCommand: runner }), null);
  });

  it('reports nothing when npm is unavailable or prints no prefix', async () => {
    const failed = prefixRunner('', 127);
    assert.equal(await detectExistingNpmHagi({ platform: 'linux', runCommand: failed.runner }), null);

    const blank = prefixRunner('\n  \n');
    assert.equal(await detectExistingNpmHagi({ platform: 'linux', runCommand: blank.runner }), null);
  });

  it('only reads: an existing install is left unchanged, with no install, update or uninstall command', async () => {
    const prefix = path.join(root, 'upgrade-prefix');
    const packageRoot = installHagi(prefix, 'linux');
    const manifest = path.join(packageRoot, 'package.json');
    const bin = path.join(prefix, 'bin', 'hagi');
    const before = { manifest: fs.readFileSync(manifest, 'utf8'), bin: fs.readFileSync(bin, 'utf8') };
    const { runner, calls } = prefixRunner(`${prefix}\n`);

    const result = await detectExistingNpmHagi({ platform: 'linux', runCommand: runner });

    assert.deepEqual(result, { packageRoot });
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], ['npm', 'prefix', '-g']);
    assert.equal(calls.flat().some((part) => ['install', 'i', 'update', 'uninstall', 'remove', 'rm', 'un'].includes(part)), false);
    assert.equal(fs.readFileSync(manifest, 'utf8'), before.manifest);
    assert.equal(fs.readFileSync(bin, 'utf8'), before.bin);
    assert.equal(fs.existsSync(bin), true);
  });
});
