# Web demo coverage

This checklist lists what the Desktop web demo (`src/web-demo/`, published as `desktop-demo.hagicode.com`) should
show, where a visitor finds it, and how far the demo covers it. It is the work list for the demo: each round updates
the status column and the plan column. See `docs/web-demo.md` for how the demo is built.

## Status

| Status | Meaning |
| --- | --- |
| 丰富 | Visitor can reach it and sees realistic content, including the states the feature can show. |
| 单薄 | Reachable, but only the happy path or a fixed state; failure or other states are missing. |
| 空 | Reachable only as an empty or refused state, or not reachable at all. |
| 演示不适用 | Cannot or should not be shown in a browser. The reason is written in the row. |

Priority: P0 home page and daily operations, P1 version, dependency, diagnostics, settings and first-run onboarding,
P2 subscriptions, TurboEngine, source selection, console, dialogs, empty states and platform differences.

Baseline is round 1 (before the demo was enriched). Every P0 and P1 row must reach 丰富. Every P2 row must reach 丰富,
or stay 演示不适用 with the reason written in the row.

## Checklist

### P0: home page and daily operations

| # | Feature | Pri | Where in the demo | Status | Plan / reason |
| --- | --- | --- | --- | --- | --- |
| 1 | Service status card: running, stopped, error, starting, stopping; uptime, restart count, port, URL | P0 | Dashboard (`system`), `WebServiceStatusCard.tsx` | 丰富 | Done in round 2. Shows running, stopped, starting, stopping and error (failed start), with uptime, restart count (after Restart), port and URL. Checked in zh-CN and en-US. |
| 2 | Start, stop, restart buttons; tray start and stop | P0 | Dashboard card buttons; tray items have no demo entry | 丰富 | Start, stop and restart work through every state. Tray start and stop are 演示不适用: tray events have no UI in a browser. |
| 3 | Startup progress drawer: six phases, slow-start notice, success and failure titles | P0 | Opened by Start, `WebServiceStartupProgressDrawer.tsx`, `StartupProgressTrack.tsx` | 丰富 | Six phases with the failed phase marked. Slow-start notice at port 36570 after 1.2 s. Titles "Service is ready" and "Startup did not finish". Checked in zh-CN and en-US. |
| 4 | Startup failure dialog: summary, log, port, truncated hint, copy result | P0 | "View failure" on the card after a failed start | 丰富 | Ports 36557 to 36561 each open the failure dialog with summary, port, time and log. 36561 shows the truncated hint. Copy Log works. Checked in zh-CN and en-US. |
| 5 | Start error banner: no active version, dependencies not met, startup failed, manager not initialized, unknown | P0 | Card banner after a failed Start | 单薄 | The startup-failed banner works. No-active-version, dependencies-not-met and manager-not-initialized are not reachable (see rows 6 and 7). |
| 6 | Start blocked by dependencies: Start redirects to dependency management | P0 | Start button with Node or npm unavailable | 空 | Not simulated in this round. Node or npm unavailability is not in the demo data. |
| 7 | Dependency readiness alert on the card | P0 | Card, stopped and not ready | 空 | Not simulated in this round. Readiness is always ready. |
| 8 | Missing-dependency warning banner | P0 | none | 演示不适用 | Dead code: `DependencyWarningBanner.tsx` is not rendered in the product. |
| 9 | Start-anyway confirmation dialog | P0 | none | 演示不适用 | Dead code: `DependencyStartConfirmDialog.tsx` is not rendered in the product. |
| 10 | "Update available" card: checking, downloading, ready, failed, disabled | P0 | Dashboard, `SystemManagementView.tsx` | 丰富 | Ready (Install Latest), downloading (the install shows its progress), failed (first attempt of 0.2.16) and disabled (Settings → Background Updates off). A retry from Version Management clears the failure. The checking state is not simulated. |
| 11 | Stop-and-install confirmation: warnings, failure "Installation cancelled" | P0 | Installing while the service runs, `InstallConfirmDialog.tsx` | 丰富 | Stop-and-install confirmation. On port 36571 the stop fails and the notice says "Installation cancelled". On other ports the service stops and the install goes on. Checked in zh-CN and en-US. |
| 12 | Version install progress and toasts: queued, downloading, verifying, extracting, switching, completed, error; http-direct and source-fallback | P0 | Version management, install action | 丰富 | Queued, downloading, error and source-fallback are reachable in both install paths (update card and Version Management). The switching stage is not reachable: the page never installs with auto-switch. |
| 13 | Active version card | P0 | Dashboard | 丰富 | Shows the active version with package, status, installed-at. |
| 14 | No active version empty state | P0 | Dashboard | 空 | Seed always has an active version. Add a visitor-reachable path (uninstall the active version after switching is not possible, so a demo-only scenario). |
| 15 | No version installed empty state | P0 | Dashboard | 空 | Seed has installed versions. Reachable after uninstalling all, with a start wizard action. |
| 16 | Notification settings and test notification: shown and clicked events | P0 | Settings → 通知管理, `NotificationTab.tsx` | 丰富 | Send test notification gives the success toast and the shown event (Linux transport in headless tests). Clicked is 演示不适用: a browser has no OS notification to click. |
| 17 | Sidebar navigation: items, collapsed and expanded, Windows Store label | P0 | Left rail, `SidebarNavigation.tsx` | 丰富 | Switching views works. |
| 18 | In-app web view: load failed, crashed, retry, back, forward, open in browser | P0 | `web` view, `WebView.tsx` | 演示不适用 | The view loads the local service address, which a browser cannot reach. The same web app opens in a new tab (Open HagiCode). |
| 19 | App loading and error shells | P0 | App start, `App.tsx` | 演示不适用 | Loading lasts under a second. The error shell needs a desktop bootstrap failure, which a browser does not have. |
| 20 | Dashboard interactive tour: four steps | P0 | Dashboard, auto start once | 丰富 | Local storage only. The demo marks it complete on load, so the tour is replayed from Settings → 启动向导. |
| 21 | Service region prompt | P0 | Dashboard after the tour, `ServiceRegionPrompt.tsx` | 丰富 | Done in round 2. The region is seeded as not chosen, so the prompt opens on each load after the tour until CN or INTERNATIONAL is chosen. Later hides it for that load only, as in the app. Reset asks again. Checked in zh-CN and en-US. |
| 22 | Log quick access card: available and unavailable targets | P0 | Dashboard, `SystemManagementView.tsx` | 单薄 | Log quick access lists the available targets. Unavailable targets are not in the data. Open is refused with a clear message; opening a folder is 演示不适用. |
| 23 | Recent-version list: installed badge, show more, refresh | P0 | Version management → New versions | 丰富 | Four server versions, two installed. |
| 24 | Downloaded versions: active, installed, payload-invalid, desktop-incompatible, runtime-incompatible | P0 | Version management → Downloaded | 丰富 | Active, installed, payload-invalid (0.2.14), desktop-incompatible (0.2.13) and runtime-incompatible (0.2.12) badges are shown. Missing dependencies are not in the data. |
| 25 | Version switch errors: not installed, desktop incompatible, portable mode, unknown | P0 | Switch action on a downloaded version | 单薄 | Desktop-incompatible guidance and the unknown refusal are reachable. Not installed is unreachable: Switch appears only on installed versions. Portable mode is a build variant (row 27). |
| 26 | Desktop-incompatible notice with upgrade guidance | P0 | Downloaded versions row | 丰富 | 0.2.13 shows "Upgrade Desktop to activate this package" with the required and current Desktop versions. Switch is disabled. |
| 27 | Portable mode page | P2 | Version management in portable build | 演示不适用 | Build variant. The web demo represents the normal installer. See decisions. |
| 28 | Uninstall confirmation: confirm, failed, success; active version refused | P0 | Downloaded versions → uninstall | 单薄 | Uninstall: the first attempt fails with the in-use message, the second succeeds. The active-version refusal is not reachable: the active version has no uninstall control. |
| 29 | Reinstall confirmation: reinstalling, failed | P1 | Downloaded versions → reinstall | 丰富 | Reinstall: the first attempt of 0.2.14 fails, the second succeeds. The reinstall confirmation dialog in the product is never opened, so the row reinstalls without it (see the defect list in the report). |
| 30 | Version logs action: success, logs not found, error | P1 | Downloaded versions → open logs | 演示不适用 | Opening a folder. The banner says the web demo cannot open folders on this computer, and an error toast appears. Logs-not-found is not produced. |
| 31 | Background update settings: toggle, retained archive count | P1 | Settings → 后台更新, `VersionUpdateSettings.tsx` | 丰富 | Count validation and save work. Disabled-by-store and Steam are 演示不适用. |
| 32 | Dependency management page: loading, load failed, requirements unavailable, mirror save failure | P1 | Dependency management (sidebar) | 丰富 | Done in round 2. Each visit to the page moves on one step: ready, load failed, then the requirements-unavailable reasons in turn, then ready again. The first mirror save fails once. Checked in zh-CN and en-US. |
| 33 | CLI package list: groups, installed, upgrade required, not installed, unknown, recommended version | P1 | Dependency management → CLI packages | 丰富 | Done in round 2. Claude Code installed; Codex installed below its minimum (upgrade required, recommended 0.111.0); Impeccable not installed; Tokscale unknown. |
| 34 | Batch install command dialog: shell choice, selected count, copy | P1 | "Generate batch command" after selecting packages | 丰富 | Works. Re-checked in round 2 on the requirements-unavailable visit: the command is blocked there and works on the ready visit. |
| 35 | Environment tab: Node, npm, prefix, bin, modules, source, status | P1 | Dependency management → Environment | 丰富 | Works. |
| 36 | npm mirror toggle: enabled, disabled, saving, save failure | P1 | CLI packages tab | 丰富 | Done in round 2. The first turn-on save fails with its message and the retry saves. Turning off never fails. The reading stays on the visit the page is on. Checked in zh-CN and en-US. |
| 37 | Existing npm hagi install notice | P1 | Dependency management | 丰富 | Done in round 2. The page shows the notice that an npm-installed `hagi` exists at the demo's global npm path. It never blocks anything. |
| 38 | Requirements metadata unavailable: seven reasons | P1 | Dependency management banner, disables batch generation | 丰富 | Done in round 2. All seven reasons are reached in turn, each with its message in the banner. Refresh clears the banner until the page is opened again (see the Refresh note in `docs/web-demo.md`). |
| 39 | First-run wizard, language step | P1 | Settings → 启动向导 → restart the wizard | 丰富 | Done in round 2. Restart shows the wizard at the language step. Due until finish or skip. Checked in zh-CN and en-US. |
| 40 | First-run wizard, welcome step | P1 | Wizard step 1 | 丰富 | Done in round 2. The welcome step is reached after the language step. |
| 41 | First-run wizard, legal consent step: documents, accept, decline | P1 | Wizard step 2 | 丰富 | Done in round 2. Both documents are listed in the visitor's language, and each opens its public page (English under `/en/`). Accept moves on. Decline closes the wizard with a notice and keeps it due. Product defect: the source label is wrong (see the round 2 note). |
| 42 | First-run wizard, package download step: progress, speed, remaining time | P1 | Wizard step 3 | 丰富 | Done in round 2. Nine progress steps from 8% to 100%, with speed and time left. Nothing is installed. |
| 43 | Wizard finish and skip, skip confirmation | P1 | Wizard buttons | 丰富 | Done in round 2. Finish and skip (after the skip confirmation) both end the wizard, and it is not due again. |
| 44 | Onboarding startup failure state | P1 | none | 演示不适用 | Dead code: no UI reads `startupFailure` in `onboardingSlice.ts`. |
| 45 | Onboarding dependency check list | P1 | none | 演示不适用 | Dead code: no renderer UI renders the list. |
| 46 | Settings page and its tabs | P1 | Settings (sidebar bottom) | 丰富 | Tabs open and show content. |
| 47 | Startup wizard settings: restart wizard, reset homepage tour | P1 | Settings → 启动向导 | 丰富 | Done in round 2. Restart opens the wizard (see 39 to 43). Tour reset works. |
| 48 | Runtime data directory: presets, save statuses, restart warning, environment override | P1 | Settings → 运行时数据 | 丰富 | Preset switch works, with status messages. |
| 49 | Debug options: ignore install scripts, skip purchase simulation, install-age days | P1 | Settings → 调试选项 | 丰富 | Works. |
| 50 | Service region: CN, INTERNATIONAL, saving, change failed | P1 | Settings → 服务区域 | 丰富 | Works. The Steam lock is 演示不适用. |
| 51 | Language settings: ten locales | P1 | Settings → 语言设置 | 丰富 | Works. |
| 52 | System diagnostic page: empty, running, success, partial failure, error, copy report | P1 | Diagnostic (sidebar) | 丰富 | Empty, running, completed, partial failure, run failed and Copy Result are reachable through the four-run cycle. Round 2 added the toolchain-problems run. |
| 53 | Diagnostic issue list: missing and error issues | P1 | Diagnostic report | 丰富 | Partial failure lists two issues: git missing and the Codex CLI error. Toolchain problems lists three: node error, npm missing, git error. They appear in the summary and in the report. |
| 54 | Runtime matrix and npm configuration: runtime sources and statuses | P1 | Diagnostic report | 丰富 | Runtime matrix shows .NET unknown, Node.js and npm healthy, and npm configuration. In the toolchain-problems run Node.js shows invalid and npm missing. Product defect: the Node.js and npm source label shows the raw key `systemDiagnostic.runtimeMatrix.source.external`, which is missing in all ten locales. |
| 55 | Agent CLI probes: available, missing, error, version, path | P1 | Diagnostic report | 丰富 | Claude Code and Codex available with version and path, OpenCode not installed. In the partial-failure run the Codex probe errors and shows no version. |
| 56 | Toolchain probes: node, npm, git | P1 | Diagnostic report | 丰富 | Healthy in the completed run. Partial failure: git missing. Toolchain problems: node error, npm missing, git error (timed out). |

