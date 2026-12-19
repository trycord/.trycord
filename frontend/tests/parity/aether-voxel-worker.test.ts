import { describe, expect, it, vi } from 'vitest';
import { VoxelMeshQueue } from '../../src/features/activities/aether-voxel/VoxelMeshQueue';
import type { MeshRequest } from '../../src/features/activities/aether-voxel/protocol';

function fakeWorker() {
  const postMessage = vi.fn<(request: MeshRequest, transfer: Transferable[]) => void>();
  return {
    onmessage: null as Worker['onmessage'],
    onmessageerror: null as Worker['onmessageerror'],
    onerror: null as Worker['onerror'],
    postMessage, terminate: vi.fn(),
  };
}
const terrain = (x: number) => ({ source: 'terrain' as const, seed: 1, coord: [x, 0, 0] as const });

describe('bounded Aether voxel worker queue', () => {
  it('does not post pending jobs until the live id returns, and ignores stale ids', async () => {
    const worker = fakeWorker();
    const queue = new VoxelMeshQueue(1, () => worker);
    const one = queue.request(terrain(1));
    const two = queue.request(terrain(2));
    await expect(queue.request(terrain(3))).rejects.toThrow('queue is full');
    worker.onmessage?.call(worker as unknown as Worker, new MessageEvent('message', { data: { id: 700, error: 'wrong id' } }));
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    queue.cancel([1, 0, 0]);
    await expect(one).resolves.toBeNull();
    worker.onmessage?.call(worker as unknown as Worker, new MessageEvent('message', { data: { id: 1, error: 'discarded' } }));
    expect(worker.postMessage).toHaveBeenCalledTimes(2);
    const rejects = expect(two).rejects.toThrow('expected worker error');
    worker.onmessage?.call(worker as unknown as Worker, new MessageEvent('message', { data: { id: 2, error: 'expected worker error' } }));
    await rejects;
    queue.dispose();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });

  it('rejects all outstanding and future jobs when the worker fails', async () => {
    const worker = fakeWorker();
    const queue = new VoxelMeshQueue(2, () => worker);
    const jobs = [queue.request(terrain(0)), queue.request(terrain(1))].map(job =>
      expect(job).rejects.toThrow('Could not decode voxel worker response'));
    worker.onmessageerror?.call(worker as unknown as Worker, new MessageEvent('messageerror'));
    await Promise.all(jobs);
    await expect(queue.request(terrain(2))).rejects.toThrow('Could not decode voxel worker response');
    queue.dispose();
    expect(worker.terminate).toHaveBeenCalledTimes(1);
  });
});
