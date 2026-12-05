import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildManagedNpmPackageDefinitions } from '../../../../shared/npm-managed-packages.js';
import { readyAgentCliRequirements } from '../../../../shared/__tests__/agent-cli-metadata.fixture.js';

const tabSourcePath = fileURLToPath(new URL('./CliPackagesTab.tsx', import.meta.url));

/** The bundled block: from its marker to the first card that closes after it. */
async function bundledBlockSource(): Promise<string> {
  const source = await readFile(tabSourcePath, 'utf8');
  const start = source.indexOf('data-testid="bundled-server-tools"');
  assert.notEqual(start, -1, 'the bundled block must exist');
  const end = source.indexOf('</Card>', start);
  assert.notEqual(end, -1, 'the bundled block must be a closed card');
  return source.slice(start, end);
}

describe('CliPackagesTab bundled Server tools block', () => {
  it('has no action control, selection control or uninstall affordance', async () => {
    const block = await bundledBlockSource();

    assert.doesNotMatch(block, /<Checkbox|<Button|<Switch|<NpmPackageTable/u);
    assert.doesNotMatch(block, /onClick|onCheckedChange|onSelectionChange/u);
    // "installed" in a boolean name is fine; calls and handlers that install, update or uninstall are not.
    assert.doesNotMatch(block, /uninstall|Uninstall|onInstall|onUpdate|\binstall\(|\bupdate\(/u);
  });

  it('renders one row per detected tool and no row for an absent one', async () => {
    const block = await bundledBlockSource();

    assert.match(block, /bundledTools\.map\(\(tool\) =>/u);
    assert.doesNotMatch(block, /id: 'openspec'|id: 'skills'|'openspec'|'skills'/u);
  });

  it('shows the absent-tool notice only when a Server package is installed', async () => {
    const source = await readFile(tabSourcePath, 'utf8');

    assert.match(source, /serverPackageInstalled \? absentBundledToolIds\.map/u);
    assert.match(source, /isServerPackageInstalled\(snapshot\.requirements\)/u);
  });

  it('no longer renders a Required tools table or a required selection group', async () => {
    const source = await readFile(tabSourcePath, 'utf8');

    assert.doesNotMatch(source, /groups\.required/u);
    assert.doesNotMatch(source, /'required'/u);
    assert.doesNotMatch(source, /requiredPackages|requiredHighlightedPackageIds/u);
  });

  it('offers no uninstall or install action for OpenSpec or Skills, because the managed catalog does not list them', () => {
    const catalogIds = buildManagedNpmPackageDefinitions(readyAgentCliRequirements()).map((item) => item.id as string);

    assert.equal(catalogIds.includes('openspec'), false);
    assert.equal(catalogIds.includes('skills'), false);
  });
});
