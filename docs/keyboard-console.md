# Keyboard console

The keyboard console is a hidden command overlay in the desktop app. It runs a small set of
commands (onboarding, default settings, the web service, views) without going through the
settings pages. It is opened only by a hotkey and is not shown on startup.

## Opening and closing

- **Hotkey:** `CommandOrControl+Alt+Shift+K` (Ctrl+Alt+Shift+K on Windows and Linux, Cmd+Option+Shift+K on macOS).
- The hotkey toggles the overlay. If another application has already registered the same shortcut, the
  app keeps running normally, but the hotkey does nothing until the shortcut is free and the app restarts.
- Inside the overlay, **Enter** runs the line, **Escape** closes it, and `close` hides it.
- While the overlay is open, the input field has keyboard focus. Focus returns to the previous element
  when the overlay closes.

## Command grammar

A line is a command word, optionally followed by arguments. Whitespace is trimmed and command words
and arguments are matched case-insensitively. An empty line does nothing. `?` is an alias for `help`.

| Command | What it does |
| --- | --- |
| `guide skip` | Marks the onboarding guide as skipped and closes it. If it is already skipped, it says so and still closes the guide. |
| `defaults load` | Applies the default values of every allow-listed setting (see below). Stops at the first failed write and lists the keys that were applied. |
| `setup fast` | `guide skip`, then `defaults load`. Stops at the first failure. |
| `service start` | Starts the web service with the active version. Fails with a message if no version is installed and active. |
| `service stop` | Stops the web service. |
| `service restart` | Restarts the web service. |
| `set <key>=<value>` | Changes one allow-listed setting. The line is split at the first `=`; the value may not be empty. |
| `view <name>` | Switches to a view. The name must be one of the views listed below. |
| `help` (or `?`) | Prints the command list and the allow-listed settings. |
| `close` | Hides the console. |

Result lines are prefixed with `ok` or `err`. The command you typed is echoed first, prefixed with `>`.
Multi-line messages are indented under the first line.

### Views

`view <name>` accepts: `system`, `web`, `version`, `diagnostic`, `dependency-management`, `settings`,
`subscription`, `turboengine`.

## Settings allow-list and defaults

Only the keys below can be changed from the console. Any other key is rejected, and the rejection lists
the allowed keys. A rejected value changes nothing.

| Key | Accepted values | Default (`defaults load`) | Effect |
| --- | --- | --- | --- |
| `versionAutoUpdate.enabled` | `on`, `off` (also `true` / `false`) | `on` | Downloads new versions in the background. Same switch as the version update settings page. |
| `versionAutoUpdate.retainedArchiveCount` | a whole number of at least 1 | `5` | Number of downloaded version archives to keep. Same control as the version update settings page. |

Both keys are read live by the main process, so a change takes effect without a restart. Language,
theme and the interface opening method are not settable from the console in this version.

## Transports

The overlay is fed by one or more transports. A transport receives lines, passes them to the command
runner, and writes results back.

| Transport | Status in this version |
| --- | --- |
| `overlay` (the in-app overlay) | Implemented. Lines come from the overlay input through the `console:submit` IPC channel. |
| `hid` (USB HID terminal) | **Not implemented yet.** The overlay shows the HID status as `unavailable`. Its design is still open (see `openspec/changes/desktop-global-keyboard-console/design.md`). |

When a transport cannot start, the console reports it as `unavailable` and keeps working through the
other transports. A failed transport never stops the app or the global hotkey.

## Security boundaries

- The renderer gets only four functions: `consoleSubmit`, `consoleGetState`, `onConsoleOutput` and
  `onConsoleVisibility`. It gets no Node APIs and no HID access. The preload contract is checked by
  `src/main/__tests__/console-preload-contract.test.ts`.
- Commands run in the main process through injected adapters. Only the allow-listed settings can be
  written, and only through the same config methods the settings page uses.
- Telemetry: each applied command sends the `console_command_applied` event with the command word and the
  outcome (`success` or `error`) only. The `set` key and value are never sent. See
  `docs/cloud-telemetry.md`.
- Command output is text. Setting values are not echoed into telemetry, and the result messages do not
  include file paths or secrets.

## Verifying

- `pnpm run test:source src/main/console/__tests__/*.test.ts` covers the parser, the manager, the
  executor and the transport.
- `src/main/console/__tests__/keyboard-console-doc.test.ts` checks that every command in the command table
  above appears in the `help` output.
