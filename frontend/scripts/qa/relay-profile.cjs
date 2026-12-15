const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');

const round = value => Math.round(value * 100) / 100;
function distribution(samples) {
  const values = [...samples].sort((a, b) => a - b);
  const at = p => round(values[Math.floor((values.length - 1) * p)]);
  return { median: at(.5), p95: at(.95) };
}

async function samplePaint(page, durationMs) {
  return page.evaluate(duration => new Promise(resolve => {
    const canvas = document.querySelector('[data-game-viewport] canvas');
    const context = canvas?.getContext('2d');
    if (!context || document.visibilityState !== 'visible') throw Error('A visible game canvas is required.');
    const raf = window.requestAnimationFrame;
    const rect = context.fillRect;
    let drew = false, previous;
    const gaps = [], callbacks = [];
    context.fillRect = function (...args) { drew = true; return rect.apply(this, args); };
    window.requestAnimationFrame = function (callback) {
      return raf.call(window, ts => {
        drew = false;
        const start = performance.now();
        callback(ts);
        if (!drew) return;
        callbacks.push(performance.now() - start);
        if (previous !== undefined) gaps.push(ts - previous);
        previous = ts;
      });
    };
    setTimeout(() => {
      window.requestAnimationFrame = raf;
      context.fillRect = rect;
      resolve({ pixels: canvas.width * canvas.height, gaps, callbacks });
    }, duration);
  }), durationMs);
}

async function profileRelay(a, b) {
  const height = locator => locator.evaluate(canvas => canvas.height * canvas.width);
  const region = a.page.getByRole('region', { name: 'Relay · Signal Ring' });
  const canvas = region.locator('canvas');
  const durationMs = 4500;
  const samples = [];
  for (const preset of ['balanced', 'performance', 'performance', 'balanced']) {
    await region.getByRole('button', { name: 'Menu', exact: true }).click();
    await region.getByRole('button', { name: 'Settings', exact: true }).click();
    await region.getByRole('combobox', { name: 'Graphics' }).selectOption(preset);
    await region.getByRole('button', { name: 'Back', exact: true }).click();
    await region.getByRole('button', { name: 'Resume', exact: true }).click();
    const pixels = await height(canvas);
    assert.ok(preset === 'balanced' ? pixels > 220000 : pixels < 140000);
    await a.page.bringToFront();
    await a.page.waitForTimeout(600);
    const start = performance.now();
    const frames = await samplePaint(a.page, durationMs);
    const end = performance.now();
    assert.ok(frames.gaps.length > 30, 'sample contained too few game draws');
    const traffic = actor => {
      const current = actor.traffic.filter(message => message.at >= start && message.at < end);
      const group = direction => {
        const bytes = current.filter(item => item.direction === direction).map(item => item.bytes);
        assert.ok(bytes.length > 20, 'sample contained too few match updates');
        return { messages: bytes.length, messagesPerSecond: round(bytes.length / ((end - start) / 1000)),
          bytesPerSecond: round(bytes.reduce((sum, size) => sum + size, 0) / ((end - start) / 1000)),
          sizeBytes: distribution(bytes) };
      };
      return { snapshot: group('down'), input: group('up') };
    };
    samples.push({ preset, pixels: frames.pixels, frames: frames.callbacks.length, frameGapMs: distribution(frames.gaps),
      drawCallbackMs: distribution(frames.callbacks), clients: [traffic(a), traffic(b)] });
  }
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  console.log(JSON.stringify({ room: 'Signal Ring', durationMs, viewport: '1440x900', physics: a.frame.physics, samples }, null, 2));
}
module.exports = { profileRelay };
