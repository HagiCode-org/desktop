#!/usr/bin/env node
// macOS signing, notarization and verification for the packaged app and DMG.
//
// HAGICODE_ENABLE_MAC_SIGNING=true  Developer ID signing, notarization and stapling.
// (anything else)                   ad-hoc signing only, so the bundle seal stays valid.
// HAGICODE_MAC_SIGNING_DRY_RUN=true print the commands instead of running them.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const ENTITLEMENTS_PATH = path.join(projectRoot, 'resources', 'mac', 'entitlements.plist')

// Thin (32/64 bit, both byte orders) and universal Mach-O magic numbers.
const MACHO_MAGICS = new Set([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xbebafeca])

const read = (env, ...names) => names.map((name) => String(env[name] || '').trim()).find(Boolean) || ''

export function resolveMacSigningConfig(env = process.env) {
  const enabled = read(env, 'HAGICODE_ENABLE_MAC_SIGNING') === 'true'
  const dryRun = read(env, 'HAGICODE_MAC_SIGNING_DRY_RUN') === 'true'
  if (!enabled) {
    return { enabled, dryRun, identity: '-', notary: null }
  }

  const identity = read(env, 'CSC_NAME') || 'Developer ID Application'
  const key = read(env, 'APPLE_API_KEY_PATH', 'HAGICODE_APPLE_API_KEY_PATH')
  const keyId = read(env, 'APPLE_API_KEY_ID')
  const issuer = read(env, 'APPLE_API_ISSUER')
  const appleId = read(env, 'APPLE_ID')
  const password = read(env, 'APPLE_APP_SPECIFIC_PASSWORD')
  const teamId = read(env, 'APPLE_TEAM_ID')

  let notary = null
  if (key && keyId && issuer) {
    notary = ['--key', key, '--key-id', keyId, '--issuer', issuer]
  } else if (appleId && password && teamId) {
    notary = ['--apple-id', appleId, '--password', password, '--team-id', teamId]
  }
  if (!notary) {
    throw new Error('HAGICODE_ENABLE_MAC_SIGNING=true needs notarization credentials: APPLE_API_KEY_PATH, APPLE_API_KEY_ID and APPLE_API_ISSUER, or APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD and APPLE_TEAM_ID.')
  }

  return { enabled, dryRun, identity, notary }
}

export function isMachO(filePath) {
  const header = Buffer.alloc(8)
  const descriptor = fs.openSync(filePath, 'r')
  try {
    if (fs.readSync(descriptor, header, 0, 8, 0) < 8) {
      return false
    }
  } finally {
    fs.closeSync(descriptor)
  }
  const magic = header.readUInt32BE(0)
  // Java class files share 0xcafebabe; their version word is far above any architecture count.
  return MACHO_MAGICS.has(magic) && (magic !== 0xcafebabe || header.readUInt32BE(4) < 40)
}

// Every nested Mach-O file and bundle, deepest first, with the app itself last.
export function collectSigningTargets(appPath) {
  const files = []
  const bundles = []
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        if (/\.(app|framework)$/.test(entry.name)) {
          bundles.push(fullPath)
        }
        walk(fullPath)
      } else if (entry.isFile() && isMachO(fullPath)) {
        files.push(fullPath)
      }
    }
  }
  walk(appPath)

  // A bundle's main executable is signed together with its bundle.
  const mainExecutables = new Set(
    [appPath, ...bundles].map((bundle) => {
      const name = path.basename(bundle).replace(/\.(app|framework)$/, '')
      return bundle.endsWith('.app') ? path.join(bundle, 'Contents', 'MacOS', name) : path.join(bundle, 'Versions', 'A', name)
    }),
  )
  const depth = (target) => target.split(path.sep).length
  return [
    ...[...files.filter((file) => !mainExecutables.has(file)), ...bundles].sort((left, right) => depth(right) - depth(left) || left.localeCompare(right)),
    appPath,
  ]
}

