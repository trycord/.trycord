export const pitchLimit = 1.15;
export const eyeHeight = 62;

export function makeBody(x, y) {
  return { x, y, lift: 0, vx: 0, vy: 0, vz: 0 };
}

// Floor coordinates are in arena units; lift is vertical. The small fixed
// maximum step keeps wall contact and jumps consistent when frames arrive late.
export function moveBody(body, seconds, x, y, jump, open) {
  if (!Number.isFinite(seconds) || seconds <= 0) return;
  const span = Math.min(seconds, .15);
  const steps = Math.ceil(span / (1 / 120));
  const dt = span / steps;
  const intent = Math.hypot(x,y);
  const mag = Math.max(1,intent);
  for (let i = 0; i < steps; i++) {
    const grounded = body.lift === 0;
    if (i === 0 && jump && grounded) body.vz = 155;
    const airborne = !grounded || body.vz > 0;
    const acceleration = airborne ? (intent > 0 ? 2.4 : 0) : 15;
    const drag = airborne ? .45 : intent > 0 ? 1 : 17;
    const blend = 1 - Math.exp(-acceleration * dt);
    const decay = Math.exp(-drag * dt);
    body.vx = (body.vx * (1-blend) + x/mag * 176 * blend) * decay;
    body.vy = (body.vy * (1-blend) + y/mag * 176 * blend) * decay;
    const nx = body.x + body.vx * dt, ny = body.y + body.vy * dt;
    if (open(nx, body.y)) body.x = nx;
    else body.vx = 0;
    if (open(body.x, ny)) body.y = ny;
    else body.vy = 0;
    if (airborne) {
      body.vz -= 450 * dt;
      body.lift = Math.max(0, body.lift + body.vz * dt);
      if (body.lift === 0) body.vz = 0;
    }
  }
}

export function sight(yaw, pitch) {
  const horizontal = Math.cos(pitch);
  return [Math.cos(yaw)*horizontal, Math.sin(yaw)*horizontal, Math.sin(pitch)];
}
