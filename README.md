<div align="center">

<img src="assets/svg/specter-logo.svg" width="72" height="72" alt="" />

# Specter

[![version](https://img.shields.io/github/v/release/NitroDiesel/Specter?label=version&color=1b4ed8)](https://github.com/NitroDiesel/Specter/releases/latest)
[![downloads](https://img.shields.io/github/downloads/NitroDiesel/Specter/total)](https://github.com/NitroDiesel/Specter/releases)
[![issues](https://img.shields.io/github/issues/NitroDiesel/Specter)](https://github.com/NitroDiesel/Specter/issues)
[![contributors](https://img.shields.io/github/contributors/NitroDiesel/Specter?color=informational)](https://github.com/NitroDiesel/Specter/graphs/contributors)
[![browsers](https://img.shields.io/badge/browsers-Chromium%20%7C%20Firefox-555)](#install-for-development)
[![license](https://img.shields.io/github/license/NitroDiesel/Specter)](LICENSE)

*Keep tabs looking active when you switch away.*

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/specter-dark.png">
  <img src="docs/media/specter-light.png" alt="Specter's dashboard with the popup open on meet.contoso.com, showing tab protection turned on" width="100%">
</picture>

</div>

Specter is an open-source browser extension that keeps supported tabs looking active when you switch away. It controls page visibility and focus APIs, supports per-site exceptions, and stores optional activity logs locally.

The interface pairs a uBlock Origin-style layout (a popup with one power button and a tabbed dashboard) with a T3 Code-inspired skin and motion, in light, dark, and system themes. Advanced exposes injection, timing, diagnostics, and synthetic activity controls.

## Features

- Global and per-tab protection controls
- Time-limited or permanent site exceptions
- Windowed fullscreen simulation for protected pages, including video players
- A prerecorded virtual camera with local preview and per-site approval
- Optional local event log and site activity view
- Configurable focus-event handling, reload behavior, synthetic activity, and decoy timing
- JSON settings backup and restore, plus JSON/CSV event export
- Keyboard shortcuts for global and active-tab controls
- Local fonts, icons, and assets with no runtime CDN dependency

## Fullscreen

**Dashboard → Protection → Simulate fullscreen** is on by default. When a protected page requests fullscreen, Specter reports success and the requested element while your browser stays windowed. The report survives tab switches. Use the player's exit button or press Esc to clear it. Turning off simulation or protection also clears it.

For real fullscreen, turn off **Simulate fullscreen**. **Keep fullscreen state** can then delay a real fullscreen exit while you're away and deliver it to the player when you return. **Pause in fullscreen** pauses visibility and focus protection during real fullscreen. Approved video keeps playing. Esc also clears simulated fullscreen when focus is inside an embedded player.

## Virtual camera

1. Open **Dashboard → Camera** and choose **Import video**. Pick a file your browser can play, such as WebM or MP4.
2. Preview the video and choose whether it should loop. Specter stores a copy locally.
3. Add the exact site origin, such as `https://meet.example.org`, and choose **Allow site**. Wait for confirmation. If Specter reports that an open page didn't respond, reload the page before requesting video.
4. Keep protection enabled and start a new video request on that page.

Only approve sites you trust. Any page on that origin can request, record, or forward the silent video marked **Prerecorded**. The file and approvals stay out of settings backups. Use **Revoke** to stop sharing. Replacing or removing the file clears all approvals.

Specter supplies a video track for supported top-level requests, including combined video and audio requests. Separate microphone requests and sites without approval use normal browser permissions. Disabling protection on an approved site stops the stream. After revoking access, reload the site to restore normal camera requests.

Embedded callers, restrictive site policies, and sites requiring live hardware or audio may be incompatible. Existing camera sessions are unaffected by a new approval. To keep your physical camera off, block camera access in your browser or operating system.

## Privacy

Specter has no analytics, advertising, accounts, or remote service. Settings, exceptions, and optional logs remain in browser extension storage. Turning off activity logging stops new log entries and site summaries. You can clear previously saved records in the dashboard. See [PRIVACY.md](PRIVACY.md) for the full data-handling statement.

## Extension coexistence

Specter's page hooks run in the website's main JavaScript world. Its settings bridge and other browser extensions run in isolated extension worlds, so Specter does not replace their JavaScript APIs. Blocked page listeners are gated individually; Specter does not stop native event propagation.

This design allows browser-assistance extensions, including the ChatGPT browser-control extension, to operate alongside Specter. Browser security boundaries still apply: Specter never injects into `chrome-extension:` or `moz-extension:` pages, browser-internal pages, or other protected surfaces.

The Diagnostics page shows the shortcuts actually assigned by the browser. If a browser leaves a command unassigned because another extension already uses that key combination, Specter links directly to the browser's shortcut manager so the binding can be changed without altering protection behavior.

Fresh installs use `Ctrl+Shift+K` (`Command+Shift+K` on macOS) for global protection and `Alt+Shift+L` for the current tab. Existing browser-specific assignments are preserved and can be changed from the shortcut manager.

## Install for development

Ready-built archives are available from [GitHub Releases](https://github.com/NitroDiesel/Specter/releases/latest). For Chrome, extract `specter-chrome.zip` and load the extracted folder containing `manifest.json`. For Firefox-family browsers, load `specter-firefox.zip` as a temporary add-on using the steps below. The Firefox archive is unsigned and is not a permanent signed-store installation.

### Chromium browsers

1. Download or clone this repository.
2. Open `chrome://extensions` (or the equivalent extensions page).
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the repository folder.

### Firefox-family browsers

Specter supports desktop Firefox and maintained Gecko-based derivatives that implement compatible Manifest V3 WebExtensions, including current LibreWolf, Floorp, and Zen Browser releases when the browser permits user-installed extensions.

1. Run `npm run build` to create the Firefox-family packages.
2. Open `about:debugging#/runtime/this-firefox` (or the derivative's equivalent page).
3. Choose **Load Temporary Add-on**.
4. Select `specter-firefox.zip`. The supported Firefox-family package requires Gecko 152 or later.

Temporary installations are removed when the browser closes. Browsers that enforce Mozilla extension signing require a signed distribution build for permanent installation. Vendor restrictions, protected internal pages, and Tor Browser security policy still apply.

## Permissions

| Permission | Why Specter needs it |
| --- | --- |
| `storage` | Saves settings, site exceptions, and optional local logs. |
| `tabs` | Reads the active tab and applies per-tab protection state. |
| `scripting` | Injects the main-world script required to control page visibility and focus APIs. |
| `<all_urls>` | Makes protection available on supported web pages. Browser-internal and restricted pages remain unavailable. |

## Development

The core build and unit suite have no package dependencies. Node.js and Python 3 are required for validation and release archives. The optional `node tests/browser-ui.cjs` integration suite needs Playwright and its Chromium binary in the development environment. Set `SPECTER_LIVE_CODEPEN=1` to include the external regression page.

Run `node tests/browser-camera.cjs` with Playwright for video checks using a generated clip and a simulated device. For real tab switches, run `node tests/browser-tabs.cjs` on a desktop with `selenium-webdriver`, an extension-capable Chromium build and a matching ChromeDriver. Set `CHROMIUM_BINARY` and `CHROMEDRIVER` to the executable paths if needed.

```bash
npm test
npm run build
```

`npm test` validates manifest references and licenses, checks HTML and JavaScript, exercises core protection policy, and verifies deterministic target-specific archives. `npm run build` additionally creates `specter-chrome.zip` and `specter-firefox.zip` from extension runtime files only.

The automated suite includes a coexistence regression that models an isolated extension observer and verifies that it continues receiving lifecycle events while Specter gates the corresponding page listener.

The manual behavior suite is available at `tests/test-suite.html`. Load the unpacked extension first, enable file URL access, then open the suite in a supported browser.

## Project layout

```text
background.js          Service worker, settings, policy, and messaging
content.js             Isolated-world bridge and page lifecycle handling
injected/              Main-world visibility and focus overrides
popup/                 Fast active-tab controls
options/               Full settings application
styles/                Shared tokens, typography, theme, and controls
tests/                 Manual browser behavior suite
scripts/               Validation and release packaging
```

## Release process

1. Update `manifest.json`, `package.json`, and `CHANGELOG.md` to the same version.
2. Run `npm run build`.
3. Review the generated archives locally.
4. Merge the release PR into `main`.
5. Push a matching tag such as `v1.0.0`. The release workflow creates a GitHub release with both archives.

## Limitations

- Browser-internal pages and extension stores block content-script injection.
- Websites can still observe signals such as background timer throttling, CSS `:fullscreen`, layout measurements, and whether a change event is trusted. Browser fullscreen shortcuts and page-defined theater layouts are independent of the Fullscreen API.
- Extension behavior may conflict with a site's terms or expected operation; users are responsible for where they enable it.
- Headless Chromium commonly disables Manifest V3 extensions.

## Contributing and security

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. Report suspected vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

Specter is licensed under the [MIT License](LICENSE).
