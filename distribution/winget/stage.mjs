import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { promisify, parseArgs } from 'node:util';

const id = 'Trycord.Trycord';
const schema = '1.6.0';
const root = new URL('../../', import.meta.url);
const officialRepo = '/trycord/.trycord';
const officialHost = 'github.com';
const maxBytes = 250 * 1024 * 1024;
const parseJson = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));

export function prepare({ config, desktop, assetUrl, sha256, signerThumbprint, allowPrerelease }) {
  const product = config.productName;
  const version = config.version;
  if (product !== 'Trycord' || config.identifier !== 'dev.trycord.app' || version !== desktop.version ||
      typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/.test(version)) {
    throw new Error('Trycord Tauri and desktop product metadata must agree.');
  }
  if (config.bundle?.windows?.nsis?.installMode && config.bundle.windows.nsis.installMode !== 'currentUser') {
    throw new Error('This manifest supports the Tauri current-user NSIS installer only.');
  }
  if (config.bundle?.windows?.nsis?.template) throw new Error('Review the custom NSIS template before staging.');
  if (version.includes('-') && !allowPrerelease) {
    throw new Error('This is a prerelease on the primary package ID; use --allow-prerelease to stage it intentionally.');
  }
  if (typeof sha256 !== 'string' || !/^[a-f\d]{64}$/i.test(sha256)) throw new Error('Supply the final signed installer SHA-256.');
  if (typeof signerThumbprint !== 'string' || !/^[a-f\d]{40}$/i.test(signerThumbprint)) {
    throw new Error('Supply the expected Authenticode certificate thumbprint (40 hexadecimal characters).');
  }
  const filename = `Trycord_${version}_x64-setup.exe`;
  const officialUrl = `https://${officialHost}${officialRepo}/releases/download/trycord-native-v${version}/${filename}`;
  if (assetUrl !== officialUrl) throw new Error(`Supply a direct, version-specific public Trycord release asset URL: ${officialUrl}`);
  return {
    version, product, filename, assetUrl,
    arpPublisher: config.bundle?.publisher ?? config.identifier.split('.')[1],
    sha256: sha256.toUpperCase(),
    signerThumbprint: signerThumbprint.toUpperCase()
  };
}

export async function fetchAsset(url, destination, { fetchImpl = fetch } = {}) {
  const signal = AbortSignal.timeout(120_000);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await fetchImpl(url, {
      method: 'GET', redirect: 'manual', signal,
      headers: { 'User-Agent': 'Trycord-WinGet-staging' }
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (!location) throw new Error('Download redirect omitted its destination.');
      const next = new URL(location, url);
      if (next.protocol !== 'https:' || next.host !== 'release-assets.githubusercontent.com' ||
          next.username || next.password) throw new Error('Unexpected public release download redirect.');
      url = next.href;
      continue;
    }
    if (response.status !== 200 || !response.body || response.headers.get('content-type')?.includes('text/html')) {
      await response.body?.cancel();
      throw new Error(`Public installer download did not return a file (HTTP ${response.status}).`);
    }
    let bytes = 0;
    await pipeline(Readable.fromWeb(response.body), new Transform({
      transform(chunk, _encoding, done) {
        bytes += chunk.length;
        done(bytes <= maxBytes ? null : new Error('Public installer exceeded size limit.'), chunk);
      }
    }), createWriteStream(destination, { flags: 'wx' }), { signal });
    return;
  }
  throw new Error('Too many release download redirects.');
}

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex').toUpperCase();
}

const quoted = JSON.stringify;
export function render({ product, version, assetUrl, sha256, arpPublisher }) {
  const header = (type) => `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.${schema}.schema.json
PackageIdentifier: ${id}
PackageVersion: ${quoted(version)}
`;
  const footer = type => `ManifestType: ${type}\nManifestVersion: ${schema}\n`;
  return {
    [`${id}.yaml`]: header('version') + 'DefaultLocale: en-US\n' + footer('version'),
    [`${id}.installer.yaml`]: header('installer') + `InstallerType: nullsoft
Scope: user
InstallModes:
  - interactive
  - silent
  - silentWithProgress
InstallerSwitches:
  Silent: "/S"
  SilentWithProgress: "/P"
UpgradeBehavior: install
AppsAndFeaturesEntries:
  - DisplayName: ${quoted(product)}
    Publisher: ${quoted(arpPublisher)}
    DisplayVersion: ${quoted(version)}
    ProductCode: ${quoted(product)}
    InstallerType: nullsoft
Installers:
  - Architecture: x64
    InstallerUrl: ${quoted(assetUrl)}
    InstallerSha256: ${quoted(sha256)}
` + footer('installer'),
    [`${id}.locale.en-US.yaml`]: header('defaultlocale') + `PackageLocale: en-US
Publisher: Trycord
PublisherUrl: https://trycord.dev
PackageName: Trycord
PackageUrl: https://trycord.dev
License: MIT
LicenseUrl: https://github.com/trycord/.trycord/blob/main/LICENSE
ShortDescription: Open-source, self-hostable communication platform.
Tags:
  - chat
  - communication
  - privacy
  - self-hosted
` + footer('defaultLocale')
  };
}

export async function stage(input, output, { download, verify }) {
  const tmp = await mkdtemp(join(tmpdir(), 'trycord-winget-'));
  try {
    const exe = join(tmp, input.filename);
    await download(input.assetUrl, exe);
    if (await hashFile(exe) !== input.sha256) throw new Error('Public installer SHA-256 differs from the signed release hash.');
    await verify(exe, input);
    const parent = join(output, 'manifests', 't', 'Trycord', 'Trycord');
    const versionDir = join(parent, input.version);
    await mkdir(parent, { recursive: true });
    await mkdir(versionDir); // no replacement or partial re-staging of an existing manifest
    try {
      for (const [filename, body] of Object.entries(render(input))) {
        await writeFile(join(versionDir, filename), body, { flag: 'wx' });
      }
    } catch (error) {
      await rm(versionDir, { recursive: true, force: true });
      throw error;
    }
    return versionDir;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    'asset-url': { type: 'string' }, 'sha256': { type: 'string' },
    'signer-thumbprint': { type: 'string' }, 'allow-prerelease': { type: 'boolean' },
    'output': { type: 'string' }
  } });
  if (process.platform !== 'win32') throw new Error('Staging requires Windows Authenticode verification.');
  if (!values.output) throw new Error('Pass --output with a local staging directory.');
  const input = prepare({
    config: await parseJson('native/tauri/src-tauri/tauri.conf.json'),
    desktop: await parseJson('trycord-desktop/package.json'),
    assetUrl: values['asset-url'], sha256: values.sha256,
    signerThumbprint: values['signer-thumbprint'], allowPrerelease: values['allow-prerelease']
  });
  const dir = await stage(input, resolve(values.output), { download: fetchAsset, verify: async (installer, checked) => {
    try {
      await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-File',
        fileURLToPath(new URL('./verify-installer.ps1', import.meta.url)),
        '-Installer', installer, '-Version', checked.version, '-Product', checked.product,
        '-SignerThumbprint', checked.signerThumbprint
      ], { timeout: 60_000, windowsHide: true });
    } catch (error) {
      throw new Error(`Windows installer verification failed: ${error.stderr?.trim() || error.message}`);
    }
  } });
  console.log(dir);
}

if (process.argv[1] && basename(process.argv[1]) === 'stage.mjs' &&
    import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
