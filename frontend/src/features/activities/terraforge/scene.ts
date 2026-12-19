import {
  AmbientLight, BoxGeometry, Color, DirectionalLight, EdgesGeometry, Fog,
  LineBasicMaterial, LineSegments, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene,
} from 'three';
import { CHUNK_SIZE } from '../../../../../backend/src/services/activities/voxels/chunks.mjs';
import { raycastVoxel, type VoxelPoint } from '../../../../../backend/src/services/activities/voxels/query.mjs';
import { FirstPersonVoxelPlayer } from '../aether-voxel/FirstPersonVoxelPlayer';
import { chunkKey } from '../aether-voxel/chunkWindow';
import { VoxelMeshQueue } from '../aether-voxel/VoxelMeshQueue';
import { createVoxelGeometry } from '../aether-voxel/voxelGeometry';
import { openAetherThreeRenderer } from '../clientThreeRenderer';
import { ITEM_IDS, ITEMS, TerraforgeWorld, WORLD_MAX_XZ, WORLD_MIN_XZ } from './world';

const palette = new Map<number, number>(ITEM_IDS.map(item => [item, ITEMS[item].color]));

export async function openTerraforgeScene(
  root: HTMLElement, world: TerraforgeWorld, signal: AbortSignal, onError: (error: unknown) => void,
  onSector: (sector: [number, number]) => void,
) {
  let repaint = () => {};
  const renderer = await openAetherThreeRenderer(root, {
    backend: 'webgl2', signal, maxPixelRatio: 1.5, onError, onBackendChange: () => repaint(),
  });
  const scene = new Scene();
  scene.background = new Color(0x243849);
  scene.fog = new Fog(0x243849, 13, 30);
  const camera = new PerspectiveCamera(68, 1, .045, 65);
  const material = new MeshLambertMaterial({ vertexColors: true });
  const map = new Map<string, Mesh>();
  const tickets = new Map<string, object>();
  // The initial 27 chunks fit with room for updates to replace queued work.
  let queue: VoxelMeshQueue;
  try { queue = new VoxelMeshQueue(32); }
  catch (error) { renderer.dispose(); throw error; }
  const sun = new DirectionalLight(0xffe6c6, 2.15);
  sun.position.set(-15, 25, 16);
  scene.add(sun, new AmbientLight(0xc3dbff, .67));
  const box = new BoxGeometry(1.015, 1.015, 1.015);
  const edges = new EdgesGeometry(box); box.dispose();
  const edgeMaterial = new LineBasicMaterial({ color: 0xffc48a, depthTest: false });
  const cursor = new LineSegments(edges, edgeMaterial);
  cursor.visible = false;
  cursor.renderOrder = 20;
  scene.add(cursor);
  const spawnX = 7.5, spawnZ = 7.5;
  let terrain = 31;
  while (terrain > -15 && !world.block(Math.floor(spawnX), terrain, Math.floor(spawnZ))) terrain--;
  const player = new FirstPersonVoxelPlayer([spawnX, terrain + 1, spawnZ], (x, y, z) =>
    x < WORLD_MIN_XZ || x >= WORLD_MAX_XZ || z < WORLD_MIN_XZ || z >= WORLD_MAX_XZ || y < -16
    || world.block(x, y, z) !== 0);
  player.look(.18, -.19);
  const keys = new Map<string, readonly [number, number]>();
  let active = true, paused = true, frame = 0, last = 0, dirty = true;

  function invalidate() {
    dirty = true;
    if (!frame && active && !signal.aborted) frame = requestAnimationFrame(tick);
  }
  function tick(now: number) {
    frame = 0;
    if (!active || signal.aborted) return;
    if (!paused) {
      const before = [...player.feet];
      const movement = [...keys.values()].reduce(([x, z], [a, b]) => [x! + a, z! + b], [0, 0]);
      player.step(last ? (now - last) / 1000 : 0, movement[0]!, movement[1]!);
      if (player.feet.some((n, i) => Math.abs(n - before[i]!) > .00002)) {
        const delta = world.streamTo(player.feet[0], player.feet[2]);
        if (delta) {
          for (const coord of delta.leaving) {
            queue.cancel(coord);
            const key = chunkKey(coord);
            tickets.delete(key);
            removeMesh(key);
          }
          void Promise.all(delta.remesh.map(mesh));
          onSector(delta.center);
        }
        position();
      }
    }
    last = now;
    if (dirty) {
      dirty = false;
      try { renderer.render(scene, camera); }
      catch (error) { onError(error); }
    }
    if (!paused && !frame) frame = requestAnimationFrame(tick);
  }
  repaint = invalidate;

  const fit = () => {
    const { width, height } = root.getBoundingClientRect();
    renderer.resize(width, height);
    camera.aspect = Math.max(1, width) / Math.max(1, height);
    camera.updateProjectionMatrix();
    invalidate();
  };
  const observer = new ResizeObserver(fit);
  observer.observe(root);
  fit();
  function removeMesh(key: string) {
    const prior = map.get(key);
    if (!prior) return;
    prior.geometry.dispose(); scene.remove(prior); map.delete(key);
  }

  function position() {
    const eye = player.eye, direction = player.direction;
    camera.position.set(...eye);
    camera.lookAt(eye[0] + direction[0], eye[1] + direction[1], eye[2] + direction[2]);
    camera.updateMatrixWorld();
    highlight();
  }

  const mesh = async (coord: VoxelPoint) => {
    if (!active || signal.aborted) return;
    const cells = world.chunks.snapshot(...coord);
    if (!cells) return;
    const key = chunkKey(coord), ticket = {};
    tickets.set(key, ticket);
    try {
      const result = await queue.request({ source: 'cells', coord, cells, borders: world.borders(coord) });
      if (!result || !active || signal.aborted || tickets.get(key) !== ticket) return;
      removeMesh(key);
      if (result.mesh.quadCount) {
        const rendered = new Mesh(createVoxelGeometry(result.mesh, palette, undefined, 'compact-webgl2'), material);
        rendered.position.set(coord[0] * CHUNK_SIZE, coord[1] * CHUNK_SIZE, coord[2] * CHUNK_SIZE);
        scene.add(rendered);
        map.set(key, rendered);
      }
      invalidate();
    } catch (error) { if (active && !signal.aborted && tickets.get(key) === ticket) onError(error); }
    finally { if (tickets.get(key) === ticket) tickets.delete(key); }
  };

  const capture = () => raycastVoxel(world.block, player.eye, player.direction, 5);
  function highlight() {
    const selection = capture();
    cursor.visible = selection.status === 'hit';
    if (selection.status === 'hit') cursor.position.set(...selection.cell.map(n => n + .5) as VoxelPoint);
    invalidate();
  }
  position();
  const ready = Promise.all(world.loadedCoords.map(mesh)).then(() => undefined);

  return {
    ready, capture, highlight,
    intersectsPlayer(point: VoxelPoint) { return player.overlaps(point); },
    remesh(coords: VoxelPoint[]) { void Promise.all(coords.map(mesh)); },
    press(key: string, move: readonly [number, number]) { keys.set(key, move); },
    release(key: string) { keys.delete(key); },
    releaseAll() { keys.clear(); },
    setPaused(value: boolean) { paused = value; last = 0; if (paused) keys.clear(); invalidate(); },
    jump() { if (!paused) player.jump(); },
    look(yaw: number, pitch: number) { if (!paused) { player.look(yaw, pitch); position(); } },
    dispose() {
      if (!active) return;
      active = false;
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      queue.dispose();
      for (const body of map.values()) body.geometry.dispose();
      map.clear(); tickets.clear(); keys.clear();
      material.dispose(); edgeMaterial.dispose(); edges.dispose();
      renderer.dispose();
    },
  };
}

export type TerraforgeScene = Awaited<ReturnType<typeof openTerraforgeScene>>;
