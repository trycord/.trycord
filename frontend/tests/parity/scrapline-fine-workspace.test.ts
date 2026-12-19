import {describe, expect, it} from 'vitest';
import {parseScraplineBlueprint, type ScraplinePart} from '../../src/features/activities/scraplineAssembly';
import {
  copyScraplineFineParts, createScraplineFineEditor, editScraplineFineEditor, editScraplineFineWorkspace, importScraplineFineWorkspace,
  newScraplineFineWorkspace, parseScraplineFineWorkspace, pasteScraplineFineParts, redoScraplineFineEditor,
  serializeScraplineFineWorkspace, undoScraplineFineEditor, type ScraplineFinePart,
} from '../../src/features/activities/scraplineFineWorkspace';

const p = (x = 0, y = 0, z = 0) => ({x, y, z});
const cube = (id: string, x: number, y = 0, z = 0): ScraplineFinePart =>
  ({id, anchor: p(x, y, z), kind: 'cube', layout: 'fine', rotation: 23, paint: 7});
const part = (kind: ScraplinePart['kind'], x = 0, y = 0, z = 0, rotation = 0, paint = 0): ScraplinePart =>
  ({kind, x, y, z, rotation, paint});

describe('Scrapline detached editable v2 workspace', () => {
  it('places and rotates fine wedges/corners beside retained modules and rejects interpenetration', () => {
    const core = newScraplineFineWorkspace();
    const wedge = {...cube('w', 2), kind: 'wedge'} as const;
    const corner = {...cube('c', 3), kind: 'corner', layout: 'fine'} as const;
    const wing: ScraplineFinePart = {...cube('wing', 4), kind: 'wing', layout: 'retained'};
    const ready = editScraplineFineWorkspace(core, {place: [wedge, corner, wing]})!;
    expect(ready.grid.cellCount).toBe(18);
    expect(ready.grid.ownerAt(p(5, 1, 1))).toBe('wing');
    expect(editScraplineFineWorkspace(ready, {place: [cube('collision', 5, 1, 1)]})).toBeNull();
    expect(editScraplineFineWorkspace(ready, {remove: ['c']})).toBeNull();
    expect(editScraplineFineWorkspace(ready, {remove: ['core']})).toBeNull();
    const rotated = editScraplineFineWorkspace(ready, {remove: ['w'], place: [{...wedge, rotation: 5}]})!;
    expect(rotated.parts.find(value => value.id === 'w')).toMatchObject({rotation: 5, paint: 7});
    expect(core.parts).toHaveLength(1);
    expect(ready.parts.find(value => value.id === 'w')).toMatchObject({rotation: 23});
  });

  it('keeps exact original v1 bytes after edits and validates the distinct v2 roundtrip', () => {
    const source = JSON.stringify({version: 1, parts: [part('core'), part('cube', -1, 0, 0, 17, 7), part('wheel', 1, 0, 0, 5, 2)]}, null, 2);
    const imported = importScraplineFineWorkspace(source)!;
    expect(imported.originalV1).toBe(source);
    expect(imported.parts).toHaveLength(10);
    expect(imported.parts.filter(piece => piece.kind === 'cube').every(piece => piece.layout === 'fine' && piece.rotation === 17 && piece.paint === 7)).toBe(true);
    expect(imported.parts.find(piece => piece.kind === 'wheel')).toMatchObject({layout: 'retained', rotation: 5, paint: 2});
    const edited = editScraplineFineWorkspace(imported, {place: [cube('tip', -3)]})!;
    const packet = serializeScraplineFineWorkspace(edited);
    const replay = parseScraplineFineWorkspace(packet)!;
    expect(replay.originalV1).toBe(source);
    expect(replay.grid.ownerAt(p(-3))).toBe('tip');
    expect(serializeScraplineFineWorkspace(replay)).toBe(packet);
    expect(parseScraplineBlueprint(packet)).toBeNull();
    expect(importScraplineFineWorkspace(packet)).toBeNull();
    expect(parseScraplineFineWorkspace(packet.replace('"originalV1":', '"extra":'))).toBeNull();
  });

  it('copies relative selections without copying the core, with transactional paste and undo/redo', () => {
    const core = createScraplineFineEditor(newScraplineFineWorkspace());
    const built = editScraplineFineEditor(core, {place: [cube('a', 2), cube('b', 3)]})!;
    const copied = copyScraplineFineParts(built.now, new Set(['core', 'a', 'b']), p(2));
    expect(copied.map(value => value.anchor.x)).toEqual([0, 1]);
    expect(pasteScraplineFineParts(built, copied, p(2), id => 'copy-' + id)).toBeNull();
    const pasted = pasteScraplineFineParts(built, copied, p(4), id => 'copy-' + id)!;
    expect(pasted.now.grid.ownerAt(p(5))).toBe('copy-b');
    expect(pasted.now.parts.find(value => value.id === 'copy-b')).toMatchObject({rotation: 23, paint: 7});
    expect(undoScraplineFineEditor(pasted).now).toBe(built.now);
    expect(redoScraplineFineEditor(undoScraplineFineEditor(pasted)).now).toBe(pasted.now);
  });

  it('rejects unsupported fine modules, oversized/invalid IDs, malformed coordinates and disconnected drafts', () => {
    const core = newScraplineFineWorkspace();
    for (const candidate of [cube('not adjacent', 2), cube('isolated', 3), cube('outside', -65), cube('fractional', 2.5),
      {...cube('fine-wheel', 2), kind: 'wheel'}, {...cube('invalid-paint', 2), paint: 8},
      {...cube('invalid-rotation', 2), rotation: 24}] as ScraplineFinePart[]) {
      expect(editScraplineFineWorkspace(core, {place: [candidate]})).toBeNull();
    }
    expect(parseScraplineFineWorkspace(' '.repeat(1_500_001))).toBeNull();
  });
});
