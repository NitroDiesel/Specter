# Privacy Policy

Effective date: December 30, 2026

Specter has no service that receives your personal data. If you enable the virtual camera, sites you approve can receive video from your selected recording.

## Data stored on the device

Specter uses browser extension storage for:

- protection settings and appearance preferences;
- site exception patterns and expiration times;
- temporary per-tab override state;
- optional activity logs and aggregated site activity;
- the most recent diagnostic error.

Activity logging is disabled by default. When enabled, logs can contain the page origin (for example, `https://example.com`), event category, timestamp, and event-specific counters. Site activity summarizes counts and the latest event time by domain. Specter does not retain URL paths, query parameters, fragments, form values, or page content in its logs. Logs are capped and remain in local extension storage unless the user explicitly exports them.

Turning logging off stops new event records and site summaries. It preserves existing entries, including site activity that earlier builds could collect while logging was off. Use the dashboard to clear both the event log and site activity.

## Virtual camera

When you import a video, Specter stores one copy with its filename in the extension's local IndexedDB. It saves the loop preference and exact approved site origins in local extension storage. The recording and approvals are excluded from settings backups.

An approved site can request silent frames marked **Prerecorded** on any page of that origin while protection is on. Specter does not send the original file, filename, or audio track to the site. The site can save or transmit the frames it receives. Revoking access stops sharing but cannot erase copies a site has made.

Use **Dashboard → Camera** to revoke a site or remove the stored video. Replacing or removing the video clears all approvals. The original file on your computer stays unchanged.

Changing approval does not stop a physical camera session that started earlier. Close any such session separately. To keep the device off, block it in the browser or operating system.

## Network activity

Specter has no analytics, advertising, account system, telemetry endpoint, or remote configuration service. All interface assets are bundled with the extension. Links to the project repository open only when the user selects them.

## Website access

Specter requests access to supported web pages so it can inject its visibility and focus controls. It does not read page content for advertising, profiling, or remote transmission.

## User control

Users can disable protection globally, disable it for a tab, create or remove site exceptions, turn logging off, clear stored logs and site activity, or remove all extension data by uninstalling Specter.

## Changes

Material changes to this policy will be documented in the repository changelog and included with a new extension release.

## Contact

Questions can be opened in the public issue tracker. Security-sensitive reports should follow [SECURITY.md](SECURITY.md).
