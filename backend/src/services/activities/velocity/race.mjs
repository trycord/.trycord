/**
 * Velocity's fictional, closed-circuit arcade simulation. Coordinates use
 * millimetres, headings use 256 steps per turn, and each call advances
 * exactly one 50 ms tick. No wall clock, I/O, or render-engine dependency.
 */
export const RACE_VERSION = 1;
export const TICK_MS = 50;
export const RACE_LIMITS = Object.freeze({ maxLaps: 8, maxRivals: 5, maxTicks: 14400, runOffTicks: 24, resetCooldownTicks: 60 });

const freeze = value => {
  for (const part of Object.values(value)) if (part && typeof part === 'object' && !Object.isFrozen(part)) freeze(part);
  return Object.freeze(value);
};
export const CARS = freeze({
  cinder: { name: 'Cinder', maxSpeed: 1370, drive: 37, brake: 87, grip: 61, turn: 8 },
  finch: { name: 'Finch', maxSpeed: 1160, drive: 46, brake: 99, grip: 83, turn: 11 },
  vector: { name: 'Vector', maxSpeed: 1260, drive: 42, brake: 92, grip: 72, turn: 9 },
});
const CAR_IDS = Object.keys(CARS);

// Quarter-circle fixed-point direction table. Interpolation yields 256
// headings without platform-dependent trigonometry.
const QUARTER = [0, 200, 392, 569, 724, 851, 946, 1004, 1024];
const directionTable = Array.from({ length: 256 }, (_, heading) => {
  const sin = position => {
    const quadrant = Math.floor(position / 64) & 3;
    const within = position & 63;
    const index = quadrant & 1 ? 64 - within : within;
    const chunk = index >> 3;
    const tail = index & 7;
    const value = tail ? Math.round((QUARTER[chunk] * (8 - tail) + QUARTER[chunk + 1] * tail) / 8) : QUARTER[chunk];
    return quadrant >= 2 && value ? -value : value;
  };
  return [sin(heading + 64), sin(heading)];
});
const clamp = (number, low, high) => Math.max(low, Math.min(high, number));
const q = (value, units, scale = 1024) => Math.trunc(value * units / scale);
const square = value => value * value;
const headingOffset = (to, from) => ((to - from + 128) & 255) - 128;
const directionLengths2 = directionTable.map(([x,z]) => square(x) + square(z));
function headingOf(x, z) {
  const scale = Math.max(Math.abs(x), Math.abs(z), 1);
  // Normalize to 64 to keep cross-multiplied squared dots inside JavaScript's
  // exact integer range. The fixed-Q vector comparison avoids square roots.
  const aimX = q(x, 64, scale), aimZ = q(z, 64, scale);
  let best = 0, highestDot2 = 0, bestLength2 = 1;
  for (let heading = 0; heading < 256; heading++) {
    const [dx,dz] = directionTable[heading];
    const dot = dx * aimX + dz * aimZ;
    const length2 = directionLengths2[heading];
    if (dot > 0 && square(dot) * bestLength2 > highestDot2 * length2) {
      best = heading; highestDot2 = square(dot); bestLength2 = length2;
    }
  }
  return best;
}
function segmentLength(dx,dz) {
  // Correct the estimate before deterministic nearest-integer rounding.
  const squared = square(dx) + square(dz);
  let lower = Math.floor(Math.sqrt(squared));
  while (square(lower + 1) <= squared) lower++;
  while (square(lower) > squared) lower--;
  return squared - square(lower) > lower ? lower + 1 : lower;
}

