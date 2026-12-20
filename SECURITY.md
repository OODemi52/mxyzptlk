# Security Notes

## WebView trust boundary

React Scan intentionally runs on every launch, including release builds. Its
version-pinned browser script and license ship in `public/vendor`; startup
does not fetch code from a CDN. A frontend test verifies the artifact's SHA-256
and that it loads before React. Review the artifact and update both the license
and pin when upgrading: bundled third-party code has the same IPC access as the UI.

The application keeps `app.security.csp` unset for now. The required React Scan
bundle injects inline styles and contacts `https://www.react-grab.com`, so a policy
must deliberately permit more than the application-owned assets and IPC transport.
Add a CSP only with a WebView integration test on the target macOS versions that
proves startup, IPC, injected diagnostics styles, and React Scan networking all
remain functional; a partially validated policy could recreate a blank UI.

Tauri capabilities are still kept least-privilege. The main window has only the
two window commands required by its custom drag region and permission to open the
exact application log directory. It cannot subscribe to backend events or use the
opener plugin for arbitrary URLs or other filesystem paths.

## macOS release permissions

Release bundles use Tauri's hardened runtime and the narrow
`com.apple.security.device.audio-input` entitlement. `Info.plist` supplies the
required microphone usage description. The application is not sandboxed, so it
does not request unrelated App Sandbox permissions or hardened-runtime exceptions.

The repository does not currently configure an Apple Developer ID certificate or
notarization credentials in CI. Local and CI bundles are ad-hoc signed with the
hardened runtime enabled; the audio-input entitlement is embedded and can be
verified with `codesign`, but ad-hoc signing does not establish a trusted developer
identity or satisfy Gatekeeper distribution requirements. Configure Tauri's Apple
signing and notarization secrets, then verify the Developer ID-signed app before
treating a release DMG as ready for distribution.

Signed production builds must be exercised on the target Mac with the intended USB
audio device. A successful build cannot verify microphone consent, Core Audio
device enumeration, sustained callback behavior, or the installed macOS WebView.

## Pre-production bundle identity change

The bundle identifier changed from `com.mxyzptlk.app` to
`com.mxyzptlk.mixer` before the first production release. macOS treats this as a new
application identity, so prior development microphone consent and app-specific
config/log directories do not share an identity. On the first launch where no new
state file exists, the application validates and atomically copies the old mixer
state (or its valid backup) into the new application-support directory. It never
overwrites a new-identity state file, and it retains the old state for rollback.
macOS microphone consent and old log files do not migrate automatically.
