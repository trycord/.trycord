// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
const api=vi.hoisted(()=>({request:vi.fn()}));
vi.mock('../../src/platform/api',()=>api);
import { AdminBackendRestart } from '../../src/screens/AdminBackendRestart';
afterEach(()=>{cleanup();api.request.mockReset();});
it('only explicit confirmation posts the process-bound nonce, and accepted action cannot be repeated',async()=>{
  api.request.mockResolvedValueOnce({available:true,pending:false,supervisor:'pm2',nonce:'process-token'});
  api.request.mockResolvedValueOnce({available:true,pending:true,supervisor:'pm2',nonce:null});
  const view=render(<AdminBackendRestart/>);const restart=await view.findByRole('button',{name:'Restart backend'});
  await waitFor(()=>expect((restart as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(restart);let modal=await view.findByRole('dialog');
  expect(api.request).toHaveBeenCalledTimes(1);fireEvent.click(within(modal).getByRole('button',{name:'Cancel'}));
  expect(api.request).toHaveBeenCalledTimes(1);fireEvent.click(restart);modal=await view.findByRole('dialog');
  fireEvent.click(within(modal).getByRole('button',{name:'Confirm backend restart'}));
  await view.findByText(/Restart requested/);
  expect(api.request).toHaveBeenLastCalledWith('POST','/api/admin/diagnostics/restart',{body:{confirmation:'restart backend',nonce:'process-token'}});
  expect((restart as HTMLButtonElement).disabled).toBe(true);
});
it('host-disabled and unsaved controls do not submit',async()=>{
  api.request.mockResolvedValue({available:true,pending:false,supervisor:'pm2',nonce:'process-token'});
  const view=render(<AdminBackendRestart blocked/>);await view.findByText('Save or discard your pending settings edits first.');
  expect((view.getByRole('button',{name:'Restart backend'}) as HTMLButtonElement).disabled).toBe(true);
  view.rerender(<AdminBackendRestart blocked={false}/>);await waitFor(()=>expect((view.getByRole('button',{name:'Restart backend'}) as HTMLButtonElement).disabled).toBe(false));
});
it('uncertain response is clearly labeled, not retried',async()=>{
  api.request.mockResolvedValueOnce({available:true,pending:false,supervisor:'pm2',nonce:'process-token'});
  api.request.mockRejectedValueOnce(new Error('connection lost'));
  const view=render(<AdminBackendRestart/>);const restart=await view.findByRole('button',{name:'Restart backend'});
  await waitFor(()=>expect((restart as HTMLButtonElement).disabled).toBe(false));fireEvent.click(restart);
  fireEvent.click(within(await view.findByRole('dialog')).getByRole('button',{name:'Confirm backend restart'}));
  await view.findByText(/Restart could not be confirmed/);
  expect((restart as HTMLButtonElement).disabled).toBe(true);expect(api.request).toHaveBeenCalledTimes(2);
});
it('enables supported restarts from Maintenance with a real policy save and unlocks restart',async()=>{
  api.request.mockResolvedValueOnce({available:false,supported:true,enabled:false,pending:false,supervisor:'pm2',nonce:null});
  api.request.mockResolvedValueOnce({available:true,supported:true,enabled:true,pending:false,supervisor:'pm2',nonce:'process-token'});
  const view=render(<AdminBackendRestart/>);
  const control=await view.findByRole('switch',{name:'Enable supervised restarts'});
  expect(view.queryByRole('button',{name:'Restart backend'})).toBeNull();
  fireEvent.click(control);
  await view.findByRole('button',{name:'Restart backend'});
  expect(api.request).toHaveBeenLastCalledWith('PUT','/api/admin/diagnostics/restart/policy',{body:{enabled:true}});
  expect(control.getAttribute('aria-checked')).toBe('true');
});
