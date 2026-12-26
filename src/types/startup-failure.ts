/**
 * A startup failure the main process can name. The renderer translates the code; the English summary and the log stay
 * as written, for support.
 */
export type StartupFailureSummaryCode =
  | 'exitedBeforeListening'
  | 'exitedBeforeHealth'
  | 'listenTimeout'
  | 'listenTimeoutNoOutput'
  | 'healthTimeout'
  | 'healthTimeoutNoOutput'
  | 'portInUse'
  | 'maxRestartAttempts'
  | 'stopExistingFailed'
  | 'stopBeforeRestartFailed'
  | 'noActiveVersion'
  | 'startupStopped'

export interface StartupFailureSummary {
  code: StartupFailureSummaryCode
  params?: Record<string, string | number>
}
