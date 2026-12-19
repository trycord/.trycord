export type ActivityPlatform = 'cross-platform' | 'desktop-only';

export const activityPlatforms = [
  { id: 'cross-platform', label: 'Mobile + Desktop' },
  { id: 'desktop-only', label: 'Desktop Only' },
] as const satisfies readonly { id: ActivityPlatform; label: string }[];

export const scraplinePath='/home/scrapline';
export const scraplinePreview=import.meta.env.VITE_SCRAPLINE_PREVIEW==='1';
export const velocityWorkshopPath = '/home/velocity/workshop';
export const velocityWorkshopPreview = import.meta.env.VITE_VELOCITY_WORKSHOP_PREVIEW === '1';

const standardActivityCatalog = [
  { id: 'relayQuickPlay', title: 'Relay Quick Play', category: 'Multiplayer', platform: 'cross-platform', genre: 'Team Tag', art: 'relay', url: '/home/relay', description: 'Anonymous one-on-one Team Tag. No voice call or shared chat.' },
  { id: 'andromedaSolo', title: 'Andromeda', category: 'Solo', platform: 'cross-platform', genre: 'Space strategy', art: 'andromeda', url: '/home/andromeda', description: 'Survey and colonize a seeded galaxy in the early solo campaign.' },
  { id: 'velocitySolo', title: 'Velocity', category: 'Solo', platform: 'desktop-only', genre: 'Racing', art: 'velocity', url: '/home/velocity', description: 'Race Meridian Loop solo or with AI rivals.' },
  { id: 'bridgeSolo', title: 'Bridge', category: 'Solo', platform: 'cross-platform', genre: 'Starship simulator', art: 'bridge', url: '/home/bridge', description: 'Pilot a rescue ship or take over engineering in a solo mission.' },
  { id: 'blackoutSolo', title: 'Blackout', category: 'Solo', platform: 'cross-platform', genre: 'Survival', art: 'blackout', url: '/home/blackout', description: 'Explore the Nightglass Observatory and get back to the dock with its lens.' },
  { id: 'sovereignSolo', title: 'Sovereign', category: 'Solo', platform: 'cross-platform', genre: 'Strategy', art: 'sovereign', url: '/home/sovereign', description: 'Build infrastructure, provision Ivesh and negotiate accords in Common Ground.' },
  { id: 'containmentSolo', title: 'Containment', category: 'Solo', platform: 'cross-platform', genre: 'Facility simulation', art: 'containment', url: '/home/containment', description: 'Run Prism and Echo to stabilize the Shattered Refrain signal.' },
  { id: 'relayMissions', title: 'Relay Missions', category: 'Solo', platform: 'cross-platform', genre: 'Signal Recovery', art: 'relay', url: '/home/relay/missions', description: 'Complete a solo Signal Recovery operation.' },
] as const satisfies readonly {
  id: string; title: string; category: 'Solo' | 'Multiplayer'; platform: ActivityPlatform;
  genre: string; art: string; url: string; description: string;
}[];
const workshop = {
  id:'velocityWorkshop', flag:'velocitySolo', title:'Velocity Workshop', category:'Solo',
  platform:'desktop-only', genre:'Robot builder', art:'velocity', url:velocityWorkshopPath,
  description:'Experimental keyboard workshop: build, mirror and test modular robots against a bot.',
} as const;
const scrapline = {
  id:'scraplinePreview', flag:'velocitySolo', title:'Scrapline', category:'Solo',
  platform:'desktop-only', genre:'Modular vehicle sandbox', art:'scrapline', url:scraplinePath,
  description:'Experimental 3D assembly workshop for machines you build block by block.',
} as const;
export type ActivityGame = typeof standardActivityCatalog[number] | typeof workshop | typeof scrapline;
export function getActivityCatalog(workshopEnabled = velocityWorkshopPreview, scraplineEnabled=scraplinePreview): readonly ActivityGame[] {
  return scraplineEnabled
    ? [...standardActivityCatalog.filter(game=>game.id!=='velocitySolo'),scrapline]
    : [...standardActivityCatalog,...(workshopEnabled?[workshop]:[])];
}
export const activityCatalog=getActivityCatalog();
export type ActivityAvailabilityFlag=typeof standardActivityCatalog[number]['id'];
export function activityAvailabilityFlag(game:ActivityGame):ActivityAvailabilityFlag {
  return 'flag' in game?game.flag:game.id;
}

// Group and route metadata use the same source of truth.
export function directActivityPlatform(path: string): ActivityPlatform | undefined {
  if(scraplinePreview&&(path==='/home/velocity'||path===velocityWorkshopPath))return 'desktop-only';
  return activityCatalog.find(game => game.url === path)?.platform;
}

export function canLaunchOnInput(platform: ActivityPlatform, touchOnly: boolean) {
  return platform !== 'desktop-only' || !touchOnly;
}

export function isTouchOnly(coarsePrimary: boolean, finePointer: boolean, touchPoints: number) {
  // A touchscreen laptop with a trackpad is not a touch-only device.
  return !finePointer && (coarsePrimary || touchPoints > 0);
}

// A phone attaching a fine pointer does not turn it into the desktop build.
// Desktop touchscreen laptops still use capability checks without a UA veto.
export function isMobileActivityDevice(userAgent:string,platform:string,touchPoints:number,mobileHint?:boolean) {
  return mobileHint===true || /Android|iPhone|iPad|iPod/i.test(userAgent)
    || (platform==='MacIntel'&&touchPoints>1);
}
