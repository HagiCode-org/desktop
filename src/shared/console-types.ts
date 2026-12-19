/**
 * Shared types for the desktop keyboard console (main process, preload and renderer).
 * The console grammar is closed: only the commands below can be parsed.
 */

export const CONSOLE_CHANNELS = {
  submit: 'console:submit',
  getState: 'console:get-state',
  output: 'console:output',
  visibility: 'console:visibility',
} as const

/** Views a `view <name>` command may switch to. Mirrors the renderer's ViewType. */
export const CONSOLE_VIEW_NAMES = [
  'system',
  'web',
  'version',
  'diagnostic',
  'dependency-management',
  'settings',
  'subscription',
  'turboengine',
] as const

export type ConsoleViewName = (typeof CONSOLE_VIEW_NAMES)[number]

export type ConsoleServiceAction = 'start' | 'stop' | 'restart'

/** Command words used for help output and telemetry. `set` and `view` carry no value in the word. */
export type ConsoleCommandWord =
  | 'guide skip'
  | 'defaults load'
  | 'setup fast'
  | 'service start'
  | 'service stop'
  | 'service restart'
  | 'set'
  | 'view'
  | 'help'
  | 'close'

export type ConsoleCommand =
  | { readonly word: 'guide skip' }
  | { readonly word: 'defaults load' }
  | { readonly word: 'setup fast' }
  | { readonly word: 'service start' | 'service stop' | 'service restart'; readonly action: ConsoleServiceAction }
  | { readonly word: 'set'; readonly key: string; readonly value: string }
  | { readonly word: 'view'; readonly view: string }
  | { readonly word: 'help' }
  | { readonly word: 'close' }

/** Side effects the renderer must perform after a command, delivered on `console:output`. */
export type ConsoleEffect = { readonly type: 'guide-skipped' } | { readonly type: 'switch-view'; readonly view: ConsoleViewName }

export interface ConsoleResult {
  readonly ok: boolean
  /** Human-readable text without the `ok`/`err` prefix. */
  readonly message: string
  readonly effects: readonly ConsoleEffect[]
}

export type ConsoleTransportStatus = 'connected' | 'disconnected' | 'unavailable'

export interface ConsoleState {
  readonly visible: boolean
  readonly accelerator: string
  readonly shortcutRegistered: boolean
  readonly transports: Readonly<Record<string, ConsoleTransportStatus>>
}

/** Payload of `console:output`: either a text line for the scrollback or a renderer effect. */
export type ConsoleOutputEvent = { readonly type: 'line'; readonly text: string } | { readonly type: 'effect'; readonly effect: ConsoleEffect }

/** Payload of `console:visibility`. */
export interface ConsoleVisibilityEvent {
  readonly visible: boolean
}
