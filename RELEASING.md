# macOS releases

## Rehearsal on the church iMac

Choose the **Intel** ZIP. It includes the app, [operator guide](OPERATOR_GUIDE.md), [headset demo](HEADSET_DEMO.md),
[rehearsal steps](REHEARSAL.md), [production checklist](PRODUCTION_CHECKLIST.md)
and memory sampler. **BUILD_INFO.txt** identifies the build and architecture.
Keep it with **48 kHz → Report** when comparing results across builds.
The DMG is an alternative installer containing the same app.
The iMac needs macOS 11 or newer with Safari/WebKit 16.4 or newer. Check the
actual machine before relying on it. The packaged interface uses a single
ES2020 module so that older JavaScript parsers can start it. The mixer layout
still depends on modern WebKit features. If startup stops, **Copy details**
records the build, startup stage and WebView information. Save the report
before trying **Reload interface**.

The current builds use ad-hoc signatures. If macOS blocks the app, see the
[first-launch instructions](MAC_INSTALL.md). For wider distribution, configure and verify
Developer ID signing and Apple notarization first. Review [signing and audio
permissions](SECURITY.md) and [Tauri's macOS signing guide](https://v2.tauri.app/distribute/sign/macos/).
A successful build leaves the hardware rehearsal and soak checks open.

## Build locally on macOS

Install Xcode Command Line Tools, Node 22, and stable Rust. From the project root, run

```sh
npm ci
rustup target add x86_64-apple-darwin
sh scripts/package-intel.sh
```

For Apple Silicon, install the `aarch64-apple-darwin` Rust target and run
`sh scripts/package-macos.sh aarch64-apple-darwin`. Both scripts use the default
Cargo target directory. Move any previous output for the same version out of
`artifacts/` before rebuilding. The scripts leave existing packages intact.

The build checks for React Scan, verifies the disk image, extracts the ZIP,
and checks the executable architecture, version, icon, signature and
microphone permission. To verify
a transferred kit, put the ZIP, DMG and matching checksum file together and run
`shasum -a 256 -c Mxyzptlk-Intel-v0.1.0.sha256` in that folder using the version
you downloaded.

## GitHub setup

Before making the source or packages public, check the [icon source and permissions](assets/ICON.md).

1. When the repository is ready, use `main` as the default branch. Keep both
   lockfiles and `.release-please-manifest.json` under version control. Exclude
   local builds, credentials, recordings and rehearsal data.
2. Under **Settings → Actions → General → Workflow permissions**, allow Actions
   to create pull requests so Release Please can open its version PR.
3. Use **Actions → macOS builds → Run workflow** for a first test. That workflow
   also runs on pull requests to main and nightly. It runs frontend and native
   checks on macOS, builds the two Rust targets, and stores separate artifacts
   for 14 days. It launches the packaged app on hosted runners with temporary
   settings and waits for the mixer to report ready. The Intel launch needs
   Rosetta on an ARM runner. Check the job log for a skipped launch. The
   two jobs split the production WebKit suites with simulated input. Both
   must pass for full coverage. Run `npm run test:webkit` locally to run
   all suites together. Neither check exercises the actual iMac and USB devices.
   For the iMac, download the artifact ending in
   `x86_64-apple-darwin` and extract the outer archive to find the kit and DMG.
4. Use conventional commit types such as `feat`, `fix` and `perf` on main.
   [Release Please](https://github.com/googleapis/release-please-action)
   proposes a version and changelog. Tauri reads the app version directly
   from `package.json`. The Rust crates keep their internal versions.
5. Merging the release PR creates the version tag and a **draft**. Both builds
   run from that tag. Only after both pass does the attachment job check both
   manifests, upload the six files and include the tagged version of
   [MAC_INSTALL.md](MAC_INSTALL.md) in the draft. For a transient failure,
   rerun the failed jobs in the original workflow run.

Before publishing, review the changelog, identify the previous working build,
check signing and notarization, and record the iMac test results. Scheduled
builds and release drafts never publish automatically.
