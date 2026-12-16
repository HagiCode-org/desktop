# Development Guide

This document provides detailed information about developing and debugging HagiCode Desktop.

## Table of Contents

- [Update Source Configuration](#update-source-configuration)
- [macOS ARM64 Native Library Requirements](#macos-arm64-native-library-requirements)
- [Native Library Verification](#native-library-verification)
- [Development Workflow](#development-workflow)
- [Environment Variables](#environment-variables)
- [Web Service Runtime Recovery](#web-service-runtime-recovery)
- [Prompt Resource Resolution](#prompt-resource-resolution)
- [Debugging](#debugging)

## Update Source Configuration

HagiCode Desktop supports multiple update sources for fetching application versions. By default, the application uses the official HTTP index source for both development and production builds.

### Official Regional Update Sources

Desktop offers two official HTTP index sources:

- **China mainland**: `https://index.hagicode.com/server/index.json`
- **International**: `https://dl-server.hagicode.com/index.json`

The mainland source remains the default for new installations. Existing active/default selections and custom sources are preserved when upgrading; both official choices appear in the package-source selector and use the same version-list and installation flow.

### Environment Variable Override

For development and testing purposes, you can override the default update source using the `UPDATE_SOURCE_OVERRIDE` environment variable.

#### Usage

```bash
# Linux/macOS
export UPDATE_SOURCE_OVERRIDE='{"type":"local-folder","name":"Local Dev Source","path":"/path/to/packages"}'
pnpm run dev

# Windows (PowerShell)
$env:UPDATE_SOURCE_OVERRIDE='{"type":"local-folder","name":"Local Dev Source","path":"C:\\path\\to\\packages"}'
pnpm run dev

# Windows (Command Prompt)
set UPDATE_SOURCE_OVERRIDE={"type":"local-folder","name":"Local Dev Source","path":"C:\\path\\to\\packages"}
pnpm run dev
```

#### Supported Source Types

##### 1. Local Folder Source

For local development and testing:

```json
{
  "type": "local-folder",
  "name": "Local Development",
  "path": "/path/to/release-packages"
}
```

##### 2. HTTP Index Source

For custom HTTP index servers:

```json
{
  "type": "http-index",
  "name": "Custom HTTP Source",
  "indexUrl": "https://custom-server.com/index.json"
}
```

##### 3. GitHub Release Source

For GitHub release sources:

```json
{
  "type": "github-release",
  "name": "GitHub Releases",
  "owner": "owner-name",
  "repo": "repo-name",
  "token": "optional-github-token"
}
```

### Configuration Validation

When using `UPDATE_SOURCE_OVERRIDE`, the configuration is validated for:

- Required fields based on source type
- Valid source type (`local-folder`, `github-release`, `http-index`)
- Proper JSON format

Invalid configurations will fall back to the default HTTP index source with a warning logged to the console.

## Development Workflow

## Microsoft Store Packaging Contract

Desktop owns the Microsoft Store packaging contract used by `repos/win_store_packer`.

MSIX / Microsoft Store and standard Desktop runs use the externally installed Node/npm environment. There is no dependency-management mode switch.

### Store metadata source

Store-specific identity and capability metadata lives in `config/store-package.json`.

The Desktop MSIX contract now keeps the default package virtualization behavior; `runFullTrust` remains required, but `unvirtualizedResources` is no longer part of the supported capability set.

That file is the source of truth for:

- package identity fields such as `displayName`, `publisher`, and `identityName`
- Store language and capability declarations
- the Desktop runtime injection path that maps to packaged `extra/portable-fixed/current`
- default output paths for Store build metadata

### Workflow-facing entrypoint

Run the Desktop Store build locally with:

```bash
pnpm run build:win:store \
  --server-payload-path /abs/path/to/server-runtime \
  --artifact-output-dir /abs/path/to/output \
  --metadata-output-path /abs/path/to/store-build-metadata.json \
  --overlay-output-path /abs/path/to/forge.store-config.json \
  --platform-id win-x64
```

Supported parameters:

- `--store-config-path`: override the Desktop Store config source
- `--server-payload-path`: validate and inject an external Server payload
- `--runtime-injection-path`: override the default injection root
- `--artifact-output-dir`: choose where `.msix` outputs are written
- `--metadata-output-path`: write workflow-consumable Desktop build metadata
- `--overlay-output-path`: write the generated Store Forge overlay
- `--platform-id`: record the workflow platform identity in metadata
- `--dry-run`: emit a synthetic Store artifact without Windows packaging tools

Release-facing Store runs can carry a Microsoft Store version injected by `win_store_packer`. Desktop resolves that value from `HAGICODE_WINDOWS_STORE_VERSION` or `package.json.hagicodeDesktop.windowsStoreVersion`, emits it in Store build metadata, and surfaces it in the sidebar footer beside the Desktop and Web versions only when the value exists, without changing Desktop's own version sequencing or meaning.

Optional PSF injection for MSIX child-process containment uses environment flags rather than extra CLI switches:

```bash
HAGICODE_ENABLE_PSF=true \
HAGICODE_PSF_DIR=/absolute/path/to/psf \
pnpm run build:win:store \
  --server-payload-path /abs/path/to/server-runtime
```

The PSF directory must provide `PsfLauncher64.exe`, `PsfRuntime64.dll`, `ProcessLauncherFixup64.dll`, and `FileRedirectionFixup64.dll`. Desktop will then rewrite the MSIX manifest entry to `PsfLauncher64.exe` during `prepare-msix`, and Forge will inject the PSF binaries plus the generated `config.json` into each packaged Windows output during `postPackage`.

### Expected outputs

The Store build writes:

- a generated Store overlay config
- one or more Store package artifacts
- metadata that records the Store config source, Desktop source ref, Microsoft Store version, payload source, effective injection path, and produced artifact paths

`win_store_packer` consumes that metadata directly during signing finalization and release publication. It should not re-derive Desktop packaging state independently.
`win_store_packer` accepts Desktop Store build metadata without the obsolete PM2 toolchain field. Desktop validates the packaged .NET runtime and rejects Desktop-managed Node/PM2 assets before handing artifacts to the packer.

### Starting Development Mode

```bash
# Start all development processes
pnpm run dev
```

This command:
1. Starts the Vite dev server for the renderer process
2. Compiles the main process in watch mode
3. Builds the preload script in watch mode
4. Launches Electron with the development configuration

`pnpm run dev` prepares the managed .NET runtime before Electron launches. Desktop does not stage or bundle Node or PM2; host Node/npm remains external and is used only for CLI package management and build tooling.

### Building for Production

```bash
# Build all components
pnpm run build:all

# Build and verify
pnpm run build:prod
```

Platform packaging commands (`build:linux`, `build:win`, `build:mac:x64`, `build:mac:arm64`) stage the Desktop .NET runtime inputs with `scripts/prepare-embedded-runtime.js` before `electron-forge`. No global hagiscript install is required. Node/npm remains external.

### Running Smoke Tests

```bash
# Quick validation
pnpm run smoke-test

# Verbose output
pnpm run smoke-test:verbose
```

The smoke test validates the staged and packaged .NET runtime and rejects Desktop-managed Node/PM2 assets; Node/npm is supplied by the host environment.

### Managed npm packages and the Node version

The managed package `@hagicode/cli` (executable `hagi`) is not pinned in Desktop. Its version, install spec and minimum come from the `agent-cli-metadata.json` file in the installed Server package (see `src/main/agent-cli-metadata-reader.ts`). OpenSpec and Skills are no longer installed or checked by Desktop: the Server package bundles them, and Desktop only reports what it finds in the Server package's `bin/` (see `src/main/bundled-server-tools.ts`). Its published `engines.node` is `>=24.0.0`. The managed install runs a bare `npm` from `PATH` and deletes `npm_node_execpath`, so the Node that runs the install is whichever `node` is first on the user's `PATH`.

Observed on 2026-11-27 with `@hagicode/cli@0.12.0` installed into a scratch prefix (`npm install -g --prefix <dir>`):

- Node 22.23.5 with npm 11.21.3: the install exits 0 and prints an `EBADENGINE` warning (`required: { node: '>=24.0.0' }`). `hagi help` then runs and exits 0. Because the install exits 0, the mismatch is only a warning in that run; by the code path in `dependency-management-service.ts`, the package then reads as installed (Desktop itself was not run for this check).
- Node 24.18.0 (the development Node): the install exits 0 with no engine warning.
- Not tested: Node 20 and older. `hagi --version` is not a supported flag (`error: unknown option`), so the version comes from the installed package's `package.json`, not from an executable probe.

See [npm management](./npm-management.md) for the catalog and pin rules.

### CLI Process Execution

Desktop main-process code should use `src/main/utils/cli-executor.ts` for bounded CLI work where the command is expected to finish and return stdout, stderr, an exit code, or a timeout/cancellation result. Use `executeCli` for captured output and `executeCliStreaming` when callers need live stdout/stderr callbacks plus a final normalized result.

On Windows, the dependency-management batch dialog lets users choose Command Prompt or PowerShell and only previews and copies the generated script; Desktop does not execute it. The default remains the existing cmd format, while PowerShell output is compatible with Windows PowerShell 5.1.

Bounded shell chains must opt in with an explicit executable, such as `commandChain: { shell: "powershell.exe" }`, and pass the complete chain as `command` text. The executor validates the supported shell-specific separators and launches the unchanged text once through that executable. Treat this text as trusted shell source: do not interpolate external values into it; pass dynamic values as direct executable arguments instead. Missing or unsupported shell selections and invalid chains fail before spawning. Calls that omit `commandChain`, including `.cmd`/`.bat` wrappers and non-Windows commands, retain their existing behavior.

Direct `child_process` usage remains acceptable when the desktop application must retain ownership of a process handle or lifecycle. Keep direct process management for the Desktop-owned .NET backend, detached terminal handoffs, restart/stop flows, and interactive development helpers where the child process must stay attached to the parent process. Auxiliary services such as code-server remain externally managed; Desktop does not supervise them.

### Region-Aware Source Fallback

Desktop now preserves structured `official` and `github-release` download sources from the HTTP index metadata so the main-process installer can route fallback traffic deterministically:

- `CN` locale snapshots prefer `official` first, then `github-release`
- `INTERNATIONAL` locale snapshots prefer `github-release` first, then `official`
- locale detection failures (`matchedRule = error-fallback`) deliberately fall back to `official` first

This priority only affects the HTTP/source-fallback path. Torrent-first behavior, `sha256` verification, extraction, and legacy single-source `directUrl` / `path` assets keep their existing semantics.

### Focused Verification

When touching desktop download routing, run the targeted main-process checks from `repos/hagicode-desktop`:

```bash
pnpm exec tsc --noEmit
pnpm exec tsc
node --test dist/main/__tests__/http-index-source-hybrid.test.js dist/main/__tests__/hybrid-download-coordinator.test.js dist/main/__tests__/region-detector.test.js
```

Use mocked `RegionDetector` results for `CN`, `INTERNATIONAL`, and `error-fallback` when smoke-checking fallback order. Assets use `directUrl` as the primary download URL; `downloadSources` (structured) contain `official` and optionally `cloudflare` sources for hybrid structured fallback. The legacy `downloadUrl` path has been removed.

## Clipboard Integration

Desktop now keeps standard clipboard behavior at the host layer even when
`autoHideMenuBar` is enabled:

- The application menu always registers the standard Electron `Edit` roles for
  undo, redo, cut, copy, paste, and select-all.
- Main-window content, attached WebView content, and in-app Hagicode windows
  all share the same focus-aware editing context-menu wiring.
- Native renderer copy actions should use the renderer clipboard helper so the
  browser clipboard API stays the first choice and the preload bridge is used
  only as a secure fallback.

### Manual Verification Checklist

Run these four checks after touching desktop clipboard behavior:

1. Copy and paste inside a native desktop input, such as the remote-mode URL
   field in Settings.
2. Copy and paste inside an input rendered by the embedded WebView.
3. Select read-only text inside the embedded WebView, then confirm the
   right-click menu exposes `Copy` and writes to the system clipboard.
4. Open Hagicode in a dedicated in-app window and confirm copy/paste shortcuts
   still apply to the focused field there.

## Environment Variables

### Application-Level Variables

- `NODE_ENV`: Set to `development` for development mode
- `HAGICO_CONFIG_PATH`: Optional path to configuration directory
- `UPDATE_SOURCE_OVERRIDE`: Override default update source (see above)
- `HAGICODE_DISABLE_ELECTRON_SANDBOX`: Optional process-level Electron sandbox disable override for restricted launch environments

### Electron Sandbox Disable Override

`HAGICODE_DISABLE_ELECTRON_SANDBOX` is an opt-in startup escape hatch for environments where Chromium sandbox startup fails before HagiCode Desktop becomes usable. When the value is truthy, the main process appends Electron's process-level `no-sandbox` command-line switch during early bootstrap before any managed `BrowserWindow` is created.

Accepted truthy values are case-insensitive and may include surrounding whitespace:

- `1`
- `true`
- `yes`
- `on`

Any missing value or other value keeps the default startup path and does not append sandbox-disabling switches for this feature.

#### Development Launch Examples

Run from `repos/hagicode-desktop`.

```bash
# Linux/macOS development mode
HAGICODE_DISABLE_ELECTRON_SANDBOX=1 pnpm run dev

# Windows PowerShell development mode
$env:HAGICODE_DISABLE_ELECTRON_SANDBOX = '1'
pnpm run dev

# Windows Command Prompt development mode
set HAGICODE_DISABLE_ELECTRON_SANDBOX=1
pnpm run dev
```

If you want to verify the built app path without packaging first, the same variable works with `npm start` because that command builds all desktop components and then launches Electron:

```bash
HAGICODE_DISABLE_ELECTRON_SANDBOX=true npm start
```

#### Packaged Launch Examples

For packaged builds, set the variable in the shell, shortcut, service wrapper, or launcher script before starting the desktop executable:

```bash
# Linux packaged executable
HAGICODE_DISABLE_ELECTRON_SANDBOX=yes ./Hagicode\ Desktop

# macOS packaged app bundle
HAGICODE_DISABLE_ELECTRON_SANDBOX=on open -a "Hagicode Desktop"
```

```powershell
# Windows PowerShell packaged executable
$env:HAGICODE_DISABLE_ELECTRON_SANDBOX = 'true'
& '.\Hagicode Desktop.exe'
```

#### Sandbox Terminology

- `HAGICODE_DISABLE_ELECTRON_SANDBOX` is a process-level launch override. It appends Electron/Chromium startup switches before managed windows are created.
- `webPreferences.sandbox` is a per-window renderer preference. Existing HagiCode Desktop managed windows keep their current renderer sandbox settings; this environment variable does not rewrite them.
- `app.enableSandbox()` enables sandboxing for renderers globally when used before renderer creation. This override is the opposite kind of emergency compatibility path and does not call `app.enableSandbox()`.
- `nodeIntegration` controls whether renderer code can access Node.js APIs. This feature does not change any existing `nodeIntegration` value and must not be used as the sandbox toggle.

Disabling Electron sandboxing weakens Chromium's process isolation and security boundaries for the whole desktop process. Use this only as a temporary compatibility workaround in restricted environments where the default launch path fails, and prefer fixing the host environment when possible. Startup logs include either `Electron sandbox override skipped` or a warning that `HAGICODE_DISABLE_ELECTRON_SANDBOX` disabled Electron sandboxing so support diagnostics can distinguish default and override-enabled launches.

### Example Configuration

```bash
# Development with local source
NODE_ENV=development \
HAGICO_CONFIG_PATH=./local_data_root \
UPDATE_SOURCE_OVERRIDE='{"type":"local-folder","name":"Local","path":"/path/to/packages"}' \
pnpm run dev
```

## Web Service Runtime State

Desktop persists web service bind configuration only. Managed service lifecycle
state is reconciled through a runtime-scoped, verified process identity rather
than a PM2 process name or a port-only listener.

### Runtime State File

- Location: `<userData>/config/web-service.json`
- Core fields:
  - `lastSuccessfulHost`
  - `lastSuccessfulPort`
  - `savedAt`

Desktop treats the persisted listen host as the bind address. The renderer and
WebView derive a separate client-facing access URL from that host, so wildcard
binds such as `0.0.0.0` still open through loopback (`127.0.0.1`) locally.

### Lifecycle Decision Order

1. Resolve the framework-dependent backend DLL and managed .NET executable.
2. Reconcile a saved backend process identity using its PID, executable, and creation identity; never adopt a process because it owns the configured port.
3. Start, restart, and stop the child process directly, with HTTP readiness and health checks.
4. Stop only the verified Desktop-owned process tree. If a legacy process cannot be safely reconciled, block startup with actionable diagnostics.

## Embedded Runtime Staging

Desktop-hosted Hagicode Server startup uses a pinned private `dotnet` runtime instead of `start.ps1` / `start.sh`.
Windows and Linux builds now stage the runtime from a single manifest:

- Manifest: `resources/manifest.yml` (`desktopExtensions.embeddedRuntime`)
- Current pinned channel: `.NET 10.0`
- Current pinned release: `10.0.13` (release date `2026-10-13`)
- Official release metadata: `https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/10.0/releases.json`
- Official download host allowlist: `builds.dotnet.microsoft.com`
- Supported Desktop private-runtime package targets in this flow:
  - `linux-x64`
  - `win-x64`

### Manifest format

```json
{
  "channelVersion": "10.0",
  "releaseVersion": "10.0.13",
  "source": {
    "provider": "microsoft",
    "releaseMetadataUrl": "https://dotnetcli.blob.core.windows.net/dotnet/release-metadata/10.0/releases.json",
    "allowedDownloadHosts": ["builds.dotnet.microsoft.com"]
  },
  "platforms": {
    "linux-x64": {
      "rid": "linux-x64",
      "archiveType": "tar.gz",
      "downloadUrl": "https://builds.dotnet.microsoft.com/dotnet/aspnetcore/Runtime/10.0.13/aspnetcore-runtime-10.0.13-linux-x64.tar.gz"
    },
    "win-x64": {
      "rid": "win-x64",
      "archiveType": "zip",
      "downloadUrl": "https://builds.dotnet.microsoft.com/dotnet/aspnetcore/Runtime/10.0.13/aspnetcore-runtime-10.0.13-win-x64.zip"
    }
  }
}
```

Update the manifest first whenever Desktop should move to a newer Microsoft runtime release.
The staging script, smoke tests, and GitHub Actions cache key all read from this file.

### Expected staged layout

Packaging expects the staged runtime layout below before `electron-forge` runs:

```
build/embedded-runtime/current/
??? dotnet/
    ??? <rid>/
        ??? dotnet[.exe]
        ??? .hagicode-runtime.json
        ??? host/fxr/10.0.13/...
        ??? shared/Microsoft.NETCore.App/10.0.13/...
        ??? shared/Microsoft.AspNetCore.App/10.0.13/...
```

The `.hagicode-runtime.json` file is generated during staging and travels with the packaged runtime.
Desktop startup uses it to distinguish:

- missing runtime payload
- unofficial runtime source
- pinned-version mismatch
- service payload incompatibility

### Desktop-owned .NET backend

Desktop directly starts the validated framework-dependent backend DLL as a child of its managed .NET executable. It keeps the child handle, serializes lifecycle operations, verifies HTTP readiness and health, and records runtime-scoped process identity for safe shutdown and stale-process recovery. No PM2 daemon, ecosystem file, or Desktop-bundled Node/PM2 installation is required.

If a managed service descendant or maintenance script needs the Desktop-pinned .NET runtime, use the inherited `DOTNET_ROOT`/`HAGICODE_DOTNET_EXE` environment contract. Desktop does not prepend a bundled Node/npm payload to `PATH` / `Path`.

Old PM2 state files are ignored. Desktop only manages processes it launches and verifies itself; a process already occupying the configured port blocks startup and must be stopped separately.

The `.env` file can contain sensitive runtime values. Desktop logs generated file paths and key counts only; it must not log the generated `.env` contents.

### Portable version payload contract

Steam-style portable-version builds can optionally bundle a fixed server payload under `resources/portable-fixed/current/` before `electron-forge` runs.

Expected layout:

```text
resources/portable-fixed/
??? current/
    ??? manifest.json
    ??? config/
    ??? lib/
        ??? PCode.Web.dll
        ??? PCode.Web.runtimeconfig.json
        ??? PCode.Web.deps.json
```

Packaging copies `resources/portable-fixed` into `resources/extra/portable-fixed`, so packaged builds look for the active portable payload at:

- Linux/Windows: `process.resourcesPath/extra/portable-fixed/current`
- macOS: `Contents/Resources/extra/portable-fixed/current`

If `current/` is missing, Desktop stays in normal mode. If `current/` exists but the required files are incomplete, Desktop logs the validation failure and safely falls back to normal mode.

Portable-version builds intentionally skip the first-run download flow and the managed CLI guidance. Steam-ready packaging uses the external Node/npm environment and the same catalog-driven manual handoff for CLI packages.

### Steam Linux startup compatibility

Packaged Linux builds now evaluate Steam runtime hints before the first `BrowserWindow` is created.

- Direct CLI startup already works and stays on the default graphics path.
- Steam-launched packaged Linux sessions are detected early for diagnostics and host relaunch, but they do not force Electron graphics switches by default.
- Steam-launched packaged Linux sessions keep the default Electron sandbox path. The `HAGICODE_DISABLE_ELECTRON_SANDBOX` escape hatch remains opt-in and is not set by the Steam wrapper.
- If Steam wraps the executable in pressure-vessel, Desktop attempts to relaunch the real process on the host through `steam-runtime-launch-client --host` before creating the first renderer. This avoids Steam Runtime GTK/GSettings/VAAPI mismatches on Fedora/KDE while keeping Steam's launcher process waiting for the host process to exit. The host-launched process stays on the host graphics stack instead of forcing X11 software rendering.
- The detector records `launchSource`, whether compatibility mode was enabled or skipped, and the `detectorCategory` that explains the decision.
- Later startup-failure payloads preserve the same compatibility snapshot so service-start triage can separate graphics-mode handling from unrelated errors.

Look for structured main-process logs like:

```text
[StartupCompatibility] Steam Linux compatibility mode enabled {
  launchSource: 'steam',
  compatibilityMode: 'steam-linux-detected',
  compatibilityEnabled: true,
  detectorCategory: 'steam-runtime-env+portable-payload'
}
```

Validation guidance for packaged Linux artifacts:

1. Launch the packaged app directly from a shell and confirm the log records `compatibilityEnabled: false` with `launchSource: 'direct-cli'`.
2. Launch the same packaged payload through Steam and confirm the log records `compatibilityEnabled: true` before the first window is created.
3. If service startup later fails, copy the startup-failure log and verify the `[StartupCompatibility]` line is still present at the top of the captured diagnostics.

Steam-distributed Linux artifacts also ship a dedicated wrapper at `hagicode-steam-wrapper.sh` in the package root. Use that wrapper as the Steamworks `Executable` when possible. The wrapper:

- detects Steam pressure-vessel and relaunches `hagicode-desktop` on the host through `steam-runtime-launch-client --host`
- sets `HAGICODE_STEAM_HOST_REEXEC=1` on the host-launched process to avoid recursive relaunch attempts
- clears `LD_PRELOAD` before launch so the Steam overlay injection path does not crash Electron during zygote startup
- clears Steam Runtime GTK/GIO/GSettings library overrides (`LD_LIBRARY_PATH`, `GIO_EXTRA_MODULES`, `GSETTINGS_SCHEMA_DIR`, `GTK_*`) so Electron resolves host desktop libraries and schemas
- sets `HAGICODE_STEAM_LINUX=1` so Desktop enables the Steam-only graphics compatibility path even when Steamworks does not expose a standard `SteamAppId` variable
- keeps the default Electron sandbox enabled and does not append `--disable-setuid-sandbox` or `--no-sandbox`

The package root also includes `hagicode-steam-sandbox.sh`, which opens the sandbox startup help page in the default browser. It currently targets `https://docs.hagicode.com` and can be used as a temporary Steamworks `Executable` when you want the Linux artifact to redirect users to sandbox launch guidance instead of booting the desktop binary directly.

Recommended Steamworks fields for the packaged Linux artifact:

- `Executable`: `hagicode-steam-wrapper.sh`
- `Arguments`: leave empty unless you need app-specific arguments

### Preparing the staged runtime

Run from `repos/hagicode-desktop`:

```bash
node scripts/prepare-embedded-runtime.js
```

Behavior:

1. Reads `resources/manifest.yml` directly as the Desktop runtime manifest
2. Downloads the pinned ASP.NET Core runtime archive itself (no hagiscript involved) and reuses an already staged runtime when its platform and release version match; set `HAGICODE_FORCE_EMBEDDED_RUNTIME_RESTAGE=1` to force a restage
3. Uses the pinned Desktop runtime contract from `resources/manifest.yml` (`desktopExtensions.embeddedRuntime`)
4. Stages the runtime into `resources/components/dotnet/runtime/<rid>/`
5. Writes `.hagicode-runtime.json` and `.runtime-stage.json`
6. Verifies the staged payload exposes the pinned `host/fxr`, `Microsoft.NETCore.App`, and `Microsoft.AspNetCore.App` versions

### Packaged runtime location

`forge.config.js` and `scripts/forge-packaging-hooks.js` ship the generated `resources/bin` and .NET component into `extra/runtime`, so the packaged runtime remains outside `app.asar`:

- Packaged Linux: `pkg/linux-unpacked/resources/extra/runtime/components/dotnet/runtime/<rid>`
- Packaged Windows: `pkg/win-unpacked/resources/extra/runtime/components/dotnet/runtime/<rid>`
- Runtime resolution in production: `process.resourcesPath/extra/runtime/components/dotnet/runtime/<rid>`

The same `extraResources` block also copies `resources/portable-fixed` to `resources/extra/portable-fixed/` when a portable-version payload has been staged.
Packaged resources must not contain `components/node` or `npm-pm2`; smoke and integration checks fail if either Desktop-managed asset tree is present.

Desktop does not fall back to a machine-wide `dotnet` installation when that packaged runtime is missing.

### Development debugging with the staged runtime

Use `pnpm run dev` after staging the separate embedded .NET runtime. General-purpose Node.js and npm
are resolved from the external host environment. The backend launches through the managed .NET
runtime; auxiliary services such as code-server remain externally managed.

### Verification commands

Before packaging:

```bash
pnpm run build:all
pnpm run smoke-test
```

After packaging Windows/Linux artifacts:

```bash
pnpm run package:smoke-test
pnpm run package:non-interactive-integration
```

`package:smoke-test` validates both:

- staged runtime payload under `resources/components/dotnet/runtime/<rid>`
- packaged runtime payload under `pkg/<platform>-unpacked/resources/extra/runtime/components/dotnet/runtime/<rid>`
- pinned metadata (`.hagicode-runtime.json`) matches the manifest and official Microsoft source host
- no Desktop-managed Node or PM2 assets remain in either staged or packaged resources

`package:non-interactive-integration` stages a packaged Desktop artifact under the repository's `build/non-interactive-integration` directory (including paths with spaces), then runs the non-interactive verification flow:

1. `runtime verify`
2. `runtime lifecycle`

When the artifact contains a portable backend payload, the lifecycle stage directly starts, health-checks, restarts, and stops it through the managed .NET runtime. Standard Desktop packages that download the backend separately report an explicit lifecycle skip. The stage reports auxiliary service management as external and does not start or supervise code-server.

### Packaged runtime integration debugging

Useful environment overrides:

```bash
HAGICODE_NON_INTERACTIVE_INTEGRATION_TIMEOUT_MS=480000 pnpm run package:non-interactive-integration
HAGICODE_NON_INTERACTIVE_INTEGRATION_KEEP_TEMP=1 pnpm run package:non-interactive-integration
```

- `HAGICODE_NON_INTERACTIVE_INTEGRATION_TIMEOUT_MS` raises the per-command timeout used by the packaged harness and the lifecycle polling window inside the Desktop non-interactive verifier.
- `HAGICODE_NON_INTERACTIVE_INTEGRATION_KEEP_TEMP=1` retains the staged artifact and user-data root so you can inspect backend process identity and logs after a failure.

When the temp root is retained, inspect these locations first:

- `build/non-interactive-integration/<run>/Desktop artifact with spaces/`
- `build/non-interactive-integration/<run>/Desktop user data with spaces/non-interactive-startup.log`
- `build/non-interactive-integration/<run>/Desktop user data with spaces/runtimeData/backend-process.json`
- `build/non-interactive-integration/<run>/Desktop user data with spaces/logs/`

The harness fails hard when the packaged backend payload contract is broken. In that case, confirm the staged portable runtime still contains:

- `lib/PCode.Web.dll`
- `lib/PCode.Web.runtimeconfig.json`
- `lib/PCode.Web.deps.json`

### Release archive outputs

Desktop release packaging now publishes extractable ZIP archives alongside the existing platform installers:

- Linux keeps the native Electron Builder outputs (`.AppImage`, `.tar.gz`) and now also emits a `.zip` from the same packaging workspace.
- Windows keeps the portable `.exe`, NSIS installer, and MSIX package, and still stages the unpacked app directory into a ZIP payload so the release ZIP behaves as an extract-and-run package instead of a zipped single-file launcher.
- Non-tag CI runs upload the Windows and Linux ZIP files as workflow artifacts.
- Tagged builds attach the ZIP files to the GitHub Release, and the downstream Azure sync continues mirroring them with the rest of the release asset set.

### GitHub Actions runtime preparation

The Desktop Windows and Linux packaging jobs now share the same runtime rules as local builds:

- cache key source: `hashFiles('resources/manifest.yml')`
- cached download directory: `build/embedded-runtime/downloads`
- explicit build env:
  - Windows: `HAGICODE_EMBEDDED_DOTNET_PLATFORM=win-x64`
  - Linux: `HAGICODE_EMBEDDED_DOTNET_PLATFORM=linux-x64`
- build entrypoint: `node scripts/ci-build.js --platform <win|linux>`
- package validation: `pnpm run package:smoke-test`

When CI fails, diagnose in this order:

1. `node scripts/prepare-embedded-runtime.js` failed before packaging
2. staged `.hagicode-runtime.json` does not match the pinned manifest
3. packaged `resources/dotnet/<rid>` is missing or landed in the wrong location
4. the service payload is missing `PCode.Web.dll`, `PCode.Web.runtimeconfig.json`, or `PCode.Web.deps.json`

### Operational diagnostics

#### Missing runtime payload

Symptoms:

- Desktop logs `Pinned runtime missing or incomplete`
- `package:smoke-test` reports missing `dotnet[.exe]`, `host/fxr`, `Microsoft.NETCore.App`, or `Microsoft.AspNetCore.App`

Actions:

1. Re-run `node scripts/prepare-embedded-runtime.js`
2. Confirm `resources/components/dotnet/runtime/<rid>` exists
3. Rebuild the package and rerun `pnpm run package:smoke-test`

#### Unofficial runtime source

Symptoms:

- Desktop logs `Pinned runtime source validation failed`
- smoke test reports the download URL host is not in `allowedDownloadHosts`

Actions:

1. Inspect `resources/manifest.yml` (`desktopExtensions.embeddedRuntime`)
2. Confirm `platforms.<rid>.downloadUrl` still points to `builds.dotnet.microsoft.com`
3. Remove stale archives from `build/embedded-runtime/downloads/` and stage again

#### Pinned-version mismatch

Symptoms:

- Desktop logs `Pinned runtime version mismatch`
- smoke test reports metadata or staged directory versions differ from the manifest

Actions:

1. Compare `.hagicode-runtime.json` with `resources/manifest.yml`
2. Check `host/fxr`, `shared/Microsoft.NETCore.App`, and `shared/Microsoft.AspNetCore.App` version directories
3. Clear `build/embedded-runtime/current/` and rerun `node scripts/prepare-embedded-runtime.js`

#### Invalid service payload or runtime incompatibility

Symptoms:

- Desktop logs `Invalid service payload`
- Desktop logs `Pinned runtime version incompatible`

Actions:

1. Verify the service package still contains:
   - `lib/PCode.Web.dll`
   - `lib/PCode.Web.runtimeconfig.json`
   - `lib/PCode.Web.deps.json`
2. Compare `PCode.Web.runtimeconfig.json` and manifest runtime constraints with the pinned Desktop runtime version
3. Republish the service package if it was accidentally built without framework-dependent runtime metadata

## Prompt Resource Resolution

The desktop app resolves Smart Config, Diagnosis, and version-level dependency prompts into a shared prompt-guidance payload for the renderer.

### Resource Keys and Target Files

- `smartConfig` -> `config/config-prompt.llm.txt`
- `diagnosis` -> `scripts/diagnosis-prompt.llm.txt`
- `versionDependencies` -> packaged prompt path declared in the installed version's `manifest.json`, or a Desktop-generated prompt derived from manifest dependency metadata when the packaged file is absent

### Resolution Order

For both entry points, path lookup follows this order:

1. Active installed version directory (`apps/installed/<activeVersionId>/...`)
2. Packaged resource locations (`process.resourcesPath`, `app.asar.unpacked`, `app.getAppPath()`)
3. Development fallback (`process.cwd()`, development root)

### Structured Diagnostic Fields

When prompt guidance is requested, IPC responses include:

- `promptContent`: resolved prompt text for copy/paste when lookup succeeds
- `promptPath`: fully resolved prompt file path
- `promptSource`: where the prompt came from (`active-version`, `packaged-resource`, `development-root`, `manifest-entry`, `generated-from-manifest`, etc.)
- `attemptedPaths`: ordered candidate path list that was checked
- `activeVersion`: active version id at lookup time (if available)
- `supportedTools`: centrally registered CLI metadata, including docs links for shared renderer chips/buttons
- `suggestedWorkingDirectory`: the directory Desktop recommends opening before pasting the prompt

Desktop no longer persists or reads `agentCliSelection`; any legacy electron-store value is ignored.

When prompt resolution fails, the same payload keeps `attemptedPaths`, `activeVersion`, and a stable `errorCode` (`PROMPT_NOT_FOUND`, `INVALID_PROMPT_PATH`, etc.) so the renderer can show a structured troubleshooting state instead of auto-launching a terminal.

## Debugging

### Main Process Debugging

The main process can be debugged using Chrome DevTools:

1. Start the application in development mode
2. The main process will automatically open DevTools on startup
3. Use the console and inspector for debugging

### Renderer Process Debugging

The renderer process can be debugged using standard browser DevTools:

1. Open the application
2. Press `Ctrl+Shift+I` (Windows/Linux) or `Cmd+Option+I` (macOS)
3. Use the familiar Chrome DevTools interface

### Logging

The application uses `electron-log` for logging:

- Main process logs are written to the console and log files
- Log files are located in the application's user data directory
- Use `log.info()`, `log.warn()`, `log.error()`, etc. for logging

### Common Issues

#### Update Source Not Working

If the update source is not working as expected:

1. Check the console for error messages
2. Verify the `UPDATE_SOURCE_OVERRIDE` JSON syntax
3. Ensure the specified path or URL is accessible
4. Check network connectivity for HTTP sources

#### Local Folder Source Not Found

If using a local folder source:

1. Verify the path is absolute and correct
2. Ensure the folder contains valid package files
3. Check file permissions for the specified directory

#### HTTP Index Source Fails

If the HTTP index source fails:

1. Verify the URL is accessible in a browser
2. Check network connectivity
3. Ensure the index.json format is valid
4. Check for authentication requirements

## Additional Resources

- [R2 Storage Sync Configuration](./r2-storage-sync.md)
- [macOS Native Library Troubleshooting](./macos-native-library-troubleshooting.md)
- [Channel Testing Guide](./channel-testing-guide.md)
- [OpenSpec Proposals](../openspec/README.md)
- [Project README](../README.md)

## Package management (pnpm)

Run `corepack enable` once, then `pnpm install`. The repository pins pnpm in `package.json` (`packageManager`) and keeps `pnpm-lock.yaml` as its only lockfile.

- **Layout:** `pnpm-workspace.yaml` sets `nodeLinker: hoisted`. Electron Forge stops with "node-linker must be set to hoisted" under pnpm's default layout, and its `asar`/`prune` packaging walks a flat `node_modules`. A packaged `linux-unpacked` build was compared against the npm build: the same set of runtime and native packages, the same unpacked files, and `package:smoke-test` passes (88 checks).
- **Build-script approvals** (`allowBuilds`): `fs-xattr` and `macos-alias` build on macOS only (DMG maker); `core-js` and `fsevents` are denied; Electron has no install script in the lockfile.
- **Mirror:** configure a local registry mirror in `~/.npmrc` only. `pnpm run check:registry` fails if the lockfile or a tracked file names anything but `registry.npmjs.org`.
- `scripts/prepare-embedded-runtime.js`, `scripts/generate-managed-npm-packages.js` and `scripts/agent-cli-probe/` still use `npm` on purpose: they manage the end-user runtime or install npm packages for probing.
