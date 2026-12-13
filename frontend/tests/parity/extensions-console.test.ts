import { describe, expect, it } from 'vitest';
import { jsonObject } from '../../src/screens/ExtensionsConsole';
import { logicalPath, routeHref } from '../../src/platform/router';

describe('the native extension console', () => {
  it('only accepts objects for workflow definitions and run payloads', () => {
    expect(jsonObject('{"trigger":{"type":"manual"},"grants":[]}')).toEqual({ trigger: { type: 'manual' }, grants: [] });
    for (const invalid of ['null', '[]', '1', 'true', '"run"', '{']) expect(() => jsonObject(invalid)).toThrow();
  });

  it('keeps classic extension addresses and uses a valid server mount prefix on reload', () => {
    const href = routeHref('/extensions?section=workflows', '/app', true);
    expect(href).toBe('/app/home/extensions?section=workflows');
    expect(logicalPath('/app/home/extensions', '/app')).toBe('/extensions');
    expect(routeHref('/settings/extensions', '/app', true)).toBe('/app/settings/extensions');
  });
});
