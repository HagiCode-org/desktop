import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'

const sidebarPath = path.resolve(process.cwd(), 'src/renderer/components/SidebarNavigation.tsx')

describe('sidebar official website entry', () => {
  it('no longer wires the removed about feed into the sidebar', async () => {
    const source = await fs.readFile(sidebarPath, 'utf8')

    assert.doesNotMatch(source, /loadBundledSidebarAbout/)
    assert.doesNotMatch(source, /refreshSidebarAboutModel/)
    assert.doesNotMatch(source, /navigation\.about/)
    assert.doesNotMatch(source, /data-about-source/)
    assert.doesNotMatch(source, /google\.com\/s2\/favicons/)
    assert.doesNotMatch(source, /<PopoverContent/)
    assert.doesNotMatch(source, /grid grid-cols-4 gap-2/)
  })

  it('keeps the scroll region and removes duplicated hard-coded links', async () => {
    const source = await fs.readFile(sidebarPath, 'utf8')

    assert.match(
      source,
      /<ScrollArea\s+className="h-full \[&_\[data-slot=scroll-area-scrollbar\]\]:w-1\.5! \[&_\[data-slot=scroll-area-scrollbar\]\]:p-0\.5! \[&_\[data-slot=scroll-area-thumb\]\]:bg-border\/65! \[&_\[data-slot=scroll-area-viewport\]>div\]:block!"\s+type="auto"/,
    )
    assert.doesNotMatch(source, /tech-support/)
    assert.doesNotMatch(source, /discord-community/)
    assert.doesNotMatch(source, /github-project/)
  })

  it('keeps the official website entry without an ecosystem sites list', async () => {
    const source = await fs.readFile(sidebarPath, 'utf8')

    assert.match(source, /handleNavClick\(officialWebsiteItem\)/)
    assert.doesNotMatch(source, /related-sites|RelatedSites|hagilight-core/)
    assert.doesNotMatch(source, /community/)
    assert.doesNotMatch(source, /tasks\.hagicode\.com|cost\.hagicode\.com|status\.hagicode\.com|builder\.hagicode\.com|HagiTask/)
  })
})
