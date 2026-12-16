// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import RelayDefense from '../../src/features/activities/RelayDefense';
import * as Api from '../../src/platform/api';

const touchMode=vi.hoisted(()=>({on:false}));
vi.mock('../../src/features/activities/RelayTouch',async importOriginal=>({
  ...await importOriginal<typeof import('../../src/features/activities/RelayTouch')>(),
  useRelayTouch:()=>({touch:touchMode.on}),useTouchLook:()=>({}),
}));
afterEach(()=>{cleanup();vi.restoreAllMocks();touchMode.on=false;});
const host = {id:'host',name:'Beacon host'};
const guest = {id:'guest',name:'Crew guest'};
const session=(phase:string,players=[host],match:unknown=null)=>({id:'fixture-lobby',phase,hostId:host.id,players,match});
const info=(phase:string,players=[host],viewerId=host.id)=>({viewerId,session:session(phase,players)});

it('creates a channel lobby, requests a server start, and leaves rather than simulating a result',async()=>{
  let state: {viewerId:string;session:ReturnType<typeof session>|null}={viewerId:host.id,session:null};
  const send=vi.spyOn(Api,'request').mockImplementation(async(method,_path,opts)=>{
    if(method==='GET') return state;
    switch((opts?.body as {action?:string}|undefined)?.action){
      case 'create': state=info('lobby');break;
      case 'start': state=info('active');break;
      case 'leave': state={viewerId:host.id,session:null};break;
      default: throw new Error('Unexpected request in the lobby lifecycle');
    }
    return state;
  });
  const close=vi.fn();
  render(<RelayDefense channelId="crew" onClose={close}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Create lobby'}));
  expect(await screen.findByText('Beacon host · Host · You')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Start mission'}));
  expect((await screen.findByRole('status')).textContent).toContain('Connecting to the arena');
  fireEvent.click(screen.getByRole('button',{name:'Leave mission'}));
  await waitFor(()=>expect(close).toHaveBeenCalledOnce());
  const calls=send.mock.calls.map(([method,path,opts])=>[method,path,opts?.body]);
  const poll=['GET','/api/voice/channels/crew/relay-defense',undefined];
  expect(calls[0]).toEqual(poll);
  for(const request of calls.filter(([method])=>method==='GET')) expect(request).toEqual(poll);
  expect(calls.filter(([method])=>method!=='GET')).toEqual([
    ['POST','/api/voice/channels/crew/relay-defense',{action:'create'}],
    ['POST','/api/voice/channels/crew/relay-defense',{action:'start',lobbyId:'fixture-lobby'}],
    ['POST','/api/voice/channels/crew/relay-defense',{action:'leave',lobbyId:'fixture-lobby'}],
  ]);
});
it('shows existing crew and lets a guest join without offering host actions',async()=>{
  vi.spyOn(Api,'request').mockResolvedValueOnce(info('lobby',[host],guest.id)).mockResolvedValueOnce(info('lobby',[host,guest],guest.id));
  render(<RelayDefense channelId="crew" onClose={vi.fn()}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Join crew'}));
  expect(await screen.findByText('Crew guest · You')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Start mission'})).toBeNull();
});
it('offers a local way out of the activity when Leave cannot reach the server',async()=>{
  vi.spyOn(Api,'request').mockResolvedValueOnce(info('lobby')).mockRejectedValueOnce(new Error('Connection lost'));
  const close=vi.fn();
  render(<RelayDefense channelId="crew" onClose={close}/>);
  fireEvent.click(await screen.findByRole('button',{name:'Leave mission'}));
  expect(await screen.findByText('Connection lost')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Close activity'}));
  expect(close).toHaveBeenCalledOnce();
});
it('discards the active snapshot and keeps Back available after authorization is lost',async()=>{
  vi.spyOn(Api,'request').mockResolvedValueOnce(info('active'))
    .mockRejectedValue(new Api.ApiError('FEATURE_DISABLED','Beacon Hold is off on this instance.',403,0));
  const close=vi.fn();
  render(<RelayDefense channelId="crew" onClose={close}/>);
  await screen.findByRole('button',{name:'Leave mission'});
  expect(await screen.findByText('Beacon Hold is off on this instance.')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Leave mission'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Back to Relay'}));
  expect(close).toHaveBeenCalledOnce();
});

it('renders a finished mission from authoritative data rather than guessed client scores',async()=>{
  vi.spyOn(Api,'request').mockResolvedValue({
    viewerId:host.id,session:session('finished',[host],{
      phase:'finished',outcome:'held',wave:4,waves:4,beacon:{hp:84,maxHp:120},players:[{id:host.id,hp:30}],
    }),
  });
  render(<RelayDefense channelId="crew" onClose={vi.fn()}/>);
  expect(await screen.findByRole('heading',{name:'Beacon held'})).toBeTruthy();
  expect(screen.getByText('Beacon host · Operational')).toBeTruthy();
  expect(screen.queryByRole('button',{name:'Repair the beacon'})).toBeNull();
});


it('sends and releases analog movement through the Co-op input endpoint',async()=>{
  touchMode.on=true;
  const state={viewerId:host.id,session:session('active',[host],{
    phase:'playing',wave:1,waves:4,elapsedMs:0,beacon:{hp:120,maxHp:120},
    players:[{id:host.id,hp:30,connected:true,x:20,y:20}],
    drones:[],bolts:[],self:{id:host.id,nextInputSequence:1},
  })};
  vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue(null);
  const send=vi.spyOn(Api,'request').mockResolvedValue(state);
  render(<RelayDefense channelId="crew" onClose={vi.fn()}/>);
  const stick=await screen.findByRole('group',{name:'Movement thumbstick'});
  stick.getBoundingClientRect=()=>({width:100,height:100} as DOMRect);
  const event=(type:string,x:number,y:number)=>fireEvent(stick,new PointerEvent(type,{bubbles:true,cancelable:true,pointerType:'touch',pointerId:6,clientX:x,clientY:y}));
  event('pointerdown',30,40);event('pointermove',30,22);
  const inputs=()=>send.mock.calls.flatMap(([method,,o])=>{
    const packet=o?.body as {input?:{x:number;y:number}}|undefined;
    return method==='POST'&&packet?.input?[packet.input]:[];
  });
  await waitFor(()=>expect(inputs().at(-1)?.y).toBeCloseTo(-.405,2));
  event('pointerup',30,22);
  await waitFor(()=>{const v=inputs().at(-1);expect(Math.hypot(v?.x??NaN,v?.y??NaN)).toBe(0);});
});
