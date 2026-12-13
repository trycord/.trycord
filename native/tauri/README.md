# Trycord Rust shell (Tauri 2 preview)

An opt-in Windows, macOS, Linux, Android and iOS packaging path. The Rust shell owns the first-run instance choice and probes the chosen server over TLS. It renders the existing Trycord frontend in the platform webview; it does not rewrite Trycord's UI or backend in Rust. This is not a replacement for the existing Electron or React Native paths yet.

- First launch: **Trycord Official** or a self-hosted **HTTPS origin**. HTTP is allowed solely for loopback development.
- The probe is public, forbids redirects and caps response size. It sends no account credentials. Neither the probe nor chooser accepts a URL with a path, query, embedded credentials, or fragment.
- The shell saves only the origin in native app configuration. A switch restarts the bundled UI; existing browser sessions remain keyed by their instance origin and are not sent to another server. The first release still uses the webview’s existing credential store, not a platform Keychain integration.
- An instance has to allow the app webview's origin in `CLIENT_ORIGIN`; no TLS or CORS bypass is used. If the server can answer the Rust probe but blocks the webview, the picker reports the exact origin it needs. Keep existing origins on the list. A production rollout also needs a test of login, realtime, external legal links, push, media permissions, and lifecycle on all three platforms.

## Build from a supported machine

Install the [Tauri 2 system prerequisites](https://v2.tauri.app/start/prerequisites/). From the repository root:

```sh
npm ci --prefix frontend
npm install --prefix native/tauri
cd native/tauri
```

- **Linux:** with WebKitGTK 4.1 installed, `npm run tauri -- build --bundles deb`.
- **macOS:** from macOS, `npm run tauri -- build --bundles app`. Distribution outside development needs signing/notarization.
- **Windows:** from Windows, `npm run tauri -- build`.
- **Android:** with Android Studio, SDK/NDK and Rust targets, `npm run tauri -- android init` then `npm run tauri -- android build --apk`.
- **iOS:** from macOS with Xcode and Apple signing configured, `npm run tauri -- ios init` then `npm run tauri -- ios build`.

The app bundles the same frontend build by default. Rust instance-policy tests don’t require an operating system webview: `cargo test --manifest-path instance-core/Cargo.toml` from this directory. The Linux development host does not replace Windows, Android, or iOS device/package testing.


The manually triggered **Native shell preview builds** workflow targets all five platforms once the branch is on GitHub. It uploads build artifacts, not releases. The iOS lane is a simulator build; signing and distribution for iPhones are separate steps. The platform build lanes should not be treated as passing until a run completes.

## Signed desktop updates

Preview builds omit release keys and skip the update check. To opt in on Windows, Linux, and macOS, compile with both `TRYCORD_UPDATE_ENDPOINT` (an official HTTPS release manifest) and `TRYCORD_UPDATE_PUBLIC_KEY` (the Tauri verification public key). Build the release's updater artifacts with `bundle.createUpdaterArtifacts` enabled and the matching private signing key in the release build environment. The private key never goes in the app, repository, or instance settings. A self-hosted instance cannot supply or override update URLs or keys. Android and iOS continue to use their store to install updates.

## Windows installer artifact

Run **Package Trycord for Windows** from `main` in GitHub Actions. The job
builds the dispatched commit as a Windows x64 NSIS installer and uploads
`trycord-windows-x64-<version>` under the run's **Artifacts**. Extract the
downloaded ZIP and run `Trycord_<version>_x64-setup.exe`; the ZIP also contains
its SHA-256 checksum. This is an unsigned debug build for testing (Windows may
warn about an unrecognized publisher), not a public release or a signed
auto-update. No tag or release is created.
