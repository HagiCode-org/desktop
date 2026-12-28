# Web demo

The web demo runs the app's renderer in a browser, so people can try Hagicode Desktop without installing it. Its address is `https://desktop-demo.hagicode.com`.

## The supported path

The demo supports one path: start the service, then open Hagicode. Start works on the first click, and the running card shows one button, **Open Hagicode**, which opens the web demo at `https://web-demo.hagicode.com` in a new tab. The app's second button, **Open in Browser**, is hidden. The [guided tour](#guided-tours) walks the same path. Check this path when you change the demo.

The other scenarios on this page are kept for reference. Add `?scenarios=1` to the address to get them: the demo-only banner buttons, the dependency alert before the first Start, the region prompt, the second open button and the in-app web view. Without it, Node.js and npm count as installed and a region is already chosen. Where a section below mentions any of these, use that address.

- The renderer is the app's own; the demo adds only the `data-tour` attributes its [guided tours](#guided-tours) point at. `src/web-demo/bridges.ts` stands in for the preload bridges with made-up data.
- The banner is `mountDemoBar` from `@hagicode/ui/demo-bar`; `src/web-demo/main.ts` supplies its texts and actions.
- Starting and stopping the service, installing, switching and removing versions, the diagnostic and the settings are simulated. They are kept in `sessionStorage`; the reset button or closing the tab brings the seed back.
- Open HagiCode on the running service card opens the web demo in a new tab. With `?scenarios=1` it shows the in-app web view instead. The web app does not run there: the view shows a placeholder, and its failures are demo triggers (see [Web view and startup shells](#web-view-and-startup-shells)). **Open in Browser** on that view opens the web demo at `https://web-demo.hagicode.com` in a new tab. The web demo is the web app with its own made-up data (`repos/web`, `web/docs/web-demo.md`); the two demos share no state.
- Actions that need the desktop app (log folders, another local address, onboarding) are refused with a message in the banner.
- The demo sends no app telemetry. It does send web analytics, see [Web analytics](#web-analytics). Cloudflare also adds its Web Analytics script to pages on the domain.
- The subscription and TurboEngine license bridges give made-up license states, which the visitor walks through with the buttons on those pages (see [Sponsor plan and TurboEngine](#sponsor-plan-and-turboengine)). The Microsoft Store donation item is left out, so the donation card is not shown.

## Guided tours

A tour works the demo for the visitor while a popover explains each step. It starts from `https://desktop-demo.hagicode.com/?tour=<id>`, or from "Guided tours" in the banner. `@hagicode/ui/demo-tour` runs it; the flows and their texts are in `src/web-demo/tours.ts`, in all ten languages.

| Id | Steps |
| --- | --- |
| `start-service` | read the service card, start the service, open Hagicode in a new tab |

- A step points at an element by its `data-tour` attribute, set in the renderer. Keep the attribute when the element changes. No test walks the tour, so open its link in the demo build after changing the dashboard.
- A tour resets the demo before it starts, with Node.js and npm already found, so that Start works without the visit to Dependency management (see [Dependency readiness and Start](#dependency-readiness-and-start)).
- A published link keeps naming the same tour, so do not rename an id.
- Each tour carries `icon`, `catalog`, `level` (`beginner`, `basic`, `advanced`) and `tags`. The catalog names are `catalogList`, and the texts of the list's search and filters are in `TOUR_STRINGS`, in all ten languages.

## Language

The demo follows the first browser language the app supports, and falls back to the app's default (Simplified Chinese). The banner follows a language change in the app. Its text is in `src/web-demo/strings.ts`, in all ten languages.

## Scenarios

The failures below are triggered by fixed inputs, so the same steps give the same result every time. Triggers that count attempts count within the visit; **Reset** in the banner brings the seed and the counts back. The timestamps in the failure dialog and in the logs are the visitor's clock. Everything else is fixed.

The numbers come from `src/web-demo/data.ts` (ports, attempt counts, the diagnostic cycle) and `src/web-demo/bridges.ts` (behaviour). `src/web-demo/__tests__/bridges.test.ts` checks each one.

### Start and stop

Open the listening address on the dashboard card, enter the port, press Enter, then press Start.

| Port | Result |
| --- | --- |
| 36557 | Start fails in the checking-version phase. The failure dialog opens by itself: summary, port, time and the log. "View Failure Log" reopens it and "Copy Log" copies it. |
| 36558 | Start fails in the checking-dependencies phase. |
| 36559 | Start fails in the spawning phase. |
| 36560 | Start fails in the waiting-for-listen phase. |
| 36561 | Start fails in the health-check phase. The log keeps only the last 8 lines, and the dialog says the output is truncated. |
| 36570 | Slow start. "Still starting (N seconds)" appears after 1.2 s, and the service runs after about 3.6 s. |
| 36571 | The first Stop after each successful start fails with "Failed to stop web service". The card goes back to Start; the next Start and Stop succeed. A Start on a service that is already running does not make the next Stop fail again. |
| 36562 | The banner says "Desktop managed dependencies are not ready", after the dependency phase. The readiness check had read Node.js and npm as ready; the start check found them missing, as if they were removed in between. No failure dialog. |
| 36563 | The banner says "No active version found", although the dashboard still shows an active version: the version was cleared while the start was on its way. |
| 36564 | The banner says the web service manager is not ready yet, at the first phase. |
| 36565 | The banner says "spawn demo-server ENOENT: the server file is missing", the message of an error the desktop does not classify. |

The four banners of 36562 to 36565 come from the start result, as the desktop's main process returns it. They have no failure dialog, because the app does not show one for them. The card shows its banner in all of them. The app translates the banners of 36562 to 36564. That of 36565 is the main process's own English text.

Which of these the desktop reaches by itself: 36557 (startup failed) is a real start failure, and 36565 stands for the desktop's catch-all for an error it does not classify. 36562 needs the readiness check and the start check to disagree. 36563 needs a stale view, because the card hides Start without an active version. 36564 has no path from the window. So 36562 to 36564 are demo-only.

To see the stop-and-install prompt fail, use port 36571, start the service, then press **Install Latest**. Confirm with **Stop and Continue**: the stop fails and the notice says "Installation cancelled".

### Web view and startup shells

With `?scenarios=1`, **Open Hagicode** on the running service card switches to the in-app web view. The ports below start the service normally; only the view differs.

| Port | Result in the in-app view |
| --- | --- |
| 36572 | The first load fails with `ERR_CONNECTION_REFUSED`. The failed-load overlay shows the reason and **Retry**. Retry loads the placeholder. |
| 36573 | The first load crashes. The crash overlay shows **Retry** and no reason. Retry loads the placeholder. |
| Any other port | The placeholder loads after a short delay. |

Back and Forward are disabled on every port, because the placeholder page has no history. In the app they follow the history of the web view. **Open in Browser** opens the web demo in a new tab, as the stand-in for the desktop's browser open.

The cold start shows the loading shell for 1.2 s, then the dashboard. The banner's **Show startup error (demo only)** reloads the page into the error shell: a data-directory failure with a write-test diagnostic. **Reload app shell** clears the error and returns to the dashboard, and the error stays across a plain page reload until then. The browser cannot fail a real start, so this is the only way to see the error shell. As in the product, both shells use the saved language.

### Update card

The card at the top of the dashboard follows the newest version, 0.2.16.

| Trigger | Card |
| --- | --- |
| Start of a visit | Update Available, ready. **Install Latest** is shown. |
| Banner **Check for updates (demo only)** | Checking for 1.5 s, then Ready again. With background updates off, the banner says so and no check runs. |
| **Install Latest**, first attempt | Shows "Processing 0.2.16" with the download stage, then "Background update failed: Download interrupted". The first attempt of 0.2.16 fails in both places. |
| Version Management → **Install Version** for 0.2.16, second attempt | Installs through the source fallback, and the card's failure goes away. |
| Settings → Background Updates: turn off, then **Save Settings** | Disabled: "Background predownloads are disabled", with **Open Settings**. |

### Versions

| Version | Trigger | Result |
| --- | --- | --- |
| 0.2.13 | **Install Version**, first attempt | "Installation failed". The second attempt uses the source fallback and installs. The row then shows Desktop incompatible, with the upgrade guidance, and Switch is disabled. |
| 0.2.14 (installed at the start) | Downloaded Versions → **Reinstall**, then **Confirm**, first attempt | "Installation failed". The second attempt installs. The row starts as Payload invalid. |
| 0.2.12 | **Install Version** | Installs as Runtime incompatible. **Switch** is enabled and shows the refusal text as a toast. |
| 0.2.12 | Trash icon, first attempt | "Uninstallation failed" with the in-use message. The second attempt uninstalls. |
| 0.2.15 (active at the start) | **Open Logs** | "Logs folder opened" toast. The demo opens no folder, and the banner says so. |
| 0.2.14 (installed at the start) | **Open Logs** | "Logs folder not found" toast. |
| 0.2.12 (after **Install Version**) | **Open Logs** | "Failed to open logs folder" toast. |
| 0.2.16, after it is installed | **Switch**, first attempt | "This version is not installed" toast, and the list drops 0.2.16, because its files were gone after the list read them (`VANISHING_VERSION`). **Install Version** brings it back, and the next Switch works. |

### Diagnostic

Each press of **Start Diagnostic** or **Run Again** moves on one step of this cycle, and then repeats:

1. Partial failure: "Partial Failure", two issues (git is missing, the Codex CLI check errored). The Codex row is in error and has no version.
2. Error: "Diagnostic run failed", with a probe-timeout message. The page shows no report, and Copy Result is disabled.
3. Completed: the full report, with **Copy Result** enabled. Claude Code and Codex are available with their versions and paths, and OpenCode is not installed.
4. Toolchain problems: three issues. Node.js reports an error (`node --version` exited with code 1), npm is missing from PATH, and Git times out. The runtime matrix shows Node.js as invalid and npm as missing.

### Service region prompt

The prompt opens on the dashboard after the homepage tour, on each load of the demo, and again each time the dashboard is opened from another page, until a region is chosen. **Later** hides it until the dashboard is opened again or the demo is reloaded, as the desktop app does. Choosing CN or INTERNATIONAL stops the prompt for the rest of the visit, and the choice shows in Settings → 服务区域. **Reset** in the banner asks again.

### Dependency management

Each time the Dependency management page is opened, its reading moves on one step, in this order, and then repeats:

1. Ready: the CLI packages list with their requirements.
2. Load failed: the page shows "Failed to read the dependency snapshot: the npm probe timed out." and no package list.
3. Requirements unavailable, seven reasons in turn (no server package, file missing, file unreadable, invalid JSON, invalid metadata, unsupported schema version, disallowed installer). The banner shows the reason's message, and **Generate batch command** is blocked. Agent CLIs cannot be selected. The static developer tool, Impeccable, stays selectable.

**Refresh** on this page reads the ready metadata, so the banner clears until the page is opened again. The requirements are the same on the dashboard, where Node.js and npm are the only part that can block Start (see [Dependency readiness and Start](#dependency-readiness-and-start)).

The CLI packages list shows:

- Claude Code 2.1.63, installed.
- Codex 0.98.0, installed but below its minimum 0.100.0, so it shows as needing an upgrade. The recommended version is 0.111.0.
- Impeccable, not installed.
- Tokscale, shown as unknown. The page does not display the reason in the list, so only the status is checked.

The page also shows the notice that an npm-installed `hagi` exists at the demo's global npm path. It never blocks anything.

**Turn on the npm mirror** in the CLI packages tab: the first save fails with "The npm mirror setting could not be saved. Try again." and the setting stays off. The retry saves, and the setting survives a reload. Turning the mirror off never fails.

### Dependency readiness and Start

Node.js and npm are not in the managed toolchain until the visitor's first visit to Dependency management. The dashboard's readiness check reads them with the requirements, so until that visit:

- The card shows the alert **Dependencies are not ready**, with its message, under the status line (row 7 in `docs/web-demo-coverage.md`).
- **Start Hagicode Service** does not start the service. It opens Dependency Management, the branch the desktop card takes when the readiness check blocks Start (row 6).

The first visit still shows Node.js and npm missing on its Environment tab, because it reads the toolchain before it counts as the visit that finds them. From then on the dashboard and the page both find them, and the alert clears until **Reset**. The visits keep the reading cycle above: the first visit is the ready reading, and the second is the load failure.

Clicks:

1. Open the demo, or press **Reset** in the banner. Press **Later** on the region prompt and **Reject** on the consent popup if they show. The alert appears under the status line.
2. Press **Start Hagicode Service**. Dependency Management opens, and the service stays stopped.
3. Press **Dashboard** in the sidebar. The alert is gone, and **Start Hagicode Service** starts the service.

### No active version and no version installed

The app has no control that leaves a version installed but not active. It shows **Uninstall** on the active version too, and pressing it says that the active version cannot be uninstalled and that another version must be switched to first. So the banner has one demo-only button:

- **Clear active version (demo only)** clears the active version and keeps the installed ones. The app's own controls then work on the rest: the former active version can be uninstalled, and **Switch** on any installed version makes it active again. The button is refused while the service runs, with a notice to stop the service first.

Clicks:

1. Press **Clear active version (demo only)** in the banner. The banner says the active version is cleared. The card shows **No Active Version** with no Start button, and the dashboard shows "A runtime is installed, but no active version is selected" (row 14).
2. Press **Open Version Management** in that dashboard section. Version Management opens.
3. In the Downloaded tab, press **Uninstall** on each installed version (0.2.15, then 0.2.14), and **Confirm** each time.
4. Press **Dashboard**. It shows "No Versions Installed Yet" with **Launch Wizard**, which opens the first-run wizard (row 15).

**Reset** brings the seed back, with the active version and both installed versions.

### First-run wizard

Settings → 启动向导 → restart the wizard. The wizard opens at the language step and goes through welcome, legal consent, package download and finish.

- **Legal consent**: the two documents (EULA and Privacy Policy) are listed in the visitor's language. Each opens its public page in a new tab on docs.hagicode.com, with English under `/en/`. **Accept** moves on. **Decline** closes the wizard with the notice that in the desktop app declining quits the app, and the wizard is due again at the next visit.
- **Package download**: the newest package, 0.2.16, moves through nine steps from 8% to 100%, each 0.7 s apart, at the 11.3 MB/s the page shows. The speed and time left update as it goes. Nothing is installed: Downloaded Versions is unchanged.
- **Finish** or **Skip** (after the skip confirmation) ends the wizard, and it is not due again. Until one of them is pressed, the wizard opens again on each load of the demo in this visit.

### Notifications

In Settings → Notification Center, press **Send Test Notification**. The success toast appears and "Latest shown event" shows the notification id and the transport for the visitor's platform (Linux in headless tests). Clicks are not simulated: the browser has no notification to click, so "Latest click event" stays empty.

### Sponsor plan and TurboEngine

Open **Hagicode Sponsor Plan** or **TurboEngine** in the sidebar. The first read takes 1.2 s and shows the plan as not active. Each page has two buttons, and each press moves on one step of its own cycle, in the order below, then repeats. A refresh takes 1.5 s and a purchase 0.9 s, so wait for the status to change before pressing again.

**Refresh status**, sponsor plan (11 steps):

| Press | Status line | Other result |
| --- | --- | --- |
| 1 | Last known state | The stale notice: the Store did not complete the refresh. |
| 2 | Last known state | The refresh fails with a toast, and the last state stays. |
| 3 | Store unavailable | The availability is store-unavailable. The error alert "Sponsor snapshot unavailable" shows the reason, and there is no buy button. |
| 4 | Query failed | The availability is error, with the same alert and its own reason. |
| 5 | Unknown | |
| 6 | Grace period | |
| 7 | Expired | |
| 8 | Canceled | |
| 9 | Pending | |
| 10 | Not active | |
| 11 | Active | The hero reads "Thank you for your support". |

**Refresh status**, TurboEngine (7 steps): last known state (its diagnostics list "The Store did not confirm this license"), a failed refresh with a toast, Store unavailable (with the error alert), Microsoft Store edition required (unsupported-runtime, with **Install Store edition**), unknown, not active, active. The diagnostics section lists each diagnostic with its code, message and, where there is one, a detail line such as `sync source: fallback`; the sponsor page does not show the sync source.

The error alert needs a Store that has not synced yet in this visit. After a successful refresh, the later rounds of the cycle keep the status line and show no alert.

**Buy sponsor plan** and **Buy TurboEngine license** are shown only when the license is not active and the availability is supported. Each press gives the next purchase outcome, and the "Purchase result" alert names it:

| Press | Sponsor plan | TurboEngine |
| --- | --- | --- |
| 1 | Canceled: the purchase dialog was canceled. | Not supported. |
| 2 | Network error. | Failed. |
| 3 | Not purchased: the flow closed without payment. | Already purchased: the license becomes active, and the button goes away. |
| 4 | Server error. | |
| 5 | The purchase window could not be opened, shown as a failed purchase. | |
| 6 | Succeeded: the plan becomes active, and the button goes away. | |

After a sponsor purchase that succeeds, the sponsor thank-you animation does not open. Only the donation item opens it, and the demo leaves that item out.

### Store rating prompt

The dashboard band shows "Rate us" when the install is at least seven days old. The demo sets the install date to ten days before the visit. **Rate us** opens the Microsoft Store review page in a new tab. **×** closes the prompt, and it stays closed until **Reset**.

### Commerce preview debugger

On the dashboard, tap the **Licenses and Sponsorship** title five times, less than 1.4 s apart. The debugger opens with four choices: follow live state, a non-Store runtime, the Store edition before purchase, and the Store edition after activation. The choice changes only the preview in this tab; it does not change the Store state or start a purchase.

### Package sources

Open Version Management and choose **Source Management**.

- **Mainland** (the default) and **International** switch at once. The index field shows the official index for the chosen source.
- **Team mirror (demo)**, the saved custom index: the first switch fails with an error toast, and the source in use stays. The next switch works.
- **Local folder**: type `/home/demo/packages` and press **Apply Configuration** to apply it. `/home/demo/packages-broken` fails to activate, with an error toast.

With **Local folder** selected, **Scan Available Versions** reports the packages found in `/home/demo/packages`, and fails for any other folder. The index field can be edited: type an address and press **Apply Configuration** to save it as a custom source.

### Keyboard console

Press Ctrl+Alt+Shift+K (Cmd+Alt+Shift+K on macOS, or with `?platform=osx`) to open the console, and Esc to close it. The overlay runs:

- `help` (or `?`): the command list.
- `service start`, `service stop`, `service restart`: the web service, with the same results as the dashboard. A start takes a few seconds before its result line appears.
- `view <name>`: switches the view, for example `view subscription`.
- `close`: hides the console.

`set`, `guide`, `defaults` and `setup` answer "not available in the web demo". Any other word answers "unknown command". The overlay header shows the HID device as not connected, because the demo has no HID device. The product has no HID command, so `hid status` is not answered.

### Platform differences

The platform is the one in the address (`?platform=windows`, `windows`, `osx` or `linux`, in any browser), or else the browser's own. It changes the diagnostic report, the batch command and the shortcut of the console.

The report uses the desktop's own layout, from `formatReport` in `src/main/system-diagnostic-manager.ts`: `[meta]`, `[system]`, `[hardware]`, `[agent-cli]`, `[toolchain]` and `[built-in-runtimes]`, then `[windows-code-page]` on Windows only, then `[errors]` when a run has issues. The platform changes only the values in `[system]` and `[hardware]`, and the Windows block:

| Platform | `[system]` and `[hardware]` values | Batch command |
| --- | --- | --- |
| Windows | `os.name=Microsoft Windows 11 Pro`, `os.version=10.0.26100`; `[windows-code-page]` with code page 936, gb2312 and the PowerShell 7 host path as the shell | A shell choice (cmd or Windows PowerShell). The command installs Oh My Pi with `install.ps1`. |
| macOS | `os.name=Demo macOS`, `os.version=15.4`, `os.release=24E-DEMO` | A POSIX line (` && \`) that installs with `install.sh`. No shell choice. |
| Linux | `os.name=Demo Linux 42`, `os.version=42`, `os.release=6.8.0-demo`; `cpu.model=Demo CPU` | A POSIX line that installs with `install.sh`. No shell choice. |

Items the product does not show are 演示不适用 and are not made up: the PowerShell edition and version, MSIX packaging in the diagnostic, the AppImage build, the macOS menu bar and its native accelerators. Rows 71 to 73 in `docs/web-demo-coverage.md` give the reason for each.

The batch dialog offers the shell choice on Windows only. The diagnostic page also shows the Windows code page in its own panel.

The platform values are in `src/web-demo/data.ts` (`platformSystemInfo`, `DEMO_HARDWARE`, and `INSTALLERS` for the batch lines). The batch command itself is the desktop's own. The names, versions and hosts are made up.

### Log folders

The Log Quick Access card lists two targets. The desktop logs are always there. The web app logs folder is the server's, so it exists once a first start has written it. It does not depend on the active version:

- Before the first start, the web app target is unavailable with "Logs folder not found". Its **Open** button is disabled, as the app disables it for an unavailable target. With no active version as well, the reason is "No active version is selected".
- Once a start has written the logs, **Clear active version (demo only)** leaves the web app target available, as the product's folder does not depend on the active version.
- Once a start has run, the web app target is available. **Open** on an available folder is refused by the banner (see below).

**Open Logs** in Version Management is a separate action with a result per version, set in the table above. Installed versions it does not list succeed, and a version that is not installed reports the folder as not found.

### Refused actions

Opening a folder is refused in Log Quick Access: Open Web Logs on the dashboard and Open in Log Quick Access. The banner says that the web demo cannot open folders on this computer and points to the desktop app. **Open Logs** in Version Management is not refused; its result is set in the Versions table.

### Not simulated

- The web app in the in-app view. A placeholder stands in for it, with no history, so Back and Forward stay disabled (see [Web view and startup shells](#web-view-and-startup-shells)).
- A real bootstrap failure. The error shell comes from the banner's demo trigger.
- The timing of the start checks. The races behind the banners of ports 36562 to 36565 are chosen by the port, not by real timing (see [Start and stop](#start-and-stop)).
- The tray and the portable build.
- The switching stage of an install. The page never installs with auto-switch on, so the stage is not shown.
- The sponsor thank-you animation. The product opens it only from the donation item, which the demo leaves out.

## Loading screen

While the bundle loads, the demo shows one of hagilight's default startup images, served from `img-gen.hagicode.com`.
`hagilightBootSplash()` in `vite.demo.config.mjs` writes it into `#root`, and React's first render replaces it.
The installed app is not changed.

## Web analytics

`vite.demo.config.mjs` adds `hagilightAnalytics()` from `@hagicode/hagilight-core/vite`: Google Analytics, 51LA and PostHog (`site_id` is `desktop-demo.hagicode.com`, `site_framework` is `vite`).

- Nothing loads until the visitor accepts in the consent popup. "Cookie settings" in the banner reopens it. The banner can be
  collapsed to one button, not closed.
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

It runs on every push to `main` on GitHub, and again when a release tag `vX.Y.Z` appears, without waiting for the installers or the storage sync. The version the demo shows is the newest tag. To publish by hand, trigger a pipeline on `main` in CircleCI.

The push uses a GitHub deploy key with write access (`CircleCI gh-pages publish (write)`); its private half is an additional SSH key of the CircleCI project, named in the config by fingerprint. The checkout key stays read-only.

## Cloudflare

The Worker `hagicode-desktop-demo` serves the site. Workers Builds is connected to this repository's `gh-pages` branch, with the deploy command `npx wrangler deploy` and branch previews off. The custom domain, and `workers.dev` and preview URLs being off, come from `wrangler.jsonc`.
