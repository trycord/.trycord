import { expect, test, vi } from 'vitest';
import { createClientAssets } from '../../src/features/activities/clientAssets';

const base = new URL('https://example.test/app/assets/');
const manifest = { poster: { path: 'aether/poster.webp', maxBytes: 4 } };
test('validates paths and budgets before any requests', () => {
  for (const path of ['../key.json', '//example.net/a.png', 'a/%2e%2e/key.json', 'a.png?token=1']) {
    expect(() => createClientAssets(base, { bad: { path, maxBytes: 4 } })).toThrow();
  }
  expect(() => createClientAssets(base, { bad: { path: 'a.png', maxBytes: Infinity } })).toThrow();
});
test('loads lazily and shares immutable bytes only while leased', async () => {
  const fetcher = vi.fn<typeof fetch>(async () => new Response('asset'.slice(0, 4)));
  const pool = createClientAssets(base, manifest, fetcher);
  expect(fetcher).not.toHaveBeenCalled();
  const a = pool.acquire('poster'), b = pool.acquire('poster');
  expect(a.ready).toBe(b.ready);
  expect(await a.ready.then(blob => blob.text())).toBe('asse');
  expect(fetcher).toHaveBeenCalledOnce();
  const init = fetcher.mock.calls[0]![1]!;
  expect(init.redirect).toBe('error');
  a.release(); a.release();
  expect(init.signal?.aborted).toBe(false);
  b.release();
  expect(init.signal?.aborted).toBe(true);
  await pool.acquire('poster').ready;
  expect(fetcher).toHaveBeenCalledTimes(2);
  pool.dispose();
  expect(() => pool.acquire('poster')).toThrow();
});
test('enforces stream limits without a content-length and permits retry', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('12345')).mockResolvedValueOnce(new Response('1234'));
  const pool = createClientAssets(base, manifest, fetcher);
  const a = pool.acquire('poster');
  await expect(a.ready).rejects.toThrow('byte budget');
  const b = pool.acquire('poster');
  a.release();
  expect(await b.ready.then(blob => blob.size)).toBe(4);
  pool.dispose();
  expect(fetcher.mock.calls[1]![1]?.signal?.aborted).toBe(true);
});
