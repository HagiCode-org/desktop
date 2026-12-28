# HagiCode Desktop - Agent Configuration

## Root Configuration

Inherits all behavior from `/AGENTS.md` at the monorepo root. Local rules extend or override the root file for this repository.

## Project Context

This repository contains the Electron desktop client for HagiCode server management, packaging, onboarding, dependency handling, and embedded service orchestration.

## Working Directory

Run commands from `repos/hagicode-desktop/`.

## Key Commands

```bash
pnpm install
pnpm run dev
pnpm run build:prod
pnpm run build:tsc:check
pnpm run build:check          # tsc --noEmit + renderer build
pnpm run smoke-test
pnpm run package:smoke-test   # smoke test against a packaged build (requires the embedded runtime)
pnpm run test:source <test files>
pnpm run test:main:non-interactive
pnpm run verify:libs          # native library verification
pnpm run check:telemetry-bundle
pnpm run i18n:check
pnpm run check:demo           # web demo bridges: type check and tests
pnpm run build:demo           # web demo, into dist-web-demo/
pnpm run build:win
pnpm run build:mac
pnpm run build:linux
```

`build:tsc:check` does not type-check all of the app: `tsconfig.json` leaves out `src/preload/`, and its `{ts,tsx}` pattern for `src/renderer/` matches nothing, so only renderer files imported from elsewhere are checked. No `package.json` script or CI workflow runs `tsconfig.preload.json` as a type check, and the Vite builds do not check types.

Packaging is heavy: run it as `hagi --base-url http://127.0.0.1:39170 agent resource run electron-package -- pnpm run build:linux`. `--base-url` puts sessions from every HagiCode backend in one queue; keep it. This covers `build:win*`, `build:mac` and `build:linux`.

## Key Paths

- `src/main/`: Electron main-process logic
- `src/preload/`: preload bridge and IPC surface
- `src/renderer/`: React renderer app
- `src/renderer/store/`: Redux store, slices, and thunks
- `src/renderer/i18n/`: desktop translations; `locales/` holds the YAML sources (generated runtime JSON lives in git-ignored `generated-locales/`)
- `src/renderer/assets/illustrations/`: compact AVIF artwork catalog, exposed through `index.ts`; keep new artwork small
- `src/renderer/assets/cat-sprite/`: cat-head sprite sheet (AVIF) used by the sidebar logo and start button; regenerate with `node scripts/build-cat-sprite.mjs` (needs `ffmpeg` and ImageMagick `magick`, `--check` verifies)
- `src/main/telemetry/`: PostHog telemetry (see `docs/cloud-telemetry.md`)
- `src/main/console/`, `src/renderer/components/console/`: keyboard command console. Its commands, views and allow-listed settings are documented in `docs/keyboard-console.md`; `src/main/console/__tests__/keyboard-console-doc.test.ts` checks that document against the code, so update both together
- `src/web-demo/`: stands in for the preload bridges so the renderer runs in a browser as the online demo (see `docs/web-demo.md`). A new bridge call in the renderer needs an implementation there; `check:demo` fails otherwise. `src/web-demo/Dockerfile` (with `Dockerfile.dockerignore`) builds the same demo into an nginx image; run `docker build -f src/web-demo/Dockerfile .` from the repository root
- `src/shared/`: types and catalogs shared by main and renderer (agent CLI catalog, telemetry events, package-source defaults)
- `src/ipc/handlers/`, `src/services/`: IPC handlers and preset loading/caching services
- `scripts/`: packaging, runtime preparation, and verification helpers
- `config/`, `native/StorePurchaseAddon/`: release/store packaging config and the Windows Store native addon
- `resources/manifest.yml`: Desktop runtime manifest (managed .NET runtime pin, read by `scripts/prepare-embedded-runtime.js` and the main process); `schemas/`: JSON schemas (e.g. `index.schema.json`)
- `build.sh`, `build.ps1`, `build.cmd`, `pybuild/`, `pyproject.toml`: Python Invoke build entry (`python -m pybuild.entry <Setup|Build|GenerateR2UploadPlan|GenerateR2Index|PublishToR2>`); `smoke-test` asserts the wrappers dispatch to it
- `docs/`: development, i18n, telemetry, npm management, artifact signing, R2 storage sync, channel testing, macOS native-library troubleshooting, Microsoft Store rating prompt, and sharing acceleration, keyboard console and web demo guides (plus `docs/release-notes/`)
- `PRODUCT.md`, `DESIGN.md`: product and design context for UI work

