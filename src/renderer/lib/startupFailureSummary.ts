import type { StartupFailureSummary } from '../../types/startup-failure.js'

interface NamedStartupFailure {
  summary: string
  summaryCode?: StartupFailureSummary['code']
  summaryParams?: StartupFailureSummary['params']
}

/**
 * The summary in the Desktop language when the main process named the failure, else its own text.
 * `translate` receives keys of the `components` namespace.
 */
export function getStartupFailureSummary(translate: (key: string, params?: Record<string, string | number>) => string, failure: NamedStartupFailure): string {
  return failure.summaryCode ? translate(`webServiceStatus.startupFailureSummaries.${failure.summaryCode}`, failure.summaryParams) : failure.summary
}
