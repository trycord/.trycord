import { describe, expect, it } from 'vitest';
import { newBuild } from '../../src/features/activities/velocityModular';
import { parseWorkshopBlueprint, workshopBlueprintKey } from '../../src/features/activities/velocityWorkshopStorage';

describe('Velocity workshop blueprint', () => {
  it('accepts a connected draft without enough modules to compete', () => {
    const grid=newBuild();
    grid[23]='wheel';
    expect(parseWorkshopBlueprint(JSON.stringify(grid))).toEqual(grid);
  });
  it('rejects unknown modules, disconnected and misplaced cores, and oversized input', () => {
    const orphan=newBuild();orphan[0]='wheel';
    const extra=newBuild();extra[23]='core';
    const malformed=[...newBuild()];Object.assign(malformed,{23:'unknown'});
    for(const input of [JSON.stringify(orphan),JSON.stringify(extra),JSON.stringify(malformed),' '.repeat(513),'null','[]'])
      expect(parseWorkshopBlueprint(input)).toBeNull();
  });
  it('separates saved drafts by user and backend', () => {
    expect(new Set([
      workshopBlueprintKey('https://one.invalid','a'),
      workshopBlueprintKey('https://one.invalid','b'),
      workshopBlueprintKey('https://two.invalid','a'),
    ]).size).toBe(3);
  });
});
