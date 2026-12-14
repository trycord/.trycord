declare const __TRYCORD_WEB_VERSION__: string;

export function webBuildIdentity(version: string) {
  const match = /-rc[.-]?(\d+)$/i.exec(version);
  const suffix = match?.[1] ? 'RC' + match[1].padStart(2, '0')
    : /^\d+\.\d+\.\d+$/.test(version) ? version : version.toUpperCase();
  return { code: 'TC-WEB-' + suffix, version };
}

export const webBuild = webBuildIdentity(__TRYCORD_WEB_VERSION__);
