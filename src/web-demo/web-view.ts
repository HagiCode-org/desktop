/**
 * Demo only: the in-app web view is an Electron `<webview>` element, which a browser does not run. This gives the
 * element the events the app's WebView listens for and the `reload` its Retry and Refresh buttons call, so the
 * app's own error and crash overlays and its Retry work in the demo. The page itself is a placeholder (see `main.ts`).
 */
import * as data from './data.js'

/** What the app's WebView reads from the element: its events, and `reload` for Retry and Refresh. */
export interface WebViewElementLike extends EventTarget {
  reload?: () => void
}

export interface WebViewStandInOptions {
  /** What the first load does. Later loads succeed. */
  firstLoad: data.WebViewFirstLoad
  /** Runs `callback` after `ms`. The page passes `setTimeout`; tests pass their own. */
  wait?: (ms: number, callback: () => void) => void
  /** Called each time a load finishes, so the page can show its content. */
  onLoaded?: () => void
}

const defaultWait = (ms: number, callback: () => void) => {
  setTimeout(callback, ms)
}

/**
 * Gives `view` the events and `reload` of the app's web view. The first load follows `firstLoad`: it fails with the
 * refused connection, crashes, or succeeds. Every load after the first succeeds, so Retry shows the page.
 */
export function standInForWebView(view: WebViewElementLike, { firstLoad, wait = defaultWait, onLoaded }: WebViewStandInOptions): void {
  let loads = 0
  // Not named `emit`: the telemetry catalog test reads every bare `emit('…')` in the source as a telemetry event.
  const dispatch = (type: string, detail: Record<string, unknown> = {}) => {
    view.dispatchEvent(Object.assign(new Event(type), detail))
  }

  const load = () => {
    loads += 1
    const failsOrCrashes = loads === 1 && firstLoad !== null
    dispatch('did-start-loading')
    wait(data.WEB_VIEW_LOAD_MS, () => {
      if (failsOrCrashes && firstLoad === 'crashes') {
        dispatch('crashed')
        return
      }
      if (failsOrCrashes && firstLoad === 'load-fails') {
        dispatch('did-fail-load', { isTopLevel: true, errorDescription: data.WEB_VIEW_ERROR_DESCRIPTION })
        dispatch('did-stop-loading')
        return
      }
      dispatch('did-stop-loading')
      dispatch('did-finish-load')
      onLoaded?.()
    })
  }

  view.reload = load
  // Starts after the app's effects have attached their listeners, as the element is mounted first.
  wait(0, load)
}
