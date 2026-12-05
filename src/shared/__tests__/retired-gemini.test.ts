import assert from "node:assert/strict"
import fs from "node:fs/promises"
import path from "node:path"
import { describe, it } from "node:test"
import { desktopAgentCliCatalog } from "../agent-cli-catalog.js"
import { runtimeManagedPackageManifestPackages } from "../generated/managed-package-manifest.js"
import { buildManagedNpmPackageDefinitions, findManagedNpmPackage, getSupportedSelectedAgentCliPackageIds, isManagedNpmPackageId, isNpmInstallableAgentCliPackageId } from "../npm-managed-packages.js"
import { readyAgentCliRequirements } from "./agent-cli-metadata.fixture.js"

const localesRoot = path.resolve(process.cwd(), "src/renderer/i18n/locales")
const managedNpmPackages = buildManagedNpmPackageDefinitions(readyAgentCliRequirements())

async function readLocaleCommonFiles(): Promise<Array<{ locale: string; source: string }>> {
  const locales = await fs.readdir(localesRoot)
  return Promise.all(
    locales.map(async (locale) => ({
      locale,
      source: await fs.readFile(path.join(localesRoot, locale, "common.yml"), "utf8"),
    })),
  )
}

describe("retired Gemini CLI", () => {
  it("leaves the directory with 11 entries and no gemini id", () => {
    assert.equal(desktopAgentCliCatalog.length, 11)
    assert.equal(
      desktopAgentCliCatalog.some((entry) => entry.id === "gemini"),
      false,
    )
    assert.equal(
      desktopAgentCliCatalog.some((entry) => entry.commandCandidates.includes("gemini")),
      false,
    )
  })

  it("agrees across the catalog, package definitions and the generated runtime manifest", () => {
    assert.equal(findManagedNpmPackage(managedNpmPackages, "gemini"), null)
    assert.equal(isManagedNpmPackageId("gemini"), false)
    assert.equal(
      managedNpmPackages.some((definition) => definition.packageName === "@google/gemini-cli"),
      false,
    )
    assert.equal(runtimeManagedPackageManifestPackages["@google/gemini-cli"], undefined)
  })

  it("ignores a persisted gemini id without throwing", () => {
    const persistedIds = ["gemini", "codex"]
    assert.deepEqual(getSupportedSelectedAgentCliPackageIds(persistedIds), ["codex"])
    assert.equal(isNpmInstallableAgentCliPackageId("gemini"), false)
  })

  it("keeps no Gemini CLI copy in any locale", async () => {
    const files = await readLocaleCommonFiles()
    assert.ok(files.length > 0)
    for (const { locale, source } of files) {
      assert.doesNotMatch(source, /gemini/i, `${locale} still mentions Gemini`)
    }
  })

  it("states no agent CLI count other than the catalog length", async () => {
    const files = await readLocaleCommonFiles()
    const countPattern = /\b(\d+)\s+(?:[\w-]+\s+){0,3}agent\s+CLIs?\b/gi
    for (const { locale, source } of files) {
      for (const match of source.matchAll(countPattern)) {
        assert.equal(Number(match[1]), desktopAgentCliCatalog.length, `${locale} states "${match[0]}"`)
      }
    }
  })
})
