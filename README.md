# Hagicode Desktop

[![license](https://img.shields.io/badge/license-AGPL--3.0-ffd43b)](./LICENSE)
[![build](https://img.shields.io/github/actions/workflow/status/HagiCode-org/desktop/build.yml?branch=main&label=build)](https://github.com/HagiCode-org/desktop/actions/workflows/build.yml)

[简体中文](./README_cn.md)

Hagicode Desktop helps developers set up, run, and manage HagiCode Server from a desktop app.

To look around before installing, open the [web demo](https://desktop-demo.hagicode.com) in a desktop browser. Its data is made up.

## Product overview

Hagicode Desktop brings common HagiCode tasks into one place: first-run setup, daily startup, service checks, version updates, package management, and AI agent selection.

## Core capabilities

- Guide first-time setup and keep daily server startup simple
- Start, stop, restart, and switch HagiCode Server versions from the desktop
- Monitor local resources, server status, and service health in one dashboard
- Manage package sources, dependencies, license information, and runtime updates
- In Dependency Management, required packages are marked and selected packages can be combined into a batch install command that users can view and copy
- Choose agent executors such as Claude Code, Codex, and GitHub Copilot CLI
- Use tray integration for quick background access
- Open a hidden keyboard command console with `CommandOrControl+Alt+Shift+K` to run onboarding, default-settings, web service and view commands
- Use the UI in 10 languages, including English and Simplified Chinese

## Related guides

- `docs/development.md` - local development notes and update-source configuration
- `docs/artifact-signing.md` - Windows signing setup
- `docs/r2-storage-sync.md` - downstream release synchronization details
- `docs/keyboard-console.md` - keyboard command console: hotkey, command list and allow-listed settings
- `docs/i18n-hagi18n.md` - Desktop locale maintenance with hagi18n YAML sources and generated runtime JSON

## Development

Use Node.js 24 (the version CI uses). pnpm is pinned in `package.json`; run `corepack enable` once first.

```bash
pnpm install
pnpm run dev                  # renderer, main and preload watchers, then Electron
pnpm run build:tsc:check      # type-check the main-process and shared sources
pnpm run build:prod           # full build, then smoke test
pnpm run test:source <files>  # run specific TypeScript test files with Node's test runner
```

The packaging and runtime script tests live in `scripts/__tests__/*.test.mjs` and `scripts/*.test.js`; run one with `node --test <file>`.

## License

Licensed under the GNU Affero General Public License v3.0 (AGPL-3.0). See [LICENSE](./LICENSE).
