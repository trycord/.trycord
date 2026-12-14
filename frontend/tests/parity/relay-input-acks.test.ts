import { expect,it } from 'vitest';
import { RelayInputAcks } from '../../src/features/activities/relayInputAcks';
it('measures first receipt of acknowledged input, ignores duplicates and bounds old samples',()=>{
  const tracker=new RelayInputAcks();
  tracker.mark(2,100);tracker.mark(3,180);
  expect(tracker.receive(3,250)).toBe(70);
  expect(tracker.receive(3,800)).toBe(70);
  expect(tracker.receive(2,930)).toBe(70);
  tracker.mark(4,1000);
  expect(tracker.receive(4,1040)).toBe(62);
  tracker.reset();
  for(let i=0;i<40;i++)tracker.mark(i,i);
  expect(tracker.receive(1,105)).toBeNull();
  expect(tracker.receive(39,180)).toBe(141);
});
