import {
  buildAetherGrid, editAetherGrid, type AetherGrid, type AetherGridCell, type AetherGridLimits, type AetherGridPart,
} from './aetherGridOccupancy';
import {parseScraplineBlueprint, SCRAPLINE_LIMITS, scraplineParts, type ScraplineKind} from './scraplineAssembly';
import {planScraplineHalfGridArchive, SCRAPLINE_HALF_GRID_MAX_CELLS} from './scraplineGridPreview';
import {scraplineBasis, scraplineOrientationValid} from './scraplineOrientation';

type FineShape = 'cube' | 'wedge' | 'corner';
export type ScraplineFinePart = Readonly<{
  id: string;
  anchor: AetherGridCell;
  rotation: number;
  paint: number;
} & ({layout: 'fine'; kind: FineShape} | {layout: 'retained'; kind: ScraplineKind})>;
export type ScraplineFineWorkspace = Readonly<{
  version: 2;
  originalV1: string | null;
  parts: readonly ScraplineFinePart[];
  grid: AetherGrid;
}>;
export type ScraplineFineChange = Readonly<{remove?: readonly string[]; place?: readonly ScraplineFinePart[]}>;
export type ScraplineFineEditor = Readonly<{
  now: ScraplineFineWorkspace;
  undo: readonly ScraplineFineWorkspace[];
  redo: readonly ScraplineFineWorkspace[];
}>;

const axes = ['x', 'y', 'z'] as const;
const fromLegacy = ([low, high]: readonly [number, number]) => [2 * low, 2 * high + 1] as const;
const [minX, maxX] = fromLegacy(SCRAPLINE_LIMITS.x);
const [minY, maxY] = fromLegacy(SCRAPLINE_LIMITS.y);
const [minZ, maxZ] = fromLegacy(SCRAPLINE_LIMITS.z);
export const SCRAPLINE_FINE_LIMITS: AetherGridLimits = Object.freeze({
  min: Object.freeze({x: minX, y: minY, z: minZ}), max: Object.freeze({x: maxX, y: maxY, z: maxZ}),
  maxParts: SCRAPLINE_HALF_GRID_MAX_CELLS, maxCells: SCRAPLINE_HALF_GRID_MAX_CELLS,
});
const maxArchiveLength = 1_500_000;
const maxHistory = 16;
const maxHistoryCells = 4 * SCRAPLINE_HALF_GRID_MAX_CELLS;
const shapes = new Set(['cube', 'wedge', 'corner']);
const partId = /^[a-zA-Z0-9_-]{1,48}$/;
const offsets = [0, 1] as const;
const fineCells = [{x: 0, y: 0, z: 0}];
const retainedCells = offsets.flatMap(x => offsets.flatMap(y => offsets.map(z => ({x, y, z}))));
const isPoint = (value: unknown): value is AetherGridCell =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 3
  && axes.every(axis => Object.hasOwn(value, axis) && Number.isSafeInteger((value as AetherGridCell)[axis]));

function readPart(value: unknown): ScraplineFinePart | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as ScraplineFinePart;
  if (Object.keys(row).length !== 6 || !['id', 'anchor', 'rotation', 'paint', 'layout', 'kind'].every(key => Object.hasOwn(row, key))
    || typeof row.id !== 'string' || !partId.test(row.id) || !isPoint(row.anchor)
    || !scraplineOrientationValid(row.rotation) || !Number.isInteger(row.paint) || row.paint < 0 || row.paint > 7) return null;
  if (row.layout === 'fine' ? !shapes.has(row.kind) : row.layout !== 'retained' || !Object.hasOwn(scraplineParts, row.kind)) return null;
  if ((row.id === 'core') !== (row.kind === 'core')
    || (row.kind === 'core' && (row.layout !== 'retained' || axes.some(axis => row.anchor[axis] !== 0)))) return null;
  return Object.freeze({id: row.id, kind: row.kind, layout: row.layout, rotation: row.rotation, paint: row.paint,
    anchor: Object.freeze({x: row.anchor.x || 0, y: row.anchor.y || 0, z: row.anchor.z || 0})}) as ScraplineFinePart;
}

const gridPart = ({id, anchor, rotation, layout}: ScraplineFinePart): AetherGridPart =>
  ({id, anchor, basis: scraplineBasis(rotation), cells: layout === 'fine' ? fineCells : retainedCells});
const workspace = (parts: readonly ScraplineFinePart[], grid: AetherGrid, originalV1: string | null): ScraplineFineWorkspace =>
  Object.freeze({version: 2, originalV1, parts: Object.freeze([...parts].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), grid});

function readParts(parts: unknown): ScraplineFinePart[] | null {
  if (!Array.isArray(parts) || !parts.length || parts.length > SCRAPLINE_FINE_LIMITS.maxParts) return null;
  const validated: ScraplineFinePart[] = [];
  for (const part of parts) {
    const next = readPart(part);
    if (!next) return null;
    validated.push(next);
  }
  return validated;
}
function makeWorkspace(parts: readonly ScraplineFinePart[], originalV1: string | null): ScraplineFineWorkspace | null {
  const grid = buildAetherGrid(parts.map(gridPart), SCRAPLINE_FINE_LIMITS);
  return grid && grid.connectedTo('core') === parts.length ? workspace(parts, grid, originalV1) : null;
}

