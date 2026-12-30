# Changelog

## Unreleased

## [1.5.0] - 2026-12-30

### Virtual camera

- Import a local video in **Dashboard → Camera**, preview it, and approve individual sites for silent prerecorded video. Loop playback is optional.
- Only approved top-level sites receive virtual camera frames. Changing or removing the file clears approvals. The recording and its approvals stay out of settings exports.

### Windowed fullscreen

- Protected pages now get a successful fullscreen response while your browser stays windowed. This is on by default for new and existing users. Turn off **Dashboard → Protection → Simulate fullscreen** to use real fullscreen.
- Press Esc or use the player's exit control to end simulation. Switching tabs keeps the report active. Removing the player or disabling protection clears it.
- Players listening on their own container now receive delayed native exit notifications. Fixed duplicate exits, conflicting Escape handlers, and stale fullscreen pauses after navigation.

### Tab protection

- Protected tabs hide focus transitions on the selected input and inline page handlers. Ordinary moves between form fields still work.
- On browsers with visibility timeline entries, protection filters tab changes from performance queries and observers while retaining unrelated entries.
- Existing site exceptions and tab controls still apply. No new extension permissions are required.

### Fixes in the replacement build

- Check current camera approval on each video request and wait for open pages to acknowledge a new approval. A fullscreen-only pause keeps the approved stream running.
- Stop collecting site counts and timestamps when activity logging is off. Previously saved activity can be cleared in the dashboard.
- Prevent delayed retries and fullscreen events from undoing a newer toggle or settings import. Resume protection in open tabs when a timed exception expires.
- Show protection as unavailable until the page confirms it. Keep open dashboards in sync with other controls while preserving unsaved edits.
- Let Esc exit windowed fullscreen across embedded players. Skip automatic reload in child frames and when the browser blocks session storage.
- Preserve normal form focus events, listener removal with inherited options, and clipboard edits regardless of when a handler calls the clipboard API.
- Apply the configured timing variation and keep primary button text readable on hover.

## [1.4.1] - 2026-10-23

### Fixes

- Leaving fullscreen works again while "Keep fullscreen state" is on. Since 1.3.0, a page that had been fullscreen kept seeing fullscreen after Esc or its own exit button, so sites such as X and YouTube could not exit or re-enter fullscreen until reload. The hold now covers only fullscreen that ends while you are in another tab or window, and the page learns about the exit when you return. A page's own request to exit fullscreen always exits.
- Shortcut keys no longer paste twice or copy the wrong text on sites that handle them. Since 1.3.0, a site that cancels Ctrl+V or Ctrl+C to paste or copy on its own also got the browser's paste or copy. Specter now leaves shortcut keys to the page. Blocked copy, cut, and paste events and the edit menu are still overridden, so a site that blocks only the shortcut keys can stop them, but the edit menu still copies and pastes there.
- Pages now see whether their attempt to cancel copying, cutting, or pasting took effect, so an editor behind a paste blocker inserts pasted text once instead of leaving it to the browser.
- Keep fullscreen state now treats fullscreenchange listeners and handlers on the fullscreen element itself the same as those on the document and window, so players that listen on their own element or container behave the same on every site.
- Allow copy and paste now works the same in every kind of editor. A text field paste handler that reads the pasted text from beforeinput keeps its cancel, a copy handler that writes through clipboardData.items counts as handling the copy, nested clipboard events such as execCommand inside a paste handler no longer drop the outer wait, and the edit menu override follows the real target inside shadow DOM and applies only to text fields.
- Allow copy and paste now ties a page's clipboard work to the event being handled as well as to its clipboard data object, so a paste that one listener cancels and another listener inserts happens exactly once on every browser engine.

## [1.4.0] - 2026-10-11

### Protection

- Copy and paste protection now overrides only blocking. Pages run their own copy, cut, and paste handling again, so rich editors, chat apps, and custom copy formats work while protection is on. A page's attempt to cancel copying, cutting, or pasting is ignored unless the page is doing that clipboard work itself.
- Blockers written as inline attributes, such as `onpaste="return false"`, are now overridden too.
- Pages' own right-click menus on text fields show alongside the browser's edit menu instead of being suppressed.
- Tab, focus, and visibility protection is unchanged.

### Appearance

- Typeface has a new "Installed font…" choice that uses any font installed on Windows, macOS, or Linux. In Chromium browsers, "Find fonts" lists every installed font after you allow font access. Firefox can't list fonts, so Specter suggests common ones it finds on your device, and you can type any installed font's name.
- The chosen typeface now applies in Chromium browsers. It previously stayed on the browser's default font there.

## [1.3.1] - 2026-10-11

### Fixes

- Pasting images and other files works again while protection is on. Since 1.3.0, sites that attach pasted files through their own paste handling, such as Messenger, received nothing. Text paste is unchanged.

## [1.3.0] - 2026-10-08

### Protection

