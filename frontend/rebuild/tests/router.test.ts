import { describe, expect, it } from 'vitest';

import { matchPath, matchRoute, segmentsOf } from '../src/platform/router';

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
