import { editBuild, LAB_CORE, LAB_GRID, modules, newBuild, type Build } from './velocityModular';

export function workshopBlueprintKey(backend: string, user: string) {
  return 'trycord.velocity-workshop.blueprint.1:' + encodeURIComponent(backend) + ':' + encodeURIComponent(user);
}

export function parseWorkshopBlueprint(serialized: string | null): Build | null {
  if (!serialized || serialized.length > 512) return null;
  try {
    const grid: unknown = JSON.parse(serialized);
    if (!Array.isArray(grid) || grid.length !== LAB_GRID ** 2 || grid[LAB_CORE] !== 'core') return null;
    if (!grid.every((kind, index) => index === LAB_CORE ||
      kind === null || (typeof kind === 'string' && kind !== 'core' && Object.hasOwn(modules, kind)))) return null;
    // A non-mutating check through the same connectivity rule as normal edits.
    return editBuild(grid as Build, 0, grid[0], false);
  } catch { return null; }
}

export function readWorkshopBlueprint(key?: string): Build {
  try {
    if (key) return parseWorkshopBlueprint(localStorage.getItem(key)) ?? newBuild();
  } catch { /* Local storage can be disabled. */ }
  return newBuild();
}

export function saveWorkshopBlueprint(key: string | undefined, build: Build): boolean {
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify(build));
    return true;
  } catch { return false; }
}