### P2: subscriptions, TurboEngine, sources, console, dialogs, platforms

| # | Feature | Pri | Where in the demo | Status | Plan / reason |
| --- | --- | --- | --- | --- | --- |
| 57 | Subscription and TurboEngine offer panel on the dashboard | P2 | Dashboard rail | 丰富 | Round 3. The panel shows the non-store branch with made-up data: the Install Store edition button, and the TurboEngine and sponsor plan rows. The sidebar pages walk through their states (rows 60 and 61). Checked in zh-CN and en-US. |
| 58 | Microsoft Store donation item | P2 | Dashboard rail | 演示不适用 | Only the Store build has it. |
| 59 | Microsoft Store rating prompt | P2 | Dashboard band | 丰富 | Round 3. The band shows the prompt, and Rate us opens the Store review page in a new tab. The product has no dismiss action, so the demo has none (see the defect list in the report). Checked in zh-CN and en-US. |
| 60 | Subscription page: loading, error, stale, active, inactive, purchase outcomes | P2 | Sidebar Hagicode Sponsor Plan; `docs/web-demo.md`, Scenarios | 丰富 | Round 3. Refresh status walks 11 states: stale, failed refresh, store unavailable, availability error, unknown, grace period, expired, canceled, pending, not active, active. Buy sponsor plan gives six outcomes, and the one that succeeds makes the plan active. Loading shows on the first read. The error alert is not reached: the product shows it only after a failed first read, and that read reloads the page endlessly (defect); a failed refresh shows a toast instead. Checked in zh-CN and en-US. |
| 61 | TurboEngine page: loading, error, stale, purchase outcomes, diagnostics | P2 | Sidebar TurboEngine; `docs/web-demo.md`, Scenarios | 丰富 | Round 3. Refresh status walks 7 states, and the diagnostics list each code, message and sync source detail. Buy TurboEngine license gives not supported, failed, and already purchased (which makes the license active). Loading shows on the first read. The error alert is not reached, for the same reason as row 60. Checked in zh-CN and en-US. |
| 62 | Store license enums: availability, status, sync source, purchase outcomes | P2 | Used by 60 and 61 | 丰富 | Round 3. Every status is reached on the sponsor page: active, not active, expired, canceled, grace period, pending and unknown. Store-unavailable, error and unsupported-runtime all show the same label, Microsoft Store edition required, because the product maps them to one label. The sync source is shown only as diagnostic detail on TurboEngine (fallback); the product does not show it on the sponsor page (defect). Checked in zh-CN and en-US. |
| 63 | Commerce preview debug dialog | P2 | Tap the commerce panel title five times | 丰富 | Round 3. Five taps, less than 1.4 s apart, open the debugger with its four choices. A choice changes only the preview in this tab; it does not change the Store state. The scenario effects are the product's own. Checked in zh-CN and en-US. |
| 64 | Package source tab: mainland, international, local folder, custom HTTP index, apply, activation failure | P2 | Version management → Source management | 丰富 | Round 3. Mainland and international switch at once. The saved team mirror fails on the first switch and works on the next. The local folder applies at `/home/demo/packages` and fails to activate at `/home/demo/packages-broken`. The folder scan is not shown, because the product's source tab never calls it, and the index URL field is read-only (defects). Checked in zh-CN and en-US. |
| 65 | Local folder picker | P2 | none | 演示不适用 | Dead code: `FolderConfigForm.tsx` is not rendered in the product. |
| 66 | Update channel setting | P2 | none | 演示不适用 | Dead code: `setChannelPreference` is never dispatched. It also calls `window.electronAPI.version.setChannel`, which does not exist; see decisions. |
| 67 | Bundled server tools: OpenSpec, Skills | P2 | Dependency management → CLI packages | 丰富 | Shown. |
| 68 | Single-package install and manifest install | P2 | none | 演示不适用 | Dead code: never dispatched by the UI. |
| 69 | Smart config and prompt guidance | P2 | none | 演示不适用 | Dead code: `SmartConfigTab` is not mounted in any settings tab. |
| 70 | Keyboard console overlay: output, help, service commands, HID status | P2 | Ctrl+Alt+Shift+K (Cmd on macOS) | 丰富 | Round 3. Help, service start, stop and restart, view and close work, and Esc closes the overlay. Set, guide, defaults and setup answer that they are not available in the web demo; an unknown word is refused. The header shows the HID device as not connected. The product has no HID command, so none is simulated. Checked in zh-CN and en-US. |
| 71 | Windows differences: code page, PowerShell, MSIX | P2 | Diagnostic and batch shell (Windows browser) | 单薄 | Only the platform string changes. |
| 72 | macOS differences: `sw_vers`, bash batch, menu bar, Cmd shortcut | P2 | Diagnostic and batch shell (macOS browser) | 单薄 | Only the platform string changes. |
| 73 | Linux differences: os-release, lscpu, AppImage | P2 | Diagnostic (Linux browser) | 单薄 | Only the platform string changes. |
| 74 | Distribution modes: normal, fusion (portable), steam, win-store | P2 | none | 演示不适用 | Each mode is a separate build. The demo is the normal installer. See decisions. |
| 75 | Windows code page block in the diagnostic | P2 | Diagnostic report with `?platform=windows` | 丰富 | Round 3. The completed report (third run) has the `[windows-code-page]` section with the active code page 936, gb2312 and the PowerShell shell. A Linux browser shows no block. The product never reads the field (only the report text shows it; defect). Checked in zh-CN and en-US on Linux with the parameter. |
| 76 | Build info footer | P2 | Dashboard footer | 丰富 | Shows the demo version, branch and commit. Round 3 check, no change: the footer reads the version, the branch and the commit in zh-CN and en-US. |
| 77 | External links: opened, refused for local addresses | P2 | Sidebar official website, promo links | 丰富 | Public links open in a new tab. Round 3 check, no change: the download link and the ecosystem cards open a new tab, and the blocked request is the link's own address. Local addresses are refused where the page offers them (see Refused actions). Checked in zh-CN and en-US. |
| 78 | Sponsor thank-you animation | P2 | After a purchase or donation | 演示不适用 | Round 4 decision: only the Store donation item opens the animation (`HomeStoreDonationItem.tsx`, `openThankYouAnimation`), and the demo leaves out that Store path (row 58). Sponsor and TurboEngine purchases do not open it in the product, so the demo does not fake a trigger. Revisit only if the product lets other purchase paths call it (product decision, see the report). |
| 79 | Startup store-license verification | P2 | Awaited before Start | 演示不适用 | No UI; only delays Start in the Store build. |
| 80 | Vendored runtime management | P2 | none | 演示不适用 | Dead code: `VendoredRuntimeId` is `never`. |
| 81 | Claude config slice | P2 | none | 演示不适用 | Dead code: its bridges are never called. |
| 82 | External CLI manual install metadata | P2 | none | 演示不适用 | Types only; no UI renders it. |

