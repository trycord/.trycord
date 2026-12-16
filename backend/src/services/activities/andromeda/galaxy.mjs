/**
 * Deterministic Andromeda universe layout. No clocks, devices, I/O, or saved
 * state: a seed and options can be replayed by the authority and a browser
 * worker. Coordinates and distance comparisons use integer arithmetic so
 * generation does not depend on a host's trigonometric implementation.
 */
export const GALAXY_VERSION = 1;
export const GALAXY_SHAPES = Object.freeze(['spiral', 'barred-spiral', 'elliptical', 'ring', 'irregular', 'clusters']);
export const GALAXY_LIMITS = Object.freeze({
  minSystems: 16,
  maxSystems: 384,
  defaultSystems: 96,
  extent: 5000,
  minimumSeparation: 110,
  maxSeedLength: 64,
});

// One turn at 32 angular steps, fixed-point scale 1024.
const UNIT = [
  [1024, 0], [1004, 200], [946, 392], [851, 569], [724, 724], [569, 851], [392, 946], [200, 1004],
  [0, 1024], [-200, 1004], [-392, 946], [-569, 851], [-724, 724], [-851, 569], [-946, 392], [-1004, 200],
  [-1024, 0], [-1004, -200], [-946, -392], [-851, -569], [-724, -724], [-569, -851], [-392, -946], [-200, -1004],
  [0, -1024], [200, -1004], [392, -946], [569, -851], [724, -724], [851, -569], [946, -392], [1004, -200],
];
const MIN_GAP2 = GALAXY_LIMITS.minimumSeparation * GALAXY_LIMITS.minimumSeparation;

function input(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('Expected galaxy options.');
  const { seed, shape = 'spiral', systemCount = GALAXY_LIMITS.defaultSystems } = options;
  // Accept printable ASCII phrases as well as a compact uint32, with an
  // explicit namespace in the hash for phrases.
  const textSeed = typeof seed === 'string' && seed.length <= GALAXY_LIMITS.maxSeedLength
    && seed.trim().length > 0 && !/[^ -~]/.test(seed);
  if (!textSeed && (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)) {
    throw new RangeError('Galaxy seed must be a uint32 or a non-blank printable ASCII phrase of 1–64 characters.');
  }
  if (!GALAXY_SHAPES.includes(shape)) throw new RangeError('Unknown galaxy shape.');
  if (!Number.isInteger(systemCount) || systemCount < GALAXY_LIMITS.minSystems || systemCount > GALAXY_LIMITS.maxSystems) {
    throw new RangeError('Galaxy system count must be an integer from 16 to 384.');
  }
  return { seed: seed === 0 ? 0 : seed, shape, systemCount };
}

function randomFrom(seed) {
  let state = 0x811c9dc5;
  const key = typeof seed === 'number' ? 'n:' + seed : 's:' + seed;
  for (let i = 0; i < key.length; i++) state = Math.imul(state ^ key.charCodeAt(i), 0x01000193);
  return limit => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) % limit;
  };
}

