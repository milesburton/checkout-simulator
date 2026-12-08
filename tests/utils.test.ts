import { describe, expect, it, vi } from 'vitest';
import {
  EventEmitter,
  clamp,
  createRng,
  followPath,
  lerp,
  project,
  randomChoice,
  randomExponential,
  randomInt,
  randomRange,
  screenToTile,
  screenToWorld,
  tileToScreen,
  unproject,
  weightedChoice,
  worldToScreen,
} from '../src/utils';

describe('random helpers', () => {
  it('repeats the same sequence for the same seed, and differs for another', () => {
    const draw = (seed: number): number[] => Array.from({ length: 5 }, createRng(seed));
    expect(draw(42)).toEqual(draw(42));
    expect(draw(42)).not.toEqual(draw(43));
  });

  it('keeps randomRange inside its bounds', () => {
    const rng = createRng(1);
    for (let i = 0; i < 1000; i++) {
      const value = randomRange(rng, -2, 3);
      expect(value).toBeGreaterThanOrEqual(-2);
      expect(value).toBeLessThan(3);
    }
  });

  it('reaches both ends of randomInt', () => {
    const rng = createRng(2);
    const seen = new Set(Array.from({ length: 500 }, () => randomInt(rng, 1, 4)));
    expect([...seen].sort()).toEqual([1, 2, 3, 4]);
  });

  it('follows the weights in weightedChoice', () => {
    const rng = createRng(3);
    const options = [['a', 3] as const, ['b', 1] as const, ['never', 0] as const];
    const picks = Array.from({ length: 4000 }, () => weightedChoice(rng, options));
    expect(picks.filter((pick) => pick === 'a').length / 4000).toBeCloseTo(0.75, 1);
    expect(picks).not.toContain('never');
  });

  it('averages randomExponential to its mean', () => {
    const rng = createRng(4);
    let sum = 0;
    for (let i = 0; i < 20000; i++) sum += randomExponential(rng, 6);
    expect(sum / 20000).toBeGreaterThan(5.8);
    expect(sum / 20000).toBeLessThan(6.2);
  });

  it('rejects an empty choice', () => {
    expect(() => randomChoice(createRng(1), [])).toThrow();
  });
});

describe('clamp and lerp', () => {
  it('clamps below, inside and above the range', () => {
    expect([clamp(-1, 0, 10), clamp(5, 0, 10), clamp(11, 0, 10)]).toEqual([0, 5, 10]);
  });

  it('interpolates between two values', () => {
    expect([lerp(10, 20, 0), lerp(10, 20, 0.25), lerp(10, 20, 1)]).toEqual([10, 12.5, 20]);
  });
});

describe('followPath', () => {
  it('carries leftover distance round a corner', () => {
    const position = { x: 0, y: 0 };
    const path = [
      { x: 1, y: 0 },
      { x: 1, y: 5 },
    ];
    expect(followPath(position, path, 3)).toBe(false);
    expect(position).toEqual({ x: 1, y: 2 });
    expect(path).toHaveLength(1);
  });

  it('stops at the end of the path', () => {
    const position = { x: 0, y: 0 };
    expect(followPath(position, [{ x: 2, y: 0 }], 100)).toBe(true);
    expect(position).toEqual({ x: 2, y: 0 });
  });
});

describe('coordinate conversion', () => {
  const camera = { x: 320, y: 160, zoom: 2 };
  const viewport = { width: 800, height: 600 };

  it('draws the camera target at the centre of the viewport', () => {
    expect(worldToScreen({ x: 320, y: 160 }, camera, viewport)).toEqual({ x: 400, y: 300 });
  });

  it('converts a screen point to world and back', () => {
    const screen = { x: 123, y: 456 };
    expect(worldToScreen(screenToWorld(screen, camera, viewport), camera, viewport)).toEqual(
      screen,
    );
  });

  it('finds the tile that was drawn at a position', () => {
    const corner = tileToScreen({ x: 7, y: 3 }, camera, viewport);
    expect(screenToTile({ x: corner.x, y: corner.y + 2 }, camera, viewport)).toEqual({
      x: 7,
      y: 3,
    });
    expect(screenToTile({ x: corner.x, y: corner.y - 2 }, camera, viewport)).toEqual({
      x: 6,
      y: 2,
    });
  });
});

describe('isometric projection', () => {
  it('draws nearer tiles lower and height upwards', () => {
    expect(project(1, 0).x).toBeGreaterThan(0);
    expect(project(0, 1).x).toBeLessThan(0);
    expect(project(1, 1).y).toBeGreaterThan(project(1, 0).y);
    expect(project(5, 5, 30).y).toBe(project(5, 5).y - 30);
  });

  it('is reversible at floor level', () => {
    const tile = unproject(project(12.5, 7.25));
    expect(tile.x).toBeCloseTo(12.5);
    expect(tile.y).toBeCloseTo(7.25);
  });
});

describe('EventEmitter', () => {
  it('delivers payloads until unsubscribed', () => {
    const emitter = new EventEmitter<{ ping: number; pong: string }>();
    const listener = vi.fn();
    const off = emitter.on('ping', listener);
    emitter.emit('ping', 1);
    emitter.emit('pong', 'ignored');
    off();
    emitter.emit('ping', 2);
    expect(listener.mock.calls).toEqual([[1]]);
  });
});
