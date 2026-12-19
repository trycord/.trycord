import { assertChunk } from '../../../../../backend/src/services/activities/voxels/chunks.mjs';
import { copyBorders, type MeshInput, type MeshRequest, type MeshResponse, type MeshResult } from './protocol';

type Job = MeshRequest & {
  resolve: (value: MeshResult | null) => void;
  reject: (error: Error) => void;
  stale: boolean;
};

type MeshWorkerPort = Pick<Worker, 'onmessage' | 'onmessageerror' | 'onerror' | 'terminate'> & {
  postMessage(message: MeshRequest, transfer: Transferable[]): void;
};
const keyOf = (coord: MeshInput['coord']) => coord.join(':');

/** One queue per world. At most one job is posted and maxQueued are staged.
 * Replacing/cancelling a job resolves its promise with null, never a stale mesh.
 * An already-running mesh runs to completion in the worker, then is discarded.
 */
export class VoxelMeshQueue {
  private nextId = 0;
  private running: Job | null = null;
  private readonly pending = new Map<string, Job>();
  private closed: Error | null = null;
  private readonly maxQueued: number;
  private readonly worker: MeshWorkerPort;

  constructor(
    maxQueued = 24,
    create: () => MeshWorkerPort = () => new Worker(new URL('./voxel.worker.ts', import.meta.url), { type: 'module' }),
  ) {
    if (!Number.isInteger(maxQueued) || maxQueued < 1 || maxQueued > 64) throw new RangeError('Queue limit must be 1–64');
    this.maxQueued = maxQueued;
    this.worker = create();
    this.worker.onmessage = ({ data }: MessageEvent<MeshResponse>) => this.finish(data);
    this.worker.onmessageerror = () => this.shutdown(new Error('Could not decode voxel worker response'));
    this.worker.onerror = () => this.shutdown(new Error('Voxel worker stopped unexpectedly'));
  }

  async request(input: MeshInput): Promise<MeshResult | null> {
    if (this.closed) throw this.closed;
    if (input.coord.length !== 3 || [...input.coord].some(n => !Number.isSafeInteger(n) || Math.abs(n) > 999_999)) {
      throw new RangeError('Expected bounded integer chunk coordinates');
    }
    const key = keyOf(input.coord);
    if (!this.pending.has(key) && this.running && this.pending.size >= this.maxQueued) {
      throw new RangeError('Voxel mesh queue is full');
    }
    const coord = [...input.coord] as MeshInput['coord'];
    const borders = copyBorders(input.borders);
    let snapshot: MeshInput = { ...input, coord, borders };
    if (input.source === 'cells') {
      assertChunk(input.cells);
      snapshot = { source: 'cells', coord, borders, cells: new Uint16Array(input.cells) };
    }
    this.cancel(coord);
    return new Promise((resolve, reject) => {
      this.pending.set(key, { id: ++this.nextId, input: snapshot, resolve, reject, stale: false });
      this.pump();
    });
  }

  cancel(coord: MeshInput['coord']): void {
    const key = keyOf(coord);
    const queued = this.pending.get(key);
    if (queued) {
      this.pending.delete(key);
      queued.resolve(null);
    }
    if (this.running && keyOf(this.running.input.coord) === key) {
      this.running.stale = true;
      this.running.resolve(null);
    }
  }

  dispose(): void { this.shutdown(new Error('Voxel mesh queue was disposed')); }

  private pump(): void {
    if (this.closed || this.running) return;
    const next = this.pending.entries().next();
    if (next.done) return;
    const [key, job] = next.value;
    this.pending.delete(key);
    this.running = job;
    const { id, input } = job;
    const transfer: Transferable[] = Object.values(input.borders ?? {}).map(plane => plane.buffer as ArrayBuffer);
    if (input.source === 'cells') transfer.push(input.cells.buffer as ArrayBuffer);
    try {
      this.worker.postMessage({ id, input } satisfies MeshRequest, transfer);
    } catch (error) {
      this.shutdown(error instanceof Error ? error : new Error('Could not post voxel mesh job'));
    }
  }

  private finish(data: MeshResponse): void {
    const job = this.running;
    if (!job || data.id !== job.id) return;
    this.running = null;
    if (!job.stale) {
      if ('result' in data) job.resolve(data.result);
      else job.reject(new Error(data.error));
    }
    this.pump();
  }

  private shutdown(error: Error): void {
    if (this.closed) return;
    this.closed = error;
    this.worker.terminate();
    this.worker.onmessage = this.worker.onmessageerror = this.worker.onerror = null;
    this.running?.reject(error);
    this.running = null;
    for (const job of this.pending.values()) job.reject(error);
    this.pending.clear();
  }
}
