// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { activityCatalog, activityAvailabilityFlag, getActivityCatalog, canLaunchOnInput, directActivityPlatform, isMobileActivityDevice, isTouchOnly } from '../../src/features/activities/activityCatalog';
import { ActivityPlatformGate } from '../../src/features/activities/ActivityPlatformGate';
import { request } from '../../src/platform/api';
import { ActivitiesDirectory } from '../../src/screens/ActivitiesDirectory';

vi.mock('../../src/platform/api', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/platform/api')>(),
  request: vi.fn(),
}));

function input(coarse: boolean, fine: boolean) {
  const values = { '(pointer: coarse)':coarse, '(any-pointer: fine)':fine };
  const handlers = new Map<string, () => void>();
  vi.stubGlobal('matchMedia', (media: keyof typeof values) => ({
    get matches() { return values[media] ?? false; },
    addEventListener(_type:string, callback:()=>void) { handlers.set(media, callback); },
    removeEventListener() { handlers.delete(media); },
  }));
  return (media:keyof typeof values, matches:boolean) => act(() => { values[media]=matches; handlers.get(media)?.(); });
}

afterEach(() => {
  cleanup(); vi.unstubAllGlobals(); vi.mocked(request).mockReset();
});

it('treats a touch-only phone and touchscreen laptop differently', () => {
  expect(isTouchOnly(true,false,5)).toBe(true);
  expect(isTouchOnly(false,false,1)).toBe(true);
  expect(isTouchOnly(true,true,10)).toBe(false);
  expect(isTouchOnly(false,false,0)).toBe(false);
  expect(canLaunchOnInput('cross-platform',true)).toBe(true);
  expect(canLaunchOnInput('desktop-only',true)).toBe(false);
  expect(directActivityPlatform('/home/velocity')).toBe('desktop-only');
  expect(directActivityPlatform('/home/nonexistent')).toBeUndefined();
  expect(new Set(activityCatalog.map(game=>game.url)).size).toBe(activityCatalog.length);
});

it('warns before mounting desktop-only content, but supports an attached mouse and retains an in-progress game', () => {
  const setMedia=input(true,false);
  render(<ActivityPlatformGate title="Fixture Game" platform="desktop-only"><button>Start fixture</button></ActivityPlatformGate>);
  expect(screen.getByRole('heading', {name:'Fixture Game needs desktop controls'})).toBeTruthy();
  expect(screen.queryByRole('button', {name:'Start fixture'})).toBeNull();
  expect(screen.getByRole('link',{name:'Back to game library'}).getAttribute('href')).toBe('/home/activities');
  setMedia('(any-pointer: fine)',true);
  expect(screen.getByRole('button',{name:'Start fixture'})).toBeTruthy();
  setMedia('(any-pointer: fine)',false);
  expect(screen.getByRole('button',{name:'Start fixture'})).toBeTruthy();
});

it('groups enabled games for touch without bypassing server flags', async () => {
  input(true,false);
  vi.mocked(request).mockResolvedValue({relayQuickPlay:true, velocitySolo:true, andromedaSolo:false});
  render(<ActivitiesDirectory />);
  const cross = await screen.findByRole('region',{name:'Mobile + Desktop'});
  const exclusive = screen.getByRole('region',{name:'Desktop Only'});
  expect(within(cross).getByRole('link',{name:'Open Quick Play'})).toBeTruthy();
  expect(within(cross).queryByRole('link',{name:'Open Velocity'})).toBeNull();
  expect(within(exclusive).getByText('Velocity requires desktop controls.')).toBeTruthy();
  expect(within(cross).queryByRole('link',{name:'Open Andromeda'})).toBeNull();
  expect(within(exclusive).getByText('Desktop-only games need a mouse or trackpad.')).toBeTruthy();
});

it('keeps the workshop out of live builds unless explicitly opted in',()=>{
  expect(getActivityCatalog(false).find(game=>game.id==='velocityWorkshop')).toBeUndefined();
  const workshop=getActivityCatalog(true).find(game=>game.id==='velocityWorkshop')!;
  expect(workshop.url).toBe('/home/velocity/workshop');
  expect(workshop.platform).toBe('desktop-only');
  expect(activityAvailabilityFlag(workshop)).toBe('velocitySolo');
  const legacy=getActivityCatalog(true).find(game=>game.id==='velocitySolo')!;
  expect(legacy.platform).toBe('desktop-only');
  expect(legacy.url).not.toBe(workshop.url);
});

it('holds the Scrapline and Velocity desktop policy even if a phone attaches a fine pointer',()=>{
  expect(isMobileActivityDevice('Mozilla/5.0 (iPhone)','iPhone',1)).toBe(true);
  expect(isMobileActivityDevice('Mozilla/5.0 Safari','MacIntel',5)).toBe(true);
  expect(isMobileActivityDevice('Mozilla/5.0','Win32',10)).toBe(false);
  expect(getActivityCatalog(false,true).find(game=>game.id==='scraplinePreview')?.platform).toBe('desktop-only');
  expect(getActivityCatalog(true,true).filter(game=>game.id==='velocitySolo'||game.id==='velocityWorkshop')).toEqual([]);
});
