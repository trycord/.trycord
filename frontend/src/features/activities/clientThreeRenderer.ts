import type { Camera, Scene } from 'three';

type Backend = 'webgpu' | 'webgl2';
type BrowserGPU = {
  requestAdapter(options: { powerPreference: 'low-power'; featureLevel?: 'compatibility' }):
    Promise<{ requestDevice(): Promise<{ destroy(): void }> } | null>;
};
type Options = {
  backend?: 'auto' | 'webgl2';
  signal?: AbortSignal;
  maxPixelRatio?: number;
  /** Called after a replacement canvas is mounted, including WebGL-to-WebGL recovery. */
  onBackendChange?: (backend: Backend) => void;
  onError?: (error: unknown) => void;
};
type Active = {
  backend: Backend;
  canvas: HTMLCanvasElement;
  setDrawingBufferSize(width: number, height: number, pixelRatio: number): void;
  render(scene: Scene, camera: Camera): void;
  dispose(): void;
};
export type AetherThreeRenderer = {
  readonly backend: Backend;
  readonly canvas: HTMLCanvasElement;
  resize(width: number, height: number, pixelRatio?: number): void;
  render(scene: Scene, camera: Camera): void;
  dispose(): void;
};

/** A first-party 3D viewport. Three is loaded only after a browser asks to open it. */
export async function openAetherThreeRenderer(container: HTMLElement, options: Options = {}): Promise<AetherThreeRenderer> {
  const doc = container.ownerDocument, win = doc.defaultView;
  if (!win) throw new Error('Aether requires a browser viewport');
  const browser = win;
  const signal = options.signal;
  const abortError = () => signal?.reason ?? new DOMException('Aether renderer closed', 'AbortError');
  signal?.throwIfAborted();
  const cap = Number.isFinite(options.maxPixelRatio) ? Math.min(2, Math.max(.5, options.maxPixelRatio!)) : 1.75;
  let active: Active | undefined;
  let width = 1, height = 1, pixelRatio = 1, disposed = false, recovering = false, webglRetries = 0, failed = false;
  const rememberCanvas = () => {
    const canvas = doc.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
    return canvas;
  };
  const disposeActive = (entry: Active | undefined) => {
    if (!entry) return;
    try { entry.dispose(); }
    finally { entry.canvas.remove(); }
  };
  async function webgl(): Promise<Active> {
    const { WebGLRenderer } = await import('three');
    if (disposed || signal?.aborted) throw abortError();
    const canvas = rememberCanvas();
    const context = canvas.getContext('webgl2', { alpha: false, antialias: true, depth: true });
    if (!context) throw new Error('This device could not open a WebGL 2 viewport');
    let renderer: InstanceType<typeof WebGLRenderer>;
    try { renderer = new WebGLRenderer({ canvas, context }); }
    catch (error) { context.getExtension('WEBGL_lose_context')?.loseContext(); throw error; }
    const entry: Active = {
      backend: 'webgl2', canvas, setDrawingBufferSize: renderer.setDrawingBufferSize.bind(renderer),
      render: renderer.render.bind(renderer),
      dispose() {
        canvas.removeEventListener('webglcontextlost', onLost);
        renderer.dispose(); renderer.forceContextLoss();
      },
    };
    function onLost(event: Event) {
      event.preventDefault();
      if (disposed || failed || recovering || active !== entry) return;
      if (webglRetries++ === 0) void recover(entry);
      else fail(new Error('Aether WebGL context was lost again after recovery'));
    }
    canvas.addEventListener('webglcontextlost', onLost);
    return entry;
  }
  async function webgpu(isAbandoned: () => boolean, registerCleanup: (cleanup: () => void) => void): Promise<Active> {
    const check = () => { if (disposed || signal?.aborted || isAbandoned()) throw abortError(); };
    const { WebGPURenderer } = await import('three/webgpu');
    check();
    const canvas = rememberCanvas();
    const gpu = (browser.navigator as Navigator & { gpu: BrowserGPU }).gpu;
    let adapter = await gpu.requestAdapter({ powerPreference: 'low-power' });
    check();
    if (!adapter) adapter = await gpu.requestAdapter({ powerPreference: 'low-power', featureLevel: 'compatibility' });
    check();
    if (!adapter) throw new Error('Aether could not open a WebGPU adapter');
    const device = await adapter.requestDevice();
    try { check(); } catch (error) { device.destroy(); throw error; }
    let renderer: InstanceType<typeof WebGPURenderer>;
    try { renderer = new WebGPURenderer({ canvas, antialias: true, device }); }
    catch (error) { device.destroy(); throw error; }
    let released = false, deviceDestroyed = false;
    const destroyDevice = () => {
      if (!deviceDestroyed) { deviceDestroyed = true; device.destroy(); }
    };
    const dispose = () => {
      if (released) return;
      released = true;
      // Three can wait for init() before disposing; the device is ours.
      void Promise.resolve(renderer.dispose()).catch(() => undefined).finally(destroyDevice);
    };
    registerCleanup(() => { dispose(); destroyDevice(); });
    try {
      await renderer.init();
      check();
      if (!('isWebGPUBackend' in renderer.backend) || !renderer.backend.isWebGPUBackend) {
        throw new Error('Aether could not initialize WebGPU');
      }
    } catch (error) {
      dispose();
      throw error;
    }
    const result: Active = {
      backend: 'webgpu', canvas, setDrawingBufferSize: renderer.setDrawingBufferSize.bind(renderer),
      render: renderer.render.bind(renderer), dispose,
    };
    renderer.onDeviceLost = () => {
      if (!disposed && !failed && !recovering && active === result) void recover(result);
    };
    return result;
  }
  function fit(entry: Active) {
    // Limit pixel dimensions including tall/high-DPR displays; do not change simulation or CSS sizing.
    const ratio = Math.min(cap, pixelRatio, 4096 / width, 4096 / height, Math.sqrt(8_388_608 / (width * height)));
    // Separate ratio and size writes resize at the old dimensions first, which
    // can temporarily exceed the pixel budget during a viewport transition.
    entry.setDrawingBufferSize(width, height, ratio);
  }
  function mount(entry: Active) {
    try {
      fit(entry);
      container.appendChild(entry.canvas);
    } catch (error) {
      disposeActive(entry);
      throw error;
    }
    const prior = active;
    active = entry;
    disposeActive(prior);
  }
  function fail(error: unknown) {
    if (disposed || failed) return;
    failed = true;
    options.onError?.(error);
  }
  async function recover(previous: Active) {
    recovering = true;
    try {
      const replacement = await webgl();
      if (disposed || signal?.aborted || active !== previous) disposeActive(replacement);
      else {
        mount(replacement);
        recovering = false;
        options.onBackendChange?.('webgl2');
      }
    } catch (error) {
      fail(error);
    } finally { recovering = false; }
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    signal?.removeEventListener('abort', dispose);
    disposeActive(active);
    active = undefined;
  }
  signal?.addEventListener('abort', dispose, { once: true });
  const initialize = async () => {
    let candidate: Active | undefined;
    if (options.backend !== 'webgl2' && 'gpu' in browser.navigator && browser.navigator.gpu && browser.isSecureContext) {
      // A stalled adapter/device/driver must not strand the game on its loading screen.
      let abandoned = false, timer: number | undefined, cleanup: (() => void) | undefined;
      let cancel: (() => void) | undefined;
      try {
        candidate = await Promise.race([
          webgpu(() => abandoned, disposeGPU => { cleanup = disposeGPU; }),
          new Promise<never>((_, reject) => {
            cancel = () => reject(abortError());
            signal?.addEventListener('abort', cancel, { once: true });
            timer = browser.setTimeout(() => reject(new Error('Aether WebGPU startup exceeded 3 seconds')), 3000);
          }),
        ]);
      } catch (error) {
        abandoned = true;
        cleanup?.();
        if (disposed || signal?.aborted) throw error;
      } finally {
        if (timer !== undefined) browser.clearTimeout(timer);
        if (cancel) signal?.removeEventListener('abort', cancel);
      }
    }
    candidate ??= await webgl();
    if (disposed || signal?.aborted) {
      disposeActive(candidate);
      throw abortError();
    }
    mount(candidate);
  };
  // Return promptly when an Activity closes, including while a device request is pending.
  let rejectAbort: (() => void) | undefined;
  try {
    await Promise.race([
      initialize(),
      new Promise<never>((_, reject) => {
        rejectAbort = () => reject(abortError());
        signal?.addEventListener('abort', rejectAbort, { once: true });
      }),
    ]);
  } catch (error) {
    dispose();
    throw error;
  } finally { if (rejectAbort) signal?.removeEventListener('abort', rejectAbort); }

  return {
    get backend() { if (!active) throw abortError(); return active.backend; },
    get canvas() { if (!active) throw abortError(); return active.canvas; },
    resize(w, h, ratio = browser.devicePixelRatio || 1) {
      if (!active || !Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) return;
      const nextWidth = Math.min(8192, Math.round(w)), nextHeight = Math.min(8192, Math.round(h));
      const nextRatio = Number.isFinite(ratio) ? Math.max(.5, Math.min(cap, ratio)) : 1;
      if (width === nextWidth && height === nextHeight && pixelRatio === nextRatio) return;
      width = nextWidth; height = nextHeight; pixelRatio = nextRatio;
      if (!recovering && !failed) fit(active);
    },
    render(scene, camera) { if (active && !recovering && !failed) active.render(scene, camera); },
    dispose,
  };
}
