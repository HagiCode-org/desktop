/**
 * The web demo: the app's renderer build with `src/web-demo/main.ts` as its entry, written to `dist-web-demo/`.
 * The output stays out of `dist/`, which is packaged into the desktop app. See docs/web-demo.md.
 * Web analytics is added here only, so the installed app never loads it.
 *
 *   pnpm build:demo
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { hagilightAnalytics, hagilightBootSplash } from '@hagicode/hagilight-core/vite'

import base from './vite.config.mjs'

const root = path.dirname(fileURLToPath(import.meta.url))
const entry = path.join(root, 'src/web-demo/main.ts')
const packageVersion = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version

export default (env) => {
  const config = typeof base === 'function' ? base(env) : { ...base }
  return {
    ...config,
    plugins: [
      {
        name: 'web-demo-entry',
        enforce: 'pre',
        // index.html loads /main.tsx; main.ts itself imports '../renderer/main', which is not remapped.
        resolveId: (id) => (id === '/main.tsx' ? entry : null),
      },
      config.plugins,
      // A startup image instead of a white page while the bundle loads; React's first render replaces it.
      hagilightBootSplash({ siteName: 'Hagicode Desktop' }),
      hagilightAnalytics({ siteId: 'desktop-demo.hagicode.com' }),
    ],
    // The release version the demo shows; package.json is only synced to it in the installer builds.
    define: { ...config.define, __WEB_DEMO_VERSION__: JSON.stringify(process.env.WEB_DEMO_VERSION || packageVersion) },
    build: { ...config.build, outDir: path.join(root, 'dist-web-demo'), emptyOutDir: true },
  }
}
