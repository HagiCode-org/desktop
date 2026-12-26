import { useEffect, useRef } from 'react'

/**
 * Runs `load` the first time `shouldLoad` is true, at most once per mount. A failed load leaves the data empty, so an
 * effect that only checks "no data and not loading" would dispatch again forever and the error would never stay up.
 */
export function useLoadOnce(shouldLoad: boolean, load: () => void): void {
  const attempted = useRef(false)

  useEffect(() => {
    if (!shouldLoad || attempted.current) {
      return
    }

    attempted.current = true
    load()
  }, [shouldLoad, load])
}