- New installs leave protection on during fullscreen. An existing saved "Pause in fullscreen" choice is kept, and that pause still covers only visibility and focus.
- While protection is on, leaving fullscreen is not reported to the page. The page keeps its last fullscreen element, and a page request to exit fullscreen does not clear that report. Esc still leaves fullscreen in the browser.
- While protection is on, pages cannot cancel copying, cutting, or pasting, including shortcut keys and the menu on editable fields.

## [1.2.1] - 2026-10-02

### Interface polish

- Toasts now name the result of each action ("Exception added", "Site activity reset", "Tab protection turned off"), and error messages say how to recover.
- The overview shows local counters as rows instead of stat tiles, and explains what pages currently see.
- Removed staggered entrance animations, per-row animations, and extra status pings; only live status and in-flight work animate on their own.
- The power button, overview mark, preview, and logo use flat primary color instead of gradients.
- Monospace is reserved for URLs, patterns, JSON, and key combinations; counts use tabular figures in the interface font.
- Event log entries show the site and its details on separate lines, and number columns in Site activity align right.

## [1.2.0] - 2026-10-01

### Interface redesign

- Rebuilt the popup in uBlock Origin's layout: hostname, one round power button for the current tab, counter rows, Global/Site/Tab tiles, site pause, and a bottom tool row.
- Rebuilt settings as a dashboard with a horizontal tab strip and grouped setting cards.
- Adopted T3 Code's skin and motion: zinc neutrals, indigo primary, true-black dark mode, system typeface, pill switches, eased entrances, sliding toasts, stepped status pings, and loading skeletons.
- New single-color ghost logo and toolbar icons.
- Existing installs that kept the previous default accent or font move to the new defaults; custom choices are preserved.
- Removed the Barlow Condensed fonts and raster texture that the previous design used.

## [1.1.1] - 2026-10-01

### Reliability and hardening

- Restored per-tab overrides whenever the background worker restarts, and kept them in session storage so reused tab IDs cannot inherit stale overrides after a browser restart.
- Delivered live configuration to every frame in a tab once, including frames that loaded before a worker restart.
- Bounded page-supplied telemetry: oversized payloads are dropped, metrics are ignored while activity logging is off, and stored details are truncated.
- Site activity now counts recorded blocked events instead of always showing zero.
- Popup tab toggles target the named tab even when the popup is opened as a tab.
- Packaging resolves `python3` or `python`.
- Clarified that automatic reload interrupts in-page downloads, uploads, and unsaved forms.

## [1.1.0] - 2026-09-07

### Live controls and settings reliability

- Added direct site resume, explicit policy precedence, unsupported-page guidance, and retry states to the popup.
- Preserved unsaved settings across unrelated actions, with save/discard feedback and persistent section links.
- Added search and incremental loading for all retained activity records and sites.
- Shared strict, contrast-tested accent generation between popup and settings, including independent hover text colors.
- Validated imports before applying them and prevented queued activity writes from replacing newer settings.
- Corrected the fullscreen pause notice to follow the resolved policy.
- Added browser UI coverage and regression tests for imports, deferred writes, fullscreen notices, colors, and packaged assets.

### Chromatic Registration interface

- Rebuilt the popup and settings experience as a responsive proofing instrument with explicit Global, Site, and Tab state alignment.
- Added local Barlow Condensed display type, CMY registration targets, crop-mark geometry, dark-mode proof surfaces, and an offline raster stock texture without adding runtime dependencies.
- Made saved accent colors contrast-aware and raised functional microcopy to an accessible reading size.

## [1.0.8] - 2026-08-11

### Firefox-family teardown hardening

- Observed the Promise that Gecko derivatives may return from the callback-compatible runtime API, preventing a destroyed frame from surfacing an unhandled `RuntimeMessage` rejection.
- Deferred initial background messaging in provisional Gecko subframes until `DOMContentLoaded` while keeping main-world protection active from `document_start`.

## [1.0.7] - 2026-08-11

### Extension coexistence

- Documented Specter's main-world/isolated-world boundary for browser-assistance extensions.
- Added a regression proving that protected page listeners cannot suppress lifecycle events observed by an isolated extension, including browser-control tools.
- Added shortcut diagnostics that expose unassigned or conflicting browser commands instead of failing silently.
- Changed the current-tab default to `Alt+Shift+L`, which Chrome assigns on fresh installs instead of silently rejecting.
- Routed Firefox-family bridge messages through the callback-compatible runtime to avoid rejected promises when a frame unloads.
- Kept internal page-unload cleanup outside the protected page-listener gate so timers are cancelled cleanly in destroyed frames.
- Avoided unnecessary session-storage reads in embedded frames when reload-on-activation is disabled.

## [1.0.6] - 2026-08-08

### Firefox-family compatibility

