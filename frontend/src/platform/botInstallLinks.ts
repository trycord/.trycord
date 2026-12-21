const BOT_INSTALL_CODE = /^(?:(?:tcbi|tcba)_)?[A-Za-z0-9_-]{43}$/;

export function isBotInstallCode(value: string) {
  return BOT_INSTALL_CODE.test(value);
}

export function isBotInstallPath(path: string) {
  const match = /^\/bot-install\/([^/]+)$/.exec(path);
  return isBotInstallCode(match?.[1] || '');
}

export function botInstallPath(code: string) {
  return '/bot-install/' + encodeURIComponent(code);
}
