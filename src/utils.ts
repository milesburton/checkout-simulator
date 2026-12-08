import { ISO_HALF_HEIGHT, ISO_HALF_WIDTH } from './data';
import type { Camera, Point, Viewport } from './sim/types';

/** Returns a float in [0, 1), like Math.random, but reproducible. */
export type Rng = () => number;

/** Mulberry32: a tiny seeded generator that is plenty good enough for a simulation. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomRange(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

/** Random integer, both ends included. */
export function randomInt(rng: Rng, min: number, max: number): number {
  return Math.floor(randomRange(rng, min, max + 1));
}

export function randomChoice<T>(rng: Rng, options: readonly T[]): T {
  if (options.length === 0) throw new Error('randomChoice needs at least one option');
  return options[Math.floor(rng() * options.length)];
}

export function weightedChoice<T>(rng: Rng, options: readonly (readonly [T, number])[]): T {
  if (options.length === 0) throw new Error('weightedChoice needs at least one option');
  const total = options.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = rng() * total;
  for (const [value, weight] of options) {
    roll -= weight;
    if (roll < 0) return value;
  }
  return options[options.length - 1][0];
}

/** Gap until the next event of a Poisson process with the given mean gap. */
export function randomExponential(rng: Rng, mean: number): number {
  return -Math.log(1 - rng()) * mean;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t;
}

/**
 * Moves `position` along `path` by `distance`, consuming waypoints as they are reached.
 * Both arguments are mutated. Returns true once the path is finished.
 */
export function followPath(position: Point, path: Point[], distance: number): boolean {
  let left = distance;
  while (path.length > 0) {
    const next = path[0];
    const gap = Math.hypot(next.x - position.x, next.y - position.y);
    if (gap > left) {
      position.x = lerp(position.x, next.x, left / gap);
      position.y = lerp(position.y, next.y, left / gap);
      return false;
    }
    position.x = next.x;
    position.y = next.y;
    left -= gap;
    path.shift();
  }
  return true;
}

/**
 * Isometric projection from tile coordinates, where whole numbers are tile corners, to world pixels.
 * The viewer looks from the front right, so larger x and y are nearer. `z` is height in pixels.
 */
export function project(x: number, y: number, z = 0): Point {
  return { x: (x - y) * ISO_HALF_WIDTH, y: (x + y) * ISO_HALF_HEIGHT - z };
}

/** Tile coordinates of the floor at a world-pixel position. */
export function unproject(world: Point): Point {
  const across = world.x / ISO_HALF_WIDTH;
  const down = world.y / ISO_HALF_HEIGHT;
  return { x: (down + across) / 2, y: (down - across) / 2 };
}

export function worldToScreen(world: Point, camera: Camera, viewport: Viewport): Point {
  return {
    x: (world.x - camera.x) * camera.zoom + viewport.width / 2,
    y: (world.y - camera.y) * camera.zoom + viewport.height / 2,
  };
}

export function screenToWorld(screen: Point, camera: Camera, viewport: Viewport): Point {
  return {
    x: (screen.x - viewport.width / 2) / camera.zoom + camera.x,
    y: (screen.y - viewport.height / 2) / camera.zoom + camera.y,
  };
}

/** Screen position of a tile's far corner, the top of its diamond. */
export function tileToScreen(tile: Point, camera: Camera, viewport: Viewport): Point {
  return worldToScreen(project(tile.x, tile.y), camera, viewport);
}

/** Tile whose floor is under a screen position. May lie outside the map. */
export function screenToTile(screen: Point, camera: Camera, viewport: Viewport): Point {
  const tile = unproject(screenToWorld(screen, camera, viewport));
  return { x: Math.floor(tile.x), y: Math.floor(tile.y) };
}

type Listener<T> = (payload: T) => void;

/** Minimal typed event emitter. `on` returns a function that unsubscribes. */
export class EventEmitter<Events extends object> {
  private readonly listeners = new Map<keyof Events, Set<Listener<never>>>();

  on<K extends keyof Events>(event: K, listener: Listener<Events[K]>): () => void {
    const set = this.listeners.get(event) ?? new Set<Listener<never>>();
    set.add(listener);
    this.listeners.set(event, set);
    return () => {
      set.delete(listener);
    };
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    for (const listener of this.listeners.get(event) ?? []) {
      (listener as Listener<Events[K]>)(payload);
    }
  }
}
