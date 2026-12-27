// @vitest-environment jsdom
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import * as transport from '../../src/platform/api';
import {HostFileManager} from '../../src/screens/HostFileManager';
afterEach(()=>{cleanup();vi.restoreAllMocks();});
const root={id:'wiki',label:'Wiki',mode:'write',kind:'wiki',allowHtml:true},file={path:'index.html',text:'<h1>Wiki</h1>',textual:true,editable:true,writable:true,version:'a'.repeat(64),size:13};
it('host file manager browses approved root and saves confirmed version only',async()=>{
 const api=vi.spyOn(transport,'request').mockImplementation(async(method,path)=>method==='POST'?{version:'b'.repeat(64)}:path.endsWith('/roots')?{roots:[root]}:path.includes('/list?')?{root,entries:[{name:'index.html',kind:'file',size:13}],path:'',truncated:false}:file as never);
 render(<HostFileManager backend="https://api.example.test"/>);
 fireEvent.click(await screen.findByRole('button',{name:/index.html/}));
 const input=await screen.findByRole('textbox',{name:'Edit index.html'});fireEvent.change(input,{target:{value:'<h1>New</h1>'}});
 fireEvent.click(screen.getByRole('button',{name:'Save file'}));expect(api.mock.calls.filter(c=>c[0]==='POST')).toHaveLength(0);
 fireEvent.click(screen.getByRole('button',{name:'Confirm save'}));await waitFor(()=>expect(api.mock.calls.find(c=>c[0]==='POST')?.[2]?.body).toEqual({root:'wiki',path:'index.html',text:'<h1>New</h1>',version:file.version,confirmation:'save-file'}));
});
it('read-only root and preview do not expose write operations',async()=>{
 const locked={...root,mode:'read'};vi.spyOn(transport,'request').mockImplementation(async(_method,path)=>path.endsWith('/roots')?{roots:[locked]}:path.includes('/list?')?{root:locked,entries:[{name:'index.html',kind:'file'}],path:'',truncated:false}:{...file,editable:false,writable:false} as never);
 render(<HostFileManager backend="https://api.example.test"/>);
 fireEvent.click(await screen.findByRole('button',{name:/index.html/}));expect((await screen.findByRole('textbox',{name:'Edit index.html'}) as HTMLTextAreaElement).readOnly).toBe(true);
 expect(screen.queryByRole('button',{name:'Upload file'})).toBeNull();expect((screen.getByRole('button',{name:'Delete file'}) as HTMLButtonElement).disabled).toBe(true);
});
