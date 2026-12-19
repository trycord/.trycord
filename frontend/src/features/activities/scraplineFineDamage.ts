import type {AetherGridCell} from './aetherGridOccupancy';
import {estimateScraplineFinePart} from './scraplineFineStructure';
import {SCRAPLINE_FINE_LIMITS, type ScraplineFinePart, type ScraplineFineWorkspace} from './scraplineFineWorkspace';

// Match the provisional fine-structure budget's smallest common unit. Public
// values are damage points; arithmetic stays in integer units.
const unitsPerPoint = 3200;
const maxPoints = 1_000_000;
const toUnits = (points: number) => Number.isFinite(points) && points > 0 && points <= maxPoints
  ? Math.round(points * unitsPerPoint) : 0;
type HealthUnits = Readonly<Partial<Record<string, number>>>;
export type ScraplineFineHealth = Readonly<{
  healthAt: (id: string) => number | undefined;
  ownerAt: (cell: AetherGridCell) => string | undefined;
  hit: (cell: AetherGridCell, damage: number) => ScraplineFineHit | null;
}>;
export type ScraplineFineHit = Readonly<{
  state: ScraplineFineHealth;
  hitPartId: string;
  destroyedPartId: string | null;
  detached: readonly (readonly Readonly<{partId: string; health: number}>[])[];
}>;
const noSeparation = Object.freeze([]);

function snapshot(workspace: ScraplineFineWorkspace, health: HealthUnits): ScraplineFineHealth {
  const {grid} = workspace;
  const ownerAt = (cell: AetherGridCell) => {
    const id = grid.ownerAt(cell);
    return id !== undefined && health[id] !== undefined ? id : undefined;
  };
  return Object.freeze({
    healthAt(id: string) {
      const current = health[id];
      return current === undefined ? undefined : current / unitsPerPoint;
    },
    ownerAt,
    hit(cell: AetherGridCell, damage: number) {
      const amount = toUnits(damage);
      const id = amount > 0 ? ownerAt(cell) : undefined;
      if (id === undefined) return null;
      const remaining = health[id]! - amount;
      const next = Object.assign(Object.create(null), health) as Record<string, number>;
      if (remaining > 0) {
        next[id] = remaining;
        return Object.freeze({state: snapshot(workspace, next), hitPartId: id, destroyedPartId: null, detached: noSeparation});
      }

      // The occupancy graph is immutable. Removing a part only removes a
      // node and its edges, so traversal can reuse that graph and filter on
      // the live health table; neither the blueprint nor an old snapshot moves.
      delete next[id];
      const seen = new Set<string>();
      const visit = (root: string) => {
        const queue = [root];
        seen.add(root);
        for (let cursor = 0; cursor < queue.length; cursor++) {
          for (const neighbor of grid.neighbors(queue[cursor]!) ?? []) {
            if (next[neighbor] === undefined || seen.has(neighbor)) continue;
            seen.add(neighbor);
            queue.push(neighbor);
          }
        }
        return queue;
      };
      if (next.core !== undefined) visit('core');
      const detached: Array<ScraplineFineHit['detached'][number]> = [];
      // Workspace parts are sorted by ID. Start each island at its lowest ID
      // and use the same order within the public separation result.
      for (const part of workspace.parts) {
        if (next[part.id] === undefined || seen.has(part.id)) continue;
        detached.push(Object.freeze(visit(part.id).sort().map(partId => {
          const health = next[partId]! / unitsPerPoint;
          delete next[partId];
          return Object.freeze({partId, health});
        })));
      }
      return Object.freeze({
        state: snapshot(workspace, next), hitPartId: id, destroyedPartId: id,
        detached: Object.freeze(detached),
      });
    },
  });
}

/** Start a detached local rules snapshot from a validated v2 workshop draft. */
export function createScraplineFineHealth(
  workspace: ScraplineFineWorkspace,
  durability: (part: ScraplineFinePart) => number = part => estimateScraplineFinePart(part).durability,
): ScraplineFineHealth | null {
  if (workspace.version !== 2 || workspace.parts.length < 1 || workspace.parts.length > SCRAPLINE_FINE_LIMITS.maxParts
    || workspace.grid.cellCount > SCRAPLINE_FINE_LIMITS.maxCells
    || workspace.grid.connectedTo('core') !== workspace.parts.length) return null;
  const health: Record<string, number> = Object.create(null);
  for (const part of workspace.parts) {
    const hp = toUnits(durability(part));
    if (hp === 0) return null;
    health[part.id] = hp;
  }
  return snapshot(workspace, health);
}
