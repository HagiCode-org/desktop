import type { PublishedLegalDocumentsPayload } from '../types/onboarding.js'

/**
 * Snapshot of https://index.hagicode.com/legal-documents.json shipped with Desktop, so a machine
 * without internet access can still pass the first-run consent step.
 * Update it whenever a new EULA or privacy policy revision is published.
 */
export const BUNDLED_LEGAL_DOCUMENTS: PublishedLegalDocumentsPayload = {
  schemaVersion: '1.0.0',
  publishedAt: '2026-04-15T00:00:00.000Z',
  documents: [
    {
      documentType: 'eula',
      effectiveDate: '2026-04-15',
      revision: '2026-04-15',
      canonicalUrl: 'https://docs.hagicode.com/legal/eula/',
      locales: {
        'zh-CN': { title: '终端用户许可协议（EULA）', browserOpenUrl: 'https://docs.hagicode.com/legal/eula/' },
        'en-US': { title: 'End User License Agreement (EULA)', browserOpenUrl: 'https://docs.hagicode.com/en/legal/eula/' },
      },
    },
    {
      documentType: 'privacy-policy',
      effectiveDate: '2026-04-15',
      revision: '2026-04-15',
      canonicalUrl: 'https://docs.hagicode.com/legal/privacy-policy/',
      locales: {
        'zh-CN': { title: '隐私政策', browserOpenUrl: 'https://docs.hagicode.com/legal/privacy-policy/' },
        'en-US': { title: 'Privacy Policy', browserOpenUrl: 'https://docs.hagicode.com/en/legal/privacy-policy/' },
      },
    },
  ],
}

/** When the published document cannot be fetched, the newer of the cached and bundled copies wins. */
export function selectOfflineLegalSource(cached: PublishedLegalDocumentsPayload | null | undefined): 'cache' | 'bundled' {
  return cached && Date.parse(cached.publishedAt) >= Date.parse(BUNDLED_LEGAL_DOCUMENTS.publishedAt) ? 'cache' : 'bundled'
}
