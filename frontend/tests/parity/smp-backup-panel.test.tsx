// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import * as transport from '../../src/platform/api';
import {SmpBackupPanel} from '../../src/screens/SmpBackupPanel';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const state={backups:[],job:null,status:'stopped',maxArchiveBytes:256*1024**2};
it('stopped server backup requires explicit confirmation',async()=>{
 const api=vi.spyOn(transport,'request').mockImplementation(async(method)=>method==='POST'?{job:{status:'running'}}:state as never);
 render(<SmpBackupPanel backend="https://api.example.test" status="stopped" pending={false}/>);
 await screen.findByText('No archives yet.');fireEvent.click(screen.getByRole('button',{name:'Create world backup'}));expect(api.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Confirm backup'}));await waitFor(()=>expect(api.mock.calls.find(c=>c[0]==='POST')?.[2]?.body).toEqual({confirmation:'create-world-backup'}));
});
it('running server cannot create backup',async()=>{
 vi.spyOn(transport,'request').mockResolvedValue({...state,status:'online'});render(<SmpBackupPanel backend="https://api.example.test" status="online" pending={false}/>);
 await screen.findByText('No archives yet.');expect((screen.getByRole('button',{name:'Create world backup'}) as HTMLButtonElement).disabled).toBe(true);
});
