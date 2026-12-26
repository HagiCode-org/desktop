import type { StoreLicenseSnapshot } from '../../types/store-license.js'

/** Only a build without the Store bridge, or a runtime that says so, needs the Microsoft Store edition. */
export function isStoreRuntimeUnsupported(bridgeAvailable: boolean, snapshot: StoreLicenseSnapshot | null): boolean {
  return !bridgeAvailable || snapshot?.availability === 'unsupported-runtime'
}

/** Translation key of the status line, relative to the product's namespace (`subscription` or `turboEngine`). */
export function getStoreStatusLabelKey(bridgeAvailable: boolean, snapshot: StoreLicenseSnapshot | null, error: string | null, statusKey: string): string {
  if (isStoreRuntimeUnsupported(bridgeAvailable, snapshot)) {
    return 'unsupported.title'
  }

  if (!snapshot) {
    return error ? 'status.unknown' : 'status.loading'
  }

  if (snapshot.availability === 'store-unavailable') {
    return 'status.unsupported'
  }

  if (snapshot.availability === 'error') {
    return 'status.error'
  }

  return `status.${statusKey}`
}

/**
 * What the Store reported when it could not be read and no earlier state exists. With an earlier successful sync the
 * page shows the last known state instead.
 */
export function getStoreFailure(snapshot: StoreLicenseSnapshot | null): string | null {
  if (!snapshot || snapshot.lastSuccessfulSyncAt || (snapshot.availability !== 'store-unavailable' && snapshot.availability !== 'error')) {
    return null
  }

  const diagnostic = snapshot.diagnostics[0]
  return diagnostic?.detail ?? diagnostic?.message ?? snapshot.availability
}
