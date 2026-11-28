import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const sourcePath = fileURLToPath(new URL('./NpmPackageGroups.tsx', import.meta.url));

describe('NpmPackageTable batch selection contract', () => {
  it('renders required markers and emits checkbox selection changes', async () => {
    const source = await readFile(sourcePath, 'utf8');
    assert.match(source, /item\.definition\.required === true/);
    assert.match(source, /dependencyManagement\.batch\.requiredLabel/);
    assert.match(source, /<Checkbox/);
    assert.match(source, /onSelectionChange\(nextIds\)/);
  });

  it('disables selection and install-related rows when the Server metadata is unavailable', async () => {
    const source = await readFile(sourcePath, 'utf8');
    assert.match(source, /isPackageSelectable\(item\)/);
    assert.match(source, /<Checkbox[\s\S]*?disabled=\{!selectable\}/);
    assert.match(source, /aria-disabled=\{!selectable\}/);
    assert.match(source, /dependencyManagement\.packageStatus\.requirementsUnavailable/);
    assert.match(source, /getRequirementsUnavailableNoticeKey\(item\.definition\)/);
  });

  it('opens only the vetted website links through the preload bridge', async () => {
    const source = await readFile(sourcePath, 'utf8');
    assert.match(source, /getPackageWebsiteLinks\(item\.definition\)/);
    assert.match(source, /window\.electronAPI\.openExternal\(url\)/);
    assert.match(source, /dependencyManagement\.package\.\$\{link\.kind\}/);
  });
});
