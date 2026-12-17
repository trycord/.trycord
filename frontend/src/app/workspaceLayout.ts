/** Route-owned workspace configuration. Add destinations here, not to the chat grid. */
const layouts = {
  home: { navigation: 'top', width: 'reading', title: 'Home' },
  messaging: { navigation: 'community', width: 'fluid', title: 'Messages' },
  community: { navigation: 'community', width: 'reading', title: 'Community' },
  discovery: { navigation: 'top', width: 'fluid', title: 'Discover' },
  marketplace: { navigation: 'top', width: 'fluid', title: 'Template marketplace' },
  activities: { navigation: 'top', width: 'fluid', title: 'Activities' },
  profile: { navigation: 'top', width: 'fluid', title: 'Personal space' },
  studio: { navigation: 'top', width: 'fluid', title: 'Profile Studio' },
  settings: { navigation: 'settings', width: 'reading', title: 'Settings' },
  voice: { navigation: 'top', width: 'fluid', title: 'Voice room' },
  administration: { navigation: 'owned', width: 'fluid', title: 'Administration' },
  developer: { navigation: 'owned', width: 'fluid', title: 'Developer Console' },
  communitySettings: { navigation: 'owned', width: 'fluid', title: 'Community settings' },
  game: { navigation: 'owned', width: 'fluid', title: 'Activity' },
  auth: { navigation: 'owned', width: 'reading', title: 'Account access' },
  utility: { navigation: 'top', width: 'reading', title: 'Workspace' },
} as const;
export type WorkspaceKind = keyof typeof layouts;
const games = { relay:'Relay', bridge:'Bridge', blackout:'Blackout', andromeda:'Andromeda', containment:'Containment', velocity:'Velocity', sovereign:'Sovereign' } as const;

export function resolveWorkspace(pathname: string, voice = false) {
  const path = (pathname.replace(/\/+$/, '') || '/').replace(/^\/account(?=\/|$)/, '/settings');
  const game = /^\/home\/(relay|bridge|blackout|andromeda|containment|velocity|sovereign)(?:\/|$)/.exec(path)?.[1]
    ?? /^\/server\/[^/]+\/channel\/[^/]+\/(bridge|relay)(?:\/|$)/.exec(path)?.[1];
  let kind: WorkspaceKind;
  let title: string | undefined;
  if (game) { kind='game'; title=games[game as keyof typeof games]; }
  else if (/^\/(register|forgot|reset-password|verify-email|two-step)(\/|$)/.test(path)) kind='auth';
  else if (/^\/admin(\/|$)/.test(path)) kind='administration';
  else if (/^\/(portal|developer|developers)(\/|$)/.test(path)) kind='developer';
  else if (/^\/server\/[^/]+\/settings(\/|$)/.test(path)) kind='communitySettings';
  else if (path === '/settings/profile/studio') kind='studio';
  else if ((/^\/settings(\/|$)/.test(path) && path !== '/settings/themes') || path === '/extensions') kind='settings';
  else if (path === '/discover/templates') kind='marketplace';
  else if (path === '/settings/themes') { kind='settings'; title='Theme packages'; }
  else if (path === '/home/activities') kind='activities';
  else if (path === '/you' || /^\/users\/[^/]+$/.test(path)) kind='profile';
  else if (path.startsWith('/federation/community/')) kind='community';
  else if (/^\/(discover|federation|instances|communities|menu)(\/|$)/.test(path)) kind='discovery';
  else if (/^\/server\/[^/]+\/channel\/[^/]+(?:\/pins)?$/.test(path)) kind=voice?'voice':'messaging';
  else if (/^\/(dms|friends)(\/|$)/.test(path)) kind='messaging';
  else if (/^\/(server|c|federated)(\/|$)/.test(path)) kind='community';
  else if (['/','/home','/login'].includes(path)) kind='home';
  else {
    kind='utility';
    title=({ '/search':'Search','/notifications':'Notifications','/collections':'Collections','/status':'Service status','/support':'Support' } as Record<string,string>)[path];
  }
  return { kind, ...layouts[kind], title: title ?? layouts[kind].title };
}
