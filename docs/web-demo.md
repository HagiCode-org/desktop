# Web demo

The web demo runs the app's renderer in a browser, so people can try Hagicode Desktop without installing it. Its address is `https://desktop-demo.hagicode.com`.

- The renderer is not modified. `src/web-demo/bridges.ts` stands in for the preload bridges with made-up data.
- The banner is `mountDemoBar` from `@hagicode/ui/demo-bar`; `src/web-demo/main.ts` supplies its texts and actions.
- Starting and stopping the service, installing, switching and removing versions, the diagnostic and the settings are simulated. They are kept in `sessionStorage`; the reset button or closing the tab brings the seed back.
- Opening HagiCode, in the app or in a browser, opens the web demo at `https://web-demo.hagicode.com` in a new tab. It is the web app with its own made-up data (`repos/web`, `web/docs/web-demo.md`); the two demos share no state.
- Actions that need the desktop app (log folders, another local address, onboarding) are refused with a message in the banner.
- The demo sends no app telemetry. It does send web analytics, see [Web analytics](#web-analytics). Cloudflare also adds its Web Analytics script to pages on the domain.
- The subscription and TurboEngine license bridges are left out, so those pages show what a copy without a Microsoft Store license shows.

## Language

The demo follows the first browser language the app supports, and falls back to the app's default (Simplified Chinese). The banner follows a language change in the app. Its text is in `src/web-demo/strings.ts`, in all ten languages.

## Web analytics

`vite.demo.config.mjs` adds `hagilightAnalytics()` from `@hagicode/hagilight-core/vite`: Google Analytics, 51LA and PostHog (`site_id` is `desktop-demo.hagicode.com`, `site_framework` is `vite`).

- Nothing loads until the visitor accepts in the consent popup. "Cookie settings" in the banner reopens it; after the banner is closed, reloading brings it back.
- The banner's download link is tagged, so a click is reported as `download_click` (Google Analytics) and `cta_click` (PostHog).
- Only production builds carry it, and the domain is not checked: a `build:demo` output served from anywhere reports once accepted. Block the analytics hosts when testing locally.
- The installed app is built by `vite.config.mjs`, which does not use the plugin.

## Build and check

```bash
pnpm run check:demo   # type check and tests of the demo bridges
pnpm run build:demo   # output in dist-web-demo/
python3 -m http.server --bind 127.0.0.1 --directory dist-web-demo 8080
```

When the renderer starts using a new bridge method, `check:demo` fails until `bridges.ts` implements it. When the shape of a bridge result changes, update `bridges.ts` or `data.ts` by hand; the test does not compare shapes.

## Deploy

The CircleCI job `web-demo-deploy` (`.circleci/config.yml`) publishes `src/web-demo/wrangler.jsonc` and the built files to the `gh-pages` branch on GitHub.

It runs when a release tag `vX.Y.Z` appears on GitHub, without waiting for the installers or the storage sync, and when a push to `main` changes the config. To publish by hand, trigger a pipeline on `main` in CircleCI: it builds `main` and shows the newest tag as the version.

The push uses a GitHub deploy key with write access (`CircleCI gh-pages publish (write)`); its private half is an additional SSH key of the CircleCI project, named in the config by fingerprint. The checkout key stays read-only.

## Cloudflare

The Worker `hagicode-desktop-demo` serves the site. Workers Builds is connected to this repository's `gh-pages` branch, with the deploy command `npx wrangler deploy` and branch previews off. The custom domain, and `workers.dev` and preview URLs being off, come from `wrangler.jsonc`.
