const KEY = 'trycord.interfaceSounds.v1';
export type InterfaceTone = 'navigate' | 'control';
let context: AudioContext | undefined;
let last = -Infinity;

export function interfaceSoundsEnabled(): boolean {
  try { return localStorage.getItem(KEY) === 'on'; } catch { return false; }
}

export function setInterfaceSounds(enabled: boolean): boolean {
  try {
    localStorage.setItem(KEY, enabled ? 'on' : 'off');
    return true;
  } catch { return false; }
}

export function interfaceTone(event: MouseEvent, root: HTMLElement): InterfaceTone | null {
  if (!event.isTrusted || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
    || document.visibilityState !== 'visible' || !interfaceSoundsEnabled()
    || !(event.target instanceof Element) || !root.contains(event.target)) return null;
  const target = event.target.closest('a[href], button');
  if (!target || target.closest('[data-no-interface-sound]')) return null;
  if (target instanceof HTMLAnchorElement) {
    if (target.origin !== location.origin || target.hasAttribute('download')
      || (target.target && target.target !== '_self') || target.href === location.href) return null;
    return 'navigate';
  }
  if (target instanceof HTMLButtonElement && !target.disabled && target.getAttribute('aria-disabled') !== 'true'
    && target.matches('button[type="button"][aria-expanded],button[type="button"][aria-pressed]')) return 'control';
  return null;
}

function play(tone: InterfaceTone) {
  if (performance.now() - last < 100 || !interfaceSoundsEnabled() || document.visibilityState !== 'visible') return;
  last = performance.now();
  try {
    if (!window.AudioContext) return;
    const audio = context ??= new window.AudioContext();
    const start = () => {
      if (!interfaceSoundsEnabled() || document.visibilityState !== 'visible') return;
      const at = audio.currentTime;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(tone === 'navigate' ? 510 : 420, at);
      oscillator.frequency.exponentialRampToValueAtTime(tone === 'navigate' ? 685 : 475, at + .055);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(.025, at + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, at + .11);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(at);
      oscillator.stop(at + .115);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    };
    if (audio.state === 'running') start();
    else void audio.resume().then(start, () => {});
  } catch { /* Optional feedback never blocks the app. */ }
}

export function installInterfaceSounds(root: HTMLElement): () => void {
  // Capture before the activated button or anchor is removed by routing.
  const activate = (event: MouseEvent) => {
    const tone = interfaceTone(event, root);
    if (tone) play(tone);
  };
  root.addEventListener('click', activate, true);
  return () => root.removeEventListener('click', activate, true);
}