function circuit(id, name, halfWidth, points) {
  const markers = points.map(([x,z,name]) => ({ x: x * 1000, z: z * 1000, name }));
  let offset = 0;
  const segments = markers.map((point, index) => {
    const next = markers[(index + 1) % markers.length];
    const dx = next.x - point.x, dz = next.z - point.z, length = segmentLength(dx,dz);
    const segment = { from: index, to: (index + 1) % markers.length, dx, dz, length, offset };
    offset += length;
    return segment;
  });
  const gates = markers.map((point, id) => {
    const before = segments[(id - 1 + markers.length) % markers.length], after = segments[id];
    const tangentX = q(before.dx, 1024, before.length) + q(after.dx, 1024, after.length);
    const tangentZ = q(before.dz, 1024, before.length) + q(after.dz, 1024, after.length);
    const len = segmentLength(tangentX,tangentZ);
    return { ...point, id, tangentX: q(tangentX,1024,len), tangentZ: q(tangentZ,1024,len) };
  });
  return freeze({ id, name, halfWidth, length: offset, gates, segments });
}
const TRACK = circuit('meridian-loop', 'Meridian Loop', 10500, [
    [-68, 58, 'Start / Finish'], [54, 58, 'Quarry Straight'], [86, 40, 'Signal Rise'],
    [101, 12, 'Signal Tower'], [98, -23, 'Blue Approach'], [73, -49, 'Blue Gate'],
    [35, -55, 'The Split'], [18, -31, 'Inner S-Bend'], [-14, -28, 'Lattice Bend'],
    [-31, -55, 'Fringe Gate'], [-68, -60, 'Western Causeway'], [-99, -46, 'Quarry West'],
    [-112, -17, 'West Turn'], [-104, 24, 'Outer Sweep'], [-92, 48, 'Home Sweep'],
  ]);
const BREAKWATER = circuit('breakwater-run', 'Breakwater Run', 12500, [
  [39, -57, 'Start / Finish'], [20, 42, 'North Pier'], [-11, 64, 'Harbour Sweep'],
  [-52, 67, 'Cargo Straight'], [-85, 49, 'Container Bend'], [-96, 17, 'West Quay'],
  [-78, -13, 'Warehouse Gate'], [-49, -19, 'Loading Apron'], [-26, -48, 'Floodgate'],
  [-36, -74, 'Sea Wall'], [-16, -99, 'Lighthouse Bend'], [16, -100, 'South Pier'],
  [41, -80, 'Breakwater Turn'],
]);
export const TRACKS = freeze({ [TRACK.id]: TRACK, [BREAKWATER.id]: BREAKWATER });

const own = (value, key) => typeof key === 'string' && Object.hasOwn(value, key);
const reject = code => ({ ok: false, code });
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const ZERO = Object.freeze({ throttle: 0, steer: 0, brake: 0, recover: false });

function placeCar(track, id, car, seat) {
  const start = track.gates[0];
  const front = track.segments[0];
  const heading = headingOf(front.dx, front.dz);
  const [dx,dz] = directionTable[heading];
  const behind = Math.floor(seat / 2) * 3600 + 4800;
  const lateral = seat % 2 ? 2700 : -2700;
  return {
    id, car, ai: seat !== 0,
    x: start.x - q(behind,dx) - q(lateral,dz),
    z: start.z - q(behind,dz) + q(lateral,dx),
    heading, velocityX: 0, velocityZ: 0, speed: 0,
    laps: 0, nextGate: 1, passedGates: 0, finishTick: null, finishRank: null,
    offTrack: false, offTrackTicks: 0, recoveries: 0, lastRecovery: -RACE_LIMITS.resetCooldownTicks,
  };
}

export function createRace({ car = 'vector', laps = 3, rivals = 3, track = TRACK.id } = {}) {
  if (!own(CARS, car)) throw new RangeError('Unknown Velocity vehicle.');
  if (!own(TRACKS, track)) throw new RangeError('Unknown Velocity circuit.');
  if (!Number.isInteger(laps) || laps < 1 || laps > RACE_LIMITS.maxLaps) throw new RangeError('Velocity supports one to eight laps.');
  if (!Number.isInteger(rivals) || rivals < 0 || rivals > RACE_LIMITS.maxRivals) throw new RangeError('Velocity supports up to five rivals.');
  const drivers = [placeCar(TRACKS[track], 'player', car, 0), ...Array.from({ length: rivals }, (_, index) =>
    placeCar(TRACKS[track], 'rival-' + (index + 1), CAR_IDS[index % CAR_IDS.length], index + 1))];
  return { version: RACE_VERSION, track, targetLaps: laps, tick: 0, cars: drivers, phase: 'racing', notices: [] };
}

