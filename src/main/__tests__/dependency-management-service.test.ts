import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it } from 'node:test'
import { resolveCommandLaunch } from '../toolchain-launch.js'

const servicePath = path.resolve(process.cwd(), 'src/main/dependency-management-service.ts')

describe('dependency management service contract', () => {
  it('detects external Node/npm state without mutation or SDK sync code', async () => {
    const source = await fs.readFile(servicePath, 'utf8')

    assert.match(source, /private async detectExternalEnvironment\(\)/)
    assert.match(source, /source: 'externally-managed'/)
    assert.match(source, /resolveExternalNpmGlobalPrefix/)
    assert.match(source, /resolveExternalNpmGlobalModulesRoot/)
    assert.match(source, /resolveExternalNpmCacheRoot/)
  })

  it('keeps npm mirror settings opt-in', async () => {
    const source = await fs.readFile(servicePath, 'utf8')

    assert.match(source, /const DEFAULT_MIRROR_SETTINGS: NpmMirrorSettingsInput = \{\s*enabled: false,?\s*\}/)
    assert.match(source, /return this\.normalizeMirrorSettings\(DEFAULT_MIRROR_SETTINGS\)/)
  })

  it('uses the shared resolver for managed and external CLI discovery', async () => {
    const source = await fs.readFile(servicePath, 'utf8')

    assert.match(source, /private async getManagedPackagePaths[\s\S]*?executablePath: await resolveManagedCliExecutablePath\(\{/)
    assert.match(source, /private async findExecutableOnPath[\s\S]*?resolveManagedCliExecutablePath\(\{/)
    assert.doesNotMatch(source, /where\.exe/)
  })
})

describe('Windows command launch contract', () => {
  it('keeps .cmd wrappers on the shell-aware launch path for Program Files installs', () => {
    const launch = resolveCommandLaunch('C:\\Program Files (x86)\\Steam\\steamapps\\common\\HagiCode\\resources\\extra\\toolchain\\node\\npm.cmd', 'win32')

    assert.equal(launch.command, '"C:\\Program Files (x86)\\Steam\\steamapps\\common\\HagiCode\\resources\\extra\\toolchain\\node\\npm.cmd"')
    assert.equal(launch.shell, true)
  })

  it('keeps managed npm work on the direct argument-list path', async () => {
    const source = await fs.readFile(servicePath, 'utf8')

    assert.match(source, /command: launch\.command,\s*args,\s*env,\s*shell: options\.shell \?\? launch\.shell/)
    assert.doesNotMatch(source, /commandChain:/)
  })
})

describe('HAGI CLI existing npm install', () => {
  it('never uninstalls, removes or downgrades an npm-installed hagi from the dependency paths', async () => {
    const service = await fs.readFile(servicePath, 'utf8')
    const dependencyManager = await fs.readFile(path.resolve(process.cwd(), 'src/main/dependency-manager.ts'), 'utf8')

    assert.doesNotMatch(service, /['"](uninstall|remove|rm|un)['"]/u)
    assert.doesNotMatch(dependencyManager, /hagi-cli|@hagicode\/cli/u)
  })

  it('reports the existing install in the snapshot through a probe that never blocks the snapshot', async () => {
    const service = await fs.readFile(servicePath, 'utf8')

    assert.match(service, /const existingNpmHagi = await this\.probeExistingNpmHagi\(\)\.catch\(\(\) => null\)/)
    assert.match(service, /existingNpmHagi,\n\s*bundledTools,\n\s*generatedAt/)
  })
})

describe('Unix login-shell environment and native CLI fallback', () => {
  it('merges login-shell PATH, Finder fallback dirs, and ~/.local/bin without prepending managed npm bin', async () => {
    const service = await fs.readFile(servicePath, 'utf8')

    assert.match(service, /loadConsoleEnvironment/)
    assert.match(service, /private async resolveExternalCommandEnv\(\)/)
    assert.match(service, /path\.join\(this\.homeDir, '\.local', 'bin'\)/)
    assert.match(service, /'\/opt\/homebrew\/bin', '\/usr\/local\/bin'/)
  })

  it('falls back to probing binName on PATH when npm package metadata is absent', async () => {
    const service = await fs.readFile(servicePath, 'utf8')

    assert.match(service, /const nativeFallback = await this\.detectExecutableFallbackStatus\(definition, commandEnv\)/)
    assert.match(service, /private async detectExecutableFallbackStatus\(/)
  })
})
