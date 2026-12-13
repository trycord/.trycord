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

Preview builds omit release keys and skip the update check. Custom desktop builds can opt in by compiling with both `TRYCORD_UPDATE_ENDPOINT` (an HTTPS release manifest) and `TRYCORD_UPDATE_PUBLIC_KEY` (the Tauri verification public key). Neither setting can be overridden by a selected instance. Android and iOS use their store for updates.

The official signed Windows build checks at startup and installs a newer, signature-verified release without a second click. If checking or downloading fails, the launcher offers the installed version. The updater requires a version bound into the Tauri signature; the Windows installer also carries a timestamped Authenticode signature. These are separate keys and neither private key belongs in the application, source, or instance settings.

## Windows installer artifact

Run **Package Trycord for Windows** from `main` in GitHub Actions. The job
builds the dispatched commit as a Windows x64 NSIS installer and uploads
`trycord-windows-x64-<version>` under the run's **Artifacts**. Extract the
downloaded ZIP and run `Trycord_<version>_x64-setup.exe`; the ZIP also contains
its SHA-256 checksum. This is an unsigned debug build for testing (Windows may
warn about an unrecognized publisher), not a public release or a signed
auto-update. No tag or release is created.

## Stage a signed Windows build

The **Stage signed Trycord Windows release** Actions workflow runs only on explicit dispatch from `main`. Protect the `windows-release` GitHub environment with reviewers and a main-only deployment rule. Set up [Microsoft Artifact Signing Public Trust](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) and grant its dedicated application the certificate-profile signer role, or use your certificate vendor's supported signing command in a separate release configuration.

- Environment variables: `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_ARTIFACT_SIGNING_ENDPOINT`, `AZURE_ARTIFACT_SIGNING_ACCOUNT`, `AZURE_ARTIFACT_SIGNING_CERTIFICATE_PROFILE`, and `WINDOWS_SIGNING_SUBJECT` (exact certificate subject DN).
- Generate a Tauri updater key pair once with `npm run tauri -- signer generate -w <secure-path>`. Use a strong password, store a secure offline backup, and set `TRYCORD_UPDATE_PUBLIC_KEY` to the contents of the resulting public key file.
- GitHub environment secrets: `AZURE_CLIENT_SECRET`, `TAURI_SIGNING_PRIVATE_KEY`, and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Do not paste these in chat, into build commands, or into the repository.

The workflow stages a release-mode NSIS installer, its checksum, its Tauri signature, and `windows-x86_64.json`. It checks the installer and bundled app's Authenticode signatures and verifies the updater signature and signed version against the exact installer bytes. It does not publish or submit anything.

For an approved release, publish the executable and its supporting assets at `trycord-native-v<version>` on this repository. Do not use a bare `v<version>` tag: that triggers the legacy Electron release workflow. Once the public direct installer URL is downloadable and its hash is verified, publish the manifest separately under the fixed release tag `trycord-windows-updates`. This channel release needs mutable assets; if repository rules prohibit them, choose a separately hosted HTTPS feed **before** building the first auto-update installer. Move the feed forward only, after smoke-testing the signed installer and an installed older version on Windows. Do not replace finalized installer bytes at an existing tag.

The unsigned preview has no update feed or key and cannot bootstrap itself. Users install the first signed build once. Subsequent versions must compare newer according to SemVer; for the existing `1.0.0-rc2` version line, `1.0.0-rc3` or `1.0.0` is newer, while `1.0.0-rc.3` is not. [WinGet staging](../../distribution/winget/README.md) is a separate distribution step after signing and hosting.
