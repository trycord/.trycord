# WinGet staging

Package identifier: `Trycord.Trycord`. No manifest is checked in until the matching
signed installer is publicly downloadable. This tool only stages local files;
it does not publish an installer, create a release or submit a manifest.

## Stage from Windows

Use Node.js 24 and Windows PowerShell. First produce the signed x64 Tauri NSIS
installer from this exact version and record its SHA-256 **after** Authenticode
signing. Independently obtain the signing certificate's thumbprint from the
release owner (never use one extracted from an unverified download). The
version-specific GitHub release must be linked from the official Trycord website.
Release tags use `trycord-native-v<version>`; do not use the legacy Electron
release tag or a GitHub Actions artifact, vanity redirect, ZIP, or updater .sig.

```powershell
node distribution/winget/stage.mjs --asset-url $OfficialInstallerUrl --sha256 $SignedSha256 --signer-thumbprint $ExpectedCertificateThumbprint --output $StageDir
node --test distribution/winget/stage.test.mjs
```

With a prerelease, staging requires an additional deliberate
`--allow-prerelease`. The current manifest schema permits the version string
(e.g. `1.0.0-rc2`), and the published rules do not list a blanket RC ban, but
passing staging is not acceptance. WinGet's primary package ID can offer the RC
as the default install. Use a stable version for a normal primary-channel
launch unless the release owner has explicitly chosen an RC for that channel.

The stager retrieves the public asset without credentials, checks its SHA-256
against the final release hash, verifies the embedded Authenticode signature and
expected signer on Windows, then checks the signed installer's product and exact
file and product versions. It does not execute the installer. Output is a new
`manifests/t/Trycord/Trycord/<version>/` directory, with three YAML files and no
executable. Never edit a deployed executable in place; publish a new version
with a new checksum.

## Before external submission

* On a disposable Windows Sandbox or VM, run `winget validate --manifest <version-directory>`.
  Run a real install with the staged manifest, check installed display name,
  publisher and version, run the app, and verify uninstall plus in-place upgrade
  if an earlier installer exists. Test both `--silent` and the default
  silent-with-progress behavior; per-user install should not ask for elevation.
* The Tauri 2.13.1 NSIS template provides `/S` (silent) and `/P` (passive with
  progress); do not silently substitute Electron flags. Check WebView2
  installation on a clean Windows image as well as a system with it present.
* Re-check the [Microsoft community policies](https://github.com/microsoft/winget-pkgs/blob/master/doc/Policies.md)
  and [contribution checklist](https://github.com/microsoft/winget-pkgs/blob/master/doc/FirstContribution.md).
  The public installer should resolve from the publisher's documented release
  location, and the Microsoft validation pipeline and maintainers alone decide
  whether a submission is accepted. Authenticode and pinned signer are required
  by this Trycord stage irrespective of Microsoft's case-by-case policies.
