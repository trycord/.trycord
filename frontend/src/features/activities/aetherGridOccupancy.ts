export type AetherGridCell = Readonly<{x: number; y: number; z: number}>;
export type AetherGridFace = 'x+' | 'x-' | 'y+' | 'y-' | 'z+' | 'z-';
export type AetherGridBasis = readonly [AetherGridCell, AetherGridCell, AetherGridCell];
export type AetherGridSocket = Readonly<{cell: AetherGridCell; face: AetherGridFace; channel: string}>;
export type AetherGridPart = Readonly<{
  id: string;
  anchor: AetherGridCell;
  basis: AetherGridBasis;
  cells: readonly AetherGridCell[];
  /** Omit for structural sockets on every exposed face; [] means none. */
  sockets?: readonly AetherGridSocket[];
}>;
export type AetherGridLimits = Readonly<{min: AetherGridCell; max: AetherGridCell; maxParts: number; maxCells: number}>;
export type AetherGrid = Readonly<{
  parts: readonly AetherGridPart[];
  cellCount: number;
  ownerAt: (cell: AetherGridCell) => string | undefined;
  cellsFor: (id: string) => readonly AetherGridCell[] | undefined;
  neighbors: (id: string) => readonly string[] | undefined;
  connectedTo: (id: string) => number;
}>;

const axes = ['x', 'y', 'z'] as const;
const isArray = (value: unknown): boolean => Array.isArray(value);
const faceVectors = {
  'x+': {x: 1, y: 0, z: 0}, 'x-': {x: -1, y: 0, z: 0},
  'y+': {x: 0, y: 1, z: 0}, 'y-': {x: 0, y: -1, z: 0},
  'z+': {x: 0, y: 0, z: 1}, 'z-': {x: 0, y: 0, z: -1},
} as const;
const faces = Object.keys(faceVectors) as AetherGridFace[];
const opposite = {'x+': 'x-', 'x-': 'x+', 'y+': 'y-', 'y-': 'y+', 'z+': 'z-', 'z-': 'z+'} as const;
const cellKey = ({x, y, z}: AetherGridCell) => `${x}:${y}:${z}`;
const validCell = (p: AetherGridCell) => !!p && axes.every(axis => Number.isSafeInteger(p[axis]));
const add = (a: AetherGridCell, b: AetherGridCell): AetherGridCell =>
  ({x: a.x + b.x, y: a.y + b.y, z: a.z + b.z});
const dot = (a: AetherGridCell, b: AetherGridCell) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: AetherGridCell, b: AetherGridCell) =>
  ({x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x});
const unit = (p: AetherGridCell) => validCell(p) && Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) === 1;
const rightHanded = (basis: AetherGridBasis) => isArray(basis) && basis.length === 3 && basis.every(unit)
  && dot(cross(basis[0], basis[1]), basis[2]) === 1;
const rotate = (p: AetherGridCell, [r, u, f]: AetherGridBasis): AetherGridCell =>
  ({x: r.x * p.x + u.x * p.y + f.x * p.z, y: r.y * p.x + u.y * p.y + f.y * p.z, z: r.z * p.x + u.z * p.y + f.z * p.z});
const identifier = /^[a-zA-Z0-9_-]{1,48}$/;
const lockCell = (p: AetherGridCell) => Object.freeze({x: p.x, y: p.y, z: p.z});

type Projected = {cells: readonly AetherGridCell[]; sockets: ReadonlyMap<string, string>};
function project(part: AetherGridPart, limit: AetherGridLimits): Projected | null {
  const {basis, anchor, cells, sockets} = part;
  if (!validCell(anchor) || !rightHanded(basis) || !isArray(cells) || !cells.length || cells.length > limit.maxCells
    || (sockets !== undefined && (!isArray(sockets) || sockets.length > cells.length * 6))) return null;

  const seen = new Set<string>();
  const rotated: AetherGridCell[] = [];
  const min = {x: Infinity, y: Infinity, z: Infinity};
  for (const cell of cells) {
    if (!validCell(cell) || axes.some(axis => Math.abs(cell[axis]) > 4096)) return null;
    const key = cellKey(cell);
    if (seen.has(key)) return null;
    seen.add(key);
    const item = rotate(cell, basis);
    rotated.push(item);
    for (const axis of axes) min[axis] = Math.min(min[axis], item[axis]);
  }
  const offset = {x: anchor.x - min.x, y: anchor.y - min.y, z: anchor.z - min.z};
  const world = rotated.map(cell => lockCell(add(cell, offset)));
  if (world.some(p => !validCell(p) || axes.some(axis => p[axis] < limit.min[axis] || p[axis] > limit.max[axis]))) return null;
  const occupied = new Set(world.map(cellKey));
  const port = new Map<string, string>();
  if (sockets === undefined) {
    for (const p of world) for (const face of faces)
      if (!occupied.has(cellKey(add(p, faceVectors[face])))) port.set(cellKey(p) + face, 'structural');
  } else {
    for (const socket of sockets) {
      if (!socket || !validCell(socket.cell) || !Object.hasOwn(faceVectors, socket.face)
        || typeof socket.channel !== 'string' || !identifier.test(socket.channel) || !seen.has(cellKey(socket.cell))) return null;
      const p = add(rotate(socket.cell, basis), offset);
      const n = rotate(faceVectors[socket.face], basis);
      const face = faces.find(value => dot(faceVectors[value], n) === 1)!;
      const key = cellKey(p) + face;
      if (port.has(key) || occupied.has(cellKey(add(p, n)))) return null;
      port.set(key, socket.channel);
    }
  }
  return {cells: Object.freeze(world), sockets: port};
}

