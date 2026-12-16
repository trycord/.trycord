import { expect,test } from 'vitest';
import { defaultClientInput } from '../../src/features/activities/clientInput';

test('touch detection uses input capabilities, not viewport width',()=>{
  expect(defaultClientInput(true,false,5)).toBe('touch');
  expect(defaultClientInput(true,true,5)).toBe('touch');
  expect(defaultClientInput(false,false,1)).toBe('touch');
  expect(defaultClientInput(false,true,1)).toBe('mouse');
  expect(defaultClientInput(false,true,0)).toBe('mouse');
  expect(defaultClientInput(false,false,0)).toBe('mouse');
});