- Replaced Firefox-branded user-agent checks with WebExtension capability detection so rebranded Gecko derivatives open the correct extension settings page.
- Prevented page hooks from initializing in browser extension documents and set Gecko 152 as the tested compatibility floor for reliable packaged content-script loading.
- Documented the shared Firefox-family package for maintained Gecko derivatives such as LibreWolf, Floorp, and Zen Browser.
- Added live derivative-browser validation for focus protection, frames, handler properties, repeated toggles, and the CodePen active-tab test.

## [1.0.5] - 2026-08-06

### Always-on focus protection

- Replaced the one-shot page bridge with an idempotent retry handshake so live settings always reach early-loading pages and frames.
- Prevented delayed startup responses from overwriting a newer user toggle.
- Extended live focus blocking to element `onfocus`/`onblur` property handlers and every supported window/document lifecycle handler.
- Applied site pause and resume changes to every open frame immediately, without a page reload.
- Added repeated toggle, lifecycle-event, iframe, handler-property, listener-semantics, and startup-race regression coverage.

## [1.0.4] - 2026-08-06

### Live protection toggles

- Kept visibility and focus listeners behind state-aware wrappers so protection can be disabled and re-enabled without reloading the page.
- Applied the same live-toggle behavior to `onblur`/`onfocus` handlers and element focus blocking.
- Preserved native listener removal, capture, one-shot, and abort-signal behavior while protection changes state.

## [1.0.3] - 2026-08-06

### Error cleanup

- Made legacy main-world script cleanup existence-aware and single-run.
- Treated Chrome's `Nonexistent script ID` response as the expected no-op it represents, preventing false extension errors after startup or updates.

## [1.0.2] - 2026-07-26

### Tab-switch reliability

- Moved the main-world visibility and focus hooks to static `document_start` injection so inline page handlers cannot register before Specter.
- Added opaque-origin fallback matching for `about:srcdoc`, `about:blank`, `data:`, and `blob:` frames.
- Added a one-time, pre-page bridge handshake between the main and isolated worlds.
- Fixed focus/blur protection on the CodePen active-tab test and similar iframe-based pages.

## [1.0.1] - 2026-07-21

### Browser compatibility

- Declared that Specter collects and transmits no data using Firefox's built-in data-consent manifest field, making new AMO submissions compliant.
- Raised the minimum Firefox version to 142 so the release uses that manifest field consistently across supported Firefox builds.
- Replaced dynamic settings-page HTML rendering with DOM construction so Mozilla's extension linter can verify the UI without unsafe-assignment warnings.

## [1.0.0] - 2026-07-16

### Product interface

- Reworked the popup around active-tab status, protection, temporary site pauses, and truthful local activity counts.
- Rebuilt the settings page with a responsive visual system and Essentials/Advanced modes.
- Added live light, dark, and system theme previews with a configurable blue default.
- Removed estimated "data saved" and "time saved" claims that were not based on measured values.

### Public release readiness

- Added privacy, security, contribution, issue, pull request, and ownership documentation.
- Added manifest, HTML, and JavaScript validation plus GitHub CI and tagged-release workflows.
- Reduced web-accessible resources and removed the redundant `activeTab` permission.
- Restricted release archives to extension runtime files and excluded generated packages from version control.
- Escaped locally stored values before rendering them into extension pages.
- Replaced fixed page bridge events with per-frame private channels and corrected initial configuration delivery.
- Made global disable, site exceptions, and fullscreen pauses take precedence over per-tab overrides.
- Corrected root-domain and exact-origin exception matching and completed fullscreen preference backup/restore.
- Added automated policy and archive tests, deterministic Chrome/Firefox packages, and third-party asset notices.

## [0.2.0] - 2026-01-12
### Stability Improvements
- Added debug logging utility with configurable log levels for better troubleshooting.
- Implemented service worker state persistence for per-tab overrides and paused state.
- Added message retry logic with exponential backoff for transient messaging failures.
- Improved main-world injection with MutationObserver fallback for edge cases.
- Added SPA navigation detection via History API monitoring (pushState/replaceState).

### New Features
- Added "Pause in fullscreen" toggle in options to control fullscreen behavior.
- Schema migration updated to version 2 with pauseInFullscreen support.

### Testing
- Expanded test-suite.html with comprehensive API, event, leakage, and iframe tests.
- Added organized test results display with pass/fail tracking.
- Added SPA navigation test utility.

## [0.1.0] - 2024-10-XX
- Initial public release of Specter.
- Added MV3 background worker with per-tab/per-site state, allowlist, badge states, and messaging.
- Added injected main-world spoofing engine with event interception, fake activity, and fullscreen pause handling.
- Added a compact popup plus comprehensive options dashboard with seed-based theming, logging/activity controls, and import/export tools.
- Added default keyboard shortcuts (Ctrl/Cmd+Shift+K and +L) to toggle Specter globally or per-tab.
- Expanded preset export/import to cover the full settings payload and support drag-and-drop restore in the options UI.
- Bundled local interface fonts and a Specter-branded icon suite for fully offline operation.
- Provided build tooling (`scripts/build.js`) to package Chrome and Firefox archives.