function controls(value) {
  if (!isObject(value) || Object.keys(value).some(key => !own(ZERO, key))) return null;
  const { throttle = 0, steer = 0, brake = 0, recover = false } = value;
  if (!Number.isInteger(throttle) || throttle < 0 || throttle > 100 || !Number.isInteger(brake) || brake < 0 || brake > 100
    || !Number.isInteger(steer) || steer < -100 || steer > 100 || typeof recover !== 'boolean') return null;
  return { throttle, steer, brake, recover };
}

function projection(track, segment, point) {
  const start = track.gates[segment.from];
  const px = point.x - start.x, pz = point.z - start.z;
  const part = clamp(Math.trunc((px * segment.dx + pz * segment.dz) * 1024 / (square(segment.dx) + square(segment.dz))), 0, 1024);
  return { part, distance2: square(px - q(segment.dx,part)) + square(pz - q(segment.dz,part)) };
}
function onRoad(track, point) {
  const maxDistance2 = square(track.halfWidth);
  return track.segments.some(segment => projection(track,segment,point).distance2 <= maxDistance2);
}
function rankProgress(car, track) {
  // Project only onto the last legally passed gate's segment; taking a short
  // line elsewhere in the scene does not grant standings progress.
  const previous = (car.nextGate - 1 + track.gates.length) % track.gates.length;
  const segment = track.segments[previous];
  return car.laps * track.length + segment.offset + q(segment.length, projection(track,segment,car).part);
}

function aiInput(car, track) {
  const next = track.gates[car.nextGate];
  const following = track.gates[(car.nextGate + 1) % track.gates.length];
  const headingToGate = headingOf(next.x - car.x, next.z - car.z);
  const leaving = headingOf(following.x - next.x, following.z - next.z);
  const distance2 = square(next.x - car.x) + square(next.z - car.z);
  const look = distance2 < square(11500) ? 3200 : 0;
  const ax = next.x + q(directionTable[leaving][0],look), az = next.z + q(directionTable[leaving][1],look);
  const heading = headingOf(ax - car.x, az - car.z);
  const delta = headingOffset(heading,car.heading);
  const bend = Math.abs(headingOffset(leaving,headingToGate));
  const slowing = (distance2 < square(18000) && bend > 23) || Math.abs(delta) > 24;
  const targetSpeed = slowing ? (Math.abs(delta) > 48 ? 440 : 700) : CARS[car.car].maxSpeed - 65;
  return {
    throttle: car.speed < targetSpeed ? 100 : 5,
    brake: car.speed > targetSpeed + 100 ? 70 : 0,
    steer: clamp(delta * 12,-100,100),
    recover: false,
  };
}

function crossGate(track, gate, before, after) {
  const dx = before.x - gate.x, dz = before.z - gate.z;
  const nx = after.x - gate.x, nz = after.z - gate.z;
  const a = dx * gate.tangentX + dz * gate.tangentZ;
  const b = nx * gate.tangentX + nz * gate.tangentZ;
  if (a >= 0 || b < 0 || a === b) return null;
  const fraction = Math.trunc(-a * 1024 / (b - a));
  const intersectionX = dx + q(after.x - before.x,fraction);
  const intersectionZ = dz + q(after.z - before.z,fraction);
  const sideways = Math.abs(-intersectionX * gate.tangentZ + intersectionZ * gate.tangentX);
  return sideways <= track.halfWidth * 1024 ? fraction : null;
}

function recoverCar(car, track, tick) {
  const from = (car.nextGate - 1 + track.gates.length) % track.gates.length;
  const gate = track.gates[from], segment = track.segments[from];
  return {
    ...car,
    x: gate.x + q(segment.dx,1400,segment.length),
    z: gate.z + q(segment.dz,1400,segment.length),
    heading: headingOf(segment.dx,segment.dz),
    velocityX: 0, velocityZ: 0, speed: 0,
    offTrack: false, offTrackTicks: 0,
    recoveries: car.recoveries + 1, lastRecovery: tick,
  };
}