## Verified by

- Each dead-code row was checked by grepping `src/` for the component or thunk name; it is referenced only from its own
  file, from tests, or not at all.
- The statuses of the bridge-backed rows were checked against `src/web-demo/bridges.ts` on the round 1 baseline.
- Round 2 browser checks, for the owned rows (1 to 12, 16, 22, 24 to 26, 28 to 30, 52 to 56). The static build from `dist-web-demo/` was served on 127.0.0.1 with headless Chromium (Playwright 1.63). Every other request was aborted, so no analytics script loaded, and the consent popup was rejected. Each scenario is in `docs/web-demo.md` (Scenarios). In zh-CN and en-US, 97 checks each in nine scenario groups (startup failure, slow start, stop failure, install cancelled, update card, version management, diagnostic, notification, dashboard restart and logs, install after stop, update retry) all passed. No console errors or page errors were recorded.
- Round 2 defects found by the checks (not fixed, product code): the `source.external` runtime label is missing in all ten locales; the stop-failure toast text is hard-coded English in `src/renderer/store/thunks/webServiceThunks.ts`; the reinstall confirmation dialog in `VersionManagementPage.tsx` is never opened.
- Round 2 P1 checks (rows 21, 32 to 43, 47, 34, 52 to 56; rows 52 to 54 re-checked because the diagnostic cycle changed). `pnpm run check:demo` exit 0 (35 bridge tests passed) and `pnpm run build:demo` exit 0. Browser: the static build in `dist-web-demo/` was served on 127.0.0.1 with headless Chromium through Playwright, every non-local request was aborted, and the consent popup was rejected. In zh-CN and en-US, 114 checks passed in total: the region prompt on load and after reload, the nine dependency visits (ready, load failed, seven reasons, ready), the mirror save failure and retry, the batch command on the ready visit and blocked on the unavailable visits, the four diagnostic runs, the wizard finish, skip with its confirmation, and decline, and the EULA page target. No console errors and no page errors. GA, 51LA and PostHog were never requested, because analytics stay off after Reject; the only aborted request was the EULA page opened from the wizard (docs.hagicode.com). The older round 2 groups (dashboard start and stop, install, update card) were not re-run in the browser; they are covered by the unit tests only.
- Round 2 P1 product finding (code reading, not fixed): `src/renderer/components/onboarding/steps/LegalConsentStep.tsx` line 132 compares the legal source with `'fresh'`, but `src/main/onboarding-manager.ts` line 477 reports `'remote'`, so the step falls back to the "unavailable" label. The demo's legal step does not show this label, so it was found in the code, not in the page.
- Round 2 P1 decisions: legal pages use the public URLs from the published legal metadata (`docs.hagicode.com`, English under `/en/`). Refresh on the dependency page reads the ready metadata, so the banner clears until the page is opened again; the dashboard's readiness check also reads ready, so rows 6 and 7 are unchanged.

