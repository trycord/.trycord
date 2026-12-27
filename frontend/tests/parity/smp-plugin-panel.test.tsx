// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import * as transport from '../../src/platform/api';
import {SmpPluginPanel} from '../../src/screens/SmpPluginPanel';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const staged={id:'a'.repeat(32),filename:'fixture.jar',name:'Fixture',version:'1.0',sha256:'b'.repeat(64),size:1024,at:0};
const state={stage:true,install:true,tokens:true,status:'stopped',plugins:[],staged:[staged],maxUploadBytes:16*1024*1024};
it('stopped server plugin installation requires review and exact digest',async()=>{
 const api=vi.spyOn(transport,'request').mockImplementation(async(method,path)=>method==='POST'?{}:path.endsWith('/status')?state:{tokens:[]} as never);
 render(<SmpPluginPanel backend="https://api.example.test" status="stopped" pending={false}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Review installation'}));expect(api.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Confirm plugin installation'}));
 await waitFor(()=>expect(api.mock.calls.find(c=>c[0]==='POST')?.[2]?.body).toEqual({id:staged.id,sha256:staged.sha256,confirmation:'install-plugin',replace:false}));
});
it('running server refuses plugin installation and can issue read-only credential after confirmation',async()=>{
 const api=vi.spyOn(transport,'request').mockImplementation(async(method,path)=>method==='POST'?{id:'one',token:'fixture-secret'}:path.endsWith('/status')?{...state,status:'online'}:{tokens:[]} as never);
 render(<SmpPluginPanel backend="https://api.example.test" status="online" pending={false}/>);
 expect((await screen.findByRole('button',{name:'Review installation'}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(screen.getByRole('button',{name:'Issue service credential'}));expect(api.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Confirm credential issuance'}));await screen.findByRole('textbox',{name:'One-time service credential'});
 expect((screen.getByRole('textbox',{name:'One-time service credential'}) as HTMLInputElement).value).toBe('fixture-secret');
 fireEvent.click(screen.getByRole('button',{name:'Hide credential'}));expect(screen.queryByRole('textbox',{name:'One-time service credential'})).toBeNull();
});
