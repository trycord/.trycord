import { expect, it, vi } from 'vitest';
import { createClientRiggedAssets } from '../../src/features/activities/clientRiggedAssets';

function fixture() {
  const json = JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{name:'fixture'}],buffers:[{byteLength:4}]});
  const body = new TextEncoder().encode(json.padEnd(Math.ceil(json.length/4)*4,' '));
  const result = new ArrayBuffer(32+body.length), view = new DataView(result);
  [0x46546c67,2,result.byteLength,body.length,0x4e4f534a].forEach((value,i)=>view.setUint32(i*4,value,true));
  new Uint8Array(result).set(body,20);
  view.setUint32(20+body.length,4,true);
  view.setUint32(24+body.length,0x004e4942,true);
  return result;
}
const create = (transport:typeof fetch) => createClientRiggedAssets(new URL('https://assets.test/'), {
  fixture:{path:'fixture.glb',maxBytes:4096},
},transport);

it('retires all failed leases and allows a fresh attempt without manual release',async()=>{
  const transport=vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(new Uint8Array(16)))
    .mockResolvedValueOnce(new Response(fixture()));
  const pool=create(transport);
  const a=pool.acquire('fixture'),b=pool.acquire('fixture');
  const results=await Promise.allSettled([a.ready,b.ready]);
  expect(results.map(r=>r.status)).toEqual(['rejected','rejected']);
  expect(transport).toHaveBeenCalledTimes(1);
  const c=pool.acquire('fixture');
  const rig=await c.ready;
  expect(rig.scene.children[0]?.name).toBe('fixture');
  a.release();b.release();
  expect((await pool.acquire('fixture').ready).scene).not.toBe(rig.scene);
  expect(transport).toHaveBeenCalledTimes(2);
  pool.dispose();
});

it('cancels a released lease without poisoning another lease of the same model',async()=>{
  const transport=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(fixture()));
  const pool=create(transport);
  const a=pool.acquire('fixture'),b=pool.acquire('fixture');
  a.release();
  await expect(a.ready).rejects.toMatchObject({name:'AbortError'});
  expect((await b.ready).scene.children[0]?.name).toBe('fixture');
  expect(transport).toHaveBeenCalledTimes(1);
  pool.dispose();
});
