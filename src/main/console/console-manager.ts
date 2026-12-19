import type { ConsoleCommand, ConsoleCommandWord, ConsoleEffect, ConsoleResult, ConsoleState, ConsoleTransportStatus } from '../../shared/console-types.js'
import { describeParseError, parseCommand } from './command-parser.js'
import type { ConsoleTransport, OverlayTransport } from './console-transport.js'

export const DEFAULT_CONSOLE_ACCELERATOR = 'CommandOrControl+Alt+Shift+K'

/** The subset of Electron's `globalShortcut` the manager needs. */
export interface GlobalShortcutPort {
  register(accelerator: string, callback: () => void): boolean
  unregister(accelerator: string): void
}

export interface ConsoleLogger {
  info(message: string, ...args: unknown[]): void
  warn(message: string, ...args: unknown[]): void
  error(message: string, ...args: unknown[]): void
}

export interface ConsoleCommandAppliedEvent {
  readonly command: ConsoleCommandWord
  readonly outcome: 'success' | 'error'
}

export interface ConsoleManagerOptions {
  accelerator?: string
  shortcut: GlobalShortcutPort
  overlay: OverlayTransport
  /** Additional transports, for example the HID terminal. */
  transports?: readonly ConsoleTransport[]
  /** Applies one parsed command. `close` never reaches it: the manager handles visibility itself. */
  execute: (command: ConsoleCommand) => Promise<ConsoleResult>
  emitVisibility: (visible: boolean) => void
  emitEffect: (effect: ConsoleEffect) => void
  onCommandApplied?: (event: ConsoleCommandAppliedEvent) => void
  logger?: ConsoleLogger
}

const defaultLogger: ConsoleLogger = {
  info: (message, ...args) => console.info(message, ...args),
  warn: (message, ...args) => console.warn(message, ...args),
  error: (message, ...args) => console.error(message, ...args),
}

/**
 * Owns the console lifecycle: the global hotkey, overlay visibility, the transports and the serial
 * line queue. Every line, from any transport, is echoed, parsed, executed and answered on every transport.
 */
export class ConsoleManager {
  private readonly accelerator: string
  private readonly transports: readonly ConsoleTransport[]
  private readonly failedTransports = new Set<string>()
  private readonly logger: ConsoleLogger
  private visible = false
  private shortcutRegistered = false
  private queue: Promise<unknown> = Promise.resolve()
  private readonly options: ConsoleManagerOptions

  constructor(options: ConsoleManagerOptions) {
    this.options = options
    this.accelerator = options.accelerator ?? DEFAULT_CONSOLE_ACCELERATOR
    this.transports = [options.overlay, ...(options.transports ?? [])]
    this.logger = options.logger ?? defaultLogger
    for (const transport of this.transports) {
      transport.onLine((line) => this.submit(line))
    }
  }

  /**
   * Starts every transport and registers the hotkey. A failing transport or a refused hotkey is logged
   * and reported in the state; it never throws, so the app keeps running.
   */
  async start(): Promise<void> {
    for (const transport of this.transports) {
      try {
        await transport.start()
      } catch (error) {
        this.failedTransports.add(transport.id)
        this.logger.warn(`[Console] Transport "${transport.id}" unavailable:`, error)
      }
    }

    try {
      this.shortcutRegistered = this.options.shortcut.register(this.accelerator, () => this.toggle())
    } catch (error) {
      this.shortcutRegistered = false
      this.logger.warn('[Console] Hotkey registration threw:', error)
    }
    if (!this.shortcutRegistered) {
      this.logger.warn(`[Console] Hotkey ${this.accelerator} is unavailable; another application may own it`)
    } else {
      this.logger.info(`[Console] Hotkey ${this.accelerator} registered`)
    }
  }

  /** Unregisters the hotkey and stops every transport. Safe to call more than once. */
  async dispose(): Promise<void> {
    if (this.shortcutRegistered) {
      try {
        this.options.shortcut.unregister(this.accelerator)
      } catch (error) {
        this.logger.warn('[Console] Hotkey unregister failed:', error)
      }
      this.shortcutRegistered = false
    }
    for (const transport of this.transports) {
      try {
        await transport.stop()
      } catch (error) {
        this.logger.warn(`[Console] Transport "${transport.id}" failed to stop:`, error)
      }
    }
  }

  toggle(): void {
    this.setVisible(!this.visible)
  }

  isVisible(): boolean {
    return this.visible
  }

  getState(): ConsoleState {
    const transports: Record<string, ConsoleTransportStatus> = {}
    for (const transport of this.transports) {
      transports[transport.id] = this.failedTransports.has(transport.id) ? 'unavailable' : transport.status()
    }
    return {
      visible: this.visible,
      accelerator: this.accelerator,
      shortcutRegistered: this.shortcutRegistered,
      transports,
    }
  }

  /** Entry point for the overlay's own input line. Resolves with the result, or null for an empty line. */
  submitFromOverlay(line: string): Promise<ConsoleResult | null> {
    return this.options.overlay.submit(line)
  }

  /**
   * Processes one line. Lines are queued and handled strictly in arrival order, each awaited before the next.
   */
  submit(line: string): Promise<ConsoleResult | null> {
    const run = this.queue.then(() => this.process(line))
    this.queue = run.catch(() => undefined)
    return run
  }

  private async process(line: string): Promise<ConsoleResult | null> {
    const parsed = parseCommand(line)
    if (!parsed.ok) {
      if (parsed.error.code === 'empty') {
        return null
      }
      this.broadcast(`> ${line.trim()}`)
      return this.emitResult({ ok: false, message: describeParseError(parsed.error), effects: [] })
    }

    this.broadcast(`> ${line.trim()}`)
    const command = parsed.command

    if (command.word === 'close') {
      this.setVisible(false)
      this.options.onCommandApplied?.({ command: 'close', outcome: 'success' })
      return this.emitResult({ ok: true, message: 'console closed', effects: [] })
    }

    let result: ConsoleResult
    try {
      result = await this.options.execute(command)
    } catch (error) {
      this.logger.error('[Console] Command failed unexpectedly:', error)
      result = { ok: false, message: `internal error: ${error instanceof Error ? error.message : String(error)}`, effects: [] }
    }

    this.options.onCommandApplied?.({ command: command.word, outcome: result.ok ? 'success' : 'error' })
    return this.emitResult(result)
  }

  private emitResult(result: ConsoleResult): ConsoleResult {
    // A multi-line message (for example help) is written as one output line per row.
    const [first, ...rest] = result.message.split('\n')
    this.broadcast(`${result.ok ? 'ok  ' : 'err '}${first}`)
    for (const row of rest) {
      this.broadcast(`      ${row}`)
    }
    for (const effect of result.effects) {
      this.options.emitEffect(effect)
    }
    return result
  }

  private broadcast(line: string): void {
    for (const transport of this.transports) {
      try {
        transport.write(line)
      } catch (error) {
        this.logger.warn(`[Console] Write to "${transport.id}" failed:`, error)
      }
    }
  }

  private setVisible(visible: boolean): void {
    if (this.visible === visible) {
      return
    }
    this.visible = visible
    this.options.emitVisibility(visible)
  }
}
