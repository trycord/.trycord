import { paintSceneFallback } from './clientSceneFallback';
import type { SceneCamera, SceneFace, SceneFillLight } from './clientSceneTypes';
import { disposeRelayWorld, paintRelayWorld } from './relayWebGL';

// Keep the existing GPU implementation behind this world-only boundary.
// Activities that draw an extra game-specific pass still own it themselves.
export function paintClientWorld(ctx: CanvasRenderingContext2D, camera: SceneCamera, scene: SceneFace[], actors: SceneFace[], fog: string, detail: number, width: number, height: number, light?: SceneFillLight) {
  if (!paintRelayWorld(ctx, camera, scene, actors, fog, detail, width, height, undefined, light)) {
    paintSceneFallback(ctx, camera, scene, actors, width, height, light);
  }
}

export function disposeClientWorld(canvas: HTMLCanvasElement) {
  disposeRelayWorld(canvas);
}

export function onClientWorldLost(canvas: HTMLCanvasElement, repaint: () => void) {
  canvas.addEventListener('aetherworldcontextlost', repaint);
  return () => canvas.removeEventListener('aetherworldcontextlost', repaint);
}
