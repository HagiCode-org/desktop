import type { ConsoleResult, ConsoleTransportStatus } from '../../shared/console-types.js'

/**
 * A line-oriented channel into and out of the console. Every transport delivers complete lines to
 * `onLine` and receives every result line through `write`, so all inputs share one pipeline.
 */
export interface ConsoleTransport {
  readonly id: string
  start(): Promise<void>
  stop(): Promise<void>
  /** Registers the handler for complete input lines. The handler resolves with the processed result. */
  onLine(handler: (line: string) => Promise<ConsoleResult | null>): void
  /** Writes one output line (echo or result) to this transport. */
  write(line: string): void
  status(): ConsoleTransportStatus
}

export interface OverlayTransportOptions {
  /** Receives output lines for the renderer overlay. */
  sink: (line: string) => void
}

/**
 * The overlay's own input line. It is the fallback transport that keeps the console usable when no
 * HID device is attached. The IPC layer calls `submit` with what the user typed.
 */
export class OverlayTransport implements ConsoleTransport {
  readonly id = 'overlay'

  private handler: ((line: string) => Promise<ConsoleResult | null>) | null = null
  private running = false
  private readonly options: OverlayTransportOptions

  constructor(options: OverlayTransportOptions) {
    this.options = options
  }

  async start(): Promise<void> {
    this.running = true
  }

  async stop(): Promise<void> {
    this.running = false
  }

  onLine(handler: (line: string) => Promise<ConsoleResult | null>): void {
    this.handler = handler
  }

  /** Forwards a line typed into the overlay to the registered handler and returns its result. */
  async submit(line: string): Promise<ConsoleResult | null> {
    if (!this.running || !this.handler) {
      return null
    }
    return this.handler(line)
  }

  write(line: string): void {
    if (this.running) {
      this.options.sink(line)
    }
  }

  status(): ConsoleTransportStatus {
    return this.running ? 'connected' : 'disconnected'
  }
}
