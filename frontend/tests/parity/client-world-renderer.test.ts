import { beforeEach, expect, test, vi } from 'vitest';
import { disposeClientWorld, paintClientWorld } from '../../src/features/activities/clientWorldRenderer';

const adapters = vi.hoisted(() => ({ gpu: vi.fn(), software: vi.fn(), dispose: vi.fn() }));
vi.mock('../../src/features/activities/relayWebGL', () => ({ paintRelayWorld: adapters.gpu, disposeRelayWorld: adapters.dispose }));
vi.mock('../../src/features/activities/clientSceneFallback', () => ({ paintSceneFallback: adapters.software }));

beforeEach(() => vi.resetAllMocks());

const ctx = {} as CanvasRenderingContext2D;
const camera = { player: { x: 0, y: 1, z: 2 }, yaw: .2, pitch: .4 };
const draw = () => paintClientWorld(ctx, camera, [], [], '#778899', 2, 640, 360);

test('world-only adapter preserves GPU scene parameters and skips Canvas on success', () => {
  adapters.gpu.mockReturnValue({});
  draw();
  expect(adapters.gpu).toHaveBeenCalledExactlyOnceWith(ctx, camera, [], [], '#778899', 2, 640, 360);
  expect(adapters.software).not.toHaveBeenCalled();
});

test('unsupported WebGL uses the unchanged software path and centralizes disposal', () => {
  adapters.gpu.mockReturnValue(false);
  draw();
  expect(adapters.software).toHaveBeenCalledExactlyOnceWith(ctx, camera, [], [], 640, 360);
  const surface = {} as HTMLCanvasElement;
  disposeClientWorld(surface);
  expect(adapters.dispose).toHaveBeenCalledExactlyOnceWith(surface);
});
