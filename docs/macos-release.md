# macOS builds, signing and release

## What a build does

`pnpm run build:mac:arm64` and `build:mac:x64` produce a DMG and a ZIP in `pkg/`. Use Node 24. On Node 26, Electron Forge exits during "Finalizing package" without writing `out/`.

`scripts/mac-signing.mjs` runs after packaging, for every Mach-O file and nested bundle from the inside out, the bundled .NET runtime and server payload included.

| `HAGICODE_ENABLE_MAC_SIGNING` | Result |
| --- | --- |
| not `true` | Ad-hoc signature only. The build succeeds without any Apple credential. |
| `true` | Developer ID signature with hardened runtime and `resources/mac/entitlements.plist`, notarization, stapling and verification of the app and the DMG. Missing credentials or a rejected notarization fail the build. |

`HAGICODE_MAC_SIGNING_DRY_RUN=true` prints the signing commands without running them.

The Developer ID path is covered by `scripts/__tests__/mac-signing.test.mjs` with a fake command runner. **It has not been run with a real certificate.**

An ad-hoc signed app that was downloaded from the internet is blocked by Gatekeeper. The user has to allow it in System Settings › Privacy & Security, or run `xattr -dr com.apple.quarantine "/Applications/Hagicode Desktop.app"`.

## Adding the certificate later

1. Join the Apple Developer Program and note the Team ID.
2. Create a **Developer ID Application** certificate and export it from Keychain Access as a `.p12` with a password.
3. In App Store Connect, create an API key with the Developer role. Download the `.p8` (it can be downloaded once) and note the Key ID and Issuer ID.
4. Add these repository or `production` environment secrets:

| Secret | Value |
| --- | --- |
| `CSC_LINK` | `base64 -i certificate.p12` |
| `CSC_KEY_PASSWORD` | Password of the `.p12` |
| `APPLE_API_KEY` | Full text of the `.p8` file |
| `APPLE_API_KEY_ID` | Key ID |
| `APPLE_API_ISSUER` | Issuer ID |

`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` can replace the three API key secrets.

5. Run a production build and check the log for `Developer ID signing`, `stapler validate` and `spctl`.
6. On a Mac that never ran the app, download the DMG in a browser and open it. It must start without a warning.

`mac_packer` uses the same secret names; add them to that repository too.

## Release and distribution

- `build.yml` uploads the DMG of each architecture to the GitHub Release. Unsigned files end in `-unsigned`; signed files do not.
- `config/release-artifact-upload-policy.json` decides what is uploaded. ZIP files are not. `publishSignedMac` must stay `true` for a signed build to be published.
- The R2 sync and the download index need no macOS-specific change: they pick the DMG up from the release. The website shows macOS while `VITE_FEATURE_MAC_DOWNLOAD_ENABLED` is not `false` (the default is on).
- Desktop has no in-app auto-update on any platform. Users install a newer DMG by hand.

## Before the first public macOS release

The bundled .NET runtime and the server package must have the same major version. Desktop bundles .NET 11, and the newest published server (0.2.14) targets .NET 10, so publish a .NET 11 server first.
