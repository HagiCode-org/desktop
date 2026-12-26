/**
 * Entry of the web demo, used instead of `src/renderer/main.tsx` by `vite.demo.config.mjs`: install the demo
 * bridges first, then start the unchanged renderer.
 */
import { openConsentPreferences } from '@hagicode/hagilight-core/consent'
import { resolveConsentCopy } from '@hagicode/hagilight-core/consent-copy'
import { mountDemoBar, type DemoBarItem } from '@hagicode/ui/demo-bar'
import '@hagicode/ui/demo-tour.css'
import iconUrl from './favicon.png'
import { HOMEPAGE_TOUR_STORAGE_KEY } from '../renderer/lib/homepageInteractiveTour'
import { normalizeDesktopLanguageCode, type DesktopLanguageCode } from '../shared/desktop-languages.js'
import { addressForPlatform, browserLanguage, browserPlatform, createBridges, isConsoleShortcut, nextDemoPlatform, platformFromSearch, scenariosFromSearch, STORAGE_KEY } from './bridges.js'
import { DEMO_PLATFORM_NAMES, type DemoPlatform } from './data.js'
import { STRINGS } from './strings.js'
import { createTours, TOUR_STRINGS } from './tours.js'
import { standInForWebView } from './web-view.js'

/** Defined by `vite.demo.config.mjs`. */
declare const __WEB_DEMO_VERSION__: string

/** Where the app keeps the chosen language. */
const LANGUAGE_KEY = 'appSettings.language'

const downloadUrl = (language: DesktopLanguageCode): string => `https://hagicode.com/${language}/desktop/`

let language: DesktopLanguageCode

// `?platform=windows` shows the Windows view from any browser (see `docs/web-demo.md`, Scenarios).
const platform: DemoPlatform = platformFromSearch(window.location.search) ?? browserPlatform(navigator.userAgent)

const scenarios = scenariosFromSearch(window.location.search)

/** The demo-only buttons of the retained scenarios (`?scenarios=1`). */
function scenarioItems(text: (typeof STRINGS)[DesktopLanguageCode]): DemoBarItem[] {
  return [
    // Demo only: the app cannot leave a version installed but not active. Read at click time, after `bridges` exists.
    { label: text.clearActive, onClick: () => void bridges.clearActiveVersion() },
    // Demo only: starts a background update check, which the update card shows as Checking for a moment.
    { label: text.checkUpdates, onClick: () => void bridges.checkForUpdates() },
    // Demo only: the next page load shows the startup error shell, so the page reloads now.
    {
      label: text.startupError,
      onClick: () => {
        bridges.showStartupError()
        window.location.reload()
      },
    },
    // Demo only: each platform's diagnostic and batch shell are its own, so this reloads the page as the next platform.
    {
      label: text.showPlatform.replace('{platform}', DEMO_PLATFORM_NAMES[nextDemoPlatform(platform)]),
      onClick: () => {
        window.location.href = addressForPlatform(window.location.href, nextDemoPlatform(platform))
      },
    },
  ]
}

function barProps() {
  const text = STRINGS[language]
  const items: DemoBarItem[] = [
    // Read by the shared click tracking (`download_click` in Google Analytics, `cta_click` in PostHog).
    { label: text.download, href: downloadUrl(language), primary: true, attributes: { 'data-ga-category': 'download', 'data-ga-label': 'web_demo_download', 'data-ga-location': 'web_demo_banner' } },
    { label: TOUR_STRINGS[language].heading, onClick: () => tours.open() },
    ...(scenarios ? scenarioItems(text) : []),
    {
      label: text.reset,
      onClick: () => {
        sessionStorage.removeItem(STORAGE_KEY)
        window.location.reload()
      },
    },
    { label: resolveConsentCopy(language).footerEntry, onClick: () => openConsentPreferences() },
  ]
  return { title: text.title, notice: text.notice, collapseLabel: text.collapse, expandLabel: text.expand, items }
}

language = normalizeDesktopLanguageCode(localStorage.getItem(LANGUAGE_KEY)) ?? browserLanguage(navigator.languages)
localStorage.setItem(LANGUAGE_KEY, language)
// The first-run tour would cover the page a visitor came to look at.
localStorage.setItem(HOMEPAGE_TOUR_STORAGE_KEY, JSON.stringify({ version: 1, completed: true, completedAt: new Date().toISOString() }))

// Read now: a tour named in the address resets the demo before the bridges read its state.
const tours = createTours(() => language)

// Room to scroll the end of a page out from under the bar.
const clearBar = (collapsed: boolean): void => {
  document.body.style.paddingBottom = collapsed ? '68px' : '92px'
}
const bar = mountDemoBar({ ...barProps(), onCollapsedChange: clearBar })
clearBar(bar.collapsed)

const bridges = createBridges({
  storage: sessionStorage,
  platform,
  version: __WEB_DEMO_VERSION__,
  language,
  mainPath: !scenarios,
  // Says in the bar that an action needs the desktop app.
  onNotice: (message) => bar.flash(message),
  onLanguage: (next) => {
    if (next === language) return
    language = next
    bar.update(barProps())
  },
  openUrl: (url) => void window.open(url, '_blank', 'noopener'),
})
// Only the bridges go on `window`; the console toggle is the demo's own.
Object.assign(window, { electronAPI: bridges.electronAPI, hagiNode: bridges.hagiNode, hagihub: bridges.hagihub })
// The desktop app's console shortcut: Ctrl+Alt+Shift+K, Cmd+Alt+Shift+K on macOS.
window.addEventListener('keydown', (event) => {
  if (!isConsoleShortcut(event, platform)) return
  event.preventDefault()
  bridges.toggleConsole()
})
document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon', href: iconUrl }))

// One way in on the main path: here the card's "open in browser" button does what "open Hagicode" does, so it is hidden.
if (!scenarios) {
  const oneOpenButton = document.createElement('style')
  oneOpenButton.textContent = '[data-tour="service-open"] { grid-template-columns: minmax(0, 1fr) } [data-tour="service-open-app"] ~ * { display: none }'
  document.head.appendChild(oneOpenButton)
}

// The in-app web view is an Electron `<webview>`, which a browser does not run. Each one that appears gets the app's
// events and reload (`web-view.ts`), and shows a placeholder once loaded, since the service's page is not in the demo.
const standInViews = new WeakSet<Element>()
const showWebViewPage = (view: HTMLElement): void => {
  const page = document.createElement('div')
  page.style.padding = '24px'
  page.style.color = '#6b7280'
  page.textContent = STRINGS[language].webViewPlaceholder
  view.style.display = 'block'
  view.replaceChildren(page)
}
new MutationObserver(() => {
  for (const view of document.querySelectorAll<HTMLElement>('webview')) {
    if (standInViews.has(view)) continue
    standInViews.add(view)
    standInForWebView(view, { firstLoad: bridges.webViewFirstLoad(), onLoaded: () => showWebViewPage(view) })
  }
}).observe(document.body, { childList: true, subtree: true })

void import('../renderer/main').then(tours.start)