export function newScraplineFineWorkspace(): ScraplineFineWorkspace {
  return makeWorkspace([readPart({id: 'core', kind: 'core', layout: 'retained', anchor: {x: 0, y: 0, z: 0}, rotation: 0, paint: 0})!], null)!;
}

/** Detach an editable review copy from a v1 archive. Nothing writes back to the old slot. */
export function importScraplineFineWorkspace(text: unknown): ScraplineFineWorkspace | null {
  if (typeof text !== 'string') return null;
  const preview = planScraplineHalfGridArchive(text);
  if (!preview) return null;
  const parts: ScraplineFinePart[] = [];
  for (const [index, item] of preview.parts.entries()) {
    const next = readPart({
      id: item.kind === 'core' ? 'core' : `import-${index}`, kind: item.kind,
      layout: item.mode === 'subdivided-cube' ? 'fine' : 'retained', anchor: item.anchor, paint: item.paint, rotation: item.rotation,
    });
    if (!next) return null;
    parts.push(next);
  }
  return makeWorkspace(parts, text);
}

export function editScraplineFineWorkspace(current: ScraplineFineWorkspace, change: ScraplineFineChange): ScraplineFineWorkspace | null {
  const remove = change.remove ?? [], place = change.place ?? [];
  if (!Array.isArray(remove) || !Array.isArray(place) || remove.includes('core')
    || remove.length > SCRAPLINE_FINE_LIMITS.maxParts || place.length > SCRAPLINE_FINE_LIMITS.maxParts) return null;
  if (!remove.length && !place.length) return current;
  const validated = place.length ? readParts(place) : [];
  if (!validated || validated.some(part => part.id === 'core')) return null;
  const grid = editAetherGrid(current.grid, SCRAPLINE_FINE_LIMITS, {remove, place: validated.map(gridPart), connectedTo: 'core'});
  if (!grid) return null;
  const removed = new Set(remove);
  return workspace([...current.parts.filter(part => !removed.has(part.id)), ...validated], grid, current.originalV1);
}

export function serializeScraplineFineWorkspace(current: ScraplineFineWorkspace): string {
  return JSON.stringify({version: 2, originalV1: current.originalV1, parts: current.parts});
}
export function parseScraplineFineWorkspace(text: unknown): ScraplineFineWorkspace | null {
  if (typeof text !== 'string' || !text.length || text.length > maxArchiveLength) return null;
  try {
    const archive = JSON.parse(text);
    if (!archive || Array.isArray(archive) || typeof archive !== 'object' || Object.keys(archive).length !== 3
      || archive.version !== 2 || !Object.hasOwn(archive, 'originalV1') || !Object.hasOwn(archive, 'parts')
      || (archive.originalV1 !== null && !parseScraplineBlueprint(archive.originalV1))) return null;
    const parts = readParts(archive.parts);
    return parts ? makeWorkspace(parts, archive.originalV1) : null;
  } catch { return null; }
}

function retainHistory(history: readonly ScraplineFineWorkspace[]): readonly ScraplineFineWorkspace[] {
  let total = 0, keep = 0;
  while (keep < maxHistory && keep < history.length) {
    total += history[history.length - 1 - keep]!.grid.cellCount;
    if (total > maxHistoryCells) break;
    keep++;
  }
  return history.slice(history.length - keep);
}

export function createScraplineFineEditor(now: ScraplineFineWorkspace): ScraplineFineEditor {
  return {now, undo: [], redo: []};
}
export function editScraplineFineEditor(editor: ScraplineFineEditor, change: ScraplineFineChange): ScraplineFineEditor | null {
  const now = editScraplineFineWorkspace(editor.now, change);
  if (!now) return null;
  return now === editor.now ? editor : {now, undo: retainHistory([...editor.undo, editor.now]), redo: []};
}
export function undoScraplineFineEditor(editor: ScraplineFineEditor): ScraplineFineEditor {
  const now = editor.undo.at(-1);
  return now ? {now, undo: editor.undo.slice(0, -1), redo: [...editor.redo, editor.now]} : editor;
}
export function redoScraplineFineEditor(editor: ScraplineFineEditor): ScraplineFineEditor {
  const now = editor.redo.at(-1);
  return now ? {now, undo: [...editor.undo, editor.now], redo: editor.redo.slice(0, -1)} : editor;
}

export function copyScraplineFineParts(current: ScraplineFineWorkspace, ids: ReadonlySet<string>, pivot: AetherGridCell): readonly ScraplineFinePart[] {
  return current.parts.filter(part => part.id !== 'core' && ids.has(part.id)).map(part => ({
    ...part, anchor: {x: part.anchor.x - pivot.x, y: part.anchor.y - pivot.y, z: part.anchor.z - pivot.z},
  }));
}
export function pasteScraplineFineParts(editor: ScraplineFineEditor, parts: readonly ScraplineFinePart[],
  pivot: AetherGridCell, assignId: (sourceId: string) => string): ScraplineFineEditor | null {
  if (!isPoint(pivot) || !Array.isArray(parts) || parts.length > SCRAPLINE_FINE_LIMITS.maxParts) return null;
  const validated = parts.length ? readParts(parts) : [];
  if (!validated) return null;
  return editScraplineFineEditor(editor, {place: validated.map(part => ({
    ...part, id: assignId(part.id), anchor: {x: pivot.x + part.anchor.x, y: pivot.y + part.anchor.y, z: pivot.z + part.anchor.z},
  }))});
}