export function buildAetherGrid(parts: readonly AetherGridPart[], limit: AetherGridLimits): AetherGrid | null {
  if (!isArray(parts) || !Number.isSafeInteger(limit.maxParts) || !Number.isSafeInteger(limit.maxCells)
    || limit.maxParts < 1 || limit.maxCells < 1 || limit.maxParts > 65_536 || limit.maxCells > 65_536
    || parts.length > limit.maxParts || !validCell(limit.min) || !validCell(limit.max)
    || axes.some(axis => Math.abs(limit.min[axis]) > 4096 || Math.abs(limit.max[axis]) > 4096 || limit.min[axis] > limit.max[axis])) return null;
  const byId = new Map<string, Projected>();
  const occupied = new Map<string, string>();
  const links = new Map<string, Set<string>>();
  const snapshot: AetherGridPart[] = [];
  for (const part of parts) {
    if (!part || typeof part.id !== 'string' || !identifier.test(part.id) || byId.has(part.id)
      || !isArray(part.cells) || part.cells.length + occupied.size > limit.maxCells) return null;
    const projected = project(part, limit);
    if (!projected) return null;
    for (const cell of projected.cells) {
      const key = cellKey(cell);
      if (occupied.has(key)) return null;
      occupied.set(key, part.id);
    }
    byId.set(part.id, projected);
    links.set(part.id, new Set());
    snapshot.push(Object.freeze({
      id: part.id, anchor: lockCell(part.anchor), basis: Object.freeze(part.basis.map(lockCell)) as AetherGridBasis,
      cells: Object.freeze(part.cells.map(lockCell)),
      ...(part.sockets !== undefined ? {sockets: Object.freeze(part.sockets.map(({cell, face, channel}) =>
        Object.freeze({cell: lockCell(cell), face, channel})))} : {}),
    }));
  }
  for (const [id, projected] of byId) for (const p of projected.cells) for (const face of faces) {
    const channel = projected.sockets.get(cellKey(p) + face);
    if (channel === undefined) continue;
    const neighborKey = cellKey(add(p, faceVectors[face]));
    const other = occupied.get(neighborKey);
    if (!other || id === other) continue;
    if (byId.get(other)!.sockets.get(neighborKey + opposite[face]) === channel) links.get(id)!.add(other);
  }
  const neighbors = new Map(Array.from(links, ([id, values]) => [id, Object.freeze(Array.from(values).sort())]));
  return Object.freeze({
    parts: Object.freeze(snapshot), cellCount: occupied.size,
    ownerAt: (cell: AetherGridCell) => validCell(cell) ? occupied.get(cellKey(cell)) : undefined,
    cellsFor: (id: string) => byId.get(id)?.cells,
    neighbors: (id: string) => neighbors.get(id),
    connectedTo(id: string) {
      if (!neighbors.has(id)) return 0;
      const visited = new Set([id]), queue = [id];
      for (let i = 0; i < queue.length; i++) for (const next of neighbors.get(queue[i]!)!) {
        if (!visited.has(next)) { visited.add(next); queue.push(next); }
      }
      return visited.size;
    },
  });
}

export function editAetherGrid(grid: AetherGrid, limit: AetherGridLimits, change: Readonly<{
  remove?: readonly string[]; place?: readonly AetherGridPart[]; connectedTo?: string;
}>): AetherGrid | null {
  const remove = change.remove ?? [], place = change.place ?? [];
  if (!isArray(remove) || !isArray(place) || remove.length > limit.maxParts || place.length > limit.maxParts) return null;
  const known = new Set(grid.parts.map(part => part.id));
  const removed = new Set(remove);
  if (removed.size !== remove.length || remove.some(id => !known.has(id))) return null;
  const next = buildAetherGrid([...grid.parts.filter(part => !removed.has(part.id)), ...place], limit);
  if (!next) return null;
  if (change.connectedTo !== undefined
    && (!next.neighbors(change.connectedTo) || next.connectedTo(change.connectedTo) !== next.parts.length)) return null;
  return next;
}
