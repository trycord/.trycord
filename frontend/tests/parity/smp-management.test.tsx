// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import * as transport from '../../src/platform/api';
import {SmpManagementPanel} from '../../src/screens/SmpManagementPanel';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const properties={version:'a'.repeat(64),fields:[{key:'max-players',label:'Player limit',group:'Server',value:'10',type:'integer',min:1,max:1000,editable:true},{key:'online-mode',label:'online-mode',group:'Access',value:'true',type:'text',editable:false}]};
it('stopped server config edits require explicit confirmation and send expected version',async()=>{
 const api=vi.spyOn(transport,'request').mockImplementation(async(method,path)=>method==='POST'?{}:path.endsWith('/properties')?properties:{whitelist:[],banned:[],operators:[]} as never);
 render(<SmpManagementPanel backend="https://api.example.test" status="stopped" pending={false} refresh={0} onCommand={vi.fn()}/>);
 fireEvent.click(await screen.findByRole('button',{name:'Server properties'}));
 const input=await screen.findByRole('spinbutton',{name:/Player limit/});fireEvent.change(input,{target:{value:'20'}});
 fireEvent.click(screen.getByRole('button',{name:'Save configuration'}));expect(api.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Confirm save'}));await waitFor(()=>expect(api.mock.calls.find(c=>c[0]==='POST')?.[2]?.body).toEqual({confirmation:'save-properties',version:properties.version,changes:{'max-players':'20'}}));
});
it('running server can request scoped player command but configuration fields stay disabled',async()=>{
 vi.spyOn(transport,'request').mockImplementation(async(_method,path)=>path.endsWith('/properties')?properties:{whitelist:[{name:'Player'}],banned:[],operators:[]} as never);
 const command=vi.fn();render(<SmpManagementPanel backend="https://api.example.test" status="online" pending={false} refresh={0} onCommand={command}/>);
 await screen.findByText('Player');fireEvent.change(screen.getByRole('textbox',{name:'Player name'}),{target:{value:'Player'}});fireEvent.click(screen.getByRole('button',{name:'ban'}));expect(command).toHaveBeenCalledWith('ban Player');
 fireEvent.click(screen.getByRole('button',{name:'Server properties'}));expect((await screen.findByRole('spinbutton',{name:/Player limit/}) as HTMLInputElement).disabled).toBe(true);
});
