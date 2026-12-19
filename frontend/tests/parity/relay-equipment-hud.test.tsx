import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { RelayEquipmentHud, rechargeSegments } from '../../src/features/activities/RelayHud';

it('quantizes actual recharge without showing ready early or trusting missing values', () => {
  expect([280,220,110,1,0].map(ms=>rechargeSegments(ms,280))).toEqual([0,1,3,4,5]);
  expect(rechargeSegments(200,100)).toBe(0);
  expect(rechargeSegments(0,0)).toBe(5);
  expect(rechargeSegments(100,0)).toBeNull();
  expect(rechargeSegments(NaN,100)).toBeNull();
});

it('represents no-damage practice, one-hit versus and unknown legacy energy honestly', () => {
  const practice=renderToStaticMarkup(<RelayEquipmentHud name="Scout" integrity={null} energy={5}/>);
  const down=renderToStaticMarkup(<RelayEquipmentHud name="Scout" integrity="down" energy={2}/>);
  const legacy=renderToStaticMarkup(<RelayEquipmentHud name="Scout" integrity="intact" energy={null}/>);
  expect(practice).toContain('Ready');
  expect(practice).not.toContain('Integrity');
  expect(down).toContain('Down');
  expect(down).toContain('Recharging');
  expect(down.match(/data-filled="true"/g)).toHaveLength(2);
  expect(legacy).toContain('Intact');
  expect(legacy).toContain('Unavailable');
  expect(legacy).not.toContain('class="tc-relay-energy"');
});

it('renders confirmed integrity without turning partial damage into a downed state', () => {
  const damaged=renderToStaticMarkup(<RelayEquipmentHud name="Scout" integrity={48} energy={5}/>);
  const down=renderToStaticMarkup(<RelayEquipmentHud name="Scout" integrity={0} energy={5}/>);
  expect(damaged).toContain('48%');
  expect(damaged).toContain('data-down="false"');
  expect(down).toContain('Down · 0%');
  expect(down).toContain('data-down="true"');
});

it('communicates critical integrity with text, not color alone', () => {
  const critical=renderToStaticMarkup(<RelayEquipmentHud name="Scout" integrity={25} energy={2}/>);
  const above=renderToStaticMarkup(<RelayEquipmentHud name="Scout" integrity={26} energy={5}/>);
  expect(critical).toContain('25%');
  expect(critical).toContain('Critical');
  expect(critical).toContain('data-down="false"');
  expect(above).not.toContain('Critical');
});