function drive(car, action, track, tick, targetLaps) {
  if (car.finishTick !== null) return { car, notice: null };
  if (action.recover && tick - car.lastRecovery >= RACE_LIMITS.resetCooldownTicks) {
    return { car: recoverCar(car,track,tick), notice: 'manualRecovery' };
  }

  const model = CARS[car.car];
  const traction = car.offTrack ? 46 : model.grip;
  const maxSpeed = car.offTrack ? 535 : model.maxSpeed;
  const heading = (car.heading + Math.trunc(action.steer * model.turn * clamp(car.speed,115,600) / 60000)) & 255;
  const drivePower = q(model.drive, action.throttle, 100);
  const braking = q(model.brake, action.brake, 100);
  const drag = car.speed === 0 ? 0 : car.offTrack ? 12 + Math.trunc(car.speed / 60) : 2 + Math.trunc(car.speed / 210);
  const requested = Math.max(0,car.speed + drivePower - braking - drag);
  // Run-off reduces speed progressively rather than teleporting it down to a cap.
  const speed = requested > maxSpeed ? Math.max(maxSpeed,requested - 45) : requested;
  const [cos,sin] = directionTable[heading];
  const velocityX = q(car.velocityX,100 - traction,100) + q(q(cos,speed),traction,100);
  const velocityZ = q(car.velocityZ,100 - traction,100) + q(q(sin,speed),traction,100);
  const place = { x: car.x + velocityX, z: car.z + velocityZ };
  const offTrack = !onRoad(track,place);
  const offTrackTicks = offTrack ? car.offTrackTicks + 1 : 0;
  const result = { ...car, ...place, velocityX, velocityZ, heading, speed, offTrack, offTrackTicks };
  if (offTrackTicks >= RACE_LIMITS.runOffTicks) return { car: recoverCar(result,track,tick), notice: 'runOffRecovery' };

  let notice = null;
  const crossing = offTrack ? null : crossGate(track, track.gates[car.nextGate], car, result);
  if (crossing !== null) {
    result.passedGates++;
    result.nextGate = (car.nextGate + 1) % track.gates.length;
    notice = 'checkpoint';
    if (car.nextGate === 0) {
      result.laps++;
      notice = 'lap';
      if (result.laps === targetLaps) {
        result.finishTick = tick;
        result.speed = result.velocityX = result.velocityZ = 0;
        notice = 'finish';
      }
    }
  }
  return { car: result, notice, crossing };
}

export function advanceRace(state, input = ZERO) {
  if (state.phase !== 'racing') return reject('RACE_COMPLETE');
  const action = controls(input);
  if (!action) return reject('INVALID_INPUT');
  const tick = state.tick + 1;
  const track = TRACKS[state.track];
  const notices = [];
  let previousFinishes = state.cars.filter(car => car.finishTick !== null).length;
  const results = state.cars.map(car => drive(car, car.ai ? aiInput(car, track) : action, track, tick, state.targetLaps));
  const arrivals = results.filter(result => result.notice === 'finish').sort((a,b) => a.crossing - b.crossing);
  for (const result of arrivals) result.car.finishRank = ++previousFinishes;
  const cars = results.map(result => {
    const { car, notice } = result;
    if (notice) notices.push({ type: notice, carId: car.id, tick, laps: car.laps, nextGate: car.nextGate });
    return car;
  });
  const phase = previousFinishes === cars.length || tick >= RACE_LIMITS.maxTicks ? 'finished' : 'racing';
  return { ok: true, state: { ...state, tick, phase, cars, notices } };
}

export function projectRace(state) {
  const track = TRACKS[state.track];
  const standings = state.cars.map(driver => ({ ...driver, progress: rankProgress(driver, track) }))
    .sort((a,b) => (a.finishRank ?? Infinity) - (b.finishRank ?? Infinity) || b.progress - a.progress)
    .map((driver,index) => ({
      ...driver, rank: index + 1, speedMmPerSecond: driver.speed * (1000 / TICK_MS),
      finishMs: driver.finishTick !== null ? driver.finishTick * TICK_MS : null,
      didNotFinish: state.phase === 'finished' && driver.finishTick === null,
    }));
  return {
    version: state.version, track, phase: state.phase, elapsedMs: state.tick * TICK_MS, targetLaps: state.targetLaps,
    standings, notices: state.notices.map(entry => ({ ...entry })),
  };
}
