import type { ConsoleCommand, ConsoleServiceAction } from '../../shared/console-types.js'

/**
 * Typed parse errors. `empty` is not shown to the user: an empty or whitespace-only line applies nothing.
 */
export type ConsoleParseError =
  | { readonly code: 'empty' }
  | { readonly code: 'unknown-command'; readonly word: string }
  | { readonly code: 'usage'; readonly usage: string }
  | { readonly code: 'invalid-set'; readonly reason: 'missing-equals' | 'missing-key' | 'missing-value' }

export type ParseCommandResult = { readonly ok: true; readonly command: ConsoleCommand } | { readonly ok: false; readonly error: ConsoleParseError }

const SERVICE_ACTIONS: readonly ConsoleServiceAction[] = ['start', 'stop', 'restart']

const fail = (error: ConsoleParseError): ParseCommandResult => ({ ok: false, error })

/**
 * Parses one console line into exactly one command from the closed vocabulary.
 * Surrounding whitespace and the case of command words are ignored. Setting keys keep their case
 * (they are matched against the allow-list), and `set` splits at the first `=`.
 */
export function parseCommand(line: string): ParseCommandResult {
  const trimmed = line.trim()
  if (trimmed.length === 0) {
    return fail({ code: 'empty' })
  }

  const tokens = trimmed.split(/\s+/)
  const word = tokens[0].toLowerCase()
  const args = tokens.slice(1)

  switch (word) {
    case 'guide':
      return args.length === 1 && args[0].toLowerCase() === 'skip' ? { ok: true, command: { word: 'guide skip' } } : fail({ code: 'usage', usage: 'guide skip' })

    case 'defaults':
      return args.length === 1 && args[0].toLowerCase() === 'load' ? { ok: true, command: { word: 'defaults load' } } : fail({ code: 'usage', usage: 'defaults load' })

    case 'setup':
      return args.length === 1 && args[0].toLowerCase() === 'fast' ? { ok: true, command: { word: 'setup fast' } } : fail({ code: 'usage', usage: 'setup fast' })

    case 'service': {
      const action = args.length === 1 ? (args[0].toLowerCase() as ConsoleServiceAction) : undefined
      if (action === undefined || !SERVICE_ACTIONS.includes(action)) {
        return fail({ code: 'usage', usage: 'service start|stop|restart' })
      }
      const serviceWord = `service ${action}` as 'service start' | 'service stop' | 'service restart'
      return { ok: true, command: { word: serviceWord, action } }
    }

    case 'set': {
      const rest = trimmed.slice(tokens[0].length).trim()
      const equalsIndex = rest.indexOf('=')
      if (equalsIndex < 0) {
        return fail({ code: 'invalid-set', reason: 'missing-equals' })
      }
      const key = rest.slice(0, equalsIndex).trim()
      const value = rest.slice(equalsIndex + 1).trim()
      if (key.length === 0) {
        return fail({ code: 'invalid-set', reason: 'missing-key' })
      }
      if (value.length === 0) {
        return fail({ code: 'invalid-set', reason: 'missing-value' })
      }
      return { ok: true, command: { word: 'set', key, value } }
    }

    case 'view':
      return args.length === 1 ? { ok: true, command: { word: 'view', view: args[0].toLowerCase() } } : fail({ code: 'usage', usage: 'view <name>' })

    case 'help':
    case '?':
      return args.length === 0 ? { ok: true, command: { word: 'help' } } : fail({ code: 'usage', usage: 'help' })

    case 'close':
      return args.length === 0 ? { ok: true, command: { word: 'close' } } : fail({ code: 'usage', usage: 'close' })

    default:
      return fail({ code: 'unknown-command', word: tokens[0] })
  }
}

/** Readable text for a parse error. Empty lines have no text because nothing is shown for them. */
export function describeParseError(error: ConsoleParseError): string {
  switch (error.code) {
    case 'empty':
      return ''
    case 'unknown-command':
      return `unknown command "${error.word}", type help`
    case 'usage':
      return `usage: ${error.usage}`
    case 'invalid-set':
      if (error.reason === 'missing-key') {
        return 'set needs a key before "="'
      }
      if (error.reason === 'missing-value') {
        return 'set needs a value after "="'
      }
      return 'usage: set <key>=<value>'
  }
}
