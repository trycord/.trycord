/** Browser-only byte loading. Rendering code owns decoding and GPU lifetime. */
export type AssetSpec = Readonly<{ path: string; maxBytes: number }>;
const relativeAsset = /^(?:[a-zA-Z0-9][a-zA-Z0-9_-]*\/)*[a-zA-Z0-9][a-zA-Z0-9_.-]*\.[a-zA-Z0-9]+$/;

export function createClientAssets(base: URL, manifest: Readonly<Record<string, AssetSpec>>, transport: typeof fetch = fetch) {
  const root = new URL(base);
  if (typeof location !== "undefined" && root.origin !== location.origin) throw new TypeError("Assets must be same-origin");
  if (!/^https?:$/.test(root.protocol) || root.username || root.password || root.search || root.hash || !root.pathname.endsWith('/')) {
    throw new TypeError('Expected an HTTP asset directory');
  }
  const specs = new Map<string, { url: string; maxBytes: number }>();
  for (const [id, { path, maxBytes }] of Object.entries(manifest)) {
    if (!relativeAsset.test(path) || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 32 * 1024 * 1024) {
      throw new TypeError('Invalid asset manifest entry: ' + id);
    }
    specs.set(id, { url: new URL(path, root).href, maxBytes });
  }
  type Entry = { refs: number; controller: AbortController; promise: Promise<Blob> };
  const entries = new Map<string, Entry>();
  let disposed = false;

  async function load(spec: { url: string; maxBytes: number }, signal: AbortSignal) {
    const response = await transport(spec.url, { signal, redirect: 'error', credentials: 'same-origin' });
    if (!response.ok || !response.body) throw new Error('Asset response unavailable');
    const reader = response.body.getReader();
    const parts: BlobPart[] = [];
    let size = 0, finished = false;
    try {
      if (Number(response.headers.get('content-length')) > spec.maxBytes) throw new Error('Asset exceeds byte budget');
      for (;;) {
        const { done, value } = await reader.read();
        if (done) { finished = true; break; }
        size += value.byteLength;
        if (size > spec.maxBytes) throw new Error('Asset exceeds byte budget');
        parts.push(new Uint8Array(value));
      }
      return new Blob(parts, { type: response.headers.get('content-type') ?? '' });
    } finally {
      if (!finished) await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  return {
    acquire(id: string) {
      const spec = specs.get(id);
      if (!spec || disposed) throw new Error('Asset is not available');
      let entry = entries.get(id);
      if (!entry) {
        const controller = new AbortController();
        const current: Entry = { refs: 0, controller, promise: load(spec, controller.signal) };
        entries.set(id, current);
        void current.promise.catch(() => { if (entries.get(id) === current) entries.delete(id); });
        entry = current;
      }
      const held = entry;
      held.refs++;
      let released = false;
      return {
        ready: held.promise,
        release() {
          if (released) return;
          released = true;
          if (--held.refs === 0) {
            if (entries.get(id) === held) entries.delete(id);
            held.controller.abort();
          }
        },
      };
    },
    dispose() {
      disposed = true;
      for (const entry of entries.values()) entry.controller.abort();
      entries.clear();
    },
  };
}
