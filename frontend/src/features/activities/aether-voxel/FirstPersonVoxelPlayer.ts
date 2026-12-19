import type { VoxelPoint } from '../../../../../backend/src/services/activities/voxels/query.mjs';

export const EYE = 1.62;
const HEIGHT = 1.78;
const RADIUS = .29;
const EPS = .00001;
const HALF_PI = Math.PI / 2;

export class FirstPersonVoxelPlayer {
  yaw = 0;
  pitch = -.12;
  grounded = false;
  private vertical = 0;
  constructor(public feet: VoxelPoint, private readonly solid: (x: number, y: number, z: number) => boolean) {}

  get eye(): VoxelPoint { return [this.feet[0], this.feet[1] + EYE, this.feet[2]]; }
  get direction(): VoxelPoint {
    const horizontal = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * horizontal, Math.sin(this.pitch), -Math.cos(this.yaw) * horizontal];
  }
  look(yaw: number, pitch: number) {
    this.yaw = (this.yaw + yaw) % (Math.PI * 2);
    this.pitch = Math.max(-HALF_PI + .003, Math.min(HALF_PI - .003, this.pitch + pitch));
  }

  overlaps([x, y, z]: VoxelPoint) {
    const [a, b, c] = this.feet;
    return a + RADIUS > x + EPS && a - RADIUS < x + 1 - EPS
      && b + HEIGHT > y + EPS && b < y + 1 - EPS
      && c + RADIUS > z + EPS && c - RADIUS < z + 1 - EPS;
  }

  jump() {
    if (this.grounded) { this.vertical = 8.5; this.grounded = false; }
  }

  /** Substeps keep movement smaller than a voxel even after a frame hitch. */
  step(seconds: number, side: number, forward: number) {
    const length = Math.max(1, Math.hypot(side, forward));
    const dx = (side * Math.cos(this.yaw) + forward * Math.sin(this.yaw)) / length * 4.5;
    const dz = (side * Math.sin(this.yaw) - forward * Math.cos(this.yaw)) / length * 4.5;
    let remaining = Math.min(.09, seconds);
    while (remaining > EPS) {
      const dt = Math.min(.015, remaining);
      remaining -= dt;
      this.moveAxis(0, dx * dt);
      this.moveAxis(2, dz * dt);
      this.vertical = Math.max(-18, this.vertical - 24 * dt);
      if (this.moveAxis(1, this.vertical * dt)) this.grounded = false;
      else {
        this.grounded = this.vertical < 0;
        this.vertical = 0;
      }
    }
  }

  private moveAxis(axis: 0 | 1 | 2, delta: number) {
    if (!delta) return true;
    const old = this.feet[axis];
    const place = (part: number) => { this.feet[axis] = old + delta * part; };
    place(1);
    if (!this.collides()) return true;
    // Keep feet at the actual contact plane instead of hovering by up to one substep.
    let clear = 0, blocked = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (clear + blocked) / 2;
      place(mid);
      if (this.collides()) blocked = mid;
      else clear = mid;
    }
    place(clear);
    return false;
  }

  private collides() {
    const [x, y, z] = this.feet;
    for (let j = Math.floor(y + EPS); j <= Math.floor(y + HEIGHT - EPS); j++) {
      for (let i = Math.floor(x - RADIUS + EPS); i <= Math.floor(x + RADIUS - EPS); i++) {
        for (let k = Math.floor(z - RADIUS + EPS); k <= Math.floor(z + RADIUS - EPS); k++) {
          if (this.solid(i, j, k)) return true;
        }
      }
    }
    return false;
  }
}
