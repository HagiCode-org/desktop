/**
 * Entry of the web demo, used instead of `src/renderer/main.tsx` by `vite.demo.config.mjs`: install the demo
 * bridges first, then start the unchanged renderer.
 */
import { openConsentPreferences } from '@hagicode/hagilight-core/consent'
import { resolveConsentCopy } from '@hagicode/hagilight-core/consent-copy'
import { mountDemoBar, type DemoBarItem } from '@hagicode/ui/demo-bar'
import iconUrl from './favicon.png'
import { HOMEPAGE_TOUR_STORAGE_KEY } from '../renderer/lib/homepageInteractiveTour'
import { normalizeDesktopLanguageCode, type DesktopLanguageCode } from '../shared/desktop-languages.js'
import { browserLanguage, browserPlatform, createBridges, isConsoleShortcut, platformFromSearch, STORAGE_KEY } from './bridges.js'
import { STRINGS } from './strings.js'

/** Defined by `vite.demo.config.mjs`. */
declare const __WEB_DEMO_VERSION__: string

/** Where the app keeps the chosen language. */
const LANGUAGE_KEY = 'appSettings.language'

const downloadUrl = (language: DesktopLanguageCode): string => `https://hagicode.com/${language}/desktop/`

let language: DesktopLanguageCode

function barProps() {
  const text = STRINGS[language]
  const items: DemoBarItem[] = [
    // Read by the shared click tracking (`download_click` in Google Analytics, `cta_click` in PostHog).
    { label: text.download, href: downloadUrl(language), primary: true, attributes: { 'data-ga-category': 'download', 'data-ga-label': 'web_demo_download', 'data-ga-location': 'web_demo_banner' } },
    // Demo only: the app cannot leave a version installed but not active. Read at click time, after `bridges` exists.
    { label: text.clearActive, onClick: () => void bridges.clearActiveVersion() },
    // Demo only: the app has no control for uninstalling the version it runs, so this asks its uninstall anyway. The app refuses.
    { label: text.uninstallActiveButton, onClick: () => void bridges.uninstallActiveVersion() },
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

// Room to scroll the end of a page out from under the bar.
const clearBar = (collapsed: boolean): void => {
  document.body.style.paddingBottom = collapsed ? '68px' : '92px'
}
const bar = mountDemoBar({ ...barProps(), onCollapsedChange: clearBar })
clearBar(bar.collapsed)

// `?platform=windows` shows the Windows view from any browser (see `docs/web-demo.md`, Scenarios).
const platform = platformFromSearch(window.location.search) ?? browserPlatform(navigator.userAgent)
const bridges = createBridges({
  storage: sessionStorage,
  platform,
  version: __WEB_DEMO_VERSION__,
  language,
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

void import('../renderer/main')
