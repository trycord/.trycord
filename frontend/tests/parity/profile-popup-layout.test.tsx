// @vitest-environment jsdom
import {cleanup,fireEvent,render} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {ProfilePopupContext,profileLinkId} from '../../src/features/profiles/profilePopup';
import {resolveWorkspace} from '../../src/app/workspaceLayout';
import {Link} from '../../src/ui/Link';

afterEach(cleanup);

it('only sends exact, safe same-app profile targets to the popup',()=>{
  expect(profileLinkId('/users/starlight')).toBe('starlight');
  expect(profileLinkId('/users/starlight%2Fsettings')).toBeUndefined();
  expect(profileLinkId('/users/starlight/other')).toBeUndefined();
  expect(profileLinkId('/users/\u007f')).toBeUndefined();
  expect(profileLinkId('https://elsewhere.test/users/starlight')).toBeUndefined();
  expect(profileLinkId('/admin/users/starlight')).toBeUndefined();
  const open=vi.fn();
  const view=render(<ProfilePopupContext.Provider value={open}><Link to="/users/starlight">View profile</Link></ProfilePopupContext.Provider>);
  const link=view.getByRole('link');
  const current=window.location.pathname;
  expect(link.getAttribute('aria-haspopup')).toBe('dialog');
  fireEvent.click(link,{ctrlKey:true});
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(link);
  expect(open).toHaveBeenCalledExactlyOnceWith('starlight');
  expect(document.activeElement).toBe(link);
  expect(window.location.pathname).toBe(current);
});

it('owns the workspace by destination and gives games no application chrome',()=>{
  for (const [path,kind,navigation] of [
    ['/dms/1','messaging','community'], ['/server/2/channel/3','messaging','community'],
    ['/settings/profile','settings','settings'], ['/settings/profile/studio','studio','top'],
    ['/admin','administration','owned'], ['/portal/applications','developer','owned'],
    ['/home/andromeda','game','owned'], ['/home/bridge/crew/x','game','owned'],
    ['/search','utility','top'], ['/discover/templates','marketplace','top'],
    ['/home/activities','activities','top'],
    ['/users/1','profile','top'], ['/federation/community/x/y','community','community']
  ]) expect(resolveWorkspace(path!)).toMatchObject({kind,navigation});
  expect(resolveWorkspace('/server/2/channel/3',true).kind).toBe('voice');
});

it('can deliberately navigate from a quick profile into a full profile',()=>{
  const open=vi.fn();
  const view=render(<ProfilePopupContext.Provider value={open}><Link to="/users/starlight" profileWorkspace>Open full profile</Link></ProfilePopupContext.Provider>);
  fireEvent.click(view.getByRole('link'));
  expect(open).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe('/users/starlight');
  history.replaceState(null,'','/');
});
