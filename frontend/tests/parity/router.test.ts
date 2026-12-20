import { describe, expect, it } from 'vitest';

import { loginReturnPath, logicalPath, matchPath, matchRoute, routeHref, segmentsOf } from '../../src/platform/router';

describe('route matching', () => {
  it('matches exact addresses', () => {
    expect(matchPath('/login', '/login')?.pattern).toBe('/login');
    expect(matchPath('/login', '/register')).toBeNull();
  });

  it('captures parameters and keeps the rest', () => {
    const match = matchPath('/dms/:id', '/dms/abc/more');
    expect(match?.params).toEqual({ id: 'abc' });
    expect(match?.rest).toEqual(['more']);
    expect(matchPath('/dms/:id', '/dms')).toBeNull();
  });

  it('matches only on segment boundaries', () => {
    expect(matchPath('/dms', '/dmsx')).toBeNull();
    expect(matchPath('/dms', '/dms/abc')).not.toBeNull();
  });

  it('lets the longest prefix win', () => {
    expect(matchRoute(['/', '/dms', '/dms/:id'], '/dms/abc')?.pattern).toBe('/dms/:id');
    expect(matchRoute(['/', '/settings'], '/settings/privacy')?.pattern).toBe('/settings');
    expect(matchRoute(['/'], '/anything')?.pattern).toBe('/');
    expect(matchRoute(['/', '/dms'], '/dmsx')?.pattern).toBe('/');
  });

  it('decodes parameters and ignores trailing slashes', () => {
    expect(matchPath('/invite/:code', '/invite/ab%20cd/')?.params.code).toBe('ab cd');
    expect(segmentsOf('/a/b/')).toEqual(['a', 'b']);
  });
});

describe('installed mount and compatibility links', () => {
  it('keeps new app routes refreshable on the existing server', () => {
    expect(routeHref('/developer/keys', '/app', true)).toBe('/app/home/developer/keys');
    expect(routeHref('/app/home/developer/keys', '/app', true)).toBe('/app/home/developer/keys');
    expect(logicalPath('/app/home/developer/keys', '/app')).toBe('/developer/keys');
    expect(routeHref('/search?query=hello#result', '', true)).toBe('/home/search?query=hello#result');
    expect(logicalPath('/home/search', '')).toBe('/search');
    expect(routeHref('/server/one/workspace', '/app', true)).toBe('/app/server/one/workspace');
    expect(logicalPath('/app/server/one/workspace', '/app')).toBe('/server/one/workspace');
  });

  it('keeps the portal outside the app mount and only resumes known clean portal paths', () => {
    expect(routeHref('/portal/applications', '/app', true)).toBe('/developers/');
    expect(logicalPath('/developers/', '/app')).toBe('/portal/applications');
    expect(loginReturnPath('/developers/')).toBe('/portal/applications');
    expect(logicalPath('/developers/console/keys', '/app')).toBe('/portal/keys');
    expect(loginReturnPath('/developers/console/webhooks')).toBe('/portal/webhooks');
    expect(loginReturnPath('/developers/console/unknown')).toBeNull();
    expect(loginReturnPath('//example.test/developers/console')).toBeNull();
  });

  it('keeps Vite routes and external anchors unchanged', () => {
    expect(routeHref('/developer/keys', '', false)).toBe('/developer/keys');
    expect(routeHref('https://example.test/guide', '/app', true)).toBe('https://example.test/guide');
    expect(logicalPath('/app/index.html', '/app')).toBe('/');
  });
});

describe('legacy sign-in return targets', () => {
  it('continues a known app route without accepting arbitrary destinations', () => {
    expect(loginReturnPath('/home/developer/applications')).toBe('/developer/applications');
    expect(loginReturnPath('/invite/abc')).toBe('/invite/abc');
    expect(loginReturnPath('/discover/templates')).toBe('/discover/templates');
    expect(loginReturnPath('/discover/templates/unknown')).toBeNull();
    expect(loginReturnPath('//example.test/path')).toBeNull();
    expect(loginReturnPath('/\\example.test')).toBeNull();
    expect(loginReturnPath('/register')).toBeNull();
    expect(loginReturnPath('/home/../register')).toBeNull();
  });
});
