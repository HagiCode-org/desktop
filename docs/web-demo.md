# Web demo

The web demo runs the app's renderer in a browser, so people can try Hagicode Desktop without installing it. Its address is `https://desktop-demo.hagicode.com` (see [First-time setup](#first-time-setup)).

- The renderer is not modified. `src/web-demo/bridges.ts` stands in for the preload bridges with made-up data.
- Starting and stopping the service, installing, switching and removing versions, the diagnostic and the settings are simulated. They are kept in `sessionStorage`; the reset button or closing the tab brings the seed back.
- Actions that need the desktop app (opening HagiCode, log folders, a local address, onboarding) are refused with a message in the banner.
- The demo calls no service and sends no telemetry.
- The subscription and TurboEngine license bridges are left out, so those pages show what a copy without a Microsoft Store license shows.

## Language

The demo follows the first browser language the app supports, and falls back to the app's default (Simplified Chinese). The banner follows a language change in the app. Its text is in `src/web-demo/strings.ts`, in all ten languages.

## Build and check

```bash
pnpm run check:demo   # type check and tests of the demo bridges
pnpm run build:demo   # output in dist-web-demo/
python3 -m http.server --bind 127.0.0.1 --directory dist-web-demo 8080
```

When the renderer starts using a new bridge method, `check:demo` fails until `bridges.ts` implements it. When the shape of a bridge result changes, update `bridges.ts` or `data.ts` by hand; the test does not compare shapes.

## Deploy

`.github/workflows/demo-deploy.yml` publishes `src/web-demo/wrangler.jsonc` and the built files to the `gh-pages` branch on GitHub. `build.yml` runs it after a tag release; it can also be dispatched by hand.

## First-time setup

Done once, in the Cloudflare dashboard, after the `gh-pages` branch exists:

1. Create a Worker named `hagicode-desktop-demo` with Workers Builds, connected to this repository's `gh-pages` branch, with the deploy command `npx wrangler deploy`.
2. The custom domain comes from `wrangler.jsonc`.