- Round 3 checks, for rows 57 to 64, 70, 75 to 78, and spot checks of rows 2, 10, 13, 23, 24 and 33. `pnpm run check:demo` exit 0 (46 bridge tests, the test file now type-checked too) and `pnpm run build:demo` exit 0. Browser: the static build in `dist-web-demo/` was served on 127.0.0.1 with headless Chromium (Playwright 1.65). Every non-local request was aborted, and the consent popup was rejected. In each of zh-CN and en-US, 66 checks passed: dashboard (12), sponsor plan (20), TurboEngine (10), source management (6), console (8), Windows diagnostic (3), Linux diagnostic (3) and spot checks (4). No console errors and no page errors. Non-local requests: two per locale, both from dashboard clicks (the Store review page and the hagicode.com download link). GA, 51LA and PostHog were never requested.
- Round 3 scope: the spot checks cover rows 2, 10, 13, 23, 24 and 33 only. Rows 1 to 56 were checked in round 2 and were not re-run in full in round 3.
- Round 3 product findings (code reading and the browser, not fixed):
  - `SubscriptionPage.tsx` lines 59 to 63, `TurboEnginePage.tsx` lines 65 to 70 and `HomeStoreOfferPanel.tsx` lines 75 to 79: the load effect dispatches again while the snapshot is missing and not loading, so a failed first read reloads endlessly and the error alert never stays. This is why rows 60 and 61 do not show the error alert.
  - `SubscriptionPage.tsx` lines 26 to 27 and 158 to 160: store-unavailable, error and unsupported-runtime availability all show "Microsoft Store edition required", so the enum values are not told apart on the page.
  - `HomeStoreDonationItem.tsx` line 122 is the only caller of `openThankYouAnimation`. Sponsor and TurboEngine purchases do not open the sponsor thank-you animation (row 78).
  - `SubscriptionPage.tsx` does not show the sync source. `TurboEnginePage.tsx` lines 282 to 292 show each diagnostic's code, message and detail only.
  - `PackageSourceSelector.tsx` line 156: the index URL field is `readOnly`. The `scanFolder` thunk (`packageSourceThunks.ts` line 199) is never dispatched by a component, so a folder scan is never shown (row 64).
  - `HomeStoreRatingPrompt.tsx`: the prompt has no dismiss action (row 59).
  - No renderer file reads `windowsCodePage`, so the code page appears only as raw report text (row 75).
  - The console has no HID command. HID status appears only in the overlay header (row 70).
- Round 3 decisions: the demo's own console notes (set, guide, defaults and setup are not available) are in `strings.ts` in all ten locales, and the rest of the new text is product data in English, as in earlier rounds. `src/web-demo/tsconfig.json` includes the test file, so `check:demo` type-checks it.
