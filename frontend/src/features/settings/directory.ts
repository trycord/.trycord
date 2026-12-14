export const SETTINGS_GROUPS = [
  { label: 'Account', entries: [
    { to: '/settings/profile', title: 'Profile', icon: 'users', description: 'Change your name, status, bio and profile images.', keywords: 'nickname avatar banner presence badge music' },
    { to: '/settings/security', title: 'Security', icon: 'shield', description: 'Manage recovery email, sign-in and signed-in devices.', keywords: 'password authenticator mfa 2fa two step session email address recovery codes devices' },
    { to: '/settings/encryption', title: 'Encryption', icon: 'key', description: 'Registered devices, safety numbers and encrypted key recovery.', keywords: 'e2ee end to end key backup devices' },
    { to: '/settings/privacy', title: 'Privacy', icon: 'lock', description: 'Control who can reach you and manage your data, reports and appeals.', keywords: 'delete export block appeal visibility data' },
  ] },
  { label: 'Preferences', entries: [
    { to: '/settings/notifications', title: 'Notifications', icon: 'bell', description: 'Set quiet hours, community alerts and muted channels.', keywords: 'mute mention alerts quiet hours do not disturb' },
    { to: '/settings/appearance', title: 'Appearance', icon: 'palette', description: 'Tune colours, surfaces, readability and spacing.', keywords: 'font scale contrast dark light motion interface sounds audio feedback mute color colour density glass' },
    { to: '/settings/themes', title: 'Theme tools', icon: 'image', description: 'Build, import and export a personal colour palette.', keywords: 'palette custom css import export colours' },
    { to: '/settings/language', title: 'Language', icon: 'globe', description: 'Choose from the languages your instance offers.', keywords: 'locale translation formats' },
  ] },
  { label: 'Instance', entries: [
    { to: '/settings/backend', title: 'Connection', icon: 'server', description: 'Choose an instance and check its connection.', keywords: 'backend server address self hosted' },
    { to: '/settings/updates', title: 'Updates', icon: 'package', description: 'See the running version and who installs updates.', keywords: 'windows releases desktop app version build' },
    { to: '/settings/extensions', title: 'Extensions', icon: 'package', description: 'Review packages, permissions and workflow runs.', keywords: 'plugins installed policy workflow registry' },
  ] },
] as const;

export const BASIC_SETTINGS_PATHS: ReadonlySet<string> = new Set([
  '/settings/profile', '/settings/security', '/settings/privacy',
  '/settings/notifications', '/settings/appearance', '/settings/backend',
]);
export const isBasicSettingsPath = (path: string) => BASIC_SETTINGS_PATHS.has(path);

export const SETTINGS_OVERVIEW = { to: '/settings', title: 'All settings', icon: 'settings' } as const;

export const SETTINGS_ENTRIES = SETTINGS_GROUPS.flatMap(group => [...group.entries]);
export function settingsEntry(path: string) {
  return SETTINGS_ENTRIES.find(entry => entry.to === path);
}
