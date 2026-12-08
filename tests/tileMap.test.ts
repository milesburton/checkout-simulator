import { describe, expect, it } from 'vitest';
import { CATEGORIES, LANE_COUNT } from '../src/data';
import { Category, CheckoutKind, TileType } from '../src/sim/types';
import { LAYOUT, TileMap } from '../src/tileMap';

describe('TileMap', () => {
  it('starts as walkable floor with the right coordinates', () => {
    const map = new TileMap(4, 3);
    expect(map.at(3, 2)).toMatchObject({ x: 3, y: 2, type: TileType.Floor });
    expect(map.count(TileType.Floor)).toBe(12);
  });

  it.each([
    [TileType.Floor, true],
    [TileType.Aisle, true],
    [TileType.Entrance, true],
    [TileType.Exit, true],
    [TileType.GuardianPost, true],
    [TileType.Shelf, false],
    [TileType.SelfCheckout, false],
    [TileType.MannedCheckout, false],
    [TileType.Wall, false],
    [TileType.Barrier, false],
    [TileType.Kiosk, false],
  ])('treats %s as walkable: %s', (type, walkable) => {
    const map = new TileMap(1, 1);
    map.set(0, 0, type);
    expect(map.isWalkable(0, 0)).toBe(walkable);
  });

  it('treats everything outside the map as blocked', () => {
    const map = new TileMap(2, 2);
    expect(map.isWalkable(-1, 0)).toBe(false);
    expect(map.isWalkable(0, 2)).toBe(false);
    expect(() => map.at(2, 0)).toThrow(RangeError);
  });
});

describe('findPath', () => {
  it('goes round an obstacle without cutting its corner', () => {
    const map = new TileMap(3, 3);
    map.set(1, 0, TileType.Wall);
    map.set(1, 1, TileType.Wall);
    expect(map.findPath({ x: 0, y: 0 }, { x: 2, y: 0 })).toEqual([
      { x: 0, y: 1 },
      { x: 0, y: 2 },
      { x: 1, y: 2 },
      { x: 2, y: 2 },
      { x: 2, y: 1 },
      { x: 2, y: 0 },
    ]);
  });

  it('prefers a longer route over an expensive tile', () => {
    const map = new TileMap(3, 2);
    map.at(1, 0).cost = 50;
    expect(map.findPath({ x: 0, y: 0 }, { x: 2, y: 0 })).not.toContainEqual({ x: 1, y: 0 });
  });

  it('returns null when the goal is blocked or cut off, and nothing to walk when already there', () => {
    const map = new TileMap(3, 1);
    map.set(1, 0, TileType.Wall);
    expect(map.findPath({ x: 0, y: 0 }, { x: 2, y: 0 })).toBeNull();
    expect(map.findPath({ x: 0, y: 0 }, { x: 1, y: 0 })).toBeNull();
    expect(map.findPath({ x: 0, y: 0 }, { x: 0, y: 0 })).toEqual([]);
  });
});

describe('createStore', () => {
  const everyMix = Array.from({ length: LANE_COUNT + 1 }, (_, selfCount) => selfCount);

  it.each(everyMix)('lays out a working store with %i self-checkouts', (selfCount) => {
    const map = TileMap.createStore(selfCount);
    expect(map.lanes).toHaveLength(LANE_COUNT);
    expect(map.lanes.filter((lane) => lane.kind === CheckoutKind.Self)).toHaveLength(selfCount);
    expect(map.count(TileType.SelfCheckout)).toBe(selfCount);

    const stands = new Set(map.lanes.map(({ stand }) => `${stand.x},${stand.y}`));
    expect(stands.size).toBe(LANE_COUNT);
    for (const lane of map.lanes) {
      for (const spot of [lane.assist, ...lane.approach, ...lane.queue]) {
        expect(map.isWalkable(spot.x, spot.y)).toBe(true);
      }
      expect(lane.approach[lane.approach.length - 1]).toEqual(lane.stand);
      expect(map.findPath(lane.stand, LAYOUT.exit)).not.toBeNull();
      for (const post of map.posts) expect(map.findPath(post, lane.assist)).not.toBeNull();
    }
  });

  it.each(everyMix)('keeps paid and unpaid shoppers on their own routes with %i', (selfCount) => {
    const map = TileMap.createStore(selfCount);
    const gates = new Set<string>();
    map.forEach((tile) => {
      if (tile.cost > 100) gates.add(`${tile.x},${tile.y}`);
    });
    const crossesGate = (path: { x: number; y: number }[] | null): boolean =>
      (path ?? []).some((step) => gates.has(`${step.x},${step.y}`));
    const shopFloor = { x: 25, y: LAYOUT.stagingY };
    expect(gates.size).toBeGreaterThan(0);
    expect(crossesGate(map.findPath(LAYOUT.entrance, shopFloor))).toBe(false);
    expect(crossesGate(map.findPath(shopFloor, LAYOUT.exit))).toBe(false);
    for (const lane of map.lanes) {
      expect(crossesGate(map.findPath(lane.stand, LAYOUT.exit))).toBe(false);
    }
  });

  it('gives self-checkouts one shared queue and manned lanes one each', () => {
    const { lanes } = TileMap.createStore(8);
    const queues = (kind: CheckoutKind) =>
      new Set(lanes.filter((lane) => lane.kind === kind).map((lane) => lane.queue)).size;
    expect(queues(CheckoutKind.Self)).toBe(1);
    expect(queues(CheckoutKind.Manned)).toBe(8);
  });

  it.each([true, false])('can reach every category with food to go: %s', (foodToGo) => {
    const map = TileMap.createStore(8, foodToGo);
    for (const category of CATEGORIES) {
      if (category === Category.FoodToGo && !foodToGo) continue;
      const spots = map.browsingSpots(category);
      expect(spots.length).toBeGreaterThan(0);
      for (const spot of spots) expect(map.findPath(LAYOUT.entrance, spot)).not.toBeNull();
    }
  });
});
