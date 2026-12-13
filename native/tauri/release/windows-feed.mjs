import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const repository = 'trycord/.trycord';
export const feedUrl = `https://github.com/${repository}/releases/download/trycord-windows-updates/windows-x86_64.json`;

export function installerName(version) {
  if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-rc(?:[1-9]\d*|\.[1-9]\d*))?$/.test(version)) {
    throw new Error('Expected a stable or release-candidate product version.');
  }
  return `Trycord_${version}_x64-setup.exe`;
}

export function makeFeed({ version, installer, signature, publicKey, date }) {
  const name = installerName(version);
  const decode = (value) => {
    const encoded = String(value).trim();
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || Buffer.from(encoded, 'base64').toString('base64') !== encoded) {
      throw new Error('Expected a base64-encoded Tauri signing file.');
    }
    const lines = Buffer.from(encoded, 'base64').toString('ascii').trim().split(/\r?\n/);
    if (!lines[0]?.startsWith('untrusted comment: ') || !/^[A-Za-z0-9+/]+={0,2}$/.test(lines[1] ?? '')) {
      throw new Error('Unrecognized Tauri signing file.');
    }
    return { encoded, packet: Buffer.from(lines[1], 'base64'), lines };
  };
  const key = decode(publicKey);
  const sig = decode(signature);
  if (key.packet.length !== 42 || key.packet.subarray(0, 2).toString() !== 'Ed' ||
      sig.packet.length !== 74 || sig.packet.subarray(0, 2).toString() !== 'ED' ||
      !sig.packet.subarray(2, 10).equals(key.packet.subarray(2, 10)) ||
      !sig.lines[2]?.startsWith('trusted comment: ') || !/^[A-Za-z0-9+/]{86}==$/.test(sig.lines[3] ?? '')) {
    throw new Error('The Tauri update signature does not match the configured key format or ID.');
  }
  const trusted = sig.lines[2].slice('trusted comment: '.length);
  const versions = trusted.split('\t').filter((segment) => segment.startsWith('version:'));
  if (versions.length !== 1 || versions[0] !== `version:${version}`) {
    throw new Error('The updater signature did not sign the expected product version.');
  }
  // Tauri uses prehashed minisign (ED). Check the installer bytes and the
  // separately signed trusted comment before allowing the manifest to stage.
  const verifier = createPublicKey({
    type: 'spki', format: 'der',
    key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), key.packet.subarray(10)]),
  });
  const detached = sig.packet.subarray(10);
  const digest = createHash('blake2b512').update(installer).digest();
  if (!verify(null, digest, verifier, detached) ||
      !verify(null, Buffer.concat([detached, Buffer.from(trusted)]), verifier, Buffer.from(sig.lines[3], 'base64'))) {
    throw new Error('The signed update did not verify against the exact installer and trusted version.');
  }
  return {
    version,
    pub_date: date.toISOString(),
    platforms: {
      'windows-x86_64': {
        signature: sig.encoded,
        url: `https://github.com/${repository}/releases/download/trycord-native-v${version}/${name}`,
      },
    },
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [version, installerFile, output] = process.argv.slice(2);
  if (!version || !installerFile || !output || !process.env.TRYCORD_UPDATE_PUBLIC_KEY) {
    throw new Error('Expected version, installer path, output path, and TRYCORD_UPDATE_PUBLIC_KEY.');
  }
  const feed = makeFeed({
    version, installer: readFileSync(installerFile), signature: readFileSync(`${installerFile}.sig`, 'utf8'),
    publicKey: process.env.TRYCORD_UPDATE_PUBLIC_KEY, date: new Date(),
  });
  writeFileSync(output, JSON.stringify(feed, null, 2) + '\n', { flag: 'wx' });
}
