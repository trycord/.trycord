import { DirectionalLight, Vector3, type Scene } from 'three';

export type AetherKeyShadowProfile = 'off' | 'medium' | 'high' | 'ultra';
type Point = readonly [number, number, number];
export type AetherKeyLightOptions = Readonly<{
  direction: Point;
  center?: Point;
  radius?: number;
  color?: number;
  intensity?: number;
  /** Static maps redraw only after markDirty, retarget or a renderer replacement. */
  update?: 'dynamic' | 'static';
}>;
export type AetherKeyShadowStatus = Readonly<{
  mode: 'pcf' | 'unshadowed';
  reason?: 'profile' | 'backend' | 'capacity' | 'disposed';
  edge: number;
  /** Three allocates an RGBA8 color target and a 32-bit depth texture. */
  estimatedTargetBytes: number;
  worldUnitsPerTexel: number | null;
}>;
const profileEdges = { off: 0, medium: 512, high: 1024, ultra: 2048 } as const;

export function aetherKeyShadowEdge(profile: AetherKeyShadowProfile, textureLimit: number) {
  if (!Number.isFinite(textureLimit) || textureLimit < 256) return 0;
  let edge = profileEdges[profile] ?? 0;
  while (edge > textureLimit) edge /= 2;
  return edge;
}

function readPoint(point: Point) {
  if (point.length !== 3 || point.some(value => !Number.isFinite(value))) throw new RangeError('Invalid Aether key light point');
  return new Vector3(...point);
}

export function mountAetherKeyLight(scene: Scene, options: AetherKeyLightOptions, profile: AetherKeyShadowProfile) {
  const direction = readPoint(options.direction);
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length < 1e-4) throw new RangeError('Aether key light requires a direction');
  direction.divideScalar(length);
  const radius = options.radius ?? 16;
  if (!Number.isFinite(radius) || radius < 0.5 || radius > 256) throw new RangeError('Aether key light radius must be 0.5–256 world units');
  const intensity = options.intensity ?? 2;
  if (!Number.isFinite(intensity) || intensity < 0 || intensity > 16) throw new RangeError('Invalid Aether key light intensity');
  const light = new DirectionalLight(options.color ?? 0xffffff, intensity);
  const shadow = light.shadow;
  shadow.autoUpdate = options.update !== 'static';
  shadow.normalBias = 0.015;
  shadow.bias = -0.00015;
  shadow.camera.left = shadow.camera.bottom = -radius;
  shadow.camera.right = shadow.camera.top = radius;
  shadow.camera.near = radius * 0.25;
  shadow.camera.far = radius * 4;
  shadow.camera.updateProjectionMatrix();
  let disposed = false, edge = 0, webgl = false;
  function retarget(center: Point) {
    if (disposed) return;
    const origin = readPoint(center);
    light.target.position.copy(origin);
    light.position.copy(origin).addScaledVector(direction, radius * 2);
    shadow.needsUpdate = true;
  }
  retarget(options.center ?? [0, 0, 0]);
  scene.add(light, light.target);
  return {
    scene,
    get shadowing() { return !disposed && edge > 0; },
    retarget,
    markDirty() { if (!disposed) shadow.needsUpdate = true; },
    configure(textureLimit?: number) {
      if (disposed) return;
      webgl = textureLimit !== undefined;
      const next = aetherKeyShadowEdge(profile, textureLimit ?? 0);
      // A replacement context must render a static map again, even at the same size.
      shadow.map?.dispose();
      shadow.map = null;
      edge = next;
      light.castShadow = next > 0;
      if (next) shadow.mapSize.set(next, next);
      shadow.needsUpdate = true;
    },
    getStatus(): AetherKeyShadowStatus {
      const mode = !disposed && edge > 0 ? 'pcf' : 'unshadowed';
      const reason = disposed ? 'disposed' : profile === 'off' ? 'profile' : !webgl ? 'backend' : !edge ? 'capacity' : undefined;
      return { mode, reason, edge, estimatedTargetBytes: edge * edge * 8, worldUnitsPerTexel: edge ? 2 * radius / edge : null };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      edge = 0;
      light.removeFromParent();
      light.target.removeFromParent();
      light.dispose();
    },
  };
}

export type AetherKeyLight = Pick<ReturnType<typeof mountAetherKeyLight>, 'retarget' | 'markDirty' | 'getStatus' | 'dispose'>;
