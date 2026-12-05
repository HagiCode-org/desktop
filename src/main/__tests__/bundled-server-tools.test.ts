import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { detectBundledServerTools } from '../bundled-server-tools.js';

describe('detectBundledServerTools', () => {
  let root: string;

  before(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'bundled-server-tools-'));
  });

  after(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  /** Writes a fake Server package: each entry is a file in `bin/`; a null content leaves the file out. */
  function makePackage(name: string, files: Record<string, string | null>): string {
    const dir = path.join(root, name);
    const bin = path.join(dir, 'bin');
    fs.mkdirSync(bin, { recursive: true });
    for (const [file, content] of Object.entries(files)) {
      if (content !== null) {
        fs.writeFileSync(path.join(bin, file), content);
      }
    }
    return dir;
  }

  it('reports both tools with their versions when both are bundled', () => {
    const dir = makePackage('both', {
      'openspec.mjs': '// artifact',
      'openspec.version': '2.3.0\n',
      'skills.mjs': '// artifact',
      'skills.version': '1.10.1',
    });

    assert.deepEqual(detectBundledServerTools(dir), [
      { id: 'openspec', displayName: 'OpenSpec', version: '2.3.0' },
      { id: 'skills', displayName: 'Skills', version: '1.10.1' },
    ]);
  });

  it('omits an absent tool and keeps the present one', () => {
    const dir = makePackage('only-openspec', {
      'openspec.mjs': '// artifact',
      'openspec.version': '2.3.0',
    });

    assert.deepEqual(detectBundledServerTools(dir), [
      { id: 'openspec', displayName: 'OpenSpec', version: '2.3.0' },
    ]);
  });

  it('gives no row for a tool whose artifact is absent, even when its version file exists', () => {
    const dir = makePackage('version-only', { 'skills.version': '1.10.1' });

    assert.deepEqual(detectBundledServerTools(dir), []);
  });

  it('reports the version as null when the version file is missing', () => {
    const dir = makePackage('no-version', {
      'openspec.mjs': '// artifact',
      'skills.mjs': '// artifact',
    });

    assert.deepEqual(
      detectBundledServerTools(dir).map((tool) => [tool.id, tool.version]),
      [['openspec', null], ['skills', null]],
    );
  });

  it('reports the version as null for an empty, malformed or oversized version file', () => {
    const malformed = makePackage('bad-version', {
      'openspec.mjs': '// artifact',
      'openspec.version': '   \n',
      'skills.mjs': '// artifact',
      'skills.version': 'latest; rm -rf /',
    });
    assert.deepEqual(detectBundledServerTools(malformed).map((tool) => tool.version), [null, null]);

    const oversized = makePackage('big-version', {
      'openspec.mjs': '// artifact',
      'openspec.version': `1.0.0${'x'.repeat(300)}`,
    });
    assert.equal(detectBundledServerTools(oversized)[0].version, null);
  });

  it('reports the version as null when the version file cannot be read, and never fails the list', () => {
    const dir = makePackage('unreadable', { 'openspec.mjs': '// artifact' });
    // A directory where the version file should be cannot be read as a file.
    fs.mkdirSync(path.join(dir, 'bin', 'openspec.version'));

    assert.deepEqual(detectBundledServerTools(dir), [
      { id: 'openspec', displayName: 'OpenSpec', version: null },
    ]);
  });

  it('returns an empty list for a null, undefined, blank or missing root and never throws', () => {
    assert.deepEqual(detectBundledServerTools(null), []);
    assert.deepEqual(detectBundledServerTools(undefined), []);
    assert.deepEqual(detectBundledServerTools('   '), []);
    assert.deepEqual(detectBundledServerTools(path.join(root, 'does-not-exist')), []);
  });
});
