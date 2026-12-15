import { describe, expect, it } from 'vitest';
import { relayKeyAction } from '../../src/features/activities/relayKeys';

describe('Relay controls',()=>{
  it('reserves Space for an authoritative jump, never a tag',()=>{
    expect(relayKeyAction(' ',true)).toBe('jump');
    expect(relayKeyAction(' ',false)).toBe(null);
    expect(relayKeyAction('f',true)).toBe('tag');
    expect(relayKeyAction('Enter',false)).toBe('tag');
  });
  it('keeps locomotion distinct from menus and flat-mode pitch',()=>{
    expect(relayKeyAction('W',false)).toBe('move');
    expect(relayKeyAction('ArrowUp',false)).toBe(null);
    expect(relayKeyAction('ArrowUp',true)).toBe('move');
    expect(relayKeyAction('Escape',true)).toBe(null);
  });
});
