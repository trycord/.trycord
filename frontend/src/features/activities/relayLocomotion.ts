export type Foot = Readonly<{ x: number; z: number; lift: number }>;
export type RelayPose = Readonly<{ left: Foot; right: Foot; crouch: number }>;
export type RelayGait = Readonly<{
  phase: number; blend: number; air: number; compression: number;
  x: number; z: number; airborne: boolean;
}>;
const cycle = Math.PI * 2;
const stepLength = .8;
const footReach = .255;
const home = { x: 0, z: 0, lift: 0 };
export const neutralRelayPose: RelayPose = { left: home, right: home, crouch: 0 };
export const initialRelayGait: RelayGait = {
  phase: 0, blend: 0, air: 0, compression: 0, x: 0, z: 0, airborne: false,
};

export function advanceRelayGait(previous: RelayGait, dx: number, dz: number, yaw: number,
  seconds: number, airborne: boolean, reset = false) {
  const distance = Math.hypot(dx, dz);
  if (reset || !Number.isFinite(distance) || !Number.isFinite(yaw) || !Number.isFinite(seconds)) {
    return { gait: initialRelayGait, pose: neutralRelayPose, planted: false, landed: false };
  }
  const dt = Math.max(0, Math.min(.05, seconds));
  const landed = previous.airborne && !airborne;
  const moving = dt > 0 && distance > .0001;
  const smooth = 1 - Math.exp(-dt * 13);
  const desired = airborne || !moving ? 0 : Math.min(1, distance / dt / 2.2);
  const blend = previous.blend + (desired - previous.blend) * smooth;
  const air = previous.air + (Number(airborne) - previous.air) * smooth;
  const compression = landed ? .072 : previous.compression * Math.exp(-dt * 14);
  const rawPhase = previous.phase + (!airborne && moving ? Math.min(distance, .28) / stepLength * Math.PI : 0);
  const phase = rawPhase % cycle;
  const planted = !airborne && !landed && blend > .28 &&
    Math.floor(rawPhase / Math.PI) !== Math.floor(previous.phase / Math.PI);
  const x = moving ? (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / distance : previous.x;
  const z = moving ? (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / distance : previous.z;
  const sx = previous.x + (x - previous.x) * smooth;
  const sz = previous.z + (z - previous.z) * smooth;
  function foot(offset: number, side: number): Foot {
    const t = (phase + offset) % cycle / Math.PI;
    const planted = t < 1;
    const sweep = planted ? 1 - 2 * t : -Math.cos((t - 1) * Math.PI);
    const reach = sweep * footReach * blend * (1 - air);
    return {
      x: sx * reach + side * air * .018,
      z: sz * reach + air * (side < 0 ? .08 : -.07),
      lift: (planted ? 0 : Math.sin((t - 1) * Math.PI) * .115 * blend * (1 - air)) + air * (side < 0 ? .13 : .055),
    };
  }
  const gait = { phase, blend, air, compression, x: sx, z: sz, airborne };
  return { gait, pose: { left: foot(0, -1), right: foot(Math.PI, 1),
    crouch: compression + Math.sin(phase) ** 2 * blend * .016 }, planted, landed };
}

// Cosmetic, opposite-arm swing driven by the existing distance-based gait.
// The lead (right) forearm stays closer to its ready pose.
export function relayArmSwing(pose: RelayPose, side: number) {
  const opposite = side < 0 ? pose.right : pose.left;
  const swing = opposite.z * (side < 0 ? .70 : .44);
  return {elbow: -.04 + swing, hand: (side < 0 ? .142 : .176) + swing * 1.33};
}
