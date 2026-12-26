import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSelector } from 'react-redux'
import type { RootState } from '../store'

interface WebViewProps {
  src: string
}

export default function WebView({ src }: WebViewProps) {
  const { t } = useTranslation('common')
  const webViewRef = useRef<Electron.WebviewTag>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [canGoBack, setCanGoBack] = useState(false)
  const [canGoForward, setCanGoForward] = useState(false)

  const webServiceStatus = useSelector((state: RootState) => state.webService.status)

  useEffect(() => {
    const webView = webViewRef.current

    if (!webView) return

    // `canGoBack` throws before the guest is attached, so it is only read from the guest's own events.
    const syncHistory = () => {
      setCanGoBack(Boolean(webView.canGoBack?.()))
      setCanGoForward(Boolean(webView.canGoForward?.()))
    }

    const handleLoadStart = () => {
      setIsLoading(true)
      setError(null)
    }

    const handleLoadStop = () => {
      setIsLoading(false)
      syncHistory()
    }

    const handleDidFinishLoad = () => {
      setIsLoading(false)
      setError(null)
    }

    const handleDidFailLoad = (event: any) => {
      if (event.isTopLevel) {
        setIsLoading(false)
        setError(t('webView.loadFailed', { reason: event.errorDescription || t('common.unknownError') }))
      }
    }

    const handleCrashed = () => {
      setIsLoading(false)
      setError(t('webView.crashed'))
    }

    webView.addEventListener('did-start-loading', handleLoadStart)
    webView.addEventListener('did-stop-loading', handleLoadStop)
    webView.addEventListener('did-finish-load', handleDidFinishLoad)
    webView.addEventListener('did-fail-load', handleDidFailLoad)
    webView.addEventListener('crashed', handleCrashed)
    webView.addEventListener('did-navigate', syncHistory)
    webView.addEventListener('did-navigate-in-page', syncHistory)

    // Listen for navigation commands from menu
    const handleNavigate = (event: Event) => {
      const direction = (event as CustomEvent<'back' | 'forward' | 'refresh'>).detail
      if (!webView) return

      switch (direction) {
        case 'back':
          if (canGoBack) webView.goBack()
          break
        case 'forward':
          if (canGoForward) webView.goForward()
          break
        case 'refresh':
          webView.reload()
          break
      }
    }

    const handleDevTools = () => {
      if (webView) {
        webView.openDevTools()
      }
    }

    window.addEventListener('webview-navigate', handleNavigate)
    window.addEventListener('webview-devtools', handleDevTools)

    return () => {
      webView.removeEventListener('did-start-loading', handleLoadStart)
      webView.removeEventListener('did-stop-loading', handleLoadStop)
      webView.removeEventListener('did-finish-load', handleDidFinishLoad)
      webView.removeEventListener('did-fail-load', handleDidFailLoad)
      webView.removeEventListener('crashed', handleCrashed)
      webView.removeEventListener('did-navigate', syncHistory)
      webView.removeEventListener('did-navigate-in-page', syncHistory)
      window.removeEventListener('webview-navigate', handleNavigate)
      window.removeEventListener('webview-devtools', handleDevTools)
    }
  }, [canGoBack, canGoForward, t, webServiceStatus])

  const handleNavigateBack = () => {
    const webView = webViewRef.current
    if (webView && canGoBack) {
      webView.goBack()
    }
  }

  const handleNavigateForward = () => {
    const webView = webViewRef.current
    if (webView && canGoForward) {
      webView.goForward()
    }
  }

  const handleRefresh = () => {
    const webView = webViewRef.current
    if (webView) {
      webView.reload()
    }
  }

  const handleOpenInBrowser = () => {
    void window.electronAPI.openExternal(src)
  }

  // Show service not running message
  if (webServiceStatus !== 'running') {
    return (
      <div className="h-screen flex items-center justify-center bg-background text-foreground">
        <div className="bg-card text-card-foreground rounded-xl p-8 border border-border shadow-sm max-w-md">
          <div className="text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-destructive text-destructive-foreground rounded-full mb-4">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h2 className="text-2xl font-bold mb-2">{t('webView.serviceNotRunning')}</h2>
            <p className="text-muted-foreground mb-6">{t('webView.serviceNotRunningDesc')}</p>
            <button onClick={() => window.electronAPI.switchView('system')} className="px-6 py-3 bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg transition-colors font-medium">
              {t('webView.backToSystem')}
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-screen flex flex-col bg-background text-foreground">
      {/* Navigation Toolbar */}
      <div className="bg-card border-b border-border px-4 py-3 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <button
            onClick={handleNavigateBack}
            disabled={!canGoBack}
            className="p-2 rounded-lg hover:bg-accent hover:text-accent-foreground disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            title={t('webView.back')}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            onClick={handleNavigateForward}
            disabled={!canGoForward}
            className="p-2 rounded-lg hover:bg-accent hover:text-accent-foreground disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            title={t('webView.forward')}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
          <button
            onClick={handleRefresh}
            disabled={isLoading}
            className="p-2 rounded-lg hover:bg-accent hover:text-accent-foreground disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            title={t('webView.refresh')}
          >
            {isLoading ? (
              <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary"></div>
            ) : (
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            )}
          </button>
        </div>

        <div className="flex-1 bg-muted rounded-lg px-4 py-2">
          <div className="text-sm text-muted-foreground font-mono">{src}</div>
        </div>

        <button
          onClick={handleOpenInBrowser}
          className="px-4 py-2 bg-secondary text-secondary-foreground hover:bg-accent hover:text-accent-foreground rounded-lg transition-colors flex items-center gap-2 text-sm"
          title={t('webView.openInBrowser')}
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
          </svg>
          {t('webView.openInBrowser')}
        </button>
      </div>

      {/* WebView Container */}
      <div className="flex-1 relative">
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/95">
            <div className="bg-card text-card-foreground rounded-xl p-8 border border-border shadow-sm max-w-md">
              <div className="text-center">
                <div className="inline-flex items-center justify-center w-16 h-16 bg-destructive text-destructive-foreground rounded-full mb-4">
                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h2 className="text-2xl font-bold mb-2">{t('webView.error')}</h2>
                <p className="text-muted-foreground mb-6">{error}</p>
                <div className="flex gap-3 justify-center">
                  <button onClick={handleRefresh} className="px-6 py-3 bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg transition-colors font-medium">
                    {t('webView.retry')}
                  </button>
                  <button
                    onClick={() => window.electronAPI.switchView('system')}
                    className="px-6 py-3 bg-secondary text-secondary-foreground hover:bg-accent hover:text-accent-foreground rounded-lg transition-colors font-medium"
                  >
                    {t('webView.backToSystem')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        <webview
          ref={webViewRef}
          src={src}
          className="w-full h-full"
          style={{ width: '100%', height: '100%' }}
          // Security settings
          nodeintegration="false"
          contextisolation="true"
          partition="persist:webview"
          disablewebsecurity="false"
        />
      </div>
    </div>
  )
}