## Agent Guidelines

- Respect the Electron boundary between main, preload, and renderer code.
- Do not bypass preload for renderer access to privileged Node or OS APIs.
- Keep renderer changes aligned with existing React and Redux Toolkit patterns.
- Route all user-facing strings through the repo's i18n flow: edit the YAML sources (en-US first), never the generated JSON, and run `pnpm run i18n:check`; the scripts use the `hagi18n` CLI from the `@hagicode/hagi18n` devDependency, so no global install is needed.
- Do not hand-edit git-ignored generated files such as `src/main/generated/` or `src/renderer/i18n/generated-locales/`; the `prepare:*` scripts regenerate them.
- Source tests run with `pnpm run test:source <test files>` (Node test runner with a TS loader); use Node 24, matching CI.
- There is no `pnpm test` script. Tests for the packaging/runtime scripts live in `scripts/__tests__/*.test.mjs` and `scripts/*.test.js`; run one with `node --test <file>`.
- New cloud telemetry events must be added to the typed event catalog and documented in `docs/cloud-telemetry.md`.
- If packaging, runtime bootstrapping, or native dependency behavior changes, run the relevant smoke or verification scripts.
- CI: `.github/workflows/pr-checks.yml` runs `pnpm install --frozen-lockfile`, `pnpm run check:registry`, `pnpm run build:tsc:check`, `pnpm run build:prod`, and `pnpm run smoke-test` on Node 24; `build.yml` handles release builds and `non-interactive-integration.yml` runs the packaged non-interactive check; `.gitea/workflows/desktop-appimage.yml` is a manual Linux AppImage build on the `local-linux` runner that publishes a Gitea Generic Package and releases nothing to GitHub or R2. Keep the PR checks passing.
- `.circleci/config.yml` (CircleCI) publishes the web demo to `gh-pages` on every push to `main`, on a release tag, or when triggered by hand (see `docs/web-demo.md`).
- Desktop packages retain the managed .NET runtime and do not bundle Node or PM2 for Desktop-owned process management; external service distributions may still include their own Node tooling.
- Git: workflow form `local-hub-source` (see `hagi:repo-workflow`). Commit on `main` and `git push origin main` to the NAS hub. `.gitea/workflows/sync-main.yml` relays `main` to GitHub (fast-forward only, on push and every 30 minutes). Never push to the GitHub remote directly, and never force-push.

## References

- `README.md`

## Package management

- The repository uses pnpm, pinned in `package.json` `packageManager`. Run `corepack enable` once, then `pnpm install`. `pnpm-lock.yaml` is the only lockfile; do not commit `package-lock.json`.
- Settings live in `pnpm-workspace.yaml`. `allowBuilds` lists the dependencies whose install scripts may run (reviewed individually, `false` means reviewed and denied); review any new dependency that has an install script and add it there.
- A local registry mirror belongs in `~/.npmrc` only. Never commit a `registry=` line or a mirror URL; `pnpm run check:registry` (also run in CI) fails on any non-`registry.npmjs.org` `tarball` in the lockfile and on mirror hosts in tracked files.
- Undeclared imports fail under pnpm's strict layout: declare the package instead of hoisting it.
- Desktop-specific: `pnpm-workspace.yaml` sets `nodeLinker: hoisted` because Electron Forge refuses to package under pnpm's isolated layout; it also keeps `asar`/`prune` walking a flat `node_modules`. Approvals: `fs-xattr` and `macos-alias` (macOS-only DMG native addons) are allowed to build; `core-js` (banner only) and `fsevents` are denied. Electron has no install script in this lockfile.
- `scripts/prepare-embedded-runtime.js` stages the managed .NET runtime only; it does not call `npm`, `pm2` or `hagiscript`.
