// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { Scene, PerspectiveCamera } from 'three';
import { openAetherThreeRenderer } from '../../src/features/activities/clientThreeRenderer';
import { mountClientSpaceRenderer } from '../../src/features/activities/clientSpaceRenderer';

const fake = vi.hoisted(() => ({ draw: vi.fn(), size: vi.fn(), dispose: vi.fn(), lose: vi.fn() }));
vi.mock('three', async (original) => {
  const actual = await original<typeof import('three')>();
  return { ...actual, WebGLRenderer: class {
    render = fake.draw;
    setDrawingBufferSize = fake.size;
    dispose = fake.dispose;
    forceContextLoss = fake.lose;
  } };
});

const loss = (canvas: HTMLCanvasElement) => {
  const event = new Event('webglcontextlost', { cancelable: true });
  canvas.dispatchEvent(event);
  return event.defaultPrevented;
};
function setup() {
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
  context.mockReturnValue({} as ReturnType<HTMLCanvasElement['getContext']>);
  const view = document.createElement('div');
  view.getBoundingClientRect = () => DOMRect.fromRect({ width: 610, height: 330 });
  document.body.append(view);
  return { view, context };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

it('replaces a lost WebGL canvas once, keeping the scene and latest viewport size', async () => {
  const { view } = setup();
  const onBackendChange = vi.fn(), onError = vi.fn();
  const host = await openAetherThreeRenderer(view, { backend: 'webgl2', onBackendChange, onError });
  host.resize(400, 180);
  const old = host.canvas, scene = new Scene(), camera = new PerspectiveCamera();
  host.render(scene, camera);
  expect(loss(old)).toBe(true);
  host.resize(610, 330);
  await vi.waitFor(() => expect(host.canvas).not.toBe(old));
  expect(view.querySelectorAll('canvas')).toHaveLength(1);
  expect(fake.size).toHaveBeenLastCalledWith(610, 330, 1);
  expect(onBackendChange).toHaveBeenCalledWith('webgl2');
  host.render(scene, camera);
  expect(fake.draw).toHaveBeenLastCalledWith(scene, camera);
  expect(loss(host.canvas)).toBe(true);
  expect(onError).toHaveBeenCalledTimes(1);
  expect(fake.draw).toHaveBeenCalledTimes(2);
  host.render(scene, camera);
  expect(fake.draw).toHaveBeenCalledTimes(2);
  host.dispose();
  expect(view.querySelector('canvas')).toBeNull();
});

it('does not remount after the activity closes during recovery', async () => {
  const { view } = setup();
  const abort = new AbortController();
  const onBackendChange = vi.fn(), onError = vi.fn();
  const host = await openAetherThreeRenderer(view, { backend: 'webgl2', signal: abort.signal, onBackendChange, onError });
  loss(host.canvas);
  abort.abort();
  await new Promise(resolve => setTimeout(resolve, 20));
  expect(view.querySelector('canvas')).toBeNull();
  expect(onBackendChange).not.toHaveBeenCalled();
  expect(onError).not.toHaveBeenCalled();
});

it('keeps the Andromeda scene mounted after the first loss and uses its unavailable state if replacement fails', async () => {
  const open = async () => {
    const { view, context } = setup();
    const onUnavailable = vi.fn();
    const activity = await mountClientSpaceRenderer(view, { signal: new AbortController().signal, onPick: vi.fn(), onUnavailable });
    activity.setScene({ mode: 'galaxy', extent: 40, objects: [], links: [], selected: null });
    await vi.waitFor(() => expect(view.dataset.renderer).toBe('webgl2'));
    return { view, activity, onUnavailable, context };
  };
  const { view, activity, onUnavailable } = await open();
  const old = view.querySelector('canvas')!;
  loss(old);
  await vi.waitFor(() => expect(view.querySelector('canvas')).not.toBe(old));
  expect(view.dataset.renderer).toBe('webgl2');
  expect(onUnavailable).not.toHaveBeenCalled();
  activity.dispose();

  const second = await open();
  second.context.mockReturnValue(null);
  loss(second.view.querySelector('canvas')!);
  await vi.waitFor(() => expect(second.onUnavailable).toHaveBeenCalledTimes(1));
  expect(second.view.querySelector('canvas')).toBeNull();
  expect(second.view.dataset.renderer).toBeUndefined();
});

const gpuRenderer = vi.hoisted(() => ({ init: vi.fn(), dispose: vi.fn(), size: vi.fn() }));
vi.mock('three/webgpu', () => ({
  WebGPURenderer: class {
    backend = { isWebGPUBackend: true };
    init = gpuRenderer.init;
    dispose = gpuRenderer.dispose;
    setDrawingBufferSize = gpuRenderer.size;
    render() {}
  },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function setupGPU(requestDevice: () => Promise<{ destroy(): void }>) {
  const request = vi.fn().mockResolvedValue({ requestDevice });
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'gpu', { configurable: true, value: { requestAdapter: request } });
  return request;
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'gpu');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('falls back to WebGL after stalled GPU device allocation and destroys a late device', async () => {
  const { view } = setup();
  const slow = deferred<{ destroy(): void }>();
  const requestDevice = vi.fn(() => slow.promise);
  setupGPU(requestDevice);
  const startup = openAetherThreeRenderer(view);
  await vi.waitFor(() => expect(requestDevice).toHaveBeenCalled());
  const host = await startup;
  expect(host.backend).toBe('webgl2');
  const late = { destroy: vi.fn() };
  slow.resolve(late);
  await vi.waitFor(() => expect(late.destroy).toHaveBeenCalledTimes(1));
  expect(view.querySelectorAll('canvas')).toHaveLength(1);
  host.dispose();
}, 7000);

it('destroys a GPU device during stalled initialization immediately on exit', async () => {
  const { view } = setup();
  const abort = new AbortController();
  const device = { destroy: vi.fn() };
  const slow = deferred<void>();
  setupGPU(async () => device);
  gpuRenderer.init.mockReturnValue(slow.promise);
  const startup = openAetherThreeRenderer(view, { signal: abort.signal });
  await vi.waitFor(() => expect(gpuRenderer.init).toHaveBeenCalled());
  abort.abort();
  await expect(startup).rejects.toMatchObject({ name: 'AbortError' });
  expect(device.destroy).toHaveBeenCalledTimes(1);
  slow.resolve();
  await new Promise(resolve => setTimeout(resolve, 10));
  expect(device.destroy).toHaveBeenCalledTimes(1);
  expect(view.querySelector('canvas')).toBeNull();
});

it('commits each budgeted drawing-buffer resize as one operation on both backends', async () => {
  for (const backend of ['webgl2', 'auto'] as const) {
    const { view } = setup();
    gpuRenderer.init.mockResolvedValue(undefined);
    setupGPU(async () => ({ destroy: vi.fn() }));
    const host = await openAetherThreeRenderer(view, { backend, maxPixelRatio: 2 });
    const resize = backend === 'webgl2' ? fake.size : gpuRenderer.size;
    resize.mockClear();

    // A compact HiDPI viewport follows a large lower-DPR viewport.
    host.resize(8192, 4096, 1);
    host.resize(240, 120, 2);
    host.resize(240, 120, 2);
    expect(resize.mock.calls).toEqual([[8192, 4096, .5], [240, 120, 2]]);
    expect(host.canvas.style.width).toBe('100%');
    expect(host.canvas.style.height).toBe('100%');
    host.dispose();
  }
});