function squareDistance(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function scale(value, amount, unit = 1024) {
  // Adding a positive offset before floor is deliberate, and yields +0 instead
  // of -0 in the serialized state.
  return Math.floor((value * amount + unit / 2) / unit);
}

function site(random, shape) {
  const offset = n => random(2 * n + 1) - n;
  let bearing, radius, spread;
  if (shape === 'spiral') {
    radius = 480 + random(3800);
    bearing = 8 * random(4) + Math.floor(radius / 235) + offset(1);
    spread = 245;
  } else if (shape === 'barred-spiral') {
    // A dense straight bar joins two winding arms. A fixed half-turn at
    // each end keeps opposite starting regions comparable.
    if (random(5) < 2) {
      return { x: offset(2220), y: offset(430) + offset(175) };
    }
    radius = 1510 + random(2790);
    bearing = 16 * random(2) + Math.floor((radius - 1510) / 280) + offset(1);
    spread = 370;
  } else if (shape === 'irregular') {
    // Unequal tidal lobes instead of a symmetrical disc: the main cloud,
    // a diffuse satellite, and a narrow, curved connecting stream.
    const region = random(10);
    if (region < 6) {
      const px = offset(2460);
      return { x: px - 680, y: offset(1610) + Math.floor(px / 3) - 320 };
    }
    if (region < 8) return { x: 2650 + offset(1170), y: 1890 + offset(940) };
    const k = random(1024);
    return { x: 560 + scale(k, 3430) + offset(270),
      y: -1060 + scale(k, 3320) + offset(345) };
  } else if (shape === 'ring') {
    radius = 2500 + random(1730);
    bearing = random(32);
    spread = 210;
  } else if (shape === 'clusters') {
    const [cx, cy] = UNIT[8 * random(4) + 4];
    // Multiple overdensities with lower-density interstitial systems.
    if (random(7) !== 0) {
      return { x: scale(cx, 3050) + offset(1390), y: scale(cy, 3050) + offset(1390) };
    }
    radius = 320 + random(3650);
    bearing = random(32);
    spread = 285;
  } else {
    radius = Math.max(random(4100), random(4100));
    bearing = random(32);
    spread = 235;
  }
  const [cos, sin] = UNIT[bearing & 31];
  const x = scale(cos, radius) + offset(spread);
  const y = scale(sin, radius) + offset(spread);
  return { x, y: shape === 'elliptical' ? scale(y, 62, 100) : y };
}

function placeSystems(random, shape, count) {
  const { extent, minimumSeparation } = GALAXY_LIMITS;
  const systems = [];
  const bins = new Map();
  function add(candidate) {
    const col = Math.floor(candidate.x / minimumSeparation);
    const row = Math.floor(candidate.y / minimumSeparation);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const neighbours = bins.get((col + dx) + ':' + (row + dy));
        if (neighbours?.some(system => squareDistance(system, candidate) < MIN_GAP2)) return false;
      }
    }
    const system = { id: systems.length, ...candidate };
    const key = col + ':' + row;
    const bucket = bins.get(key);
    if (bucket) bucket.push(system);
    else bins.set(key, [system]);
    systems.push(system);
    return true;
  }
  for (let attempt = 0; attempt < count * 48 && systems.length < count; attempt++) add(site(random, shape));
  // Finite deterministic escape hatch. A 192-unit lattice has more than
  // enough free cells after blocking all neighbours of every accepted site,
  // so even pathological draws cannot hang generation or truncate the count.
  const fallbackStart = -extent + minimumSeparation;
  for (let y = fallbackStart; y <= -fallbackStart && systems.length < count; y += 192) {
    for (let x = fallbackStart; x <= -fallbackStart && systems.length < count; x += 192) add({ x, y });
  }
  return systems;
}

function connect(systems) {
  const count = systems.length;
  const visited = new Uint8Array(count);
  const distances = new Uint32Array(count).fill(0xffffffff);
  const parents = new Int16Array(count).fill(-1);
  const degrees = new Uint8Array(count);
  const lanes = [];
  const seen = new Set();
  function add(a, b) {
    const from = Math.min(a, b), to = Math.max(a, b);
    const key = from * count + to;
    if (seen.has(key)) return false;
    seen.add(key);
    lanes.push({ from, to });
    degrees[from]++;
    degrees[to]++;
    return true;
  }

  // Prim's minimum spanning tree first: every site is reachable, including
  // distant cluster outliers. Iterating ascending IDs resolves equal costs.
  distances[0] = 0;
  for (let step = 0; step < count; step++) {
    let pick = -1;
    for (let i = 0; i < count; i++) {
      if (!visited[i] && (pick === -1 || distances[i] < distances[pick])) pick = i;
    }
    visited[pick] = 1;
    if (parents[pick] !== -1) add(pick, parents[pick]);
    for (let i = 0; i < count; i++) {
      if (visited[i]) continue;
      const distance2 = squareDistance(systems[pick], systems[i]);
      if (distance2 < distances[i]) {
        distances[i] = distance2;
        parents[i] = pick;
      }
    }
  }

  // Add local route alternatives without turning the galaxy into a dense
  // graph. Skip long detours and don't make existing hubs more crowded.
  const extraLimit = Math.floor(count / 2);
  let extras = 0;
  for (const system of systems) {
    if (degrees[system.id] >= 5 || extras >= extraLimit) continue;
    let best = -1, bestDistance2 = 1200 * 1200;
    for (const other of systems) {
      if (other.id === system.id || degrees[other.id] >= 5
        || seen.has(Math.min(system.id, other.id) * count + Math.max(system.id, other.id))) continue;
      const distance2 = squareDistance(system, other);
      if (distance2 < bestDistance2) { best = other.id; bestDistance2 = distance2; }
    }
    if (best !== -1 && add(system.id, best)) extras++;
  }

  return lanes.sort((a, b) => a.from - b.from || a.to - b.to);
}

export function generateGalaxy(options) {
  const { seed, shape, systemCount } = input(options);
  const random = randomFrom(seed);
  const systems = placeSystems(random, shape, systemCount);
  return { version: GALAXY_VERSION, seed, shape, systemCount, systems, lanes: connect(systems) };
}