export function buildCodesignArgs(target, config) {
  if (!config.enabled) {
    return ['--force', '--sign', '-', '--timestamp=none', target]
  }
  // Libraries ignore entitlements; only executables and app bundles get them.
  const needsEntitlements = !/\.(dylib|so|framework)$/.test(target)
  return ['--force', '--sign', config.identity, '--timestamp', '--options', 'runtime', ...(needsEntitlements ? ['--entitlements', ENTITLEMENTS_PATH] : []), target]
}

function createRunner(config) {
  return (command, args) => {
    const shown = args.map((arg, index) => (args[index - 1] === '--password' ? '***' : arg))
    if (config.dryRun) {
      console.log(`[mac-signing] dry-run: ${command} ${shown.join(' ')}`)
      return ''
    }
    const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })
    if (result.error || result.status !== 0) {
      throw new Error(`${command} ${shown.join(' ')} failed: ${result.error?.message || result.stderr || result.stdout}`)
    }
    return result.stdout
  }
}

function notarize(artifactPath, config, run) {
  const output = run('xcrun', ['notarytool', 'submit', artifactPath, ...config.notary, '--wait', '--output-format', 'json'])
  if (!config.dryRun && JSON.parse(output).status !== 'Accepted') {
    throw new Error(`Notarization was not accepted for ${path.basename(artifactPath)}: ${output}`)
  }
}

export function signMacApp(appPath, { env = process.env, config = resolveMacSigningConfig(env), run = createRunner(config) } = {}) {
  const targets = collectSigningTargets(appPath)
  console.log(`[mac-signing] ${config.enabled ? 'Developer ID' : 'ad-hoc'} signing ${targets.length} Mach-O files and bundles in ${path.basename(appPath)}`)
  const vendored = path.join(appPath, 'Contents', 'Resources', 'extra') + path.sep
  for (const target of targets) {
    // Vendor signatures can be unusable: the .NET host carries mismatched timestamps, and the
    // codesign of macOS 15 refuses to replace it. Drop them before signing.
    if (target.startsWith(vendored)) {
      run('codesign', ['--remove-signature', target])
    }
    run('codesign', buildCodesignArgs(target, config))
  }
  run('codesign', ['--verify', '--deep', '--strict', appPath])

  if (config.enabled) {
    const workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'hagicode-notarize-'))
    try {
      const archivePath = path.join(workDirectory, 'app.zip')
      run('ditto', ['-c', '-k', '--keepParent', appPath, archivePath])
      notarize(archivePath, config, run)
      run('xcrun', ['stapler', 'staple', appPath])
      run('xcrun', ['stapler', 'validate', appPath])
      run('spctl', ['--assess', '--type', 'execute', '--verbose', appPath])
    } finally {
      fs.rmSync(workDirectory, { recursive: true, force: true })
    }
  }
  return targets
}

export function finalizeMacDmg(dmgPath, { env = process.env, config = resolveMacSigningConfig(env), run = createRunner(config) } = {}) {
  if (!config.enabled) {
    return false
  }
  run('codesign', ['--force', '--sign', config.identity, '--timestamp', dmgPath])
  notarize(dmgPath, config, run)
  run('xcrun', ['stapler', 'staple', dmgPath])
  run('xcrun', ['stapler', 'validate', dmgPath])
  run('spctl', ['--assess', '--type', 'open', '--context', 'context:primary-signature', '--verbose', dmgPath])
  return true
}

// Electron Packager afterComplete hook.
export function signForgeMacApplication(finalPath, _electronVersion, platform, _arch, done) {
  try {
    if (platform === 'darwin') {
      const bundle = fs.readdirSync(finalPath).find((entry) => entry.endsWith('.app'))
      if (!bundle) {
        throw new Error(`No .app bundle found in ${finalPath}`)
      }
      signMacApp(path.join(finalPath, bundle))
    }
    done()
  } catch (error) {
    done(error)
  }
}

// `node scripts/mac-signing.mjs <app-or-dmg>` signs one artifact by hand.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const target = process.argv[2]
  if (!target) {
    console.error('Usage: node scripts/mac-signing.mjs <path to .app or .dmg>')
    process.exit(1)
  }
  if (target.endsWith('.dmg')) {
    finalizeMacDmg(path.resolve(target))
  } else {
    signMacApp(path.resolve(target))
  }
}
