/**
 * Entry of the web demo, used instead of `src/renderer/main.tsx` by `vite.demo.config.mjs`: install the demo
 * bridges first, then start the unchanged renderer.
 */
import { openConsentPreferences } from '@hagicode/hagilight-core/consent'
import { resolveConsentCopy } from '@hagicode/hagilight-core/consent-copy'
import iconUrl from './favicon.png'
import { HOMEPAGE_TOUR_STORAGE_KEY } from '../renderer/lib/homepageInteractiveTour'
import { normalizeDesktopLanguageCode, type DesktopLanguageCode } from '../shared/desktop-languages.js'
import { browserLanguage, browserPlatform, createBridges, STORAGE_KEY } from './bridges.js'
import { STRINGS } from './strings.js'

/** Defined by `vite.demo.config.mjs`. */
declare const __WEB_DEMO_VERSION__: string

/** Where the app keeps the chosen language. */
const LANGUAGE_KEY = 'appSettings.language'

const downloadUrl = (language: DesktopLanguageCode): string => `https://hagicode.com/${language}/desktop/`

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, style: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.textContent = text
  node.style.cssText = style
  return node
}

const banner = element(
  'div',
  '',
  'position:fixed;bottom:calc(10px + var(--hagilight-consent-clearance, 0px));left:50%;transform:translateX(-50%);z-index:2147483000;display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:4px 12px;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box;padding:4px 14px;border-radius:16px;background:rgba(20,20,24,.9);color:#fff;font:12px/20px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25)',
)
const notice = element('span', '', '')
let language: DesktopLanguageCode
let noticeTimer = 0

function renderBanner(): void {
  const text = STRINGS[language]
  notice.textContent = text.notice
  const link = element('a', text.download, 'color:#ffd34d;font-weight:600;text-decoration:underline')
  link.href = downloadUrl(language)
  link.target = '_blank'
  link.rel = 'noopener'
  // Read by the shared click tracking (`download_click` in Google Analytics, `cta_click` in PostHog).
  link.dataset.gaCategory = 'download'
  link.dataset.gaLabel = 'web_demo_download'
  link.dataset.gaLocation = 'web_demo_banner'
  const button = 'background:none;border:0;padding:0;color:#cfcfd6;font:inherit;cursor:pointer'
  const reset = element('button', text.reset, button)
  reset.onclick = () => {
    sessionStorage.removeItem(STORAGE_KEY)
    window.location.reload()
  }
  const consent = element('button', resolveConsentCopy(language).footerEntry, button)
  consent.onclick = () => openConsentPreferences()
  const hide = element('button', '×', `${button};font-size:16px`)
  hide.ariaLabel = text.hide
  hide.onclick = () => {
    banner.remove()
    document.body.style.paddingBottom = ''
  }
  banner.replaceChildren(notice, link, reset, consent, hide)
}

/** Says in the banner that an action needs the desktop app, then restores the banner text. */
function showNotice(message: string): void {
  if (!banner.isConnected) document.body.appendChild(banner)
  notice.textContent = message
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => (notice.textContent = STRINGS[language].notice), 4000)
}

language = normalizeDesktopLanguageCode(localStorage.getItem(LANGUAGE_KEY)) ?? browserLanguage(navigator.languages)
localStorage.setItem(LANGUAGE_KEY, language)
// The first-run tour would cover the page a visitor came to look at.
localStorage.setItem(HOMEPAGE_TOUR_STORAGE_KEY, JSON.stringify({ version: 1, completed: true, completedAt: new Date().toISOString() }))

Object.assign(
  window,
  createBridges({
    storage: sessionStorage,
    platform: browserPlatform(navigator.userAgent),
    version: __WEB_DEMO_VERSION__,
    language,
    onNotice: showNotice,
    onLanguage: (next) => {
      if (next === language) return
      language = next
      renderBanner()
    },
    openUrl: (url) => void window.open(url, '_blank', 'noopener'),
  }),
)
renderBanner()
document.body.appendChild(banner)
// Room to scroll the end of a page out from under the banner.
document.body.style.paddingBottom = '44px'
document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'icon', href: iconUrl }))

void import('../renderer/main')
