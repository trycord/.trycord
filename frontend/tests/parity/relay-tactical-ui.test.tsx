// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import RelayBuyMenu from '../../src/features/activities/RelayBuyMenu';
import { RelayEquipmentHud, VersusHud } from '../../src/features/activities/RelayHud';
import { nextRelayEquipment, relayEquipmentKey, nextRelayCombatSlot, relayCombatKey, RELAY_DEFAULT_KIT } from '../../src/features/activities/relayEquipmentKeys';

afterEach(cleanup);

it('wraps wheel slots and accepts only slot keys',()=>{
  expect(nextRelayEquipment('scout',1)).toBe('sidearm');
  expect(nextRelayEquipment('sidearm',-1)).toBe('scout');
  expect(nextRelayEquipment('carbine',0)).toBe('carbine');
  expect(relayEquipmentKey('2')).toBe('compact');
  expect(relayEquipmentKey('0')).toBeUndefined();
  expect(relayEquipmentKey('b')).toBeUndefined();
});

it('previews but does not purchase on wheel or digits; blocks unaffordable purchases',()=>{
  const buy=vi.fn(),toggle=vi.fn();
  const view=render(<RelayBuyMenu round={1} seconds={12} credits={650} equipped="sidearm"
    prices={{sidearm:0,compact:350,carbine:550,bullpup:700,scout:950}}
    pending={false} error="" buy={buy} collapsed={false} onToggle={toggle} onLeave={()=>{}}/>);
  const menu=view.getByRole('region',{name:'Round Tag buy menu'});
  expect(within(menu).getByLabelText('12 seconds remaining')).toBeTruthy();
  expect(within(menu).getByText('Need 300 more CR')).toBeTruthy();
  fireEvent.wheel(menu.querySelector('.tc-tactical-catalog')!,{deltaY:120});
  expect(within(menu).getByRole('heading',{name:'Drift loop'})).toBeTruthy();
  expect(buy).not.toHaveBeenCalled();
  fireEvent.keyDown(menu,{key:'5'});
  expect((within(menu).getByRole('button',{name:'Not enough credits'}) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.keyDown(menu,{key:'2'});
  fireEvent.click(within(menu).getByRole('button',{name:/Buy Drift loop/}));
  expect(buy).toHaveBeenCalledExactlyOnceWith('compact');
  fireEvent.keyDown(menu,{key:'Escape'});
  expect(toggle).toHaveBeenCalledOnce();
});

it('exposes round and living counts in the HUD without adding them to Team Tag',()=>{
  const view=render(<VersusHud score={{ember:2,frost:1,seconds:10,round:4,living:[2,1]}}/>);
  expect(view.getByText('Round 4')).toBeTruthy();
  expect(view.getByText('2 alive')).toBeTruthy();
  expect(view.getByText('1 alive')).toBeTruthy();
  view.rerender(<VersusHud score={{ember:2,frost:1,seconds:10}}/>);
  expect(view.queryByText(/alive/)).toBeNull();
});

it('separates numbered live kit slots from the original buy catalog',()=>{
  expect(relayCombatKey('1')).toBe('primary');
  expect(relayCombatKey('2')).toBe('secondary');
  expect(relayCombatKey('3')).toBe('melee');
  expect(relayCombatKey('q')).toBe('previous');
  expect(relayCombatKey('4')).toBeUndefined();
  expect(nextRelayCombatSlot('melee',1)).toBe('primary');
  expect(nextRelayCombatSlot('primary',-1)).toBe('melee');
});

it('shows a real touch slot action and current slot without relying on color',()=>{
  const pick=vi.fn();
  const view=render(<RelayEquipmentHud name="Arc S-9" integrity={22} energy={5}
    kit={RELAY_DEFAULT_KIT} active="arc-pistol" onPick={pick}/>);
  const sidearm=view.getByRole('button',{name:'Sidearm: Arc S-9'});
  expect(sidearm.getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(view.getByRole('button',{name:'Melee: Rift Cleaver'}));
  expect(pick).toHaveBeenCalledExactlyOnceWith('arc-blade');
  expect(view.getByText('22%')).toBeTruthy();
});
