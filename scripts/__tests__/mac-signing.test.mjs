import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { finalizeMacDmg, resolveMacSigningConfig, signMacApp } from '../mac-signing.mjs'

const MACHO = Buffer.from('cffaedfe0c000001', 'hex')
const SIGNING_ENV = {
  HAGICODE_ENABLE_MAC_SIGNING: 'true',
  CSC_NAME: 'Developer ID Application: Test (TEAMID)',
  APPLE_API_KEY_PATH: '/tmp/key.p8',
  APPLE_API_KEY_ID: 'KEYID',
  APPLE_API_ISSUER: 'ISSUER',
}

async function createApp(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'hagicode-signing-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const app = path.join(root, 'Hagicode Desktop.app')
  const files = {
    main: 'Contents/MacOS/Hagicode Desktop',
    dotnet: 'Contents/Resources/extra/runtime/components/dotnet/runtime/osx-arm64/current/dotnet',
    dylib: 'Contents/Resources/extra/portable-fixed/current/lib/libnative.dylib',
    helper: 'Contents/Frameworks/Hagicode Desktop Helper.app/Contents/MacOS/Hagicode Desktop Helper',
    assembly: 'Contents/Resources/extra/portable-fixed/current/lib/PCode.Web.dll',
  }
  for (const [name, relative] of Object.entries(files)) {
    files[name] = path.join(app, relative)
    await mkdir(path.dirname(files[name]), { recursive: true })
    await writeFile(files[name], name === 'assembly' ? 'MZ managed assembly' : MACHO)
  }
  return { app, files }
}

function record(env) {
  const commands = []
  const run = (command, args) => {
    commands.push([command, ...args])
    return args.includes('submit') ? '{"status":"Accepted"}' : ''
  }
  return { commands, options: { config: resolveMacSigningConfig(env), run } }
}

test('without Apple credentials the bundle is only ad-hoc signed', async (t) => {
  const { app, files } = await createApp(t)
  const { commands, options } = record({})
  signMacApp(app, options)

  assert.ok(commands.every(([command]) => command === 'codesign'))
  const dotnetSteps = commands.filter((command) => command.at(-1) === files.dotnet)
  assert.equal(dotnetSteps[0][1], '--remove-signature', 'the vendor signature is dropped before signing')
  assert.ok(dotnetSteps[1].includes('-'))
  assert.equal(finalizeMacDmg('/tmp/app.dmg', options), false)
})

test('signing path signs every nested Mach-O inside out, then notarizes and staples', async (t) => {
  const { app, files } = await createApp(t)
  const { commands, options } = record(SIGNING_ENV)
  const targets = signMacApp(app, options)

  assert.equal(targets.at(-1), app)
  assert.ok(targets.includes(files.dotnet) && targets.includes(files.dylib))
  assert.ok(!targets.includes(files.assembly), 'managed assemblies are sealed as resources')
  assert.ok(!targets.includes(files.main) && !targets.includes(files.helper), 'main executables are signed with their bundle')
  assert.ok(commands.find((command) => command.at(-1) === files.dotnet && command.includes('--sign')).includes('--entitlements'))
  assert.ok(!commands.find((command) => command.at(-1) === files.dylib && command.includes('--sign')).includes('--entitlements'))
  assert.deepEqual(
    commands.filter(([command]) => command === 'xcrun').map((command) => command.slice(1, 3).join(' ').replace(/ \/.*/, '')),
    ['notarytool submit', 'stapler staple', 'stapler validate'],
  )

  assert.equal(finalizeMacDmg('/tmp/app.dmg', options), true)
})

test('signing without notarization credentials fails instead of shipping a half-signed build', () => {
  assert.throws(() => resolveMacSigningConfig({ HAGICODE_ENABLE_MAC_SIGNING: 'true' }), /notarization credentials/)
})

test('a rejected notarization fails the build', async (t) => {
  const { app } = await createApp(t)
  const config = resolveMacSigningConfig(SIGNING_ENV)
  assert.throws(() => signMacApp(app, { config, run: (_command, args) => (args.includes('submit') ? '{"status":"Invalid"}' : '') }), /not accepted/)
})
